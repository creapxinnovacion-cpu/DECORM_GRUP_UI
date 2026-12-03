import React, { useState, useEffect } from 'react';
import { X, TrendingDown, Save, AlertCircle, Percent } from 'lucide-react';
import { metalesPreciosApi, api, filterCatalogoByLifecycle } from '../../services/api';
import SearchableSkuSelect from '../SearchableSkuSelect';

export function MetalPrecioModal({ isOpen, onClose, initialData, onSaved }) {
  const [formData, setFormData] = useState({
    sku: '',
    material: '',
    didelco_sin_iva: '',
    lemus_sin_iva: '',
    cod_didelco: '',
    cod_lemus: '',
    ult_fecha: new Date().toISOString().slice(0, 10),
    nota: '',
  });

  const [catalogo, setCatalogo] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isOpen) return;

    api.getCatalogo({ pageSize: 500 })
      .then((res) => setCatalogo(filterCatalogoByLifecycle(res.rows || [], { includeInactive: false })))
      .catch(() => {});

    if (initialData) {
      setFormData({
        sku: initialData.sku || '',
        material: initialData.material || '',
        didelco_sin_iva: initialData.didelco_sin_iva !== undefined && initialData.didelco_sin_iva !== '' ? initialData.didelco_sin_iva : '',
        lemus_sin_iva: initialData.lemus_sin_iva !== undefined && initialData.lemus_sin_iva !== '' ? initialData.lemus_sin_iva : '',
        cod_didelco: initialData.cod_didelco || '',
        cod_lemus: initialData.cod_lemus || '',
        ult_fecha: initialData.ult_fecha || new Date().toISOString().slice(0, 10),
        nota: initialData.nota || '',
      });
    } else {
      setFormData({
        sku: '',
        material: '',
        didelco_sin_iva: '',
        lemus_sin_iva: '',
        cod_didelco: '',
        cod_lemus: '',
        ult_fecha: new Date().toISOString().slice(0, 10),
        nota: '',
      });
    }
    setError(null);
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const isEditing = Boolean(initialData && initialData.sku);

  // Botón helper [÷ 1.13] para Lemus (SDD-013 §4.D.3)
  const handleDividirIvaLemus = () => {
    const raw = Number(formData.lemus_sin_iva);
    if (raw > 0) {
      const sinIva = Number((raw / 1.13).toFixed(4));
      setFormData((prev) => ({ ...prev, lemus_sin_iva: sinIva }));
    }
  };

  const handleSkuChange = (skuVal) => {
    const found = catalogo.find((c) => String(c.sku).toUpperCase() === String(skuVal).toUpperCase());
    setFormData((prev) => ({
      ...prev,
      sku: skuVal,
      material: found ? found.descripcion : prev.material,
    }));
  };

  // Comparativa en vivo
  const dPrice = formData.didelco_sin_iva !== '' ? Number(formData.didelco_sin_iva) : null;
  const lPrice = formData.lemus_sin_iva !== '' ? Number(formData.lemus_sin_iva) : null;
  let mejorProv = null;
  let ahorro = 0;

  if (dPrice !== null && lPrice !== null && dPrice > 0 && lPrice > 0) {
    if (dPrice < lPrice) {
      mejorProv = 'Didelco';
      ahorro = lPrice - dPrice;
    } else if (lPrice < dPrice) {
      mejorProv = 'Lemus';
      ahorro = dPrice - lPrice;
    } else {
      mejorProv = 'Empate';
    }
  } else if (dPrice !== null && dPrice > 0) {
    mejorProv = 'Didelco';
  } else if (lPrice !== null && lPrice > 0) {
    mejorProv = 'Lemus';
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.sku) {
      setError('El SKU es obligatorio.');
      return;
    }
    if (!formData.material) {
      setError('El nombre o especificación del material es obligatorio.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      await metalesPreciosApi.upsert({
        ...formData,
        sku: formData.sku.toUpperCase(),
        didelco_sin_iva: formData.didelco_sin_iva !== '' ? Number(formData.didelco_sin_iva) : '',
        lemus_sin_iva: formData.lemus_sin_iva !== '' ? Number(formData.lemus_sin_iva) : '',
      });
      onSaved && onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Error al guardar los precios de metales.');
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
            <TrendingDown className="w-5 h-5 text-emerald-400" />
            <h3 className="text-base font-bold text-slate-100">
              {isEditing ? `Editar Precios Metales (${formData.sku})` : 'Registrar Precios de Metal / Perfil'}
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
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* SKU & Material */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                SKU Metal * (Selector DataGrid)
              </label>
              <SearchableSkuSelect
                items={catalogo}
                value={formData.sku}
                onChange={(sku) => handleSkuChange(sku)}
                placeholder="Buscar perfil o metal en DataGrid (ej. tubo, platina, MET-001)..."
                title="Seleccionar Metal / Perfil (DataGrid)"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Código SKU *
                </label>
                <input
                  type="text"
                  value={formData.sku}
                  onChange={(e) => handleSkuChange(e.target.value)}
                  placeholder="Ej. MET-001 o NUEVO-001"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 uppercase font-mono focus:border-emerald-500 focus:outline-none"
                  required
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Especificación del Material / Barra *
                </label>
                <input
                  type="text"
                  value={formData.material}
                  onChange={(e) => setFormData({ ...formData, material: e.target.value })}
                  placeholder="Ej. Tubo 4x2 Galv. 1.20 mm 6m"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                  required
                />
              </div>
            </div>
          </div>

          {/* Precios Didelco y Lemus */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Didelco */}
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-2">
              <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-sky-400">Didelco Sin IVA ($)</label>
                <span className="text-[10px] text-slate-500">Cotiza Neto</span>
              </div>
              <input
                type="number"
                step="0.0001"
                min="0"
                value={formData.didelco_sin_iva}
                onChange={(e) => setFormData({ ...formData, didelco_sin_iva: e.target.value })}
                placeholder="0.0000"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 font-mono focus:border-sky-500 focus:outline-none"
              />
              <input
                type="text"
                value={formData.cod_didelco}
                onChange={(e) => setFormData({ ...formData, cod_didelco: e.target.value })}
                placeholder="Cód. Didelco"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-[11px] text-slate-300 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {/* Lemus con botón helper [÷ 1.13] */}
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-2">
              <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-amber-400">Lemus Sin IVA ($)</label>
                <button
                  type="button"
                  onClick={handleDividirIvaLemus}
                  title="Quitar IVA (+13%) a la cotización de Lemus"
                  className="text-[10px] bg-amber-500/20 text-amber-300 hover:bg-amber-500 hover:text-slate-950 px-2 py-0.5 rounded font-bold transition flex items-center gap-1 cursor-pointer"
                >
                  <Percent className="w-3 h-3" />
                  ÷ 1.13
                </button>
              </div>
              <input
                type="number"
                step="0.0001"
                min="0"
                value={formData.lemus_sin_iva}
                onChange={(e) => setFormData({ ...formData, lemus_sin_iva: e.target.value })}
                placeholder="0.0000"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
              />
              <input
                type="text"
                value={formData.cod_lemus}
                onChange={(e) => setFormData({ ...formData, cod_lemus: e.target.value })}
                placeholder="Cód. Lemus"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-[11px] text-slate-300 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Comparativo en Vivo */}
          {mejorProv && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex items-center justify-between text-xs">
              <span className="text-slate-300">
                Mejor Opción: <strong className="text-emerald-400 font-bold">{mejorProv}</strong>
              </span>
              {ahorro > 0 && (
                <span className="text-emerald-300 font-mono">
                  Ahorro: <strong>${ahorro.toFixed(2)}/u</strong>
                </span>
              )}
            </div>
          )}

          {/* Fecha Cotización y Notas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Fecha Cotización</label>
              <input
                type="date"
                value={formData.ult_fecha}
                onChange={(e) => setFormData({ ...formData, ult_fecha: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Nota / Calibre</label>
              <input
                type="text"
                value={formData.nota}
                onChange={(e) => setFormData({ ...formData, nota: e.target.value })}
                placeholder="Ej. Ch18 / 1.55 mm legal"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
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
              className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {isSubmitting ? 'Guardando...' : (isEditing ? 'Actualizar Precios' : 'Guardar Precios')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
