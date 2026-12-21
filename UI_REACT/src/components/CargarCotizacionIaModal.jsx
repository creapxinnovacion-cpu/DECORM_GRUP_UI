import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Upload,
  Camera,
  FileText,
  Image as ImageIcon,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Search,
  Check,
  X,
  Plus,
  Trash2,
} from 'lucide-react';
import { Modal } from './Modal';
import { useCatalogo, invalidateCatalogoCache } from '../hooks/useCatalogo';
import { preciosBatchApi } from '../services/api';
import { extractPdfTextFromFile } from '../utils/pdfTextExtractor';
import { TASA_IVA_DEFAULT } from '../config/constants';

const IVA_FACTOR = 1 + (Number(TASA_IVA_DEFAULT) || 0.13);

function calcNeto(precio, incluyeIva) {
  const num = Number(precio || 0);
  if (!(num > 0)) return 0;
  return incluyeIva ? num / IVA_FACTOR : num;
}

function SkuSearchSelect({ value, catalogo, onChange, isMissing }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const boxRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalogo.slice(0, 35);
    return catalogo
      .filter(
        (c) =>
          String(c.sku || '').toLowerCase().includes(q) ||
          String(c.descripcion || '').toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [catalogo, query]);

  const currentItem = useMemo(
    () => catalogo.find((c) => String(c.sku || '').toUpperCase() === String(value || '').toUpperCase()),
    [catalogo, value]
  );

  return (
    <div ref={boxRef} className="relative min-w-[165px]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`w-full px-2.5 py-1.5 rounded-lg border text-left text-xs flex items-center justify-between gap-1.5 cursor-pointer transition ${
          isMissing
            ? 'bg-amber-500/15 border-amber-400/70 text-amber-200 font-bold'
            : 'bg-slate-950 border-slate-700 text-slate-100 hover:border-amber-500/60'
        }`}
        title={currentItem ? `${currentItem.sku} — ${currentItem.descripcion}` : 'Seleccionar SKU interno'}
      >
        <span className="font-mono truncate">
          {isMissing ? 'SIN_MATCH · Elegir' : value}
        </span>
        <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1 z-50 w-72 max-w-[80vw] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-slate-800 bg-slate-950/80 flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar SKU o descripción..."
              className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-slate-500 hover:text-slate-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/70">
            {filtered.length === 0 ? (
              <div className="p-3 text-center text-[11px] text-slate-500">
                Sin coincidencias en catálogo activo
              </div>
            ) : (
              filtered.map((item) => {
                const selected = String(item.sku || '').toUpperCase() === String(value || '').toUpperCase();
                return (
                  <button
                    key={item.sku}
                    type="button"
                    onClick={() => {
                      onChange(item.sku, item);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-3 py-2 text-left text-xs hover:bg-slate-800/90 flex items-start justify-between gap-2 cursor-pointer ${
                      selected ? 'bg-amber-500/15 text-amber-200' : 'text-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-[11px] text-amber-400">{item.sku}</div>
                      <div className="text-[11px] text-slate-300 truncate">{item.descripcion}</div>
                    </div>
                    {selected && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function CargarCotizacionIaModal({ isOpen, onClose, presetProveedor, onSaved }) {
  const { catalogo, loading: loadingCatalogo } = useCatalogo();

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const [proveedor, setProveedor] = useState(presetProveedor?.nombre || 'Freund');
  const [fecha, setFecha] = useState(() => new Date().toISOString().split('T')[0]);
  const [refDoc, setRefDoc] = useState('');
  const [fileName, setFileName] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [stageText, setStageText] = useState('');
  const [ocrProgress, setOcrProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  const [textoExtraido, setTextoExtraido] = useState('');
  const [showTextoAccordion, setShowTextoAccordion] = useState(false);

  const [lineas, setLineas] = useState([]);
  const [observacionesIa, setObservacionesIa] = useState([]);
  const [saving, setSaving] = useState(false);
  const [resultadoGuardado, setResultadoGuardado] = useState(null);

  // Reiniciar estado al abrir con un proveedor preseleccionado
  useEffect(() => {
    if (!isOpen) return;
    setProveedor(presetProveedor?.nombre || 'Freund');
    setFecha(new Date().toISOString().split('T')[0]);
    setRefDoc('');
    setFileName('');
    setStageText('');
    setOcrProgress(0);
    setErrorMsg('');
    setTextoExtraido('');
    setShowTextoAccordion(false);
    setLineas([]);
    setObservacionesIa([]);
    setSaving(false);
    setResultadoGuardado(null);
  }, [isOpen, presetProveedor]);

  const mapLineasFromIa = (rawLineas, defaultIva) =>
    (rawLineas || []).map((l, idx) => {
      const skuClean = String(l.sku || 'SIN_MATCH').trim().toUpperCase() || 'SIN_MATCH';
      const isMatch = skuClean !== 'SIN_MATCH';
      const precioNum = Number(l.ultimo_precio || 0);
      const incIva = defaultIva !== null && defaultIva !== undefined ? Boolean(defaultIva) : Boolean(l.incluye_iva);
      return {
        _id: `ln-${Date.now()}-${idx}`,
        incluir: isMatch && precioNum > 0,
        sku: skuClean,
        codigo_proveedor: String(l.codigo_proveedor || '').trim(),
        descripcion: String(l.descripcion || '').trim(),
        ultimo_precio: precioNum,
        incluye_iva: incIva,
        confianza: String(l.confianza || 'MEDIA').toUpperCase(),
      };
    });

  const ejecutarExtraccionIa = async (texto, nombreRef) => {
    const clean = String(texto || '').trim();
    if (clean.length < 10) {
      setShowTextoAccordion(true);
      throw new Error('El archivo produjo muy poco texto. Revisa o pega el texto manualmente en el acordeón.');
    }
    setStageText('Analizando cotización y precios con IA…');
    setOcrProgress(0);

    const provActual = proveedor || presetProveedor?.nombre || '';
    const refFinal = nombreRef || refDoc || fileName || 'Cotización PDF/Foto';

    const res = await preciosBatchApi.extraerDesdeTexto(clean, {
      proveedor: provActual,
      ref: refFinal,
    });

    if (res?.proveedor_detectado && !presetProveedor?.nombre) {
      setProveedor(res.proveedor_detectado);
    }
    if (res?.fecha_detectada) setFecha(res.fecha_detectada);
    if (res?.ref_detectada) setRefDoc(res.ref_detectada);
    else if (nombreRef) setRefDoc(nombreRef);

    const mapped = mapLineasFromIa(res?.lineas || [], presetProveedor?.incluyeIvaDefault ?? null);
    setLineas(mapped);
    setObservacionesIa(Array.isArray(res?.observaciones) ? res.observaciones : []);

    if (mapped.length === 0) {
      setShowTextoAccordion(true);
      setErrorMsg('La IA no detectó líneas con precios en el texto extraído. Puedes revisar el texto abajo y reintentar.');
    }
  };

  const handleFileSelected = async (file) => {
    if (!file) return;
    setErrorMsg('');
    setResultadoGuardado(null);
    setFileName(file.name);
    if (!refDoc) setRefDoc(file.name);

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);

    if (!isPdf && !isImage) {
      setErrorMsg('Formato no soportado. Selecciona un archivo PDF o imagen (JPG, PNG, WEBP).');
      return;
    }

    try {
      let texto = '';
      if (isPdf) {
        setStageText('Leyendo PDF…');
        const extracted = await extractPdfTextFromFile(file);
        texto = extracted.text || '';
        setTextoExtraido(texto);
        if (!extracted.hasText) {
          setShowTextoAccordion(true);
          setErrorMsg(
            'El PDF parece ser escaneado (sin texto seleccionable). Tómale una foto o pega el texto en el acordeón para procesarlo.'
          );
          setStageText('');
          return;
        }
      } else {
        setStageText('Leyendo foto (OCR español)…');
        setOcrProgress(5);
        const TesseractModule = await import('tesseract.js');
        const Tesseract = TesseractModule.default || TesseractModule;
        const ocrRes = await Tesseract.recognize(file, 'spa', {
          logger: (m) => {
            if (m && typeof m.progress === 'number') {
              const pct = Math.max(5, Math.min(99, Math.round(m.progress * 100)));
              setOcrProgress(pct);
              if (m.status === 'recognizing text') {
                setStageText(`Leyendo foto… ${pct}%`);
              } else {
                setStageText(`Preparando OCR… ${pct}%`);
              }
            }
          },
        });
        texto = String(ocrRes?.data?.text || '').trim();
        setTextoExtraido(texto);
        setOcrProgress(100);
      }

      await ejecutarExtraccionIa(texto, file.name);
    } catch (err) {
      setErrorMsg(err?.message || 'Error al procesar el archivo de cotización.');
    } finally {
      setStageText('');
      setOcrProgress(0);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) handleFileSelected(f);
  };

  const updateLinea = (id, patch) => {
    setLineas((prev) =>
      prev.map((l) => {
        if (l._id !== id) return l;
        const next = { ...l, ...patch };
        // Si el usuario asignó un SKU válido a una fila que era SIN_MATCH, incluirla automáticamente
        if (patch.sku && patch.sku !== 'SIN_MATCH' && l.sku === 'SIN_MATCH' && Number(next.ultimo_precio) > 0) {
          next.incluir = true;
        }
        return next;
      })
    );
  };

  const removeLinea = (id) => {
    setLineas((prev) => prev.filter((l) => l._id !== id));
  };

  const addLineaVacia = () => {
    const defIva = presetProveedor?.incluyeIvaDefault ?? false;
    setLineas((prev) => [
      ...prev,
      {
        _id: `ln-manual-${Date.now()}`,
        incluir: false,
        sku: 'SIN_MATCH',
        codigo_proveedor: '',
        descripcion: '',
        ultimo_precio: 0,
        incluye_iva: Boolean(defIva),
        confianza: 'MEDIA',
      },
    ]);
  };

  const lineasSeleccionadas = useMemo(
    () => lineas.filter((l) => l.incluir && l.sku && l.sku !== 'SIN_MATCH' && Number(l.ultimo_precio) > 0),
    [lineas]
  );

  const sinMatchCount = useMemo(
    () => lineas.filter((l) => !l.sku || l.sku === 'SIN_MATCH').length,
    [lineas]
  );

  const handleAprobarYGuardar = async () => {
    if (lineasSeleccionadas.length === 0) {
      setErrorMsg('Marca al menos una fila con SKU interno válido (distinto de SIN_MATCH) y precio > 0.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const payload = lineasSeleccionadas.map((l) => ({
        sku: l.sku,
        proveedor: proveedor || presetProveedor?.nombre || 'Proveedor',
        codigo_proveedor: l.codigo_proveedor,
        descripcion: l.descripcion,
        ultimo_precio: Number(l.ultimo_precio),
        incluye_iva: Boolean(l.incluye_iva),
        fecha: fecha || new Date().toISOString().split('T')[0],
        ref: refDoc || fileName || 'Cotización IA',
      }));

      const res = await preciosBatchApi.importBatch(payload);
      setResultadoGuardado(res);
      invalidateCatalogoCache();
      if (onSaved) await onSaved(res);
    } catch (err) {
      setErrorMsg(err?.message || 'Error al guardar lote de precios.');
    } finally {
      setSaving(false);
    }
  };

  const isBusy = Boolean(stageText) || saving;

  const badgeConfianzaClass = (c) => {
    if (c === 'ALTA') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    if (c === 'BAJA') return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
    return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="max-w-6xl"
      title={
        <div className="flex items-center gap-2 flex-wrap">
          <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
          <span>Cargar Cotización (PDF / Foto) · Aprender Precios</span>
          {presetProveedor?.label && (
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35">
              {presetProveedor.label}
            </span>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {/* Cabecera editable del documento */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-3">
          <div>
            <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">Proveedor</label>
            <input
              type="text"
              value={proveedor}
              onChange={(e) => setProveedor(e.target.value)}
              disabled={isBusy}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">Fecha Cotización</label>
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              disabled={isBusy}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">Referencia / N° Cotización</label>
            <input
              type="text"
              value={refDoc}
              onChange={(e) => setRefDoc(e.target.value)}
              placeholder="Ej. COT-Didelco-2026.pdf"
              disabled={isBusy}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {/* Zona Drag & Drop + Selector PDF / Foto + Cámara móvil */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-2xl p-4 sm:p-5 transition text-center ${
            isDragging
              ? 'border-amber-400 bg-amber-500/10'
              : 'border-slate-700 bg-slate-950/50 hover:border-slate-600'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,image/png,image/jpeg,image/webp"
            disabled={isBusy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileSelected(f);
              e.target.value = '';
            }}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            disabled={isBusy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileSelected(f);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div className="flex flex-col items-center gap-2">
            <div className="flex items-center gap-2 text-amber-400">
              <FileText className="w-6 h-6" />
              <ImageIcon className="w-6 h-6 text-sky-400" />
            </div>
            <p className="text-xs sm:text-sm font-bold text-slate-200">
              {fileName ? `Archivo cargado: ${fileName}` : 'Arrastra aquí tu cotización en PDF o foto (JPG / PNG / WEBP)'}
            </p>
            <p className="text-[11px] text-slate-400">
              {presetProveedor?.incluyeIvaDefault === true
                ? 'IVA por defecto: Con IVA (Lemus) · Editable por fila'
                : presetProveedor?.incluyeIvaDefault === false
                ? 'IVA por defecto: Sin IVA · Editable por fila'
                : 'IVA: Auto-detectado por IA · Editable por fila'}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer min-h-[42px] disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                <span>Subir PDF o Foto</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => cameraInputRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-500/35 font-bold text-xs flex items-center gap-1.5 cursor-pointer min-h-[42px] disabled:opacity-50"
              >
                <Camera className="w-4 h-4" />
                <span>Tomar Foto</span>
              </button>
            </div>
          </div>

          {/* Barra de progreso OCR / PDF / IA */}
          {stageText && (
            <div className="mt-4 max-w-md mx-auto space-y-1.5">
              <div className="flex items-center justify-center gap-2 text-xs font-bold text-amber-300">
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>{stageText}</span>
              </div>
              {ocrProgress > 0 && (
                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-200"
                    style={{ width: `${ocrProgress}%` }}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Acordeón opcional: Ver / editar texto extraído */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowTextoAccordion((v) => !v)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-slate-300 hover:bg-slate-900/70 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              <span>Ver / editar texto extraído {textoExtraido ? `(${textoExtraido.length} caracteres)` : '(opcional)'}</span>
            </span>
            {showTextoAccordion ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {showTextoAccordion && (
            <div className="p-3 border-t border-slate-800 space-y-2">
              <textarea
                rows={5}
                value={textoExtraido}
                onChange={(e) => setTextoExtraido(e.target.value)}
                placeholder="Aquí aparece el texto leído del PDF o foto OCR. Puedes corregir números dudosos o pegar texto manualmente y pulsar Re-extraer con IA."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-amber-500"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isBusy || textoExtraido.trim().length < 10}
                  onClick={async () => {
                    setErrorMsg('');
                    setResultadoGuardado(null);
                    try {
                      await ejecutarExtraccionIa(textoExtraido, refDoc || fileName || 'Texto editado');
                    } catch (err) {
                      setErrorMsg(err?.message || 'Error al re-extraer con IA.');
                    } finally {
                      setStageText('');
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Re-extraer precios con IA</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Error */}
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-semibold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Resumen tras guardar en Precios_Proveedor + Metales_Precios_Ref */}
        {resultadoGuardado && (
          <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-emerald-300 font-black text-sm">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>¡Precios actualizados y aprendidos correctamente!</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-slate-950/70 border border-emerald-500/30 rounded-xl p-2.5">
                <div className="text-[10px] uppercase font-bold text-slate-400">Precios_Proveedor</div>
                <div className="text-xl font-black text-emerald-400">{resultadoGuardado.importados || 0}</div>
              </div>
              <div className="bg-slate-950/70 border border-sky-500/30 rounded-xl p-2.5">
                <div className="text-[10px] uppercase font-bold text-slate-400">Metales_Precios_Ref</div>
                <div className="text-xl font-black text-sky-400">{resultadoGuardado.metales_actualizados || 0}</div>
              </div>
              <div className="bg-slate-950/70 border border-rose-500/30 rounded-xl p-2.5">
                <div className="text-[10px] uppercase font-bold text-slate-400">Alertas Inflación (≥5%)</div>
                <div className="text-xl font-black text-rose-400">
                  {resultadoGuardado.alertas_inflacion?.length || 0}
                </div>
              </div>
              <div className="bg-slate-950/70 border border-emerald-500/30 rounded-xl p-2.5">
                <div className="text-[10px] uppercase font-bold text-slate-400">Ahorros (≤-3%)</div>
                <div className="text-xl font-black text-emerald-300">
                  {resultadoGuardado.ahorros_detectados?.length || 0}
                </div>
              </div>
            </div>

            {resultadoGuardado.alertas_inflacion?.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4" />
                  <span>Alertas de Inflación Detectadas</span>
                </div>
                <div className="space-y-1">
                  {resultadoGuardado.alertas_inflacion.map((a, i) => (
                    <div
                      key={`${a.sku}-${i}`}
                      className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="font-mono font-bold">
                        {a.sku} · {a.proveedor}
                      </span>
                      <span>
                        ${Number(a.precio_anterior_neto || 0).toFixed(2)} →{' '}
                        <strong>${Number(a.precio_nuevo_neto || 0).toFixed(2)}</strong>{' '}
                        <span className="font-black text-rose-300">(+{a.variacion_pct}%)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {resultadoGuardado.ahorros_detectados?.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <TrendingDown className="w-4 h-4" />
                  <span>Ahorros Detectados</span>
                </div>
                <div className="space-y-1">
                  {resultadoGuardado.ahorros_detectados.map((ah, i) => (
                    <div
                      key={`${ah.sku}-${i}`}
                      className="px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="font-mono font-bold">
                        {ah.sku} · {ah.proveedor}
                      </span>
                      <span>
                        ${Number(ah.precio_anterior_neto || 0).toFixed(2)} →{' '}
                        <strong>${Number(ah.precio_nuevo_neto || 0).toFixed(2)}</strong>{' '}
                        <span className="font-black text-emerald-300">({ah.variacion_pct}%)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {resultadoGuardado.omitidos?.length > 0 && (
              <div className="text-[11px] text-amber-300">
                ⚠ {resultadoGuardado.omitidos.length} línea(s) omitida(s):{' '}
                {resultadoGuardado.omitidos.map((o) => `${o.sku || 'S/SKU'} (${o.motivo})`).join(', ')}
              </div>
            )}
          </div>
        )}

        {/* Tabla / Tarjetas de Revisión Editable */}
        {lineas.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-black text-slate-200 uppercase tracking-wide">
                  Revisión de Precios ({lineas.length} ítem{lineas.length === 1 ? '' : 's'})
                </span>
                {sinMatchCount > 0 && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    ⚠ {sinMatchCount} SIN_MATCH (asignar SKU)
                  </span>
                )}
                {loadingCatalogo && (
                  <span className="text-[11px] text-slate-400">Cargando catálogo…</span>
                )}
              </div>
              <button
                type="button"
                onClick={addLineaVacia}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar fila</span>
              </button>
            </div>

            {observacionesIa.length > 0 && (
              <div className="px-3 py-2 rounded-xl bg-sky-500/10 border border-sky-500/30 text-[11px] text-sky-200">
                <strong>Notas IA:</strong> {observacionesIa.join(' · ')}
              </div>
            )}

            {/* Vista Escritorio (Tabla) */}
            <div className="hidden md:block overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950/90 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                    <th className="p-2.5 w-8 text-center">Inc.</th>
                    <th className="p-2.5">SKU Interno</th>
                    <th className="p-2.5 w-28">Cód. Prov.</th>
                    <th className="p-2.5">Descripción</th>
                    <th className="p-2.5 w-24 text-right">Precio $</th>
                    <th className="p-2.5 w-28 text-center">IVA</th>
                    <th className="p-2.5 w-24 text-right">Neto s/IVA</th>
                    <th className="p-2.5 w-20 text-center">Conf.</th>
                    <th className="p-2.5 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {lineas.map((ln) => {
                    const isMissing = !ln.sku || ln.sku === 'SIN_MATCH';
                    const neto = calcNeto(ln.ultimo_precio, ln.incluye_iva);
                    return (
                      <tr
                        key={ln._id}
                        className={
                          isMissing
                            ? 'bg-amber-500/10 hover:bg-amber-500/15'
                            : 'bg-slate-900/50 hover:bg-slate-800/40'
                        }
                      >
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            checked={ln.incluir}
                            disabled={isMissing}
                            onChange={(e) => updateLinea(ln._id, { incluir: e.target.checked })}
                            className="w-4 h-4 accent-amber-500 cursor-pointer disabled:opacity-40"
                          />
                        </td>
                        <td className="p-2">
                          <SkuSearchSelect
                            value={ln.sku}
                            catalogo={catalogo}
                            isMissing={isMissing}
                            onChange={(sku, item) =>
                              updateLinea(ln._id, {
                                sku,
                                descripcion: ln.descripcion || item?.descripcion || '',
                              })
                            }
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={ln.codigo_proveedor}
                            onChange={(e) => updateLinea(ln._id, { codigo_proveedor: e.target.value })}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-slate-200"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={ln.descripcion}
                            onChange={(e) => updateLinea(ln._id, { descripcion: e.target.value })}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={ln.ultimo_precio}
                            onChange={(e) => updateLinea(ln._id, { ultimo_precio: e.target.value })}
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-right text-amber-300 font-bold"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => updateLinea(ln._id, { incluye_iva: !ln.incluye_iva })}
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                              ln.incluye_iva
                                ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            {ln.incluye_iva ? 'Con IVA' : 'Sin IVA'}
                          </button>
                        </td>
                        <td className="p-2 text-right font-mono font-bold text-emerald-400">
                          ${neto.toFixed(2)}
                        </td>
                        <td className="p-2 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeConfianzaClass(
                              ln.confianza
                            )}`}
                          >
                            {ln.confianza}
                          </span>
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeLinea(ln._id)}
                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                            title="Quitar fila"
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

            {/* Vista Móvil (<768px): Tarjetas Apiladas */}
            <div className="md:hidden space-y-2.5">
              {lineas.map((ln) => {
                const isMissing = !ln.sku || ln.sku === 'SIN_MATCH';
                const neto = calcNeto(ln.ultimo_precio, ln.incluye_iva);
                return (
                  <div
                    key={ln._id}
                    className={`rounded-xl border p-3 space-y-2.5 ${
                      isMissing
                        ? 'bg-amber-500/10 border-amber-500/45'
                        : 'bg-slate-950/70 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs font-bold text-slate-200">
                        <input
                          type="checkbox"
                          checked={ln.incluir}
                          disabled={isMissing}
                          onChange={(e) => updateLinea(ln._id, { incluir: e.target.checked })}
                          className="w-4 h-4 accent-amber-500"
                        />
                        <span>Incluir</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeConfianzaClass(
                            ln.confianza
                          )}`}
                        >
                          {ln.confianza}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeLinea(ln._id)}
                          className="p-1 text-slate-500 hover:text-rose-400"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2">
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase font-bold block mb-0.5">SKU Interno</span>
                        <SkuSearchSelect
                          value={ln.sku}
                          catalogo={catalogo}
                          isMissing={isMissing}
                          onChange={(sku, item) =>
                            updateLinea(ln._id, {
                              sku,
                              descripcion: ln.descripcion || item?.descripcion || '',
                            })
                          }
                        />
                      </div>

                      <input
                        type="text"
                        value={ln.descripcion}
                        onChange={(e) => updateLinea(ln._id, { descripcion: e.target.value })}
                        placeholder="Descripción"
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
                      />

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase font-bold block mb-0.5">Cód. Prov.</span>
                          <input
                            type="text"
                            value={ln.codigo_proveedor}
                            onChange={(e) => updateLinea(ln._id, { codigo_proveedor: e.target.value })}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-200"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase font-bold block mb-0.5">Precio $</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            inputMode="decimal"
                            value={ln.ultimo_precio}
                            onChange={(e) => updateLinea(ln._id, { ultimo_precio: e.target.value })}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-amber-300 font-bold"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                        <button
                          type="button"
                          onClick={() => updateLinea(ln._id, { incluye_iva: !ln.incluye_iva })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            ln.incluye_iva
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                              : 'bg-slate-800 text-slate-300 border-slate-700'
                          }`}
                        >
                          {ln.incluye_iva ? 'Incluye IVA' : 'Sin IVA'}
                        </button>
                        <div className="text-xs">
                          <span className="text-slate-400 mr-1">Neto s/IVA:</span>
                          <span className="font-mono font-black text-emerald-400">${neto.toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer de acciones */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
          <div className="text-xs text-slate-400">
            {lineasSeleccionadas.length > 0 ? (
              <span>
                <strong className="text-emerald-400">{lineasSeleccionadas.length}</strong> precio(s) listos para actualizar en{' '}
                <span className="font-mono text-slate-300">Precios_Proveedor</span>
              </span>
            ) : (
              <span>Sube un PDF o foto para extraer precios con IA.</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer min-h-[42px]"
            >
              Cerrar
            </button>
            <button
              type="button"
              disabled={isBusy || lineasSeleccionadas.length === 0}
              onClick={handleAprobarYGuardar}
              className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-2 cursor-pointer min-h-[42px] shadow-lg shadow-emerald-500/20 disabled:opacity-40"
            >
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>Aprobar y Actualizar Precios ({lineasSeleccionadas.length})</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
