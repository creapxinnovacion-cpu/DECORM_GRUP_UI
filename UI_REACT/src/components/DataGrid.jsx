import React, { useState, useMemo } from 'react';
import {
  Search,
  X,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Inbox,
} from 'lucide-react';

/**
 * DataGrid interactivo y reutilizable para DICORMS Web v4.5
 * Soporta búsqueda instantánea, filtros por chips, ordenamiento por columna,
 * paginación opcional, selección de fila y navegación limpia sin truncamientos.
 */
export function DataGrid({
  columns = [],
  rows = [],
  rowKey = (row, idx) => row.id ?? row.sku ?? idx,
  searchable = false,
  searchPlaceholder = 'Buscar en la tabla...',
  searchFields = null,
  externalSearch = undefined,
  onExternalSearchChange = undefined,
  filterChips = null, // [{ label, value, count }]
  activeChip = 'ALL',
  onChipChange = null,
  toolbarExtra = null,
  onRowClick = null,
  selectedKey = null,
  highlightedIndex = -1,
  pageSize = 0, // 0 = sin paginación (scroll vertical fluido)
  maxHeight = 'max-h-[55vh]',
  emptyMessage = 'No se encontraron registros que coincidan.',
  compact = false,
  stickyHeader = true,
  className = '',
}) {
  const [internalSearch, setInternalSearch] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
  const [page, setPage] = useState(1);

  const searchValue = externalSearch !== undefined ? externalSearch : internalSearch;
  const setSearchValue = (val) => {
    if (onExternalSearchChange) onExternalSearchChange(val);
    else setInternalSearch(val);
    setPage(1);
  };

  const handleSort = (col) => {
    if (!col.sortable) return;
    const key = col.sortKey || col.key;
    setSortConfig((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'asc' };
    });
  };

  const filteredRows = useMemo(() => {
    if (!searchable || !searchValue.trim()) return rows;
    const q = searchValue.trim().toLowerCase();
    return rows.filter((row) => {
      if (Array.isArray(searchFields) && searchFields.length > 0) {
        return searchFields.some((field) =>
          String(row[field] ?? '').toLowerCase().includes(q)
        );
      }
      return columns.some((col) => {
        const val = col.accessor ? col.accessor(row) : row[col.key];
        return String(val ?? '').toLowerCase().includes(q);
      });
    });
  }, [rows, searchable, searchValue, searchFields, columns]);

  const sortedRows = useMemo(() => {
    if (!sortConfig.key) return filteredRows;
    const col = columns.find((c) => (c.sortKey || c.key) === sortConfig.key);
    const dir = sortConfig.direction === 'asc' ? 1 : -1;

    return [...filteredRows].sort((a, b) => {
      const valA = col?.sortValue
        ? col.sortValue(a)
        : col?.accessor
        ? col.accessor(a)
        : a[sortConfig.key];
      const valB = col?.sortValue
        ? col.sortValue(b)
        : col?.accessor
        ? col.accessor(b)
        : b[sortConfig.key];

      const numA = Number(valA);
      const numB = Number(valB);
      if (
        valA !== '' &&
        valB !== '' &&
        valA !== null &&
        valB !== null &&
        !Number.isNaN(numA) &&
        !Number.isNaN(numB)
      ) {
        return (numA - numB) * dir;
      }
      return String(valA ?? '').localeCompare(String(valB ?? ''), 'es', {
        numeric: true,
        sensitivity: 'base',
      }) * dir;
    });
  }, [filteredRows, sortConfig, columns]);

  const totalPages = pageSize > 0 ? Math.max(1, Math.ceil(sortedRows.length / pageSize)) : 1;
  const safePage = Math.min(page, totalPages);
  const visibleRows =
    pageSize > 0
      ? sortedRows.slice((safePage - 1) * pageSize, safePage * pageSize)
      : sortedRows;

  const padCell = compact ? 'px-3 py-2' : 'px-4 py-2.5';
  const padHead = compact ? 'px-3 py-2.5' : 'px-4 py-3';

  return (
    <div
      className={`bg-slate-950/70 border border-slate-800 rounded-xl overflow-hidden flex flex-col ${className}`}
    >
      {/* Toolbar */}
      {(searchable || (filterChips && filterChips.length > 0) || toolbarExtra) && (
        <div className="p-3 bg-slate-900/90 border-b border-slate-800 space-y-2.5">
          {(searchable || toolbarExtra) && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              {searchable && (
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchValue}
                    onChange={(e) => setSearchValue(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-8 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500 transition-colors"
                  />
                  {searchValue && (
                    <button
                      type="button"
                      onClick={() => setSearchValue('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-100 p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
              {toolbarExtra && (
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {toolbarExtra}
                </div>
              )}
            </div>
          )}

          {filterChips && filterChips.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {filterChips.map((chip) => {
                const isSelected = activeChip === chip.value;
                return (
                  <button
                    key={chip.value}
                    type="button"
                    onClick={() => {
                      if (onChipChange) onChipChange(chip.value);
                      setPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                        : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 border border-slate-700/60'
                    }`}
                  >
                    <span>{chip.label}</span>
                    {chip.count !== undefined && (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                          isSelected
                            ? 'bg-slate-950/20 text-slate-950'
                            : 'bg-slate-900 text-slate-400'
                        }`}
                      >
                        {chip.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Table Wrapper */}
      <div className={`overflow-auto flex-1 ${maxHeight}`}>
        <table className="w-full text-left border-collapse">
          <thead
            className={`bg-slate-900/95 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 ${
              stickyHeader ? 'sticky top-0 z-10 backdrop-blur-sm' : ''
            }`}
          >
            <tr>
              {columns.map((col) => {
                const isSorted = sortConfig.key === (col.sortKey || col.key);
                const alignClass =
                  col.align === 'right'
                    ? 'text-right'
                    : col.align === 'center'
                    ? 'text-center'
                    : 'text-left';

                return (
                  <th
                    key={col.key}
                    style={col.width ? { width: col.width, minWidth: col.minWidth } : { minWidth: col.minWidth }}
                    onClick={() => handleSort(col)}
                    className={`${padHead} ${alignClass} whitespace-nowrap select-none ${
                      col.sortable ? 'cursor-pointer hover:text-amber-300 transition-colors' : ''
                    } ${col.headerClassName || ''}`}
                  >
                    <div
                      className={`inline-flex items-center gap-1.5 ${
                        col.align === 'right'
                          ? 'justify-end'
                          : col.align === 'center'
                          ? 'justify-center'
                          : 'justify-start'
                      }`}
                    >
                      <span>{col.label}</span>
                      {col.sortable && (
                        <span className="text-slate-500">
                          {isSorted ? (
                            sortConfig.direction === 'asc' ? (
                              <ArrowUp className="w-3.5 h-3.5 text-amber-400" />
                            ) : (
                              <ArrowDown className="w-3.5 h-3.5 text-amber-400" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-50" />
                          )}
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-800/60 text-xs">
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-12 px-4 text-center text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Inbox className="w-7 h-7 text-slate-600" />
                    <span>{emptyMessage}</span>
                  </div>
                </td>
              </tr>
            ) : (
              visibleRows.map((row, idx) => {
                const key = typeof rowKey === 'function' ? rowKey(row, idx) : row[rowKey];
                const isSelected = selectedKey !== null && selectedKey === key;
                const isHighlighted = highlightedIndex === idx;

                return (
                  <tr
                    key={key}
                    onClick={() => onRowClick && onRowClick(row, idx)}
                    className={`transition-colors ${
                      onRowClick ? 'cursor-pointer' : ''
                    } ${
                      isSelected
                        ? 'bg-amber-500/15 hover:bg-amber-500/20'
                        : isHighlighted
                        ? 'bg-sky-500/15'
                        : idx % 2 === 0
                        ? 'bg-slate-950/30 hover:bg-slate-800/60'
                        : 'bg-slate-900/30 hover:bg-slate-800/60'
                    }`}
                  >
                    {columns.map((col) => {
                      const alignClass =
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                          ? 'text-center'
                          : 'text-left';
                      return (
                        <td
                          key={col.key}
                          className={`${padCell} ${alignClass} ${col.cellClassName || ''}`}
                        >
                          {col.render ? col.render(row, idx, isSelected) : row[col.key] ?? '—'}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Footer / Pagination */}
      <div className="px-4 py-2 bg-slate-900/80 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>
          Mostrando <strong className="text-slate-200">{visibleRows.length}</strong> de{' '}
          <strong className="text-slate-200">{sortedRows.length}</strong> registro(s)
          {rows.length !== sortedRows.length && ` (filtrado de ${rows.length})`}
        </span>

        {pageSize > 0 && totalPages > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono px-1.5 text-slate-300">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default DataGrid;
