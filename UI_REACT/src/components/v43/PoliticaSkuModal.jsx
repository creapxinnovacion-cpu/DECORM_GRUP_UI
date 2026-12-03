import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, AlertCircle, Save, Sparkles } from 'lucide-react';
import { politicaApi, api, filterCatalogoByLifecycle } from '../../services/api';
import SearchableSkuSelect from '../SearchableSkuSelect';

export function PoliticaSkuModal({ isOpen, onClose, initialData, onSaved }) {
  const [formData, setFormData] = useState({
    sku: '',
    descripcion: '',
    precio_unit_sin_iva: 0,
    cubeta: 'A_POR_PUERTA',
    proveedor_ref: 'Didelco',
    clase_abc: 'A',
    clase_xyz: 'Y',
    dias_colchon: 0,
    multiplo_compra: 1,
    estado: 'ACTIVO',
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
        descripcion: initialData.descripcion || '',
        precio_unit_sin_iva: Number(initialData.precio_unit_sin_iva || 0),
        cubeta: initialData.cubeta || 'A_POR_PUERTA',
        proveedor_ref: initialData.proveedor_ref || 'Didelco',
        clase_abc: initialData.clase_abc || 'A',
        clase_xyz: initialData.clase_xyz || 'Y',
        dias_colchon: Number(initialData.dias_colchon ?? 0),
        multiplo_compra: Number(initialData.multiplo_compra || 1),
        estado: initialData.estado || 'ACTIVO',
      });
    } else {
      setFormData({
        sku: '',
        descripcion: '',
        precio_unit_sin_iva: 0,
        cubeta: 'A_POR_PUERTA',
        proveedor_ref: 'Didelco',
        clase_abc: 'A',
        clase_xyz: 'Y',
        dias_colchon: 0,
        multiplo_compra: 1,
        estado: 'ACTIVO',
      });
    }
    setError(null);
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const isEditing = Boolean(initialData && initialData.sku);

  // Auto-regla SDD-013: si precio >= 15 sugiere A_POR_PUERTA y colchón 0
  const handlePrecioChange = (val) => {
    const num = Number(val);
    const updates = { precio_unit_sin_iva: num };
    if (!isEditing) {
      if (num >= 15) {
        updates.cubeta = 'A_POR_PUERTA';
        updates.dias_colchon = 0;
        updates.clase_abc = 'A';
      } else {
        updates.cubeta = 'B_MIN_MAX';
        updates.dias_colchon = updates.dias_colchon || 3;
        updates.clase_abc = 'B';
      }
    }
    setFormData((prev) => ({ ...prev, ...updates }));
  };

  const handleSkuChange = (skuVal) => {
    const found = catalogo.find((c) => String(c.sku).toUpperCase() === String(skuVal).toUpperCase());
    setFormData((prev) => ({
      ...prev,
      sku: skuVal,
      descripcion: found ? found.descripcion : prev.descripcion,
      precio_unit_sin_iva: found ? Number(found.precio_ref_neto || found.pmp || 0) : prev.precio_unit_sin_iva,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.sku) {
      setError('El SKU es obligatorio.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      await politicaApi.upsert({
        ...formData,
        sku: formData.sku.toUpperCase(),
        precio_unit_sin_iva: Number(formData.precio_unit_sin_iva || 0),
        dias_colchon: Number(formData.dias_colchon || 0),
        multiplo_compra: Math.max(1, Number(formData.multiplo_compra || 1)),
      });
      onSaved && onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Error al guardar la política de compra.');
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
            <ShieldCheck className="w-5 h-5 text-indigo-400" />
            <h3 className="text-base font-bold text-slate-100">
              {isEditing ? `Editar Política SKU (${formData.sku})` : 'Nueva Política de Compra por Cubeta'}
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

          {/* SKU & Catálogo */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                SKU del Catálogo * (Selector DataGrid)
              </label>
              <SearchableSkuSelect
                items={catalogo}
                value={formData.sku}
                disabled={isEditing}
                onChange={(sku) => handleSkuChange(sku)}
                placeholder="Seleccionar SKU desde DataGrid..."
                title="Seleccionar SKU para Política Cubeta A/B (DataGrid)"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Código SKU (manual o seleccionado) *
                </label>
                <input
                  type="text"
                  disabled={isEditing}
                  value={formData.sku}
                  onChange={(e) => handleSkuChange(e.target.value)}
                  placeholder="Ej. MET-001 o NUEVO-003"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 uppercase font-mono focus:border-indigo-500 focus:outline-none disabled:opacity-50"
                  required
                />
              </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Precio Unit. Sin IVA ($)
              </label>
              <input
                type="number"
                step="0.0001"
                min="0"
                value={formData.precio_unit_sin_iva}
                onChange={(e) => handlePrecioChange(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-indigo-500 focus:outline-none"
              />
            </div>
            </div>
          </div>

          {/* Descripción */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Descripción del Artículo *
            </label>
            <input
              type="text"
              value={formData.descripcion}
              onChange={(e) => setFormData({ ...formData, descripcion: e.target.value })}
              placeholder="Ej. Tubo cuadrado 4x2 galvanizado ch18"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              required
            />
          </div>

          {/* Cubeta de Compra y Proveedor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Cubeta de Compra (Regla) *
              </label>
              <select
                value={formData.cubeta}
                onChange={(e) => setFormData({ ...formData, cubeta: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="A_POR_PUERTA">Cubeta A (Por Puerta confirmada · Colchón 0)</option>
                <option value="B_MIN_MAX">Cubeta B (Consumible Mín-Máx)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Proveedor de Referencia *
              </label>
              <select
                value={formData.proveedor_ref}
                onChange={(e) => setFormData({ ...formData, proveedor_ref: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="Didelco">Didelco</option>
                <option value="Lemus">Lemus</option>
                <option value="Didelco / Lemus">Didelco / Lemus (Ambos)</option>
                <option value="Freund">Freund</option>
                <option value="TodoKolor">TodoKolor</option>
              </select>
            </div>
          </div>

          {/* Clasificación ABC y XYZ */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Clase ABC</label>
              <select
                value={formData.clase_abc}
                onChange={(e) => setFormData({ ...formData, clase_abc: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="A">Clase A (80% valor)</option>
                <option value="B">Clase B (15% valor)</option>
                <option value="C">Clase C (5% valor)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Clase XYZ</label>
              <select
                value={formData.clase_xyz}
                onChange={(e) => setFormData({ ...formData, clase_xyz: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="X">X (Predecible)</option>
                <option value="Y">Y (Fluctuante)</option>
                <option value="Z">Z (Irregular)</option>
                <option value="?">? (Desconocido)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Días Colchón</label>
              <input
                type="number"
                min="0"
                max="15"
                value={formData.dias_colchon}
                onChange={(e) => setFormData({ ...formData, dias_colchon: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Múltiplo</label>
              <input
                type="number"
                min="1"
                value={formData.multiplo_compra}
                onChange={(e) => setFormData({ ...formData, multiplo_compra: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Estado de la Política */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">Estado</label>
            <select
              value={formData.estado}
              onChange={(e) => setFormData({ ...formData, estado: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
            >
              <option value="ACTIVO">ACTIVO (En uso por el motor)</option>
              <option value="PENDIENTE_SKU">PENDIENTE_SKU (Falta crear en catálogo)</option>
              <option value="INACTIVO">INACTIVO (Deshabilitado)</option>
            </select>
          </div>

          {/* Helper Info */}
          <div className="p-3 bg-indigo-500/10 border border-indigo-500/20 rounded-xl flex items-center gap-2 text-indigo-300 text-[11px]">
            <Sparkles className="w-4 h-4 shrink-0 text-indigo-400" />
            <span>
              {formData.cubeta === 'A_POR_PUERTA'
                ? 'Cubeta A: Compra contra agenda confirmada, colchón = 0 para no tener metales inmovilizados.'
                : 'Cubeta B: Compra por stock mínimo/máximo, colchón seguro para consumibles baratos.'}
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
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-indigo-500 hover:bg-indigo-400 text-white transition flex items-center gap-1.5 shadow-lg shadow-indigo-500/20 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {isSubmitting ? 'Guardando...' : (isEditing ? 'Actualizar Política' : 'Guardar Política')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
