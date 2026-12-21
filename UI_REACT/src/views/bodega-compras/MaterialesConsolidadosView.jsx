import React from 'react';
import { ShieldCheck, AlertTriangle } from 'lucide-react';

export function MaterialesConsolidadosView({ items = [] }) {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black text-slate-100">
            Consolidado de Materiales vs. Stock Actual
          </h3>
          <p className="text-[11px] text-slate-400">
            Respeta <strong className="text-amber-300">RGL-015</strong>: Tubo 4×2 galvanizado (<code className="text-teal-300">MET-001</code>) y Tubo 4×2 negro/mocheta (<code className="text-amber-300">MET-003</code>) permanecen separados.
          </p>
        </div>
        <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
          <ShieldCheck className="w-3 h-3" />
          Solo consulta · 0 salidas automáticas
        </span>
      </div>

      {items.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500">
          Sin requerimientos consolidados aún en <code className="text-slate-300">Bodega_Requerimientos</code>.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 text-[11px] uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-3">SKU</th>
                <th className="py-2.5 px-3">Material</th>
                <th className="py-2.5 px-3 text-right">Requerido</th>
                <th className="py-2.5 px-3 text-right">Stock Actual</th>
                <th className="py-2.5 px-3 text-right">Faltante</th>
                <th className="py-2.5 px-3">Unidad</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {items.map((it) => (
                <tr key={`${it.sku}-${it.unidad}`} className="hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 font-mono font-black text-amber-400">{it.sku}</td>
                  <td className="py-2.5 px-3 text-slate-100 font-semibold">{it.material}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-100">{it.cantidad_total}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-sky-300">{it.stock_actual}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-black">
                    {Number(it.faltante) > 0 ? (
                      <span className="text-rose-400 inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        {it.faltante}
                      </span>
                    ) : (
                      <span className="text-emerald-400">0</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-slate-400">{it.unidad}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
