import React, { useState } from 'react';
import { Plus, CheckCircle2, XCircle, MessageSquareWarning, Send } from 'lucide-react';

const EMPTY_FORM = {
  proposal_id: '',
  sede: 'Sonsonate',
  order_id: '',
  cliente: '',
  sku: '',
  descripcion: '',
  cantidad: '1',
  unidad: 'barra',
  monto_individual: '',
  proveedor: 'Didelco',
  cotizacion_ref: '',
  justificacion: '',
  prioridad: 'MEDIA',
};

export function PropuestasCompraView({
  proposals = [],
  canResolve = false,
  busy = false,
  onPrepare,
  onResolve,
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [comentarioMap, setComentarioMap] = useState({});

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.descripcion.trim() || !(Number(form.cantidad) > 0)) return;
    await onPrepare({
      ...form,
      cantidad: Number(form.cantidad),
      monto_individual: Number(form.monto_individual || 0),
    });
    setForm(EMPTY_FORM);
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-slate-100 flex items-center gap-2">
            <Plus className="w-4 h-4 text-amber-400" />
            <span>
              {form.proposal_id
                ? `Reenviar / Editar Propuesta ${form.proposal_id}`
                : 'Nueva Propuesta Individual de Compra / Gasto (Sonsonate · Santa Ana)'}
            </span>
          </h3>
          {form.proposal_id && (
            <button
              type="button"
              onClick={() => setForm(EMPTY_FORM)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancelar edición
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <select
            value={form.sede}
            onChange={(e) => setForm({ ...form, sede: e.target.value })}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          >
            <option value="Sonsonate">Sede: Sonsonate</option>
            <option value="Santa Ana">Sede: Santa Ana</option>
            <option value="Taller Central">Sede: Taller Central</option>
            <option value="Bodega">Sede: Bodega</option>
          </select>
          <input
            type="text"
            value={form.sku}
            onChange={(e) => setForm({ ...form, sku: e.target.value })}
            placeholder="SKU (ej. MET-001)"
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-amber-300"
          />
          <input
            type="text"
            required
            value={form.descripcion}
            onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
            placeholder="Material o servicio *"
            className="sm:col-span-2 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          />
          <input
            type="number"
            inputMode="decimal"
            step="any"
            min="0.1"
            required
            value={form.cantidad}
            onChange={(e) => setForm({ ...form, cantidad: e.target.value })}
            placeholder="Cantidad *"
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-100"
          />
          <input
            type="text"
            value={form.unidad}
            onChange={(e) => setForm({ ...form, unidad: e.target.value })}
            placeholder="Unidad"
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          />
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            required
            value={form.monto_individual}
            onChange={(e) => setForm({ ...form, monto_individual: e.target.value })}
            placeholder="Monto individual $ *"
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-emerald-300"
          />
          <input
            type="text"
            value={form.proveedor}
            onChange={(e) => setForm({ ...form, proveedor: e.target.value })}
            placeholder="Proveedor (Didelco, Lemus, Freund)"
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          />
          <input
            type="text"
            value={form.justificacion}
            onChange={(e) => setForm({ ...form, justificacion: e.target.value })}
            placeholder="Justificación operativa / Pedido o cliente"
            className="sm:col-span-2 lg:col-span-3 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{form.proposal_id ? 'Reenviar Propuesta' : 'Presentar Propuesta'}</span>
          </button>
        </div>
      </form>

      {/* Lista de Propuestas Individuales */}
      <div className="space-y-2.5">
        {proposals.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500">
            No hay propuestas de compra/gasto registradas aún.
          </div>
        ) : (
          proposals.map((pr) => {
            const est = String(pr.estado || 'PRESENTADA').toUpperCase();
            const esRechazada = est === 'RECHAZADA';
            const estCls =
              est === 'AVALADA'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                : est === 'RECHAZADA'
                ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                : est === 'OBSERVACIONES'
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                : 'bg-sky-500/15 text-sky-300 border-sky-500/35';

            return (
              <div
                key={pr.proposal_id}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-black text-xs text-amber-400">{pr.proposal_id}</span>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${estCls}`}>
                      {est} (v{pr.version || 1})
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-sky-300">
                      {pr.sede || 'Sonsonate'}
                    </span>
                    {pr.sku && (
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-amber-300">
                        {pr.sku}
                      </span>
                    )}
                  </div>
                  <span className="font-mono font-black text-base text-emerald-400">
                    ${Number(pr.monto_individual || 0).toFixed(2)}
                  </span>
                </div>

                <div className="text-xs font-bold text-slate-100">
                  {pr.descripcion} — <span className="font-mono text-amber-300">{pr.cantidad} {pr.unidad}</span> · Proveedor: {pr.proveedor || '—'}
                </div>
                {pr.justificacion && (
                  <div className="text-[11px] text-slate-400">Justificación: {pr.justificacion}</div>
                )}

                {!esRechazada && (
                  <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      value={comentarioMap[pr.proposal_id] || ''}
                      onChange={(e) =>
                        setComentarioMap((prev) => ({ ...prev, [pr.proposal_id]: e.target.value }))
                      }
                      placeholder="Comentario de resolución (opcional)..."
                      className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      {est === 'OBSERVACIONES' && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm({
                              proposal_id: pr.proposal_id,
                              sede: pr.sede || 'Sonsonate',
                              order_id: pr.order_id || '',
                              cliente: pr.cliente || '',
                              sku: pr.sku || '',
                              descripcion: pr.descripcion || '',
                              cantidad: String(pr.cantidad || 1),
                              unidad: pr.unidad || 'unidad',
                              monto_individual: String(pr.monto_individual || 0),
                              proveedor: pr.proveedor || '',
                              cotizacion_ref: pr.cotizacion_ref || '',
                              justificacion: pr.justificacion || '',
                              prioridad: pr.prioridad || 'MEDIA',
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-sky-500/20 text-sky-300 border border-sky-500/35 text-xs font-bold cursor-pointer"
                        >
                          Corregir y Reenviar
                        </button>
                      )}

                      {canResolve && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onResolve({
                                proposal_id: pr.proposal_id,
                                resolucion: 'AVALADA',
                                comentario: comentarioMap[pr.proposal_id] || '',
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Avalar</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onResolve({
                                proposal_id: pr.proposal_id,
                                resolucion: 'OBSERVACIONES',
                                comentario: comentarioMap[pr.proposal_id] || '',
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/35 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquareWarning className="w-3.5 h-3.5" />
                            <span>Observaciones</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onResolve({
                                proposal_id: pr.proposal_id,
                                resolucion: 'RECHAZADA',
                                comentario: comentarioMap[pr.proposal_id] || '',
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/35 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Rechazar</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
