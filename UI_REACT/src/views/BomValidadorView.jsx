import React, { useState, useEffect } from 'react';
import {
  Layers,
  Plus,
  RefreshCw,
  Search,
  CheckCircle2,
  Edit2,
  Trash2,
  AlertTriangle,
  ShieldAlert,
  Clock,
  Sparkles,
  FileSpreadsheet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { bomValidacionApi } from '../services/api';
import { BomValidacionModal } from '../components/v43/BomValidacionModal';
import { BomAprobarModal } from '../components/v43/BomAprobarModal';

export function BomValidadorView() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Filtros
  const [modeloFilter, setModeloFilter] = useState('TODOS');
  const [estadoFilter, setEstadoFilter] = useState('TODOS');
  const [searchTerm, setSearchTerm] = useState('');

  // Modales
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const [showAprobarModal, setShowAprobarModal] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  const canEdit = user && user.role !== 'lectura';
  const canDelete = user && (user.role === 'admin' || user.role === 'compras');

  const fetchItems = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await bomValidacionApi.list({ pageSize: 500 });
      setItems(res.rows || []);
    } catch (err) {
      console.error('Error cargando validaciones BOM:', err);
      setError(err.message || 'Error al conectar con Validacion_BOM_Maestro');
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
    if (!window.confirm(`¿Eliminar la línea BOM ${row.validacion_id} (${row.modelo_puerta} - ${row.sku})?`)) {
      return;
    }
    try {
      await bomValidacionApi.clear(row._rowNumber);
      showToast('Línea BOM eliminada correctamente.');
      fetchItems();
    } catch (err) {
      alert(err.message || 'Error al eliminar línea BOM');
    }
  };

  // KPIs
  const pendientes = items.filter((i) => i.estado === 'PENDIENTE').length;
  const aprobadas = items.filter((i) => i.estado === 'APROBADO').length;
  const altaConfianza = items.length > 0
    ? Math.round((items.filter((i) => i.confianza === 'ALTA').length / items.length) * 100)
    : 0;
  const skusPorCrear = items.filter((i) => String(i.sku || '').toUpperCase().startsWith('NUEVO-')).length;

  // Modelos únicos para el filtro
  const uniqueModelos = Array.from(new Set(items.map((i) => String(i.modelo_puerta || '').trim()))).filter(Boolean);

  // Filtrado
  const filtered = items.filter((it) => {
    const matchModelo = modeloFilter === 'TODOS' || String(it.modelo_puerta).toUpperCase() === modeloFilter.toUpperCase();
    const matchEstado = estadoFilter === 'TODOS' || String(it.estado).toUpperCase() === estadoFilter.toUpperCase();
    const s = searchTerm.trim().toLowerCase();
    const matchSearch =
      !s ||
      (it.validacion_id || '').toLowerCase().includes(s) ||
      (it.modelo_puerta || '').toLowerCase().includes(s) ||
      (it.sku || '').toLowerCase().includes(s) ||
      (it.material || '').toLowerCase().includes(s) ||
      (it.validado_por_maestro || '').toLowerCase().includes(s);
    return matchModelo && matchEstado && matchSearch;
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
            <Layers className="w-6 h-6 text-amber-500" />
            <h1 className="text-xl font-bold text-slate-100">
              Validador de Receta BOM Maestro
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-500/10 text-amber-400 border border-amber-500/30">
              Módulo A · v4.3
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Valida barras de metal, láminas y herrajes por modelo de puerta y sincroniza directamente con <strong>BOM_Puertas</strong>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchItems}
            disabled={loading}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
            title="Refrescar lista"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-500' : ''}`} />
          </button>

          {canEdit && (
            <button
              onClick={() => {
                setSelectedRow(null);
                setShowEditModal(true);
              }}
              className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-lg shadow-amber-500/20 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nueva Línea BOM
            </button>
          )}
        </div>
      </div>

      {/* 4 KPI Cards (SDD-013 §4.A.1) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* 1. Pendientes */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Pendientes Validar</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black text-amber-400 font-mono">{pendientes}</div>
          <span className="text-[11px] text-slate-500">Por revisión con maestro</span>
        </div>

        {/* 2. Aprobadas */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Recetas Aprobadas</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-emerald-400 font-mono">{aprobadas}</div>
          <span className="text-[11px] text-slate-500">Sincronizadas a BOM_Puertas</span>
        </div>

        {/* 3. Confianza Alta */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Confianza ALTA</span>
            <Sparkles className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-black text-sky-400 font-mono">{altaConfianza}%</div>
          <span className="text-[11px] text-slate-500">Validado en taller</span>
        </div>

        {/* 4. SKUs por crear */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>SKUs por Crear</span>
            <ShieldAlert className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-black text-rose-400 font-mono">{skusPorCrear}</div>
          <span className="text-[11px] text-slate-500">Inician con NUEVO-*</span>
        </div>
      </div>

      {/* Barra de Filtros */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Modelo */}
          <select
            value={modeloFilter}
            onChange={(e) => setModeloFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
          >
            <option value="TODOS">Todos los Modelos</option>
            {uniqueModelos.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          {/* Estado */}
          <select
            value={estadoFilter}
            onChange={(e) => setEstadoFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
          >
            <option value="TODOS">Todos los Estados</option>
            <option value="PENDIENTE">PENDIENTE</option>
            <option value="APROBADO">APROBADO</option>
          </select>
        </div>

        {/* Búsqueda */}
        <div className="relative min-w-[220px]">
          <input
            type="text"
            placeholder="Buscar por SKU, modelo o material..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
          />
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
        </div>
      </div>

      {/* Tabla Principal */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-950/60 uppercase font-semibold">
                <th className="py-3 px-3">ID</th>
                <th className="py-3 px-3">Modelo</th>
                <th className="py-3 px-3">Tipo</th>
                <th className="py-3 px-3">SKU</th>
                <th className="py-3 px-3">Material</th>
                <th className="py-3 px-3 text-right">Marco</th>
                <th className="py-3 px-3 text-right">Hoja</th>
                <th className="py-3 px-3 text-right">Total [Auto]</th>
                <th className="py-3 px-3 text-center">Merma %</th>
                <th className="py-3 px-3 text-center">Confianza</th>
                <th className="py-3 px-3">Maestro</th>
                <th className="py-3 px-3 text-center">Estado</th>
                <th className="py-3 px-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              {loading ? (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-slate-500">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-amber-500 mb-2" />
                    Cargando validaciones BOM...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-slate-500">
                    No se encontraron líneas de receta BOM con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                filtered.map((r, idx) => {
                  const isAprobado = r.estado === 'APROBADO';
                  const isNuevo = String(r.sku || '').toUpperCase().startsWith('NUEVO-');
                  const marco = Number(r.cant_marco || 0);
                  const hoja = Number(r.cant_hoja || 0);
                  const merma = Number(r.merma_pct || 0);
                  const totalAuto = Number(r.total_con_merma || ((marco + hoja) * (1 + merma)).toFixed(3));

                  return (
                    <tr key={r.validacion_id || idx} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-3 font-mono font-bold text-amber-400">
                        {r.validacion_id}
                      </td>
                      <td className="py-3 px-3 font-bold text-slate-100">
                        {r.modelo_puerta}
                      </td>
                      <td className="py-3 px-3 text-slate-300">
                        {r.tipo_puerta || 'Principal'}
                      </td>
                      <td className="py-3 px-3 font-mono">
                        <span className={isNuevo ? 'text-rose-400 font-bold' : 'text-slate-200'}>
                          {r.sku}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-200 max-w-[200px] truncate" title={r.material}>
                        {r.material}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-300">
                        {marco}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-300">
                        {hoja}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-400">
                        {totalAuto}
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-slate-400">
                        {(merma * 100).toFixed(0)}%
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                            r.confianza === 'ALTA'
                              ? 'bg-sky-500/10 text-sky-400 border-sky-500/30'
                              : 'bg-slate-700/30 text-slate-400 border-slate-700'
                          }`}
                        >
                          {r.confianza || 'MEDIA'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-300 max-w-[120px] truncate">
                        {r.validado_por_maestro || '-'}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                            isAprobado
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                          }`}
                        >
                          {r.estado || 'PENDIENTE'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {!isAprobado && canEdit && (
                          <button
                            onClick={() => {
                              setSelectedRow(r);
                              setShowAprobarModal(true);
                            }}
                            className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg text-[11px] transition inline-flex items-center gap-1 cursor-pointer"
                            title="Aprobar y sincronizar a BOM_Puertas"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Aprobar
                          </button>
                        )}
                        {canEdit && (
                          <button
                            onClick={() => {
                              setSelectedRow(r);
                              setShowEditModal(true);
                            }}
                            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                            title="Editar línea"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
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

      {/* Modal Crear / Editar */}
      <BomValidacionModal
        isOpen={showEditModal}
        onClose={() => {
          setShowEditModal(false);
          setSelectedRow(null);
        }}
        initialData={selectedRow}
        onSaved={() => {
          showToast('Línea BOM guardada correctamente.');
          fetchItems();
        }}
      />

      {/* Modal Confirmar Aprobación */}
      <BomAprobarModal
        isOpen={showAprobarModal}
        onClose={() => {
          setShowAprobarModal(false);
          setSelectedRow(null);
        }}
        rowData={selectedRow}
        onApproved={(res) => {
          if (res?.bom_sync?.synced) {
            showToast('✔ Receta aprobada y sincronizada automáticamente a BOM_Puertas.');
          } else {
            showToast('✔ Receta aprobada. Recuerda crear el SKU en el Catálogo.');
          }
          fetchItems();
        }}
      />
    </div>
  );
}
