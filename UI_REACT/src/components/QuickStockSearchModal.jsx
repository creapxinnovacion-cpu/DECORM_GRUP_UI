import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Search, X, RefreshCw, Boxes } from 'lucide-react';
import { api, isSkuActivo } from '../services/api';

let cachedCatalogo = null;

function getStockStatus(item) {
  const stock = Number(item.stock_actual ?? 0);
  const min = Number(item.stock_minimo ?? 0);
  if (stock <= 0 || (min > 0 && stock <= min * 0.5)) {
    return {
      label: 'CRÍTICO',
      cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
      numCls: 'text-rose-400',
    };
  }
  if (min > 0 && stock <= min * 1.25) {
    return {
      label: 'REORDEN',
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
      numCls: 'text-amber-300',
    };
  }
  return {
    label: 'OK',
    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    numCls: 'text-emerald-400',
  };
}

export function QuickStockSearchModal({ isOpen, onClose }) {
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState(cachedCatalogo || []);
  const [loading, setLoading] = useState(false);

  const loadCatalog = async (force = false) => {
    if (!force && cachedCatalogo && cachedCatalogo.length > 0) {
      setItems(cachedCatalogo);
      return;
    }
    setLoading(true);
    try {
      const res = await api.getCatalogo({ pageSize: 600 });
      const rows = (res?.rows || []).filter((c) => isSkuActivo(c));
      cachedCatalogo = rows;
      setItems(rows);
    } catch {
      // mantener caché si existe
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    loadCatalog(false);
    const t = setTimeout(() => {
      if (inputRef.current) inputRef.current.focus();
    }, 120);
    return () => clearTimeout(t);
  }, [isOpen]);

  const resultados = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 25);
    return items
      .filter((c) => {
        return (
          String(c.sku || '').toLowerCase().includes(q) ||
          String(c.descripcion || '').toLowerCase().includes(q) ||
          String(c.categoria || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [items, query]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end md:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-lg bg-slate-900 border-t md:border border-slate-800 rounded-t-3xl md:rounded-2xl max-h-[88dvh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="px-4 pt-4 pb-3 border-b border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30">
                <Boxes className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-sm font-black text-slate-100 leading-tight">
                  Consulta Rápida de Stock
                </h2>
                <p className="text-[11px] text-slate-400">
                  {items.length} SKUs activos en catálogo
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => loadCatalog(true)}
                disabled={loading}
                className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-amber-400 cursor-pointer"
                title="Actualizar catálogo"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-400' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                title="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar SKU (MET-001) o descripción..."
              className="w-full bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl pl-10 pr-9 py-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Lista de Tarjetas Compactas */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2 pb-[calc(env(safe-area-inset-bottom)+16px)]">
          {loading && items.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Cargando catálogo de existencias...
            </div>
          ) : resultados.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No se encontraron SKUs que coincidan con "{query}".
            </div>
          ) : (
            resultados.map((c) => {
              const st = getStockStatus(c);
              const stock = Number(c.stock_actual ?? 0);
              const pmp =
                Number(c.costo_valoracion || 0) ||
                Number(c.pmp || 0) ||
                Number(c.precio_ref_neto || 0) ||
                0;
              const unidad = c.unidad_compra || c.unidad || 'u.';

              return (
                <div
                  key={c.sku}
                  className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-black text-xs text-amber-400">
                        {c.sku}
                      </span>
                      <span
                        className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full border ${st.cls}`}
                      >
                        {st.label}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        Ref: ${pmp.toFixed(2)}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-100 leading-snug line-clamp-2">
                      {c.descripcion || c.sku}
                    </p>
                  </div>

                  <div className="text-right shrink-0 pl-2 border-l border-slate-800">
                    <div className={`text-xl font-black font-mono leading-none ${st.numCls}`}>
                      {Number(stock.toFixed(2))}
                    </div>
                    <div className="text-[10px] font-bold text-slate-400 mt-0.5">
                      {unidad}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
