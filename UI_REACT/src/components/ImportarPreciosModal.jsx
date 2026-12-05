import React, { useState } from 'react';
import {
  Upload,
  Sparkles,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Database,
  TrendingUp,
  TrendingDown,
  FileSpreadsheet,
} from 'lucide-react';
import { Modal } from './Modal';
import { preciosBatchApi } from '../services/api';

const EJEMPLO_TSV = `MET-001\tDidelco\t140618005\tTubo cuadrado galvanizado 4x2x6m\t23.25\tNO\t2026-12-04\tCotización Didelco
MET-001\tLemus\tTREC-00007\tTubo galvanizado rectangular 4x2x1.20mm\t26.50\tSI\t2026-12-04\tCotización Lemus`;

function parseTablaPrecios(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const hoy = new Date().toISOString().slice(0, 10);
  const out = [];

  lines.forEach((line) => {
    // Detectar tabulador, punto y coma o coma
    const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    const cols = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 3) return;
    // Saltar encabezado si la primera celda dice SKU
    if (cols[0].toUpperCase() === 'SKU' || cols[0].toUpperCase() === 'SKU INTERNO') return;

    const sku = cols[0].toUpperCase();
    const proveedor = cols[1] || '';
    // Soporta formato corto (SKU, Proveedor, Precio, IVA) o completo (SKU, Proveedor, CodProv, Desc, Precio, IVA, Fecha, Ref)
    let codigo_proveedor = '';
    let descripcion = '';
    let ultimo_precio = 0;
    let incluye_iva = false;
    let fecha = hoy;
    let ref = 'Importación Lote';

    if (cols.length <= 4 && !isNaN(Number(cols[2]?.replace('$', '')))) {
      ultimo_precio = Number(cols[2].replace('$', ''));
      incluye_iva = ['SI', 'SÍ', 'TRUE', '1', 'CON IVA'].includes(String(cols[3] || '').toUpperCase());
    } else {
      codigo_proveedor = cols[2] || '';
      descripcion = cols[3] || '';
      ultimo_precio = Number(String(cols[4] || '0').replace('$', '').replace(',', '.'));
      incluye_iva = ['SI', 'SÍ', 'TRUE', '1', 'CON IVA'].includes(String(cols[5] || '').toUpperCase());
      fecha = cols[6] || hoy;
      ref = cols[7] || 'Importación Lote';
    }

    if (sku && proveedor && ultimo_precio > 0) {
      out.push({
        sku,
        proveedor,
        codigo_proveedor,
        descripcion,
        ultimo_precio,
        incluye_iva,
        fecha,
        ref,
      });
    }
  });

  return out;
}

export function ImportarPreciosModal({ isOpen, onClose, onImported }) {
  const [tab, setTab] = useState('LOTE'); // 'LOTE' | 'IA_TEXTO'
  const [rawTabla, setRawTabla] = useState('');
  const [textoCotizacion, setTextoCotizacion] = useState('');
  const [proveedorHint, setProveedorHint] = useState('');
  const [refHint, setRefHint] = useState('');
  const [umbralInflacion, setUmbralInflacion] = useState(5);

  const [previewLineas, setPreviewLineas] = useState([]);
  const [extracting, setExtracting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState(null);

  const handleParsearTabla = () => {
    setError(null);
    setResultado(null);
    const parsed = parseTablaPrecios(rawTabla);
    if (!parsed.length) {
      setError(
        'No se detectaron filas válidas. Usa columnas: SKU | Proveedor | Cód. Prov. | Descripción | Precio | IVA (SI/NO) | Fecha | Ref.'
      );
      return;
    }
    setPreviewLineas(parsed);
  };

  const handleExtraerIA = async () => {
    if (!textoCotizacion.trim()) {
      setError('Pega el texto de la cotización (PDF, correo o WhatsApp) antes de analizar.');
      return;
    }
    setExtracting(true);
    setError(null);
    setResultado(null);
    try {
      const res = await preciosBatchApi.extraerDesdeTexto(textoCotizacion, {
        proveedor: proveedorHint,
        ref: refHint,
      });
      const lns = res?.lineas || [];
      if (!lns.length) {
        setError('La IA no detectó líneas con precio en el texto proporcionado.');
      } else {
        setPreviewLineas(lns);
      }
    } catch (err) {
      setError(err?.message || 'Error al extraer precios con Groq (verifica que GAS v4.7.1 esté publicado).');
    } finally {
      setExtracting(false);
    }
  };

  const handleImportarLote = async () => {
    if (!previewLineas.length) return;
    setImporting(true);
    setError(null);
    try {
      const res = await preciosBatchApi.importBatch(previewLineas, {
        umbral_inflacion_pct: Number(umbralInflacion || 5),
        validar_catalogo: true,
      });
      setResultado(res);
      if (onImported) onImported(res);
    } catch (err) {
      setError(err?.message || 'Error al importar lote en Sheets.');
    } finally {
      setImporting(false);
    }
  };

  const handleSeedInicial = async () => {
    if (!window.confirm('¿Cargar/actualizar el catálogo semilla verificado (Freund, Didelco y Lemus) en Precios_Proveedor y Metales_Precios_Ref?')) {
      return;
    }
    setSeeding(true);
    setError(null);
    try {
      const res = await preciosBatchApi.seedInicial(Number(umbralInflacion || 5));
      setResultado(res);
      if (onImported) onImported(res);
    } catch (err) {
      setError(err?.message || 'Error al ejecutar carga inicial (verifica GAS v4.7.1).');
    } finally {
      setSeeding(false);
    }
  };

  const updatePreviewRow = (idx, field, val) => {
    setPreviewLineas((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row))
    );
  };

  const removePreviewRow = (idx) => {
    setPreviewLineas((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Importación de Precios de Proveedores (Lote + IA + Alerta de Inflación)"
      maxWidth="max-w-5xl"
    >
      <div className="space-y-4 text-xs">
        {/* Barra superior: Tabs + Umbral Inflación + Seed Inicial */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setTab('LOTE')}
              className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer ${
                tab === 'LOTE'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Pegar Excel / CSV (Lote)</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('IA_TEXTO')}
              className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer ${
                tab === 'IA_TEXTO'
                  ? 'bg-purple-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Extraer desde PDF / Texto (IA)</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-slate-300">
              <span>Alerta inflación ≥</span>
              <input
                type="number"
                step="0.5"
                min="1"
                value={umbralInflacion}
                onChange={(e) => setUmbralInflacion(e.target.value)}
                className="w-12 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-amber-300 font-mono font-bold text-center"
              />
              <span>%</span>
            </label>

            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedInicial}
              className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Ejecuta precios.seedInicial (Freund, Didelco y Lemus verificados)"
            >
              {seeding ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
              <span>Carga Inicial Verificada</span>
            </button>
          </div>
        </div>

        {/* TAB 1: PEGAR EXCEL / CSV */}
        {tab === 'LOTE' && (
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-200">
                Pega filas desde Excel / Google Sheets (SKU, Proveedor, Cód. Prov., Descripción, Precio $, Incluye IVA SI/NO, Fecha, Ref.)
              </span>
              <button
                type="button"
                onClick={() => {
                  setRawTabla(EJEMPLO_TSV);
                  setPreviewLineas(parseTablaPrecios(EJEMPLO_TSV));
                }}
                className="text-[11px] text-teal-400 hover:text-teal-300 font-bold cursor-pointer"
              >
                Cargar ejemplo
              </button>
            </div>
            <textarea
              rows={4}
              value={rawTabla}
              onChange={(e) => setRawTabla(e.target.value)}
              placeholder="MET-001	Didelco	140618005	Tubo cuadrado galvanizado 4x2x6m	23.25	NO	2026-12-04	Cotización Didelco"
              className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 font-mono text-[11px] text-slate-100 focus:outline-none focus:border-emerald-500"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleParsearTabla}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-bold rounded-xl cursor-pointer"
              >
                Previsualizar Filas
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: EXTRAER CON IA */}
        {tab === 'IA_TEXTO' && (
          <div className="p-4 rounded-xl bg-slate-950 border border-purple-500/30 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Proveedor (opcional)</label>
                <input
                  type="text"
                  value={proveedorHint}
                  onChange={(e) => setProveedorHint(e.target.value)}
                  placeholder="Didelco, Lemus, Freund, Ferretería Santa Sofía..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Referencia / N.º Cotización</label>
                <input
                  type="text"
                  value={refHint}
                  onChange={(e) => setRefHint(e.target.value)}
                  placeholder="Ej: Cotización Didelco #512304"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Texto copiado del PDF / correo / WhatsApp de la cotización *
              </label>
              <textarea
                rows={5}
                value={textoCotizacion}
                onChange={(e) => setTextoCotizacion(e.target.value)}
                placeholder="Pega aquí las líneas de la cotización con códigos, descripciones y precios..."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 font-mono text-[11px] text-slate-100 focus:outline-none focus:border-purple-500"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={extracting}
                onClick={handleExtraerIA}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {extracting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{extracting ? 'Analizando con Groq...' : 'Analizar Cotización con IA'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Errores */}
        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Resultado + Alertas de Inflación */}
        {resultado && (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/40 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 font-black text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              <span>
                Importación completada: {resultado.importados} precio(s) en Precios_Proveedor ·{' '}
                {resultado.metales_actualizados} sincronizado(s) en Metales_Precios_Ref
                {resultado.omitidos?.length > 0 ? ` · ${resultado.omitidos.length} omitido(s)` : ''}
              </span>
            </div>

            {resultado.alertas_inflacion?.length > 0 && (
              <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 space-y-1">
                <div className="font-black text-rose-300 flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4" />
                  <span>Alertas de Inflación Detectadas (registradas en Log_Agente_Eventos):</span>
                </div>
                {resultado.alertas_inflacion.map((a, i) => (
                  <div key={i} className="font-mono text-[11px] text-rose-200">
                    • {a.sku} ({a.proveedor}): ${Number(a.precio_anterior_neto).toFixed(2)} →{' '}
                    <strong>${Number(a.precio_nuevo_neto).toFixed(2)}</strong> (+{a.variacion_pct}%)
                  </div>
                ))}
              </div>
            )}

            {resultado.ahorros_detectados?.length > 0 && (
              <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/40 space-y-1">
                <div className="font-black text-emerald-300 flex items-center gap-1.5">
                  <TrendingDown className="w-4 h-4" />
                  <span>Bajas de Precio / Ahorros Detectados:</span>
                </div>
                {resultado.ahorros_detectados.map((a, i) => (
                  <div key={i} className="font-mono text-[11px] text-emerald-200">
                    • {a.sku} ({a.proveedor}): ${Number(a.precio_anterior_neto).toFixed(2)} →{' '}
                    <strong>${Number(a.precio_nuevo_neto).toFixed(2)}</strong> ({a.variacion_pct}%)
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tabla de Vista Previa Editable */}
        {previewLineas.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-black text-slate-200 uppercase text-[11px]">
                Vista Previa antes de Guardar ({previewLineas.length} línea{previewLineas.length === 1 ? '' : 's'})
              </span>
              <span className="text-[11px] text-slate-400">
                Respeta fórmulas [Auto] en Precios_Proveedor y Metales_Precios_Ref
              </span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-800 max-h-64 overflow-y-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-slate-950 text-slate-400 uppercase sticky top-0 border-b border-slate-800">
                  <tr>
                    <th className="p-2">SKU</th>
                    <th className="p-2">Proveedor</th>
                    <th className="p-2">Cód. Prov.</th>
                    <th className="p-2">Descripción</th>
                    <th className="p-2 text-right">Precio $</th>
                    <th className="p-2 text-center">¿Incluye IVA?</th>
                    <th className="p-2 text-right">Neto Est. $</th>
                    <th className="p-2 text-right">Quitar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {previewLineas.map((ln, idx) => {
                    const neto = ln.incluye_iva
                      ? Number(ln.ultimo_precio || 0) / 1.13
                      : Number(ln.ultimo_precio || 0);
                    return (
                      <tr key={idx} className="hover:bg-slate-800/30">
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={ln.sku}
                            onChange={(e) => updatePreviewRow(idx, 'sku', e.target.value.toUpperCase())}
                            className="w-24 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 font-mono font-bold text-amber-400"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={ln.proveedor}
                            onChange={(e) => updatePreviewRow(idx, 'proveedor', e.target.value)}
                            className="w-28 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-sky-300"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={ln.codigo_proveedor || ''}
                            onChange={(e) => updatePreviewRow(idx, 'codigo_proveedor', e.target.value)}
                            className="w-24 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 font-mono text-slate-300"
                          />
                        </td>
                        <td className="p-1.5 text-slate-200 max-w-[180px] truncate" title={ln.descripcion}>
                          {ln.descripcion || '—'}
                        </td>
                        <td className="p-1.5 text-right">
                          <input
                            type="number"
                            step="0.0001"
                            value={ln.ultimo_precio}
                            onChange={(e) => updatePreviewRow(idx, 'ultimo_precio', Number(e.target.value))}
                            className="w-20 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 font-mono text-right text-slate-100"
                          />
                        </td>
                        <td className="p-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(ln.incluye_iva)}
                            onChange={(e) => updatePreviewRow(idx, 'incluye_iva', e.target.checked)}
                            className="accent-amber-500 cursor-pointer"
                          />
                        </td>
                        <td className="p-1.5 text-right font-mono font-bold text-emerald-400">
                          ${neto.toFixed(2)}
                        </td>
                        <td className="p-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => removePreviewRow(idx)}
                            className="p-1 text-rose-400 hover:bg-rose-500/15 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold cursor-pointer"
          >
            Cerrar
          </button>
          <button
            type="button"
            disabled={importing || previewLineas.length === 0}
            onClick={handleImportarLote}
            className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-xl shadow-lg shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {importing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>
              {importing
                ? 'Importando en Sheets...'
                : `Aprobar e Importar a Sheets (${previewLineas.length})`}
            </span>
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default ImportarPreciosModal;
