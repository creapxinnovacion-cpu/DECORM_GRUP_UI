import React from 'react';
import { Sparkles, Layers } from 'lucide-react';

export function getNivelBadge(nivel) {
  const n = Number(nivel || 0);
  if (n === 3) return { label: 'Nivel 3 · Compleja', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/35' };
  if (n === 2) return { label: 'Nivel 2 · Intermedia', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35' };
  if (n === 1) return { label: 'Nivel 1 · Sencilla', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' };
  return { label: 'Sin clasificar', cls: 'bg-slate-800 text-slate-400 border-slate-700' };
}

export function DificultadPuertasView({ items = [], busy, onClassify, onOpenReadme }) {
  return (
    <div className="space-y-3">
      {items.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500">
          No hay puertas validadas por Ventas para clasificar.
        </div>
      ) : (
        items.map((pt) => {
          const badge = getNivelBadge(pt.clasificacion?.nivel);
          return (
            <div
              key={pt.door_id}
              className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-black text-xs text-amber-400">{pt.door_id}</span>
                  <span className="text-xs font-bold text-slate-100">
                    {pt.cliente} · {pt.modelo}
                  </span>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${badge.cls}`}>
                    {badge.label}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onClassify(pt.door_id)}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Clasificar IA</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onOpenReadme(pt.door_id)}
                    className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>README</span>
                  </button>
                </div>
              </div>

              <div className="text-[11px] text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                <span>Pedido: <strong className="text-slate-200">{pt.order_id}</strong></span>
                <span>Entrega: <strong className="text-amber-300">{pt.fecha_entrega || 'Por confirmar'}</strong></span>
                <span>Medidas: <strong className="text-slate-200">{pt.alto} × {pt.ancho} {pt.unidad || 'cm'}</strong></span>
                <span>Chambrana: <strong className="text-slate-200">{pt.especificaciones?.chambrana || 'N/A'}</strong></span>
              </div>

              {pt.clasificacion?.justificacion && (
                <div className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] text-slate-300">
                  <strong className="text-amber-300">Razones IA ({pt.clasificacion.puntuacion} pts):</strong>{' '}
                  {pt.clasificacion.justificacion}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
