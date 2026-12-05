import React, { useState, useEffect } from 'react';
import { Sliders, Save, RotateCcw, Ruler, RefreshCw } from 'lucide-react';
import { Modal } from './Modal';
import { PuertaMedidasReportCard } from './PuertaMedidasReportCard';
import { DEFAULT_AJUSTES_MEDIDAS } from '../utils/medidasPuerta';

/**
 * Espacio de Ajustes de Parámetros de Descuento Dimensional para Puertas
 * Permite configurar y persistir en Sheets (Config_Medidas_Puerta):
 * - Descuento de alto CON piso (por defecto 6.5 cm)
 * - Descuento de alto SIN piso (por defecto 7.0 cm)
 * - Descuento de ancho / grosor del tubo (por defecto 11.5 cm)
 * - Holguras opcionales adicionales y largo de barra comercial
 * Incluye simulador interactivo "Cómo entra la longitud → Cómo queda".
 */
export function AjustesMedidasPuertaModal({
  isOpen,
  onClose,
  ajustes,
  onSave,
  saving = false,
}) {
  const [draft, setDraft] = useState({ ...DEFAULT_AJUSTES_MEDIDAS, ...(ajustes || {}) });
  const [simMedidas, setSimMedidas] = useState('2.15 x 1.50 m');
  const [simTienePiso, setSimTienePiso] = useState(true);

  useEffect(() => {
    if (isOpen) {
      setDraft({ ...DEFAULT_AJUSTES_MEDIDAS, ...(ajustes || {}) });
    }
  }, [isOpen, ajustes]);

  const handleField = (key, value) => {
    setDraft((prev) => ({
      ...prev,
      [key]: value === '' ? '' : Number(value),
    }));
  };

  const handleReset = () => {
    setDraft({ ...DEFAULT_AJUSTES_MEDIDAS });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const clean = {
      descuento_alto_con_piso_cm: Number(draft.descuento_alto_con_piso_cm || 0),
      descuento_alto_sin_piso_cm: Number(draft.descuento_alto_sin_piso_cm || 0),
      descuento_ancho_tubo_cm: Number(draft.descuento_ancho_tubo_cm || 0),
      holgura_extra_alto_cm: Number(draft.holgura_extra_alto_cm || 0),
      holgura_extra_ancho_cm: Number(draft.holgura_extra_ancho_cm || 0),
      largo_barra_m: Number(draft.largo_barra_m || 6.0),
    };
    await onSave(clean);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Ajustes de Parámetros — Descuentos de Medidas de Puerta"
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5 text-xs">
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 leading-relaxed">
          <div className="font-black text-amber-300 flex items-center gap-1.5 mb-1">
            <Sliders className="w-4 h-4" />
            <span>Parámetros de Taller (sincronizados en Config_Medidas_Puerta y Maestro Herrero IA)</span>
          </div>
          <p className="text-[11px] text-slate-300">
            Cualquier ajuste que guardes aquí recalcula automáticamente el informe{' '}
            <strong>"Cómo entra el vano → Cómo queda la fabricación"</strong> al crear o editar puertas y al consultar al Maestro Herrero.
          </p>
        </div>

        {/* Parámetros principales */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30">
            <label className="block text-[11px] font-bold text-emerald-300 mb-1">
              Descuento Alto CON Piso (cm)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              required
              value={draft.descuento_alto_con_piso_cm}
              onChange={(e) => handleField('descuento_alto_con_piso_cm', e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm font-mono font-black text-emerald-300 focus:outline-none focus:border-emerald-400"
            />
            <span className="block text-[10px] text-slate-500 mt-1">
              Por defecto: 6.5 cm (cuando ya tiene piso)
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-950 border border-amber-500/30">
            <label className="block text-[11px] font-bold text-amber-300 mb-1">
              Descuento Alto SIN Piso (cm)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              required
              value={draft.descuento_alto_sin_piso_cm}
              onChange={(e) => handleField('descuento_alto_sin_piso_cm', e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm font-mono font-black text-amber-300 focus:outline-none focus:border-amber-400"
            />
            <span className="block text-[10px] text-slate-500 mt-1">
              Por defecto: 7.0 cm (cuando aún no tiene piso)
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-950 border border-sky-500/30">
            <label className="block text-[11px] font-bold text-sky-300 mb-1">
              Descuento Ancho / Grosor Tubo (cm)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              required
              value={draft.descuento_ancho_tubo_cm}
              onChange={(e) => handleField('descuento_ancho_tubo_cm', e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm font-mono font-black text-sky-300 focus:outline-none focus:border-sky-400"
            />
            <span className="block text-[10px] text-slate-500 mt-1">
              Por defecto: 11.5 cm (grosor estructural del tubo)
            </span>
          </div>
        </div>

        {/* Parámetros secundarios opcionales */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">
              Holgura extra en Alto (cm)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              value={draft.holgura_extra_alto_cm}
              onChange={(e) => handleField('holgura_extra_alto_cm', e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 font-mono text-slate-200 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">
              Holgura extra en Ancho (cm)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              value={draft.holgura_extra_ancho_cm}
              onChange={(e) => handleField('holgura_extra_ancho_cm', e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 font-mono text-slate-200 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">
              Largo barra comercial (m)
            </label>
            <input
              type="number"
              step="0.1"
              min="1"
              value={draft.largo_barra_m}
              onChange={(e) => handleField('largo_barra_m', e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 font-mono text-slate-200 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {/* Simulador en vivo de informe */}
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-teal-400 flex items-center gap-1.5">
              <Ruler className="w-3.5 h-3.5" />
              <span>Simulador en Vivo — Informe de Entrada vs Salida</span>
            </span>
            <div className="flex items-center gap-2">
              <label className="text-[11px] text-slate-400">Medida de prueba:</label>
              <input
                type="text"
                value={simMedidas}
                onChange={(e) => setSimMedidas(e.target.value)}
                placeholder="2.15 x 1.50 m"
                className="w-40 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-teal-500"
              />
            </div>
          </div>

          <PuertaMedidasReportCard
            medidas={simMedidas}
            tienePiso={simTienePiso}
            onChangeTienePiso={setSimTienePiso}
            ajustes={draft}
          />
        </div>

        {/* Footer */}
        <div className="pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800">
          <button
            type="button"
            onClick={handleReset}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar (6.5 / 7.0 / 11.5)</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl font-black shadow-lg shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{saving ? 'Guardando...' : 'Guardar Parámetros'}</span>
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export default AjustesMedidasPuertaModal;
