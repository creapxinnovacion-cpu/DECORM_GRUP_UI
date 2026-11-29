import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Plus,
  RefreshCw,
  Search,
  Edit2,
  Trash2,
  Filter,
  Layers,
  Sparkles,
  AlertCircle,
  Coins,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { politicaApi } from '../services/api';
import { PoliticaSkuModal } from '../components/v43/PoliticaSkuModal';

export function PoliticaSkuView() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Tabs & Filtros
  const [activeTab, setActiveTab] = useState('TODOS'); // 'TODOS', 'A_POR_PUERTA', 'B_MIN_MAX'
  const [provFilter, setProvFilter] = useState('TODOS');
  const [searchTerm, setSearchTerm] = useState('');

  // Modales
  const [showModal, setShowModal] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);

  const canEdit = user && (user.role === 'admin' || user.role === 'compras');

  const fetchItems = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await politicaApi.list({ pageSize: 1000 });
      setItems(res.rows || []);
    } catch (err) {
      console.error('Error cargando políticas SKU:', err);
      setError(err.message || 'Error al conectar con Politica_SKU');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, []);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleDelete = async (row) => {
    if (!window.confirm(`¿Eliminar la política para SKU ${row.sku} (${row.descripcion})?`)) {
      return;
    }
    try {
      await politicaApi.clear(row._rowNumber);
      showToast('Política SKU eliminada correctamente.');
      fetchItems();
    } catch (err) {
      alert(err.message || 'Error al eliminar política');
    }
  };

  // KPIs (SDD-013 §4.B.1)
  const cubetaACount = items.filter((i) => i.cubeta === 'A_POR_PUERTA').length;
  const cubetaBCount = items.filter((i) => i.cubeta === 'B_MIN_MAX').length;
  const claseACount = items.filter((i) => i.clase_abc === 'A').length;
  const pendientesSku = items.filter((i) => i.estado === 'PENDIENTE_SKU' || String(i.sku || '').startsWith('NUEVO-')).length;

  // Filtrado
  const filtered = items.filter((it) => {
    const matchCubeta = activeTab === 'TODOS' || it.cubeta === activeTab;
    const matchProv = provFilter === 'TODOS' || String(it.proveedor_ref || '').toLowerCase().includes(provFilter.toLowerCase());
    const s = searchTerm.trim().toLowerCase();
    const matchSearch =
      !s ||
      (it.sku || '').toLowerCase().includes(s) ||
      (it.descripcion || '').toLowerCase().includes(s) ||
      (it.proveedor_ref || '').toLowerCase().includes(s);
    return matchCubeta && matchProv && matchSearch;
  });

  return (
    <div className="space-y-5 animate-fade-in pb-12">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 bg-emerald-500 text-slate-950 font-bold px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 border border-emerald-400">
          <CheckCircle2 className="w-5 h-5" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header View */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-4 sm:p-5 rounded-2xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-indigo-400" />
            <h1 className="text-xl font-bold text-slate-100">
              Políticas de Compra por Cubeta (A/B)
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-indigo-500/10 text-indigo-400 border border-indigo-500/30">
              Módulo B · v4.3
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Diferencia metales caros comprados contra puerta confirmada (<strong>Cubeta A · Colchón 0</strong>) vs consumibles baratos (<strong>Cubeta B · Mín/Máx</strong>).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchItems}
            disabled={loading}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
            title="Refrescar políticas"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-indigo-400' : ''}`} />
          </button>

          {canEdit && (
            <button
              onClick={() => {
                setSelectedRow(null);
                setShowModal(true);
              }}
              className="px-4 py-2.5 bg-indigo-500 hover:bg-indigo-400 text-white font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-lg shadow-indigo-500/20 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nueva Política SKU
            </button>
          )}
        </div>
      </div>

      {/* 4 KPI Cards (SDD-013 §4.B.1) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* 1. Cubeta A */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Cubeta A (Por Puerta)</span>
            <Layers className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-black text-sky-400 font-mono">{cubetaACount}</div>
          <span className="text-[11px] text-slate-500">Metales caros · Colchón 0 días</span>
        </div>

        {/* 2. Cubeta B */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Cubeta B (Min-Max)</span>
            <ShieldCheck className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-black text-purple-400 font-mono">{cubetaBCount}</div>
          <span className="text-[11px] text-slate-500">Consumibles con stock seguro</span>
        </div>

        {/* 3. Clase A */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Clase A (80% Gasto)</span>
            <Coins className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black text-amber-400 font-mono">{claseACount}</div>
          <span className="text-[11px] text-slate-500">Mayor impacto financiero</span>
        </div>

        {/* 4. Pendientes SKU */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Pendientes de SKU</span>
            <AlertCircle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-black text-rose-400 font-mono">{pendientesSku}</div>
          <span className="text-[11px] text-slate-500">Por formalizar en Catálogo</span>
        </div>
      </div>

      {/* Pestañas Rápidas + Filtros */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Tabs de Cubeta */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none text-xs">
          {[
            { id: 'TODOS', label: 'Todos' },
            { id: 'A_POR_PUERTA', label: 'Cubeta A · Por Puerta' },
            { id: 'B_MIN_MAX', label: 'Cubeta B · Min-Max' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-indigo-500 text-white shadow-md shadow-indigo-500/20'
                  : 'bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Filtros de Proveedor & Búsqueda */}
        <div className="flex items-center gap-2">
          <select
            value={provFilter}
            onChange={(e) => setProvFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="TODOS">Todos los Proveedores</option>
            <option value="Didelco">Didelco</option>
            <option value="Lemus">Lemus</option>
            <option value="Freund">Freund</option>
            <option value="TodoKolor">TodoKolor</option>
          </select>

          <div className="relative min-w-[200px]">
            <input
              type="text"
              placeholder="Buscar por SKU o descripción..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          </div>
        </div>
      </div>

      {/* Tabla Principal */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-950/60 uppercase font-semibold">
                <th className="py-3 px-3">SKU</th>
                <th className="py-3 px-3">Descripción</th>
                <th className="py-3 px-3 text-center">Cubeta</th>
                <th className="py-3 px-3">Proveedor Ref.</th>
                <th className="py-3 px-3 text-center">ABC / XYZ</th>
                <th className="py-3 px-3 text-right">P. Unit Sin IVA</th>
                <th className="py-3 px-3 text-center">Colchón (d)</th>
                <th className="py-3 px-3 text-center">Múltiplo</th>
                <th className="py-3 px-3">Política Aplicada [Auto]</th>
                <th className="py-3 px-3 text-center">Estado</th>
                <th className="py-3 px-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              {loading ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-500">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-indigo-400 mb-2" />
                    Cargando políticas SKU...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-500">
                    No se encontraron políticas SKU con los criterios actuales.
                  </td>
                </tr>
              ) : (
                filtered.map((r, idx) => {
                  const isCubetaA = r.cubeta === 'A_POR_PUERTA';
                  const precio = Number(r.precio_unit_sin_iva || 0);

                  return (
                    <tr key={r.sku || idx} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-3 font-mono font-bold text-amber-400">
                        {r.sku}
                      </td>
                      <td className="py-3 px-3 text-slate-200 max-w-[240px] truncate" title={r.descripcion}>
                        {r.descripcion}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                            isCubetaA
                              ? 'bg-sky-500/10 text-sky-400 border-sky-500/30'
                              : 'bg-purple-500/10 text-purple-400 border-purple-500/30'
                          }`}
                        >
                          {isCubetaA ? 'Cubeta A · Puerta' : 'Cubeta B · MinMax'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-300">
                        {r.proveedor_ref || 'Didelco'}
                      </td>
                      <td className="py-3 px-3 text-center font-mono">
                        <span className="text-amber-400 font-bold">{r.clase_abc || 'A'}</span>
                        <span className="text-slate-500"> / </span>
                        <span className="text-slate-300">{r.clase_xyz || 'Y'}</span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-400">
                        ${precio.toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-slate-300">
                        {r.dias_colchon ?? 0} d
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-slate-400">
                        x{r.multiplo_compra || 1}
                      </td>
                      <td className="py-3 px-3 text-slate-400 text-[11px] max-w-[200px] truncate" title={r.politica_aplicada}>
                        {r.politica_aplicada || (isCubetaA ? 'Exacto por puerta confirmada' : 'Reposición Mín/Máx')}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                            r.estado === 'ACTIVO'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                          }`}
                        >
                          {r.estado || 'ACTIVO'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right space-x-1 whitespace-nowrap">
                        {canEdit && (
                          <button
                            onClick={() => {
                              setSelectedRow(r);
                              setShowModal(true);
                            }}
                            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                            title="Editar política"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canEdit && (
                          <button
                            onClick={() => handleDelete(r)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                            title="Eliminar"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Upsert */}
      <PoliticaSkuModal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          setSelectedRow(null);
        }}
        initialData={selectedRow}
        onSaved={() => {
          showToast('Política SKU guardada correctamente.');
          fetchItems();
        }}
      />
    </div>
  );
}
