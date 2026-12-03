import React, { useState, useEffect } from 'react';
import { X, Layers, AlertCircle, Save } from 'lucide-react';
import { bomValidacionApi, api, filterCatalogoByLifecycle } from '../../services/api';
import SearchableSkuSelect from '../SearchableSkuSelect';

export function BomValidacionModal({ isOpen, onClose, initialData, onSaved }) {
  const [formData, setFormData] = useState({
    validacion_id: '',
    modelo_puerta: 'ESTANDAR',
    tipo_puerta: 'Principal',
    sku: '',
    material: '',
    cant_marco: 0,
    cant_hoja: 0,
    merma_pct: 0.05,
    validado_por_maestro: '',
    notas: '',
  });

  const [catalogo, setCatalogo] = useState([]);
  const [modelosAgenda, setModelosAgenda] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isOpen) return;

    // Cargar catálogo de materiales y modelos de puertas
    api.getCatalogo({ pageSize: 500 })
      .then((res) => setCatalogo(filterCatalogoByLifecycle(res.rows || [], { includeInactive: false })))
      .catch(() => {});

    api.getPuertas({ pageSize: 200 })
      .then((res) => {
        const unique = Array.from(new Set((res.rows || []).map((p) => String(p.modelo || '').trim().toUpperCase()))).filter(Boolean);
        setModelosAgenda(unique);
      })
      .catch(() => {});

    if (initialData) {
      setFormData({
        validacion_id: initialData.validacion_id || '',
        modelo_puerta: initialData.modelo_puerta || 'ESTANDAR',
        tipo_puerta: initialData.tipo_puerta || 'Principal',
        sku: initialData.sku || '',
        material: initialData.material || '',
        cant_marco: Number(initialData.cant_marco || 0),
        cant_hoja: Number(initialData.cant_hoja || 0),
        merma_pct: Number(initialData.merma_pct ?? 0.05),
        validado_por_maestro: initialData.validado_por_maestro || '',
        notas: initialData.notas || '',
      });
    } else {
      setFormData({
        validacion_id: '',
        modelo_puerta: 'ESTANDAR',
        tipo_puerta: 'Principal',
        sku: '',
        material: '',
        cant_marco: 0,
        cant_hoja: 0,
        merma_pct: 0.05,
        validado_por_maestro: '',
        notas: '',
      });
    }
    setError(null);
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const isEditing = Boolean(initialData && initialData.validacion_id);

  // Cálculos en vivo
  const totalBase = Number(formData.cant_marco || 0) + Number(formData.cant_hoja || 0);
  const totalConMerma = Number((totalBase * (1 + Number(formData.merma_pct || 0))).toFixed(3));

  const handleSkuChange = (skuVal) => {
    const found = catalogo.find((c) => String(c.sku).toUpperCase() === String(skuVal).toUpperCase());
    setFormData((prev) => ({
      ...prev,
      sku: skuVal,
      material: found ? found.descripcion : prev.material,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!formData.modelo_puerta) {
      setError('El modelo de puerta es obligatorio.');
      return;
    }
    if (!formData.sku) {
      setError('Debe seleccionar o ingresar un SKU.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEditing) {
        await bomValidacionApi.update(formData.validacion_id, {
          modelo_puerta: formData.modelo_puerta.toUpperCase(),
          tipo_puerta: formData.tipo_puerta,
          sku: formData.sku.toUpperCase(),
          material: formData.material,
          cant_marco: Number(formData.cant_marco || 0),
          cant_hoja: Number(formData.cant_hoja || 0),
          merma_pct: Number(formData.merma_pct || 0),
          validado_por_maestro: formData.validado_por_maestro,
          notas: formData.notas,
        });
      } else {
        await bomValidacionApi.create({
          ...formData,
          modelo_puerta: formData.modelo_puerta.toUpperCase(),
          sku: formData.sku.toUpperCase(),
          cant_marco: Number(formData.cant_marco || 0),
          cant_hoja: Number(formData.cant_hoja || 0),
          merma_pct: Number(formData.merma_pct || 0),
        });
      }
      onSaved && onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Error al guardar la línea BOM.');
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
            <Layers className="w-5 h-5 text-amber-500" />
            <h3 className="text-base font-bold text-slate-100">
              {isEditing ? `Editar Línea BOM (${formData.validacion_id})` : 'Nueva Línea de Validación BOM'}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Modelo Puerta */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Modelo de Puerta *
              </label>
              <input
                type="text"
                list="modelos-list"
                value={formData.modelo_puerta}
                onChange={(e) => setFormData({ ...formData, modelo_puerta: e.target.value.toUpperCase() })}
                placeholder="Ej. DALKOR, ESTANDAR"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 uppercase focus:border-amber-500 focus:outline-none"
                required
              />
              <datalist id="modelos-list">
                <option value="ESTANDAR" />
                <option value="DALKOR" />
                {modelosAgenda.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>

            {/* Tipo Puerta */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Tipo de Puerta *
              </label>
              <select
                value={formData.tipo_puerta}
                onChange={(e) => setFormData({ ...formData, tipo_puerta: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              >
                <option value="Principal">Principal</option>
                <option value="Secundaria">Secundaria</option>
                <option value="Baño">Baño</option>
                <option value="Portón">Portón</option>
              </select>
            </div>
          </div>

          {/* SKU Material */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">
              SKU Material / Barra * (Selector DataGrid o escritura manual)
            </label>
            <SearchableSkuSelect
              items={catalogo}
              value={formData.sku}
              onChange={(sku) => handleSkuChange(sku)}
              placeholder="Buscar material en Catálogo DataGrid (ej. MET-001, tubo, platina)..."
              title="Seleccionar Material para Receta BOM (DataGrid)"
            />
            <input
              type="text"
              value={formData.sku}
              onChange={(e) => handleSkuChange(e.target.value)}
              placeholder="O escribe código manual si es nuevo (ej. NUEVO-001)"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 uppercase font-mono focus:border-amber-500 focus:outline-none"
              required
            />
          </div>

          {/* Descripción Material */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Descripción del Material *
            </label>
            <input
              type="text"
              value={formData.material}
              onChange={(e) => setFormData({ ...formData, material: e.target.value })}
              placeholder="Ej. Tubo 4x2 Galv. 1.20 mm (Barra 6m)"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              required
            />
          </div>

          {/* Cantidades Marco, Hoja y Merma */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Cant. Marco
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={formData.cant_marco}
                onChange={(e) => setFormData({ ...formData, cant_marco: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Cant. Hoja
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={formData.cant_hoja}
                onChange={(e) => setFormData({ ...formData, cant_hoja: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Merma %
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="0.5"
                value={formData.merma_pct}
                onChange={(e) => setFormData({ ...formData, merma_pct: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Badge de Totales en Vivo */}
          <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-center justify-between text-xs">
            <span className="text-amber-300 font-medium">Total Calculado en Vivo:</span>
            <div className="flex items-center gap-3 font-mono">
              <span className="text-slate-300">Base: <strong className="text-white">{totalBase}</strong></span>
              <span className="text-amber-400 font-bold">Con Merma: <strong>{totalConMerma}</strong></span>
            </div>
          </div>

          {/* Maestro de Taller */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Validado por Maestro (Taller)
            </label>
            <input
              type="text"
              value={formData.validado_por_maestro}
              onChange={(e) => setFormData({ ...formData, validado_por_maestro: e.target.value })}
              placeholder="Ej. Maestro Carlos / Don Chepe"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
            />
          </div>

          {/* Notas */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Notas Técnicas
            </label>
            <textarea
              rows={2}
              value={formData.notas}
              onChange={(e) => setFormData({ ...formData, notas: e.target.value })}
              placeholder="Detalles sobre calibre, especificaciones o corte..."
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
              {isSubmitting ? 'Guardando...' : (isEditing ? 'Actualizar Línea' : 'Crear Línea BOM')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
