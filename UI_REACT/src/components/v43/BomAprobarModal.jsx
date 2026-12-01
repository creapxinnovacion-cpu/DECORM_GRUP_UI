import React, { useState, useEffect } from 'react';
import { CheckCircle2, AlertTriangle, X, RefreshCw } from 'lucide-react';
import { bomValidacionApi } from '../../services/api';

export function BomAprobarModal({ isOpen, onClose, rowData, onApproved }) {
  const [cantMarco, setCantMarco] = useState(0);
  const [cantHoja, setCantHoja] = useState(0);
  const [mermaPct, setMermaPct] = useState(0.05);
  const [maestro, setMaestro] = useState('');
  const [notas, setNotas] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (rowData) {
      setCantMarco(Number(rowData.cant_marco || 0));
      setCantHoja(Number(rowData.cant_hoja || 0));
      setMermaPct(Number(rowData.merma_pct ?? 0.05));
      setMaestro(rowData.validado_por_maestro || '');
      setNotas(rowData.notas || '');
    }
    setError(null);
  }, [rowData, isOpen]);

  if (!isOpen || !rowData) return null;

  const totalBase = cantMarco + cantHoja;
  const totalConMerma = Number((totalBase * (1 + mermaPct)).toFixed(3));
  const isSkuNuevo = String(rowData.sku || '').toUpperCase().startsWith('NUEVO-');

  const handleAprobar = async () => {
    if (totalBase <= 0) {
      setError('La suma de cant_marco + cant_hoja debe ser mayor a 0 para aprobar.');
      return;
    }
    if (!maestro.trim()) {
      setError('Debe indicar el nombre del maestro de taller que valida esta receta.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await bomValidacionApi.aprobar({
        validacion_id: rowData.validacion_id,
        cant_marco: cantMarco,
        cant_hoja: cantHoja,
        merma_pct: mermaPct,
        validado_por_maestro: maestro.trim(),
        notas: notas.trim(),
      });

      onApproved && onApproved(res);
      onClose();
    } catch (err) {
      setError(err.message || 'Error al aprobar la validación BOM.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-2xl flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-emerald-950/30">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <h3 className="text-base font-bold text-slate-100">
              Aprobar Receta Oficial ({rowData.validacion_id})
            </h3>
          </div>
          <button onClick={onClose} className="p-1 rounded text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {error && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-400">
              {error}
            </div>
          )}

          {/* Resumen del Artículo */}
          <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Modelo Puerta:</span>
              <strong className="text-amber-400 font-mono text-sm">{rowData.modelo_puerta}</strong>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Material / SKU:</span>
              <span className="text-slate-200 font-medium">
                {rowData.sku} - {rowData.material}
              </span>
            </div>
            {isSkuNuevo && (
              <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-center gap-2 text-amber-400 text-[11px]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Este SKU inicia con <strong>NUEVO-</strong>. Se aprobará la receta, pero deberá crearse formalmente en el Catálogo antes del corte semanal.
                </span>
              </div>
            )}
          </div>

          {/* Ajuste Final de Cantidades */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Cant. Marco</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={cantMarco}
                onChange={(e) => setCantMarco(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Cant. Hoja</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={cantHoja}
                onChange={(e) => setCantHoja(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Merma %</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="0.5"
                value={mermaPct}
                onChange={(e) => setMermaPct(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex items-center justify-between">
            <span className="text-emerald-400 font-medium">Consumo total con merma:</span>
            <strong className="text-emerald-300 font-mono text-sm">{totalConMerma} barras/unid</strong>
          </div>

          {/* Maestro de Taller */}
          <div>
            <label className="block text-slate-300 font-semibold mb-1">
              Nombre del Maestro de Taller (Responsable) *
            </label>
            <input
              type="text"
              value={maestro}
              onChange={(e) => setMaestro(e.target.value)}
              placeholder="Ej. Maestro Carlos González"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:border-emerald-500 focus:outline-none"
              required
            />
          </div>

          {/* Notas */}
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Notas de Aprobación</label>
            <input
              type="text"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Ej. Confirmado en taller, espesor 1.20mm galv."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="text-[11px] text-slate-400 bg-slate-950 p-2.5 rounded-lg border border-slate-800 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Al aprobar, la confianza pasará a <strong>ALTA</strong> y se sincronizará automáticamente la receta oficial en la hoja <strong>BOM_Puertas</strong> para alimentar el motor Forecast.
            </span>
          </div>

          {/* Footer Buttons */}
          <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleAprobar}
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {isSubmitting ? 'Aprobando y Sincronizando...' : 'Confirmar Aprobación'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
