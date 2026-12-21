import React from 'react';
import { PackageCheck, FileText } from 'lucide-react';

export function BandejaPedidosNuevosView({ orders = [], onOpenReadme }) {
  return (
    <div className="space-y-3">
      {orders.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500">
          No hay órdenes validadas por Ventas pendientes en bandeja técnica.
        </div>
      ) : (
        orders.map((pt) => (
          <div
            key={pt.door_id}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono font-black text-xs text-amber-400">{pt.door_id}</span>
                <span className="text-xs font-bold text-slate-100">
                  {pt.cliente} · {pt.modelo}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 inline-flex items-center gap-1">
                  <PackageCheck className="w-3 h-3" />
                  Validada (Sin precios)
                </span>
              </div>
              <div className="text-[11px] text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
                <span>Pedido: <strong className="text-slate-200">{pt.order_id}</strong></span>
                <span>Medidas: <strong className="text-slate-200">{pt.alto} × {pt.ancho} {pt.unidad || 'cm'}</strong></span>
                <span>Entrega: <strong className="text-amber-300">{pt.fecha_entrega || 'Por confirmar'}</strong></span>
                <span>Cerradura: <strong className="text-slate-200">{pt.especificaciones?.cerradura || 'N/A'}</strong></span>
              </div>
            </div>
            {onOpenReadme && (
              <button
                type="button"
                onClick={() => onOpenReadme(pt.door_id)}
                className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Ver README</span>
              </button>
            )}
          </div>
        ))
      )}
    </div>
  );
}
