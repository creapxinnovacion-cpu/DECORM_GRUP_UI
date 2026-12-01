import React from 'react';
import {
  ShieldAlert,
  AlertOctagon,
  AlertTriangle,
  CheckCircle,
  Wrench,
  ArrowRight,
  X,
  Sparkles,
  Bot,
  Info,
} from 'lucide-react';

/**
 * Modal Flotante del Agente Guardián Operativo (SDD-014)
 * Muestra alertas explicativas e intercepta antes de persistir en Sheets.
 */
export function AgenteGuardianModal({
  isOpen,
  status = 'ADVERTENCIA', // 'ADVERTENCIA' | 'BLOQUEAR'
  titulo = 'Intervención de Seguridad Operativa',
  explicacion = '',
  ajusteSugerido = null,
  nuevaReglaPropuesta = null,
  onAceptarAjuste,
  onContinuarExcepcion,
  onCancelar,
}) {
  if (!isOpen) return null;

  const isBloqueo = status === 'BLOQUEAR';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div
        className={`w-full max-w-2xl bg-slate-900 border rounded-2xl shadow-2xl overflow-hidden transition-all transform animate-in fade-in zoom-in-95 duration-200 ${
          isBloqueo ? 'border-red-500/50 shadow-red-500/10' : 'border-amber-500/50 shadow-amber-500/10'
        }`}
      >
        {/* Encabezado Superior con Identidad IA */}
        <div
          className={`px-5 py-3.5 border-b flex items-center justify-between ${
            isBloqueo
              ? 'bg-red-500/10 border-red-500/30 text-red-300'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
          }`}
        >
          <div className="flex items-center gap-2">
            <div
              className={`p-1.5 rounded-lg ${
                isBloqueo ? 'bg-red-500/20 text-red-400' : 'bg-amber-500/20 text-amber-400'
              }`}
            >
              {isBloqueo ? <AlertOctagon className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider font-mono font-bold block text-slate-400">
                Agente Guardián IA · Groq Proxy
              </span>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
                {isBloqueo ? 'Operación Interrumpida' : 'Advertencia de Flujo Operativo'}
              </h3>
            </div>
          </div>

          <span
            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
              isBloqueo
                ? 'bg-red-950/80 text-red-300 border-red-500/40'
                : 'bg-amber-950/80 text-amber-300 border-amber-500/40'
            }`}
          >
            {isBloqueo ? 'BLOQUEO ESTRICTO' : 'ADVERTENCIA'}
          </span>
        </div>

        {/* Cuerpo del Modal */}
        <div className="p-5 space-y-4 text-xs">
          {/* Título y Causa Principal */}
          <div>
            <h4 className="font-bold text-slate-100 text-sm mb-1 leading-snug">
              {titulo}
            </h4>
            <p className="text-slate-300 leading-relaxed bg-slate-950/60 p-3 rounded-xl border border-slate-800 text-xs">
              {explicacion}
            </p>
          </div>

          {/* Ajuste Sugerido */}
          {ajusteSugerido && Object.keys(ajusteSugerido).length > 0 && (
            <div className="p-3 rounded-xl bg-sky-950/40 border border-sky-500/30 space-y-2">
              <div className="flex items-center gap-1.5 text-sky-400 font-bold text-[11px]">
                <Wrench className="w-4 h-4" />
                <span>Ajuste Operativo Sugerido:</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono bg-slate-950/80 p-2 rounded-lg border border-slate-800">
                {Object.entries(ajusteSugerido).map(([key, val]) => (
                  <div key={key}>
                    <span className="text-slate-400 block text-[9px] uppercase font-bold">{key}</span>
                    <span className="text-sky-300 font-semibold">{String(val)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Notificación de Regla Aprendida Nueva */}
          {nuevaReglaPropuesta && (
            <div className="p-2.5 rounded-xl bg-purple-950/40 border border-purple-500/30 flex items-start gap-2 text-[11px]">
              <Sparkles className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
              <div className="text-slate-300">
                <span className="font-bold text-purple-300 block">Propuesta de Aprendizaje:</span>
                Se generó una nueva regla en estado <strong className="text-amber-400">PROPUESTA</strong> para revisión de administración.
              </div>
            </div>
          )}
        </div>

        {/* Footer y Acciones de Decisión Humana */}
        <div className="px-5 py-4 bg-slate-950/60 border-t border-slate-800 flex flex-wrap items-center justify-end gap-2.5">
          {/* Botón Cancelar / Corregir */}
          <button
            type="button"
            onClick={onCancelar}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold transition cursor-pointer text-xs"
          >
            {isBloqueo ? 'Entendido, voy a corregir' : 'Corregir formulario'}
          </button>

          {/* Botón Aplicar Ajuste (si existe) */}
          {ajusteSugerido && onAceptarAjuste && (
            <button
              type="button"
              onClick={onAceptarAjuste}
              className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl font-bold shadow-lg shadow-sky-600/25 flex items-center gap-1.5 transition cursor-pointer text-xs"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Aplicar Ajuste Sugerido</span>
            </button>
          )}

          {/* Botón Continuar bajo Excepción (Solo si es ADVERTENCIA) */}
          {!isBloqueo && onContinuarExcepcion && (
            <button
              type="button"
              onClick={onContinuarExcepcion}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl font-bold shadow-lg shadow-amber-500/20 flex items-center gap-1.5 transition cursor-pointer text-xs"
            >
              <span>Continuar bajo excepción</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default AgenteGuardianModal;
