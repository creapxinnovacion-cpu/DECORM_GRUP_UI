import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  X,
  Check,
  Table2,
  Package,
  Filter,
} from 'lucide-react';
import { DataGrid } from './DataGrid';

function highlightMatch(text, query) {
  const str = String(text || '');
  if (!query || !query.trim()) return str;
  const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = str.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === query.trim().toLowerCase() ? (
      <mark
        key={i}
        className="bg-amber-500/30 text-amber-200 rounded px-0.5 font-semibold"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export default function SearchableSkuSelect({
  items = [],
  value = '',
  onChange,
  placeholder = 'Buscar por SKU o descripción (ej: tubo, lija, disco, MET-001)...',
  disabled = false,
  required = false,
  title = 'Selector de SKU — Catálogo Maestro (DataGrid)',
  compact = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [stockFilter, setStockFilter] = useState('ALL'); // 'ALL' | 'IN_STOCK' | 'LOW_OR_ZERO'
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const searchInputRef = useRef(null);

  const selectedItem = useMemo(
    () => items.find((i) => i.sku === value),
    [items, value]
  );

  const handleSelect = useCallback(
    (item) => {
      onChange(item.sku, item);
      setIsOpen(false);
      setSearchTerm('');
      setSelectedCategory('ALL');
      setStockFilter('ALL');
    },
    [onChange]
  );

  // Marcar en body que el DataGrid está abierto para que Escape no cierre el modal padre
  useEffect(() => {
    if (isOpen) {
      document.body.dataset.skuGridOpen = 'true';
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 30);
    } else {
      delete document.body.dataset.skuGridOpen;
    }
    return () => {
      delete document.body.dataset.skuGridOpen;
    };
  }, [isOpen]);

  // Extraer categorías dinámicas con conteo
  const categoryChips = useMemo(() => {
    const counts = new Map();
    items.forEach((item) => {
      const cat = String(item.categoria || 'Sin categoría').trim();
      counts.set(cat, (counts.get(cat) || 0) + 1);
    });
    const chips = [{ label: 'Todas', value: 'ALL', count: items.length }];
    Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'es'))
      .forEach(([cat, count]) => {
        chips.push({ label: cat, value: cat, count });
      });
    return chips;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((item) => {
      // Filtro de categoría
      if (selectedCategory !== 'ALL') {
        const cat = String(item.categoria || 'Sin categoría').trim();
        if (cat !== selectedCategory) return false;
      }

      // Filtro de stock
      const stock = Number(item.stock_actual ?? 0);
      const minStock = Number(item.stock_minimo ?? 0);
      if (stockFilter === 'IN_STOCK' && stock <= 0) return false;
      if (stockFilter === 'LOW_OR_ZERO' && stock > minStock && stock > 0) return false;

      // Búsqueda multi-campo
      if (!q) return true;
      const fields = [
        item.sku,
        item.descripcion,
        item.categoria,
        item.unidad,
        item.proveedor_pref,
        item.sku_anterior,
      ];
      return fields.some((f) => String(f || '').toLowerCase().includes(q));
    });
  }, [items, searchTerm, selectedCategory, stockFilter]);

  // Atajos de teclado dentro del DataGrid
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIdx((prev) =>
          filteredItems.length > 0 ? Math.min(prev + 1, filteredItems.length - 1) : 0
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIdx((prev) => Math.max(prev - 1, 0));
      } else if (e.key === 'Enter' && filteredItems.length > 0) {
        const target = filteredItems[highlightedIdx] || filteredItems[0];
        if (target) {
          e.preventDefault();
          e.stopPropagation();
          handleSelect(target);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, filteredItems, highlightedIdx, handleSelect]);

  const handleClear = (e) => {
    e.stopPropagation();
    onChange('', null);
  };

  const getItemPrice = (item) => {
    const val =
      item.pmp ??
      item.precio_ref_neto ??
      item.costo_valoracion ??
      item.precio_unitario ??
      null;
    if (val === null || val === '' || Number.isNaN(Number(val))) return null;
    return Number(val);
  };

  const columns = useMemo(
    () => [
      {
        key: 'sku',
        label: 'SKU',
        sortable: true,
        minWidth: '110px',
        render: (row) => (
          <span className="font-mono font-bold text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2 py-1 rounded-md text-xs whitespace-nowrap inline-block">
            {highlightMatch(row.sku, searchTerm)}
          </span>
        ),
      },
      {
        key: 'descripcion',
        label: 'Descripción Completa',
        sortable: true,
        minWidth: '280px',
        render: (row) => {
          const ciclo = String(row.estado_ciclo || '').toUpperCase();
          const isLegacy =
            String(row.activo || 'SI').toUpperCase() === 'NO' ||
            ciclo === 'DESCONTINUADO' ||
            ciclo === 'INACTIVO';
          return (
            <div className="space-y-0.5">
              <div className="text-slate-100 font-medium text-xs leading-snug flex items-center gap-1.5 flex-wrap">
                <span>{highlightMatch(row.descripcion, searchTerm)}</span>
                {isLegacy && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 whitespace-nowrap">
                    {ciclo === 'DESCONTINUADO' ? 'Descontinuado' : 'Inactivo'} · Consumir saldo restante
                    {row.sustituido_por ? ` → ${row.sustituido_por}` : ''}
                  </span>
                )}
              </div>
              {row.sku_anterior && (
                <div className="text-[10px] text-slate-500 font-mono">
                  Alias / Ref. prov.: {highlightMatch(row.sku_anterior, searchTerm)}
                </div>
              )}
            </div>
          );
        },
      },
      {
        key: 'categoria',
        label: 'Categoría',
        sortable: true,
        minWidth: '150px',
        render: (row) => (
          <span className="inline-block px-2 py-0.5 rounded-md bg-slate-800/90 border border-slate-700/70 text-slate-300 text-[11px] whitespace-nowrap">
            {row.categoria || 'General'}
          </span>
        ),
      },
      {
        key: 'stock_actual',
        label: 'Stock Actual',
        sortable: true,
        align: 'right',
        minWidth: '125px',
        sortValue: (row) => Number(row.stock_actual ?? 0),
        render: (row) => {
          const stock = Number(row.stock_actual ?? 0);
          const min = Number(row.stock_minimo ?? 0);
          const colorCls =
            stock <= 0
              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
              : min > 0 && stock <= min
              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
          return (
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono text-[11px] font-semibold whitespace-nowrap ${colorCls}`}
            >
              {stock} {row.unidad || ''}
            </span>
          );
        },
      },
      {
        key: 'pmp',
        label: 'PMP / Ref. $',
        sortable: true,
        align: 'right',
        minWidth: '100px',
        sortValue: (row) => getItemPrice(row) ?? -1,
        render: (row) => {
          const price = getItemPrice(row);
          return (
            <span className="font-mono text-slate-300 text-xs whitespace-nowrap">
              {price !== null && price > 0 ? `$${price.toFixed(2)}` : '—'}
            </span>
          );
        },
      },
      {
        key: 'proveedor_pref',
        label: 'Proveedor Pref.',
        sortable: true,
        minWidth: '130px',
        render: (row) => (
          <span className="text-slate-400 text-[11px] whitespace-nowrap">
            {row.proveedor_pref || '—'}
          </span>
        ),
      },
      {
        key: '_accion',
        label: 'Acción',
        align: 'center',
        minWidth: '110px',
        render: (row, _idx, isSelected) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleSelect(row);
            }}
            className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap ${
              isSelected
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-xs'
            }`}
          >
            {isSelected ? (
              <>
                <Check className="w-3.5 h-3.5" /> Elegido
              </>
            ) : (
              'Seleccionar'
            )}
          </button>
        ),
      },
    ],
    [searchTerm, handleSelect]
  );

  const portalModal = isOpen
    ? createPortal(
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-2 sm:p-5 bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setIsOpen(false)}
        >
          <div
            className="w-full max-w-6xl max-h-[88vh] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header del DataGrid Picker */}
            <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
                  <Table2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm sm:text-base font-bold text-slate-100 truncate">
                    {title}
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Haz clic en cualquier fila para seleccionarla ·{' '}
                    <span className="font-mono text-slate-300">↑↓</span> navegar ·{' '}
                    <span className="font-mono text-slate-300">Enter</span> elegir ·{' '}
                    <span className="font-mono text-slate-300">Esc</span> cerrar
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
                title="Cerrar selector (Esc)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Buscador + Filtro de Stock */}
            <div className="p-4 bg-slate-900 border-b border-slate-800 space-y-3 shrink-0">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setHighlightedIdx(0);
                    }}
                    placeholder="Buscar por SKU, descripción completa, medida, categoría o proveedor (ej: tubo, 1x1, galv, MET-001)..."
                    className="w-full bg-slate-950 border border-amber-500/50 focus:border-amber-400 rounded-xl pl-10 pr-9 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none ring-2 ring-amber-500/10"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchTerm('');
                        searchInputRef.current?.focus();
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Filtro rápido de Stock */}
                <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1 shrink-0">
                  <Filter className="w-3.5 h-3.5 text-slate-500 ml-2 mr-1" />
                  {[
                    { id: 'ALL', label: 'Todos' },
                    { id: 'IN_STOCK', label: 'Con Stock' },
                    { id: 'LOW_OR_ZERO', label: 'Bajo / 0' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setStockFilter(opt.id);
                        setHighlightedIdx(0);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                        stockFilter === opt.id
                          ? 'bg-sky-500 text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Chips de Categorías */}
              {categoryChips.length > 2 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {categoryChips.map((chip) => {
                    const isSel = selectedCategory === chip.value;
                    return (
                      <button
                        key={chip.value}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(chip.value);
                          setHighlightedIdx(0);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 ${
                          isSel
                            ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700/60'
                        }`}
                      >
                        <span>{chip.label}</span>
                        <span
                          className={`text-[10px] font-mono px-1.5 rounded-full ${
                            isSel
                              ? 'bg-slate-950/20 text-slate-950'
                              : 'bg-slate-900 text-slate-400'
                          }`}
                        >
                          {chip.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Cuerpo DataGrid */}
            <div className="p-4 flex-1 overflow-hidden flex flex-col bg-slate-950/50">
              <DataGrid
                columns={columns}
                rows={filteredItems}
                rowKey={(row) => row.sku}
                onRowClick={(row) => handleSelect(row)}
                selectedKey={value || null}
                highlightedIndex={highlightedIdx}
                maxHeight="max-h-[54vh]"
                emptyMessage={
                  searchTerm
                    ? `No se encontraron SKUs coincidentes con "${searchTerm}"`
                    : 'No hay artículos cargados en el catálogo.'
                }
                className="flex-1"
              />
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <div className="relative w-full">
      {/* Trigger Bar */}
      <div
        onClick={() => {
          if (!disabled) {
            setHighlightedIdx(0);
            setIsOpen(true);
          }
        }}
        className={`w-full ${
          compact ? 'min-h-[38px] px-2.5 py-1.5' : 'min-h-[44px] px-3 py-2'
        } bg-slate-800/90 border rounded-xl flex items-center justify-between gap-2 cursor-pointer transition-all ${
          disabled
            ? 'opacity-50 cursor-not-allowed border-slate-700'
            : isOpen
            ? 'border-amber-500 ring-2 ring-amber-500/20'
            : 'border-slate-700 hover:border-amber-500/60'
        }`}
      >
        <div className="flex-1 flex items-center gap-2 min-w-0 flex-wrap">
          {selectedItem ? (
            <>
              <span className="font-mono font-bold text-amber-400 bg-amber-500/15 px-2 py-0.5 rounded-md text-xs border border-amber-500/30 whitespace-nowrap shrink-0">
                {selectedItem.sku}
              </span>
              <span className="text-slate-100 text-xs font-medium leading-snug">
                {selectedItem.descripcion}
              </span>
              {!compact && (
                <span
                  className={`text-[11px] px-2 py-0.5 rounded-md font-mono font-semibold whitespace-nowrap shrink-0 ${
                    Number(selectedItem.stock_actual || 0) > 0
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                  }`}
                >
                  Stock: {selectedItem.stock_actual ?? 0} {selectedItem.unidad || ''}
                </span>
              )}
            </>
          ) : value ? (
            <span className="font-mono font-bold text-amber-400 text-xs flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5" />
              {value}
            </span>
          ) : (
            <span className="text-slate-400 text-xs flex items-center gap-2 truncate">
              <Search className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="truncate">{placeholder}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {(selectedItem || value) && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 hover:bg-slate-700 text-slate-400 hover:text-slate-100 rounded-lg transition cursor-pointer"
              title="Quitar selección"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <span
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition ${
              disabled
                ? 'bg-slate-800 text-slate-500'
                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            {!compact && <span>Catálogo</span>}
          </span>
        </div>
      </div>

      {/* Hidden input para validación required nativa de HTML5 */}
      {required && (
        <input
          type="text"
          value={value || ''}
          required
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          onChange={() => {}}
        />
      )}

      {portalModal}
    </div>
  );
}
