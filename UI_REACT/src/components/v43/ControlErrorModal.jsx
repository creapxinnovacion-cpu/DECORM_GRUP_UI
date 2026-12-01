import React, { useState, useEffect } from 'react';
import { X, AlertTriangle, Save, Calculator } from 'lucide-react';
import { controlErrorApi, api } from '../../services/api';
import SearchableSkuSelect from '../SearchableSkuSelect';

export function ControlErrorModal({ isOpen, onClose, initialData, onSaved }) {
  const [formData, setFormData] = useState({
    semana: '',
    sku: '',
    descripcion: '',
    stock_inicial: 0,
    compra_sugerida: 0,
    comprado_real: 0,
    consumido_salidas: 0,
    stock_min_objetivo: 0,
    costo_unit_sin_iva: 0,
    ajuste_regla: '',
  });

  const [catalogo, setCatalogo] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Helper para semana ISO actual (ej. 2026-W48)
  const getSemanaActual = () => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
  };

  useEffect(() => {
    if (!isOpen) return;

    api.getCatalogo({ pageSize: 500 })
      .then((res) => setCatalogo(res.rows || []))
      .catch(() => {});

    if (initialData) {
      setFormData({
        _rowNumber: initialData._rowNumber,
        semana: initialData.semana || getSemanaActual(),
        sku: initialData.sku || '',
        descripcion: initialData.descripcion || '',
        stock_inicial: Number(initialData.stock_inicial || 0),
        compra_sugerida: Number(initialData.compra_sugerida || 0),
        comprado_real: Number(initialData.comprado_real || 0),
        consumido_salidas: Number(initialData.consumido_salidas || 0),
        stock_min_objetivo: Number(initialData.stock_min_objetivo || 0),
        costo_unit_sin_iva: Number(initialData.costo_unit_sin_iva || 0),
        ajuste_regla: initialData.ajuste_regla || '',
      });
    } else {
      setFormData({
        semana: getSemanaActual(),
        sku: '',
        descripcion: '',
        stock_inicial: 0,
        compra_sugerida: 0,
        comprado_real: 0,
        consumido_salidas: 0,
        stock_min_objetivo: 0,
        costo_unit_sin_iva: 0,
        ajuste_regla: '',
      });
    }
    setError(null);
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const isEditing = Boolean(initialData && initialData._rowNumber);

  // Cálculos reactivos en vivo (SDD-013 §4.C.3)
  const stockIni = Number(formData.stock_inicial || 0);
  const consumido = Number(formData.consumido_salidas || 0);
  const stockMin = Number(formData.stock_min_objetivo || 0);
  const comprado = Number(formData.comprado_real || 0);
  const costoUnit = Number(formData.costo_unit_sin_iva || 0);

  const compraIdeal = Math.max(0, consumido + stockMin - stockIni);
  const errorUnid = comprado - compraIdeal;
  const errorPct = compraIdeal > 0 ? (errorUnid / compraIdeal) * 100 : 0;
  const costoExceso = Math.max(0, errorUnid) * costoUnit;

  let estadoCalculado = 'OK';
  if (errorUnid < 0) {
    estadoCalculado = 'FALTANTE';
  } else if (compraIdeal > 0 && errorUnid / compraIdeal > 0.3) {
    estadoCalculado = 'EXCESO';
  }

  const handleSkuChange = (skuVal) => {
    const found = catalogo.find((c) => String(c.sku).toUpperCase() === String(skuVal).toUpperCase());
    setFormData((prev) => ({
      ...prev,
      sku: skuVal,
      descripcion: found ? found.descripcion : prev.descripcion,
      costo_unit_sin_iva: found ? Number(found.precio_ref_neto || found.pmp || 0) : prev.costo_unit_sin_iva,
      stock_inicial: found ? Number(found.stock_actual || 0) : prev.stock_inicial,
      compra_sugerida: found ? Number(found.compra_sugerida || 0) : prev.compra_sugerida,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.semana || !formData.sku) {
      setError('Semana y SKU son campos obligatorios.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const payload = {
        ...formData,
        sku: formData.sku.toUpperCase(),
        stock_inicial: Number(formData.stock_inicial || 0),
        compra_sugerida: Number(formData.compra_sugerida || 0),
        comprado_real: Number(formData.comprado_real || 0),
        consumido_salidas: Number(formData.consumido_salidas || 0),
        stock_min_objetivo: Number(formData.stock_min_objetivo || 0),
        costo_unit_sin_iva: Number(formData.costo_unit_sin_iva || 0),
      };

      if (isEditing) {
        await controlErrorApi.update(formData._rowNumber, payload);
      } else {
        await controlErrorApi.create(payload);
      }
      onSaved && onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Error al registrar el control de compras.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-4xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/50">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-amber-500" />
            <h3 className="text-base font-bold text-slate-100">
              {isEditing ? `Editar Cierre Semanal (Fila ${formData._rowNumber})` : 'Registrar Cierre Semanal de Compras'}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 rounded text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4 flex-1">
          {error && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Semana & SKU */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Semana ISO *
                </label>
                <input
                  type="text"
                  value={formData.semana}
                  onChange={(e) => setFormData({ ...formData, semana: e.target.value })}
                  placeholder="Ej. 2026-W48"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Código SKU *
                </label>
                <input
                  type="text"
                  value={formData.sku}
                  onChange={(e) => handleSkuChange(e.target.value)}
                  placeholder="Ej. MET-001 o ABR-001"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 uppercase font-mono focus:border-amber-500 focus:outline-none"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Buscar Artículo en Catálogo (DataGrid)
              </label>
              <SearchableSkuSelect
                items={catalogo}
                value={formData.sku}
                onChange={(sku) => handleSkuChange(sku)}
                placeholder="Abrir DataGrid para seleccionar artículo..."
                title="Seleccionar SKU para Control Semanal (DataGrid)"
              />
            </div>
          </div>

          {/* Descripción */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Descripción del Artículo
            </label>
            <input
              type="text"
              value={formData.descripcion}
              onChange={(e) => setFormData({ ...formData, descripcion: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
            />
          </div>

          {/* Stocks y Cantidades */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Stock Inicial</label>
              <input
                type="number"
                min="0"
                value={formData.stock_inicial}
                onChange={(e) => setFormData({ ...formData, stock_inicial: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Sugerido (Regla)</label>
              <input
                type="number"
                min="0"
                value={formData.compra_sugerida}
                onChange={(e) => setFormData({ ...formData, compra_sugerida: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Comprado Real *</label>
              <input
                type="number"
                min="0"
                value={formData.comprado_real}
                onChange={(e) => setFormData({ ...formData, comprado_real: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-amber-400 font-mono font-bold focus:border-amber-500 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Consumido Salidas *</label>
              <input
                type="number"
                min="0"
                value={formData.consumido_salidas}
                onChange={(e) => setFormData({ ...formData, consumido_salidas: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Stock Mínimo Objetivo</label>
              <input
                type="number"
                min="0"
                value={formData.stock_min_objetivo}
                onChange={(e) => setFormData({ ...formData, stock_min_objetivo: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Costo Unit. Sin IVA ($)</label>
              <input
                type="number"
                step="0.0001"
                min="0"
                value={formData.costo_unit_sin_iva}
                onChange={(e) => setFormData({ ...formData, costo_unit_sin_iva: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Panel de Vista Previa en Vivo (SDD-013 §4.C.3) */}
          <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl space-y-2 text-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              Auditoría Matemática en Vivo
            </span>
            <div className="grid grid-cols-3 gap-2 text-center font-mono">
              <div className="bg-slate-900 p-2 rounded-lg border border-slate-800">
                <span className="text-slate-400 text-[10px] block">Compra Ideal</span>
                <strong className="text-sky-400 text-sm">{compraIdeal}</strong>
              </div>
              <div className="bg-slate-900 p-2 rounded-lg border border-slate-800">
                <span className="text-slate-400 text-[10px] block">Error (Real - Ideal)</span>
                <strong className={`text-sm ${errorUnid > 0 ? 'text-amber-400' : errorUnid < 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {errorUnid > 0 ? `+${errorUnid}` : errorUnid} ({errorPct.toFixed(1)}%)
                </strong>
              </div>
              <div className="bg-slate-900 p-2 rounded-lg border border-slate-800">
                <span className="text-slate-400 text-[10px] block">Costo Exceso</span>
                <strong className="text-amber-400 text-sm">${costoExceso.toFixed(2)}</strong>
              </div>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-slate-400">Diagnóstico automático:</span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                  estadoCalculado === 'OK'
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : estadoCalculado === 'FALTANTE'
                    ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                    : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                }`}
              >
                {estadoCalculado === 'OK' ? '✔ COMPRA OK' : estadoCalculado === 'FALTANTE' ? '🔴 FALTANTE (PARO)' : '⚠ SOBRECOMPRA (>30%)'}
              </span>
            </div>
          </div>

          {/* Ajuste de Regla / Motivo */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Ajuste de Regla / Motivo de Desvío
            </label>
            <input
              type="text"
              value={formData.ajuste_regla}
              onChange={(e) => setFormData({ ...formData, ajuste_regla: e.target.value })}
              placeholder="Ej. Se compraron 5 extra por merma en corte de portón..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
            />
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
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition flex items-center gap-1.5 shadow-lg shadow-amber-500/20 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {isSubmitting ? 'Guardando...' : (isEditing ? 'Actualizar Cierre' : 'Registrar Cierre')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
