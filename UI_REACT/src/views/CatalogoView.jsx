import React, { useState, useEffect } from 'react';
import {
  Boxes,
  Search,
  Plus,
  History,
  Edit2,
  AlertTriangle,
  ArrowRight,
  TrendingDown,
  TrendingUp,
  RefreshCw,
  Sparkles,
  Check,
  X,
  MoreVertical,
  GitMerge,
  Archive,
  RotateCcw,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
} from 'lucide-react';
import {
  api,
  catalogoLifecycleApi,
  isSkuActivo,
  getSkuEstadoCiclo,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { invalidateCatalogoCache } from '../hooks/useCatalogo';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { SkuBajaModal } from '../components/v45/SkuBajaModal';
import { SkuMergeModal } from '../components/v45/SkuMergeModal';
import { CATEGORIAS, UNIDADES, PROVEEDORES, FAMILIAS_PREFIJOS } from '../config/constants';

export function CatalogoView() {
  const { user } = useAuth();
  const userRole = user?.role || 'lectura';
  const isAdmin = userRole === 'admin';
  const canManageLifecycle = userRole === 'admin' || userRole === 'compras';

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Todas');
  const [showInactive, setShowInactive] = useState(false);
  const [total, setTotal] = useState(0);

  // SDD-015: Menú 3 puntos y modales de Ciclo de Vida
  const [openMenuSku, setOpenMenuSku] = useState(null);
  const [bajaModalItem, setBajaModalItem] = useState(null);
  const [bajaModalTab, setBajaModalTab] = useState('descontinuar');
  const [mergeModalItem, setMergeModalItem] = useState(null);
  const [lifecycleToast, setLifecycleToast] = useState(null);
  const [reactivatingSku, setReactivatingSku] = useState(null);

  // Kardex modal
  const [kardexSku, setKardexSku] = useState(null);
  const [kardexData, setKardexData] = useState(null);
  const [loadingKardex, setLoadingKardex] = useState(false);
  const [showKardexAdjust, setShowKardexAdjust] = useState(false);
  const [kardexTipoAccion, setKardexTipoAccion] = useState('conteo'); // 'conteo' | 'entrada'
  const [kardexConteoFisico, setKardexConteoFisico] = useState('');
  const [kardexFechaConteo, setKardexFechaConteo] = useState(new Date().toISOString().split('T')[0]);
  const [kardexCantidadEntrada, setKardexCantidadEntrada] = useState(1);
  const [kardexNotas, setKardexNotas] = useState('');
  const [savingKardexAction, setSavingKardexAction] = useState(false);

  // New Article modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [prefijo, setPrefijo] = useState('CON');
  const [newSku, setNewSku] = useState('');
  const [generatingSku, setGeneratingSku] = useState(false);
  const [formValues, setFormValues] = useState({
    descripcion: '',
    categoria: 'Consumibles',
    unidad: 'Unidad',
    origen: 'Local',
    proveedor_pref: '',
    stock_inicial: 0,
    stock_minimo: 10,
  });
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Edit Article modal
  const [editingItem, setEditingItem] = useState(null);
  const [editValues, setEditValues] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);

  const showToast = (msg) => {
    setLifecycleToast(msg);
    setTimeout(() => setLifecycleToast(null), 4000);
  };

  const fetchCatalogo = async () => {
    setLoading(true);
    try {
      const res = await api.getCatalogo({ pageSize: 500 });
      setItems(res.rows || []);
      setTotal(res.total || (res.rows || []).length);
    } catch (err) {
      console.error('Error al cargar catálogo:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCatalogo();
  }, []);

  // Cerrar menú de 3 puntos al hacer clic fuera
  useEffect(() => {
    if (!openMenuSku) return;
    const closeMenu = () => setOpenMenuSku(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, [openMenuSku]);

  const handleReactivarSku = async (item) => {
    if (!isAdmin) return;
    if (!window.confirm(`¿Reactivar el SKU ${item.sku} (${item.descripcion}) a estado ACTIVO?`)) {
      return;
    }
    setReactivatingSku(item.sku);
    try {
      await catalogoLifecycleApi.reactivar(item.sku);
      invalidateCatalogoCache();
      await fetchCatalogo();
      showToast(`✔ SKU ${item.sku} reactivado correctamente.`);
    } catch (err) {
      alert('No se pudo reactivar: ' + (err?.message || err));
    } finally {
      setReactivatingSku(null);
    }
  };

  const openKardex = async (sku) => {
    setKardexSku(sku);
    setLoadingKardex(true);
    try {
      const data = await api.getKardex(sku);
      setKardexData(data);
    } catch (err) {
      console.error('Error al cargar kardex:', err);
    } finally {
      setLoadingKardex(false);
    }
  };

  const handleNextSku = async (targetPrefix = prefijo) => {
    setGeneratingSku(true);
    const p = targetPrefix || 'CON';
    try {
      // Find maximum numeric suffix among all existing items with this prefix
      const regex = new RegExp(`^${p}-(\\d+)$`, 'i');
      let maxNum = 0;
      items.forEach((it) => {
        if (it.sku) {
          const m = String(it.sku).trim().match(regex);
          if (m) {
            const num = parseInt(m[1], 10);
            if (!isNaN(num) && num > maxNum) {
              maxNum = num;
            }
          }
        }
      });

      let candidate = maxNum + 1;
      try {
        const res = await api.getNextSku(p);
        if (res && res.formatted) {
          const bm = String(res.formatted).match(regex);
          if (bm) {
            const bNum = parseInt(bm[1], 10);
            if (bNum > candidate) candidate = bNum;
          }
        }
      } catch (e) {
        // use candidate based on items
      }

      const formatted = `${p}-${String(candidate).padStart(3, '0')}`;
      setNewSku(formatted);
      return formatted;
    } catch (err) {
      console.error('Error al generar correlativo:', err);
      setNewSku(`${p}-001`);
    } finally {
      setGeneratingSku(false);
    }
  };

  const openCreateModal = () => {
    setShowCreateModal(true);
    handleNextSku(prefijo);
  };

  const handleCreateArticle = async (e) => {
    e.preventDefault();
    if (!newSku) {
      alert('Por favor genera o escribe un SKU.');
      return;
    }
    setSaving(true);
    try {
      await api.createArticulo({
        sku: newSku,
        ...formValues,
      });
      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
        setShowCreateModal(false);
        setNewSku('');
        fetchCatalogo();
      }, 1000);
    } catch (err) {
      alert('Error al crear artículo: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setEditValues({
      descripcion: item.descripcion || '',
      categoria: item.categoria || 'Consumibles',
      unidad: item.unidad || 'Unidad',
      origen: item.origen || 'Local',
      proveedor_pref: item.proveedor_pref || '',
      stock_inicial: item.stock_inicial ?? 0,
      stock_minimo: item.stock_minimo ?? 10,
      ultimo_conteo: item.ultimo_conteo !== undefined && item.ultimo_conteo !== '' ? item.ultimo_conteo : (item.stock_actual ?? 0),
      fecha_conteo: item.fecha_conteo || new Date().toISOString().split('T')[0],
    });
  };

  const handleKardexActionSubmit = async (e) => {
    e.preventDefault();
    if (!kardexSku) return;
    setSavingKardexAction(true);
    try {
      if (kardexTipoAccion === 'conteo') {
        const conteoNum = Number(kardexConteoFisico);
        if (isNaN(conteoNum)) {
          alert('Por favor ingrese un número válido para el conteo físico.');
          setSavingKardexAction(false);
          return;
        }

        // 1. Actualizar catálogo con último conteo físico y fecha
        await api.updateArticulo(kardexSku, {
          ultimo_conteo: conteoNum,
          fecha_conteo: kardexFechaConteo,
        });

        // 2. Si hay diferencia con el saldo calculado del kardex, asentar movimiento de Ajuste
        const saldoActual = Number(kardexData?.saldo_final ?? 0);
        const diff = conteoNum - saldoActual;
        if (diff !== 0) {
          try {
            await api.createMovimiento({
              fecha: kardexFechaConteo,
              tipo: diff > 0 ? 'Ajuste (+)' : 'Ajuste (-)',
              sku: kardexSku,
              cantidad: Math.abs(diff),
              taller_destino: 'Bodega Central',
              entregado_a: 'Auditoría Física en Taller',
              observaciones: kardexNotas || `Conteo físico directo: ${conteoNum} unid. (Ajuste: ${diff > 0 ? '+' : ''}${diff})`,
            });
          } catch (mErr) {
            console.warn('Nota: movimiento de ajuste registrado a nivel catálogo:', mErr);
          }
        }
      } else {
        // Entrada directa de material
        const cantEntrada = Number(kardexCantidadEntrada);
        if (isNaN(cantEntrada) || cantEntrada <= 0) {
          alert('La cantidad de entrada debe ser mayor a 0');
          setSavingKardexAction(false);
          return;
        }
        await api.createMovimiento({
          fecha: kardexFechaConteo,
          tipo: 'Ajuste (+)',
          sku: kardexSku,
          cantidad: cantEntrada,
          taller_destino: 'Bodega Central',
          entregado_a: 'Entrada Directa / Kardex',
          observaciones: kardexNotas || 'Ingreso directo de material registrado en Kardex',
        });
      }

      // Refrescar Kardex y Catálogo en vivo
      await openKardex(kardexSku);
      await fetchCatalogo();
      setShowKardexAdjust(false);
      setKardexConteoFisico('');
      setKardexNotas('');
      alert('¡Actualización de stock registrada con éxito!');
    } catch (err) {
      alert('Error al registrar en Kardex: ' + err.message);
    } finally {
      setSavingKardexAction(false);
    }
  };

  const handleUpdateArticle = async (e) => {
    e.preventDefault();
    if (!editingItem) return;
    setSavingEdit(true);
    try {
      await api.updateArticulo(editingItem.sku, editValues);
      setEditingItem(null);
      fetchCatalogo();
    } catch (err) {
      alert('Error al actualizar artículo: ' + err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  const categories = ['Todas', ...CATEGORIAS];

  const inactiveCount = items.filter((it) => !isSkuActivo(it)).length;

  const filteredItems = items.filter((item) => {
    const activo = isSkuActivo(item);
    if (!showInactive && !activo) return false;

    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      (item.sku || '').toLowerCase().includes(q) ||
      (item.descripcion || '').toLowerCase().includes(q) ||
      (item.proveedor_pref || '').toLowerCase().includes(q) ||
      (item.sku_anterior || '').toLowerCase().includes(q) ||
      (item.sustituido_por || '').toLowerCase().includes(q);
    const matchCat =
      categoryFilter === 'Todas' ||
      (item.categoria || '').toLowerCase().includes(categoryFilter.toLowerCase());
    return matchSearch && matchCat;
  });

  return (
    <div className="space-y-6">
      {lifecycleToast && (
        <div className="fixed top-5 right-5 z-50 bg-emerald-500 text-slate-950 font-bold px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 border border-emerald-400 text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{lifecycleToast}</span>
        </div>
      )}

      {/* Header and Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-100 flex items-center gap-2">
              <Boxes className="w-6 h-6 text-amber-500" />
              Catálogo Maestro Unificado
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              {total > 0 ? total : items.length} SKUs · Ciclo de vida SDD-015, bajas controladas, fusión atómica y Kardex en vivo
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowInactive((prev) => !prev)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                showInactive
                  ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                  : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
              title="Mostrar u ocultar SKUs INACTIVO, DESCONTINUADO y ARCHIVADO"
            >
              {showInactive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              <span>Mostrar inactivos y archivados</span>
              {inactiveCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-slate-950/70 font-mono text-[10px] text-amber-400">
                  {inactiveCount}
                </span>
              )}
            </button>

            <button
              onClick={openCreateModal}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nuevo Artículo
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-6 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por SKU, descripción o proveedor..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-800/80 border border-slate-700 rounded-xl pl-10 pr-4 py-2 text-xs text-slate-100 placeholder-slate-400 focus:outline-hidden focus:border-amber-500 transition-colors"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                  categoryFilter === cat
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/10'
                    : 'bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Table Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-slate-400 uppercase font-bold tracking-wider">
                <th className="py-3.5 px-4">SKU</th>
                <th className="py-3.5 px-4">Descripción</th>
                <th className="py-3.5 px-3">Categoría</th>
                <th className="py-3.5 px-3 text-right">Stock Inicial</th>
                <th className="py-3.5 px-3 text-right">Entradas</th>
                <th className="py-3.5 px-3 text-right">Salidas</th>
                <th className="py-3.5 px-3 text-right font-black text-amber-400">STOCK ACTUAL</th>
                <th className="py-3.5 px-3 text-right">PMP / Ref $</th>
                <th className="py-3.5 px-3 text-right">Valor $</th>
                <th className="py-3.5 px-3 text-center">Estado</th>
                <th className="py-3.5 px-4 text-center">Acciones CRUD</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              {loading ? (
                <tr>
                  <td colSpan="11" className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-amber-500 mb-2" />
                    Cargando catálogo maestro...
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan="11" className="py-12 text-center text-slate-500">
                    No se encontraron artículos con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const stockActual = Number(item.stock_actual ?? 0);
                  const stockMinimo = Number(item.stock_minimo ?? 0);
                  const isLow = stockActual <= stockMinimo;
                  const isOut = stockActual <= 0;
                  const activo = isSkuActivo(item);
                  const estadoCiclo = getSkuEstadoCiclo(item);
                  const isMerged = String(item.motivo_baja || '').toUpperCase() === 'DUPLICADO_FUSION';
                  const isGen = /^GEN-/i.test(String(item.sku || ''));

                  return (
                    <tr
                      key={item.sku}
                      className={`hover:bg-slate-800/50 transition-colors group ${
                        !activo ? 'opacity-75 bg-slate-950/40' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono font-bold text-amber-400 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <span className={!activo ? 'line-through text-slate-400' : ''}>
                            {item.sku}
                          </span>
                          {item.sustituido_por && (
                            <button
                              type="button"
                              onClick={() => {
                                setCategoryFilter('Todas');
                                setSearch(item.sustituido_por);
                              }}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 px-1.5 py-0.5 rounded w-fit cursor-pointer"
                              title={`Ir al SKU sucesor ${item.sustituido_por}`}
                            >
                              <ArrowRight className="w-2.5 h-2.5" />
                              {item.sustituido_por}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-100 max-w-xs" title={item.descripcion}>
                        <div className="truncate">{item.descripcion}</div>
                        {item.sku_anterior && (
                          <div className="text-[10px] text-slate-500 font-mono truncate">
                            Alias: {item.sku_anterior}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                        <Badge variant="default">{item.categoria}</Badge>
                      </td>
                      <td className="py-3 px-3 text-right text-slate-400 font-mono">
                        {item.stock_inicial ?? 0}
                      </td>
                      <td className="py-3 px-3 text-right text-sky-400 font-mono">
                        +{item.entradas_compras ?? 0}
                      </td>
                      <td className="py-3 px-3 text-right text-rose-400 font-mono">
                        -{item.salidas ?? 0}
                      </td>
                      <td className="py-3 px-3 text-right font-black text-sm font-mono">
                        <span
                          className={
                            isOut
                              ? 'text-rose-400'
                              : isLow
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }
                        >
                          {stockActual}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right text-slate-300 font-mono">
                        ${Number(item.pmp || item.precio_ref_neto || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right text-emerald-400 font-mono font-bold">
                        ${Number(item.valor_inventario || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {!activo ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                              estadoCiclo === 'DESCONTINUADO'
                                ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                : estadoCiclo === 'ARCHIVADO'
                                ? 'bg-slate-700/40 text-slate-300 border-slate-600/50'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            }`}
                            title={item.motivo_baja ? `Motivo: ${item.motivo_baja}` : estadoCiclo}
                          >
                            {estadoCiclo}
                          </span>
                        ) : isOut ? (
                          <Badge variant="danger">AGOTADO</Badge>
                        ) : isLow ? (
                          <Badge variant="warning">REORDEN</Badge>
                        ) : (
                          <Badge variant="success">NORMAL</Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5 relative">
                          {/* Edit button */}
                          <button
                            onClick={() => openEditModal(item)}
                            className="p-1.5 text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 rounded-lg transition-colors cursor-pointer border border-amber-500/20"
                            title="Editar artículo"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {/* Kardex button */}
                          <button
                            onClick={() => openKardex(item.sku)}
                            className="p-1.5 text-sky-400 hover:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 rounded-lg transition-colors cursor-pointer border border-sky-500/20"
                            title="Ver historial de Kardex"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>

                          {/* SDD-015: Menú de Ciclo de Vida (⋮) */}
                          {canManageLifecycle && (
                            <div
                              className="relative"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenMenuSku((prev) => (prev === item.sku ? null : item.sku))
                                }
                                className="p-1.5 text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer border border-slate-700"
                                title="Ciclo de vida del SKU (Baja / Sustitución / Fusión)"
                              >
                                <MoreVertical className="w-3.5 h-3.5" />
                              </button>

                              {openMenuSku === item.sku && (
                                <div className="absolute right-0 mt-1.5 w-56 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-30 py-1.5 text-left text-xs">
                                  {activo ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={isGen}
                                        onClick={() => {
                                          setOpenMenuSku(null);
                                          setBajaModalTab('descontinuar');
                                          setBajaModalItem(item);
                                        }}
                                        className="w-full px-3 py-2 hover:bg-slate-800 text-slate-200 flex items-center gap-2 disabled:opacity-40 cursor-pointer"
                                      >
                                        <Archive className="w-3.5 h-3.5 text-amber-400" />
                                        <span>Dar de baja / Sustituir</span>
                                      </button>

                                      {isAdmin && (
                                        <button
                                          type="button"
                                          disabled={isGen}
                                          onClick={() => {
                                            setOpenMenuSku(null);
                                            setMergeModalItem(item);
                                          }}
                                          className="w-full px-3 py-2 hover:bg-slate-800 text-sky-300 flex items-center gap-2 disabled:opacity-40 cursor-pointer"
                                        >
                                          <GitMerge className="w-3.5 h-3.5 text-sky-400" />
                                          <span>Fusionar con otro SKU</span>
                                        </button>
                                      )}

                                      <div className="my-1 border-t border-slate-800" />

                                      <button
                                        type="button"
                                        disabled={isGen}
                                        onClick={() => {
                                          setOpenMenuSku(null);
                                          setBajaModalTab('eliminar');
                                          setBajaModalItem(item);
                                        }}
                                        className="w-full px-3 py-2 hover:bg-rose-500/10 text-rose-300 flex items-center gap-2 disabled:opacity-40 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                                        <span>Eliminar (si 0 historial)</span>
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      {isAdmin && (
                                        <button
                                          type="button"
                                          disabled={isMerged || reactivatingSku === item.sku}
                                          onClick={() => {
                                            setOpenMenuSku(null);
                                            handleReactivarSku(item);
                                          }}
                                          className="w-full px-3 py-2 hover:bg-emerald-500/10 text-emerald-300 flex items-center gap-2 disabled:opacity-40 cursor-pointer"
                                          title={
                                            isMerged
                                              ? 'Un SKU fusionado (DUPLICADO_FUSION) no se puede reactivar'
                                              : 'Reactivar SKU a ACTIVO'
                                          }
                                        >
                                          <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
                                          <span>
                                            {isMerged ? 'Fusionado (irreversible)' : 'Reactivar SKU'}
                                          </span>
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuSku(null);
                                          setBajaModalTab('eliminar');
                                          setBajaModalItem(item);
                                        }}
                                        className="w-full px-3 py-2 hover:bg-rose-500/10 text-rose-300 flex items-center gap-2 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                                        <span>Verificar refs / Eliminar</span>
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Kardex */}
      <Modal
        isOpen={Boolean(kardexSku)}
        onClose={() => {
          setKardexSku(null);
          setShowKardexAdjust(false);
        }}
        title={`Kardex Cronológico — ${kardexSku}`}
        maxWidth="max-w-3xl"
      >
        {loadingKardex ? (
          <div className="py-12 text-center text-slate-400">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-amber-500 mb-2" />
            Reconstruyendo transacciones desde Google Sheets...
          </div>
        ) : kardexData ? (
          <div className="space-y-4">
            <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs text-slate-400">Artículo:</p>
                <p className="text-sm font-bold text-slate-100">{kardexData.descripcion || kardexSku}</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <p className="text-xs text-slate-400">Saldo Actual Calculado:</p>
                  <p className="text-lg font-black text-amber-400">{kardexData.saldo_final ?? 0} unid.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowKardexAdjust(!showKardexAdjust)}
                  className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded-xl font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>{showKardexAdjust ? 'Cerrar Ajuste' : 'Conteo Físico / Entrada'}</span>
                </button>
              </div>
            </div>

            {/* Panel de Ajuste Rápido / Conteo Físico a Mano */}
            {showKardexAdjust && (
              <form onSubmit={handleKardexActionSubmit} className="p-4 bg-amber-500/5 border border-amber-500/30 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-400 uppercase tracking-wide flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" /> Registrar Auditoría / Ajuste Inmediato
                  </span>
                  <div className="flex items-center gap-2 text-xs">
                    <label className="flex items-center gap-1 text-slate-300 cursor-pointer">
                      <input
                        type="radio"
                        name="kardexActionType"
                        checked={kardexTipoAccion === 'conteo'}
                        onChange={() => setKardexTipoAccion('conteo')}
                        className="accent-amber-500"
                      />
                      Conteo Físico Real (a mano)
                    </label>
                    <label className="flex items-center gap-1 text-slate-300 cursor-pointer ml-2">
                      <input
                        type="radio"
                        name="kardexActionType"
                        checked={kardexTipoAccion === 'entrada'}
                        onChange={() => setKardexTipoAccion('entrada')}
                        className="accent-amber-500"
                      />
                      Entrada Directa de Material
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {kardexTipoAccion === 'conteo' ? (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Cantidad Contada a Mano en Taller
                      </label>
                      <input
                        type="number"
                        step="any"
                        required
                        placeholder="Ej: 45"
                        value={kardexConteoFisico}
                        onChange={(e) => setKardexConteoFisico(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-amber-400 font-bold focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Cantidad que Ingresa
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        required
                        value={kardexCantidadEntrada}
                        onChange={(e) => setKardexCantidadEntrada(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-emerald-400 font-bold focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Fecha del Registro
                    </label>
                    <input
                      type="date"
                      required
                      value={kardexFechaConteo}
                      onChange={(e) => setKardexFechaConteo(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Observación / Responsable
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: Conteo físico bodega central"
                      value={kardexNotas}
                      onChange={(e) => setKardexNotas(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <p className="text-[11px] text-slate-400">
                    {kardexTipoAccion === 'conteo'
                      ? 'Actualiza el "Último conteo físico" en el Catálogo y genera el ajuste de auditoría correspondiente.'
                      : 'Registra un ingreso directo al inventario en los movimientos operativos.'}
                  </p>
                  <button
                    type="submit"
                    disabled={savingKardexAction}
                    className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg transition cursor-pointer flex items-center gap-1.5"
                  >
                    {savingKardexAction ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Guardando...
                      </>
                    ) : (
                      'Guardar y Actualizar Kardex'
                    )}
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 uppercase font-semibold">
                    <th className="py-2.5 px-3">Fecha</th>
                    <th className="py-2.5 px-3">Tipo / Doc</th>
                    <th className="py-2.5 px-3">Detalle / Destino</th>
                    <th className="py-2.5 px-3 text-right">Entrada</th>
                    <th className="py-2.5 px-3 text-right">Salida</th>
                    <th className="py-2.5 px-3 text-right font-bold text-amber-400">Saldo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/40">
                  <tr className="bg-slate-800/30 font-semibold">
                    <td className="py-2 px-3 text-slate-400">-</td>
                    <td className="py-2 px-3 text-amber-400">STOCK INICIAL</td>
                    <td className="py-2 px-3 text-slate-400">Apertura en Catálogo</td>
                    <td className="py-2 px-3 text-right text-sky-400">+{kardexData.stock_inicial ?? 0}</td>
                    <td className="py-2 px-3 text-right text-slate-500">-</td>
                    <td className="py-2 px-3 text-right text-amber-400">{kardexData.stock_inicial ?? 0}</td>
                  </tr>
                  {(kardexData.movimientos || []).map((m, idx) => (
                    <tr key={idx} className="hover:bg-slate-800/20">
                      <td className="py-2 px-3 text-slate-300 font-mono">{m.fecha}</td>
                      <td className="py-2 px-3 font-semibold text-slate-200">{m.tipo}</td>
                      <td className="py-2 px-3 text-slate-400 truncate max-w-xs">{m.origen_destino || m.detalle}</td>
                      <td className="py-2 px-3 text-right text-sky-400 font-mono">
                        {m.entrada ? `+${m.entrada}` : '-'}
                      </td>
                      <td className="py-2 px-3 text-right text-rose-400 font-mono">
                        {m.salida ? `-${m.salida}` : '-'}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-amber-400 font-mono">
                        {m.saldo}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <p className="text-slate-400 text-sm">No se encontraron movimientos registrados para este SKU.</p>
        )}
      </Modal>

      {/* Modal Nuevo Artículo (Create) */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Crear Nuevo Artículo en Catálogo Maestro"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreateArticle} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Prefijo de Familia
              </label>
              <select
                value={prefijo}
                onChange={(e) => {
                  const newP = e.target.value;
                  setPrefijo(newP);
                  handleNextSku(newP);
                  const catMap = {
                    ABR: 'Abrasivos',
                    CON: 'Consumibles y EPP',
                    EQU: 'Equipos y herramientas',
                    HER: 'Herrajes y accesorios',
                    MET: 'Metal y estructura',
                    PIN: 'Pintura y recubrimientos',
                    SEL: 'Selladores y adhesivos',
                    VID: 'Vidrio',
                    LIV: 'Construcción liviana',
                  };
                  setFormValues({ ...formValues, categoria: catMap[newP] || 'Consumibles y EPP' });
                }}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              >
                {FAMILIAS_PREFIJOS.map((f) => (
                  <option key={f.prefix} value={f.prefix}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-300">
                  SKU Generado
                </label>
                <button
                  type="button"
                  onClick={() => handleNextSku(prefijo)}
                  disabled={generatingSku}
                  className="text-[11px] text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${generatingSku ? 'animate-spin' : ''}`} /> Siguiente
                </button>
              </div>
              <input
                type="text"
                required
                value={newSku}
                onChange={(e) => setNewSku(e.target.value.toUpperCase())}
                placeholder="Ej: CON-020"
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono font-bold text-amber-400 focus:outline-hidden focus:border-amber-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Descripción Completa
            </label>
            <input
              type="text"
              required
              value={formValues.descripcion}
              onChange={(e) => setFormValues({ ...formValues, descripcion: e.target.value })}
              placeholder="Ej: Tornillo hexagonal 1/4 x 2 pulgadas"
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Unidad de Medida
              </label>
              <select
                value={formValues.unidad}
                onChange={(e) => setFormValues({ ...formValues, unidad: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              >
                {UNIDADES.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Proveedor Preferido
              </label>
              <select
                value={formValues.proveedor_pref}
                onChange={(e) => setFormValues({ ...formValues, proveedor_pref: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              >
                <option value="">-- Seleccionar Proveedor --</option>
                {PROVEEDORES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Stock Inicial
              </label>
              <input
                type="number"
                min="0"
                value={formValues.stock_inicial}
                onChange={(e) => setFormValues({ ...formValues, stock_inicial: Number(e.target.value) })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Stock Mínimo de Alerta
              </label>
              <input
                type="number"
                min="0"
                value={formValues.stock_minimo}
                onChange={(e) => setFormValues({ ...formValues, stock_minimo: Number(e.target.value) })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              />
            </div>
          </div>

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 cursor-pointer"
            >
              {saving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Guardando...
                </>
              ) : saveSuccess ? (
                <>
                  <Check className="w-4 h-4 text-emerald-950" /> ¡Guardado!
                </>
              ) : (
                'Guardar en Hoja de Cálculo'
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Editar Artículo (Update) */}
      <Modal
        isOpen={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        title={`Editar Artículo — ${editingItem?.sku}`}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleUpdateArticle} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Descripción
            </label>
            <input
              type="text"
              required
              value={editValues.descripcion || ''}
              onChange={(e) => setEditValues({ ...editValues, descripcion: e.target.value })}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Categoría
              </label>
              <select
                value={editValues.categoria || 'Consumibles y EPP'}
                onChange={(e) => setEditValues({ ...editValues, categoria: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              >
                {CATEGORIAS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Unidad
              </label>
              <select
                value={editValues.unidad || 'unidad'}
                onChange={(e) => setEditValues({ ...editValues, unidad: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              >
                {UNIDADES.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Proveedor Preferido
              </label>
              <input
                type="text"
                value={editValues.proveedor_pref || ''}
                onChange={(e) => setEditValues({ ...editValues, proveedor_pref: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Stock Mínimo de Alerta
              </label>
              <input
                type="number"
                min="0"
                value={editValues.stock_minimo ?? 0}
                onChange={(e) => setEditValues({ ...editValues, stock_minimo: Number(e.target.value) })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              />
            </div>
          </div>

          {/* Sección Inventario Físico / Conteo a Mano */}
          <div className="p-3.5 bg-amber-500/10 border border-amber-500/20 rounded-xl space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-bold text-amber-300 uppercase tracking-wide">
                Inventario Físico & Conteo a Mano
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Stock Inicial
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={editValues.stock_inicial ?? 0}
                  onChange={(e) => setEditValues({ ...editValues, stock_inicial: Number(e.target.value) })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-amber-300 mb-1">
                  Conteo Físico Real (a mano)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={editValues.ultimo_conteo ?? ''}
                  onChange={(e) => setEditValues({ ...editValues, ultimo_conteo: Number(e.target.value) })}
                  placeholder="Lo que hay en taller"
                  className="w-full bg-slate-900 border border-amber-500/50 rounded-lg px-3 py-1.5 text-xs text-amber-400 font-bold focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Fecha de Conteo
                </label>
                <input
                  type="date"
                  value={editValues.fecha_conteo || ''}
                  onChange={(e) => setEditValues({ ...editValues, fecha_conteo: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
            <p className="text-[10px] text-slate-400">
              * El "Conteo Físico Real" es la base que utiliza Google Sheets para recalcular el <strong>STOCK ACTUAL</strong> junto con los movimientos post-conteo.
            </p>
          </div>

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setEditingItem(null)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="flex items-center gap-2 px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 cursor-pointer"
            >
              {savingEdit ? 'Actualizando...' : 'Actualizar Cambios en Sheets'}
            </button>
          </div>
        </form>
      </Modal>

      {/* SDD-015: Modal Baja Controlada / Sustitución / Eliminación sin historial */}
      <SkuBajaModal
        isOpen={Boolean(bajaModalItem)}
        onClose={() => setBajaModalItem(null)}
        item={bajaModalItem}
        catalogoItems={items}
        userRole={userRole}
        initialTab={bajaModalTab}
        onCompleted={(_res, mode) => {
          fetchCatalogo();
          const msg =
            mode === 'eliminar'
              ? `✔ SKU ${bajaModalItem?.sku} eliminado (fila de captura limpiada).`
              : mode === 'descontinuar'
              ? `✔ SKU ${bajaModalItem?.sku} descontinuado con sucesor oficial.`
              : `✔ SKU ${bajaModalItem?.sku} inactivado correctamente.`;
          showToast(msg);
        }}
      />

      {/* SDD-015: Modal Fusión Atómica de Duplicados (Solo admin) */}
      <SkuMergeModal
        isOpen={Boolean(mergeModalItem)}
        onClose={() => setMergeModalItem(null)}
        origenItem={mergeModalItem}
        catalogoItems={items}
        onMerged={(res) => {
          fetchCatalogo();
          showToast(
            `✔ Fusión completada: ${res?.origen || mergeModalItem?.sku} → ${res?.destino || ''} (${res?.total_reasignado ?? 0} filas migradas).`
          );
        }}
      />
    </div>
  );
}
