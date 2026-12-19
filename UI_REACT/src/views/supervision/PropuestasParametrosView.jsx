import React, { useState } from 'react';
import { Sliders, Send, CheckCircle2, XCircle } from 'lucide-react';

export function PropuestasParametrosView({
  propuestas = [],
  parametros = [],
  isAdmin = false,
  busy = false,
  onPropose,
  onResolve,
}) {
  const [caracteristica, setCaracteristica] = useState('');
  const [reglaPropuesta, setReglaPropuesta] = useState('');
  const [motivo, setMotivo] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!caracteristica.trim() || !reglaPropuesta.trim()) return;
    await onPropose({
      caracteristica: caracteristica.trim(),
      regla_propuesta: reglaPropuesta.trim(),
      motivo: motivo.trim(),
    });
    setCaracteristica('');
    setReglaPropuesta('');
    setMotivo('');
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3"
      >
        <h3 className="text-sm font-black text-slate-100 flex items-center gap-2">
          <Sliders className="w-4 h-4 text-amber-400" />
          <span>Proponer ajuste de parámetros IA</span>
        </h3>
        <p className="text-[11px] text-slate-400">
          Las propuestas se guardan en <code className="text-amber-300">Supervisor_Propuestas_IA</code>. Solo <strong className="text-slate-200">admin</strong> puede aprobar y publicar cambios en <code className="text-teal-300">Supervisor_Parametros_IA</code>.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <input
            type="text"
            required
            value={caracteristica}
            onChange={(e) => setCaracteristica(e.target.value)}
            placeholder="Característica (ej. peso_chambrana_doble_o_l)"
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          />
          <input
            type="text"
            required
            value={reglaPropuesta}
            onChange={(e) => setReglaPropuesta(e.target.value)}
            placeholder="Valor / regla propuesta (ej. Subir a +4 pts)"
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          />
          <input
            type="text"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Motivo operativo en taller"
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Enviar Propuesta IA</span>
          </button>
        </div>
      </form>

      {/* Parámetros activos */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
        <h4 className="text-xs font-black uppercase text-teal-300">
          Parámetros Activos ({parametros.length})
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {parametros.map((p) => (
            <div key={p.param_id || p.clave} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mono font-bold text-slate-200 truncate">{p.clave}</div>
                <div className="text-[10px] text-slate-500 truncate">{p.descripcion}</div>
              </div>
              <span className="font-mono font-black text-amber-400 text-sm shrink-0">
                {p.valor}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Historial de propuestas */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
        <h4 className="text-xs font-black uppercase text-slate-400">
          Historial de Propuestas IA ({propuestas.length})
        </h4>
        {propuestas.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">Sin propuestas registradas.</div>
        ) : (
          <div className="space-y-2">
            {propuestas.map((pr) => (
              <div key={pr.propuesta_ia_id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-amber-400">{pr.propuesta_ia_id}</span>
                    <span className="font-bold text-slate-100">{pr.caracteristica}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-200">
                      {pr.estado}
                    </span>
                  </div>
                  <div className="text-slate-300 mt-0.5">{pr.regla_propuesta}</div>
                  {pr.motivo && <div className="text-[11px] text-slate-500">Motivo: {pr.motivo}</div>}
                </div>

                {isAdmin && String(pr.estado).toUpperCase() === 'PROPUESTA' && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onResolve({ propuesta_ia_id: pr.propuesta_ia_id, decision: 'APROBADA' })}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Aprobar</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onResolve({ propuesta_ia_id: pr.propuesta_ia_id, decision: 'RECHAZADA' })}
                      className="px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/35 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rechazar</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
