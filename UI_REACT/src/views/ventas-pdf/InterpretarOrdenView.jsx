import React, { useState } from 'react';
import { Sparkles, Edit2, Save, DollarSign, Lock, CheckCircle2, AlertTriangle } from 'lucide-react';

const CAMPOS_EDITABLES = [
  { key: 'modelo', label: 'Modelo' },
  { key: 'alto', label: 'Alto' },
  { key: 'ancho', label: 'Ancho' },
  { key: 'piso', label: 'Piso (SI/NO/PENDIENTE)' },
  { key: 'chambrana', label: 'Chambrana' },
  { key: 'mocheta', label: 'Mocheta' },
  { key: 'vidrio', label: 'Vidrio' },
  { key: 'color', label: 'Color' },
  { key: 'cerradura', label: 'Cerradura' },
  { key: 'haladera', label: 'Haladera' },
  { key: 'observaciones', label: 'Observaciones' },
];

export function InterpretarOrdenView({
  order,
  extraction,
  prices,
  busy,
  onInterpret,
  onCorrect,
  onSavePrice,
}) {
  const [textoPdf, setTextoPdf] = useState('');
  const [editTarget, setEditTarget] = useState(null); // { door_id, campo, valor }
  const [priceInputs, setPriceInputs] = useState({});

  const puertas = extraction?.puertas || [];
  const specsByDoor = {};
  (extraction?.especificaciones || []).forEach((s) => {
    specsByDoor[s.door_id] = s;
  });
  const priceByDoor = {};
  (prices || []).forEach((p) => {
    priceByDoor[p.door_id] = p;
  });

  if (!order) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
        Selecciona una orden PDF cargada para interpretar o corregir sus puertas.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Panel de interpretación Groq */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Interpretar PDF con Groq — {order.order_id}</span>
            </h3>
            <p className="text-[11px] text-slate-400">
              Regla anti-alucinación: cualquier dato ausente o ilegible se marca{' '}
              <strong className="text-amber-300">PENDIENTE DE CONFIRMACIÓN</strong>.
            </p>
          </div>
          <span className="text-[10px] font-mono px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-300">
            Doc Drive: {order.document_id || 'N/A'}
          </span>
        </div>

        <textarea
          rows={4}
          value={textoPdf}
          onChange={(e) => setTextoPdf(e.target.value)}
          placeholder="Pega aquí el texto extraído / OCR del PDF de la orden comercial (cliente, medidas, piso, chambrana, vidrio, cerradura, notas)..."
          className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
        />

        <div className="flex justify-end">
          <button
            type="button"
            disabled={busy || !textoPdf.trim()}
            onClick={() => onInterpret(order.order_id, textoPdf)}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Sparkles className="w-4 h-4" />
            <span>{busy ? 'Interpretando con IA...' : 'Interpretar Orden con Groq'}</span>
          </button>
        </div>
      </div>

      {/* Puertas extraídas + Corrección Humana + Precios Aislados */}
      <div className="space-y-3">
        {puertas.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500">
            Aún no hay puertas interpretadas para {order.order_id}. Ejecuta la interpretación arriba.
          </div>
        ) : (
          puertas.map((pt) => {
            const sp = specsByDoor[pt.door_id] || {};
            const pr = priceByDoor[pt.door_id];
            const precioDraft = priceInputs[pt.door_id] ?? (pr ? String(pr.precio_venta) : '');
            const merged = { ...sp, ...pt };
            const hayPendientes = Object.values(merged).some((v) =>
              String(v || '').toUpperCase().includes('PENDIENTE')
            );

            return (
              <div
                key={pt.door_id}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-black text-xs text-amber-400">
                      {pt.door_id}
                    </span>
                    <span className="text-xs font-bold text-slate-100">
                      {pt.cliente} · {pt.modelo}
                    </span>
                    {hayPendientes ? (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35 inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        Pendiente de confirmación
                      </span>
                    ) : (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Campos completos
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-xs text-slate-300">
                    {pt.alto} × {pt.ancho} {pt.unidad || 'cm'}
                  </span>
                </div>

                {/* Grilla de campos con edición puntual trazada en Ventas_Correcciones */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {CAMPOS_EDITABLES.map((c) => {
                    const val = merged[c.key] || '';
                    const isPend = String(val).toUpperCase().includes('PENDIENTE');
                    const isEditing =
                      editTarget?.door_id === pt.door_id && editTarget?.campo === c.key;

                    return (
                      <div
                        key={c.key}
                        className={`p-2.5 rounded-xl border text-xs ${
                          isPend
                            ? 'bg-amber-500/10 border-amber-500/35'
                            : 'bg-slate-950/70 border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase text-slate-400">
                          <span>{c.label}</span>
                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditTarget({ door_id: pt.door_id, campo: c.key, valor: String(val) })
                              }
                              className="text-amber-400 hover:text-amber-300 cursor-pointer"
                              title="Corregir campo"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        {isEditing ? (
                          <div className="flex items-center gap-1 mt-1">
                            <input
                              type="text"
                              value={editTarget.valor}
                              onChange={(e) =>
                                setEditTarget({ ...editTarget, valor: e.target.value })
                              }
                              className="flex-1 min-w-0 bg-slate-900 border border-amber-500 rounded-lg px-2 py-1 text-xs text-slate-100"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                await onCorrect(
                                  {
                                    door_id: pt.door_id,
                                    campo: c.key,
                                    valor_corregido: editTarget.valor,
                                  },
                                  order.order_id
                                );
                                setEditTarget(null);
                              }}
                              className="p-1.5 rounded-lg bg-emerald-500 text-slate-950 cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className={`mt-0.5 font-semibold truncate ${isPend ? 'text-amber-300' : 'text-slate-100'}`}>
                            {val || '—'}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Precio de venta manual aislado (Libro Ventas_Precios restringido) */}
                <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-emerald-300 font-bold">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Precio de venta privado (archivo Ventas_Precios aislado)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <DollarSign className="w-3.5 h-3.5 text-emerald-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        value={precioDraft}
                        onChange={(e) =>
                          setPriceInputs((prev) => ({ ...prev, [pt.door_id]: e.target.value }))
                        }
                        placeholder="0.00"
                        className="w-32 bg-slate-950 border border-emerald-500/40 rounded-xl pl-7 pr-2.5 py-1.5 text-xs font-mono font-bold text-emerald-300"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busy || precioDraft === ''}
                      onClick={() =>
                        onSavePrice({
                          door_id: pt.door_id,
                          order_id: order.order_id,
                          precio_venta: Number(precioDraft),
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-40"
                    >
                      Guardar Precio
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
