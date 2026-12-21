import React from 'react';
import { CheckCircle2, ShieldCheck, AlertTriangle, FileText } from 'lucide-react';

export function ValidarPedidoView({ order, extraction, busy, onValidate, onExportCommercial }) {
  if (!order) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
        Selecciona una orden en la bandeja para validar y liberar a Supervisión y Bodega.
      </div>
    );
  }

  const puertas = extraction?.puertas || [];
  const yaValidada = String(order.estado || '').toUpperCase() === 'VALIDADA';

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-slate-100 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <span>Validación y Liberación — {order.order_id}</span>
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Al validar la orden se habilitan las especificaciones técnicas (sin precios) en{' '}
            <strong className="text-sky-300">Supervisión IA (Enmanuel)</strong> y{' '}
            <strong className="text-amber-300">Bodega/Compras (Cristian)</strong>.
          </p>
        </div>
        <span
          className={`px-3 py-1 rounded-full text-xs font-black border ${
            yaValidada
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
              : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
          }`}
        >
          {order.estado || 'CARGADA'}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-[10px] uppercase text-slate-500 font-bold">Cliente</div>
          <div className="font-bold text-slate-100 mt-0.5 truncate">{order.cliente}</div>
        </div>
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-[10px] uppercase text-slate-500 font-bold">Puertas</div>
          <div className="font-mono font-black text-amber-400 mt-0.5">{puertas.length}</div>
        </div>
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-[10px] uppercase text-slate-500 font-bold">Entrega</div>
          <div className="font-semibold text-slate-200 mt-0.5">{order.fecha_entrega || 'Por confirmar'}</div>
        </div>
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
          <div className="text-[10px] uppercase text-slate-500 font-bold">Ubicación</div>
          <div className="font-semibold text-slate-200 mt-0.5 truncate">{order.ubicacion || '—'}</div>
        </div>
      </div>

      {order.notas_generales && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
          <span>{order.notas_generales}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
        <button
          type="button"
          disabled={busy}
          onClick={onExportCommercial}
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <FileText className="w-4 h-4 text-emerald-400" />
          <span>Resumen Comercial (con precios)</span>
        </button>

        {!yaValidada && (
          <button
            type="button"
            disabled={busy || puertas.length === 0}
            onClick={() => onValidate(order.order_id)}
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-40"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Validar y Liberar Orden</span>
          </button>
        )}
      </div>
    </div>
  );
}
