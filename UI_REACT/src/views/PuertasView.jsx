import React, { useState, useEffect, useCallback } from 'react';
import {
  DoorOpen,
  Plus,
  Search,
  CheckCircle,
  Clock,
  Calendar,
  Building,
  RefreshCw,
  Edit2,
  ChevronDown,
  ChevronUp,
  Sliders,
  Paintbrush,
  Hammer,
  Truck,
  FileText,
  User,
  Sparkles,
  ExternalLink,
  Kanban,
  LayoutGrid,
  GripVertical,
  CheckCheck,
  Archive,
  RotateCcw,
  CheckCircle2,
  Radio,
} from 'lucide-react';
import { api, puertasAjustesApi, getVersions } from '../services/api';
import { useSmartPolling } from '../hooks/useSmartPolling';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { PuertaMedidasReportCard } from '../components/PuertaMedidasReportCard';
import { AjustesMedidasPuertaModal } from '../components/AjustesMedidasPuertaModal';
import {
  loadAjustesMedidasLocal,
  saveAjustesMedidasLocal,
  calcularInformeMedidasPuerta,
  parseTienePiso,
} from '../utils/medidasPuerta';
import { TALLERES } from '../config/constants';

const ESTADOS_PUERTA = [
  'Por fabricar',
  'En proceso',
  'En armado',
  'En pintura',
  'Listo para entrega',
  'Entregada',
];

export function PuertasView({ onOpenReqMetales } = {}) {
  const [loading, setLoading] = useState(true);
  const [puertas, setPuertas] = useState([]);
  const [search, setSearch] = useState('');
  const [filterEstado, setFilterEstado] = useState('Todos');
  const [filterTaller, setFilterTaller] = useState('Todos');

  // Modo de vista: 'kanban' (Drag & Drop) o 'grid'
  const [viewMode, setViewMode] = useState('kanban');

  // Control de Sprint y Entregas Archivadas (Estilo Trello)
  const [archivedSprintSkus, setArchivedSprintSkus] = useState(() => {
    try {
      const stored = localStorage.getItem('decorm_puertas_sprint_archivadas');
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      return [];
    }
  });
  const [showArchivedInKanban, setShowArchivedInKanban] = useState(false);
  const [filterSprint, setFilterSprint] = useState('todos'); // 'todos', 'activas', 'archivadas'
  const [showSprintModal, setShowSprintModal] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  // Drag & Drop State
  const [draggingSku, setDraggingSku] = useState(null);
  const [dragOverColumn, setDragOverColumn] = useState(null);

  // Tarjetas expandidas (acordeón dropdown)
  const [expandedCards, setExpandedCards] = useState({});

  // Modal Ajustes de Medidas (Parámetros de descuento: piso y grosor de tubo)
  const [ajustesMedidas, setAjustesMedidas] = useState(() => loadAjustesMedidasLocal());
  const [showAjustesModal, setShowAjustesModal] = useState(false);
  const [savingAjustes, setSavingAjustes] = useState(false);

  // Modal Nueva Puerta (Create)
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    sku_puerta: '',
    dia_entrega: 'Martes',
    cliente: '',
    modelo: 'LYNUX',
    posicion: 'Principal',
    unidades: 1,
    estado: 'Por fabricar',
    medidas: '2.15 x 1.50 m',
    tiene_piso: true,
    color: 'Negro mate',
    vidrio: 'Nevado',
    cerradura: 'WADFOW manillón',
    haladera: 'Cuadrada cromada plata',
    platina: 'Sin platina',
    chambrana: 'No',
    notas_tecnicas: '',
    taller: 'Santa Ana',
  });

  // Modal Editar Puerta (Update)
  const [editingPuerta, setEditingPuerta] = useState(null);
  const [editFormData, setEditFormData] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);

  // Actualización rápida de estado en tarjeta
  const [updatingSku, setUpdatingSku] = useState(null);

  const fetchPuertas = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPuertas({ pageSize: 150 });
      setPuertas(res.rows || []);
    } catch (err) {
      console.error('Error al cargar puertas:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Sincronización en tiempo real entre talleres vía Smart Polling (CacheService de GAS)
  const handleDomainChange = useCallback((changedDomains) => {
    if (changedDomains.includes('puertas')) {
      showToast('🔄 Cambios detectados en taller. Sincronizando agenda...');
      fetchPuertas();
    }
  }, [fetchPuertas]);

  const { isSyncing: isPollingSyncing } = useSmartPolling({
    domains: ['puertas'],
    fetchVersions: getVersions,
    onDomainChange: handleDomainChange,
    intervalMs: 25000,
    enabled: true,
  });

  useEffect(() => {
    fetchPuertas();
    puertasAjustesApi
      .get()
      .then((res) => {
        if (res?.parametros) {
          setAjustesMedidas(saveAjustesMedidasLocal(res.parametros));
        }
      })
      .catch(() => {});
  }, [fetchPuertas]);

  const handleSaveAjustesMedidas = async (nuevosParams) => {
    setSavingAjustes(true);
    try {
      const res = await puertasAjustesApi.save(nuevosParams);
      const saved = saveAjustesMedidasLocal(res?.parametros || nuevosParams);
      setAjustesMedidas(saved);
      setShowAjustesModal(false);
      showToast(
        res?.localFallback
          ? '✔ Parámetros guardados localmente (publica GAS v4.6 para sincronizar entre talleres).'
          : '✔ Parámetros de medidas guardados en Google Sheets (Config_Medidas_Puerta).'
      );
    } catch (err) {
      alert('Error al guardar parámetros de medidas: ' + err.message);
    } finally {
      setSavingAjustes(false);
    }
  };

  // Persistir SKUs archivados del sprint en localStorage
  useEffect(() => {
    try {
      localStorage.setItem('decorm_puertas_sprint_archivadas', JSON.stringify(archivedSprintSkus));
    } catch (e) {
      console.error('Error guardando sprint archivadas:', e);
    }
  }, [archivedSprintSkus]);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleCerrarSprintEntregas = () => {
    const entregadasActuales = puertas.filter(
      (p) => (p.estado || '').toLowerCase() === 'entregada' && !archivedSprintSkus.includes(p.sku_puerta)
    );

    if (entregadasActuales.length === 0) {
      alert('No hay puertas en estado "Entregada" pendientes de cerrar en este sprint.');
      return;
    }

    const nuevosSkus = entregadasActuales.map((p) => p.sku_puerta);
    setArchivedSprintSkus((prev) => Array.from(new Set([...prev, ...nuevosSkus])));
    setShowSprintModal(false);
    showToast(`✔ Sprint cerrado: ${nuevosSkus.length} puertas completadas y archivadas del tablero.`);
  };

  const handleUnarchivePuerta = (sku_puerta) => {
    setArchivedSprintSkus((prev) => prev.filter((s) => s !== sku_puerta));
    showToast(`✔ Puerta ${sku_puerta} devuelta al tablero Kanban.`);
  };

  const toggleExpand = (sku) => {
    setExpandedCards((prev) => ({
      ...prev,
      [sku]: !prev[sku],
    }));
  };

  // Cambio directo de estado
  const handleQuickStatusChange = async (sku_puerta, nuevoEstado) => {
    if (!sku_puerta || !nuevoEstado) return;
    setUpdatingSku(sku_puerta);

    // Al editar o mover de estado, desarchivar automáticamente para que vuelva al tablero
    if (archivedSprintSkus.includes(sku_puerta)) {
      setArchivedSprintSkus((prev) => prev.filter((s) => s !== sku_puerta));
    }

    // Optimistic update
    setPuertas((prev) =>
      prev.map((p) => (p.sku_puerta === sku_puerta ? { ...p, estado: nuevoEstado } : p))
    );

    try {
      await api.updatePuerta(sku_puerta, { estado: nuevoEstado });
      showToast(`✔ Estado de ${sku_puerta} actualizado a "${nuevoEstado}".`);
    } catch (err) {
      console.error('Error al actualizar estado:', err);
      alert('No se pudo guardar el estado en Sheets: ' + err.message);
      fetchPuertas(); // Revert
    } finally {
      setUpdatingSku(null);
    }
  };

  // Drag and Drop handlers
  const handleDragStart = (e, sku) => {
    setDraggingSku(sku);
    e.dataTransfer.setData('text/plain', sku);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEnd = () => {
    setDraggingSku(null);
    setDragOverColumn(null);
  };

  const handleDragOver = (e, columnEstado) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverColumn !== columnEstado) {
      setDragOverColumn(columnEstado);
    }
  };

  const handleDropOnColumn = async (e, columnEstado) => {
    e.preventDefault();
    setDragOverColumn(null);
    const sku = e.dataTransfer.getData('text/plain') || draggingSku;
    if (!sku) return;

    const puerta = puertas.find((p) => p.sku_puerta === sku);
    if (!puerta || puerta.estado === columnEstado) return;

    // Ejecutar cambio de estado
    await handleQuickStatusChange(sku, columnEstado);
  };

  const handleCreatePuerta = async (e) => {
    e.preventDefault();
    if (!formData.sku_puerta) {
      alert('Debe ingresar un código SKU para la puerta (ej: DEC-26-015).');
      return;
    }
    setSaving(true);
    try {
      const inf = calcularInformeMedidasPuerta(
        formData.medidas,
        formData.tiene_piso,
        ajustesMedidas
      );
      const payload = {
        ...formData,
        tiene_piso: formData.tiene_piso ? 'SI' : 'NO',
        medidas_fabricacion: inf.valido ? inf.salida.medidas_fabricacion : '',
      };
      await api.createPuerta(payload);
      setShowModal(false);
      fetchPuertas();
      showToast(`✔ Puerta ${formData.sku_puerta} registrada en Agenda de Producción.`);
    } catch (err) {
      alert('Error al registrar puerta: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (p) => {
    setEditingPuerta(p);
    setEditFormData({
      cliente: p.cliente || '',
      modelo: p.modelo || '',
      taller: p.taller || 'Santa Ana',
      estado: p.estado || 'En proceso',
      posicion: p.posicion || 'Principal',
      unidades: p.unidades ?? 1,
      dia_entrega: p.dia_entrega || 'Martes',
      medidas: p.medidas || '',
      tiene_piso: parseTienePiso(p.tiene_piso),
      color: p.color || '',
      vidrio: p.vidrio || 'No',
      cerradura: p.cerradura || '',
      haladera: p.haladera || '',
      platina: p.platina || 'Sin platina',
      chambrana: p.chambrana || 'No',
      notas_tecnicas: p.notas_tecnicas || '',
    });
  };

  const handleUpdatePuerta = async (e) => {
    e.preventDefault();
    if (!editingPuerta?.sku_puerta) return;
    setSavingEdit(true);
    try {
      const inf = calcularInformeMedidasPuerta(
        editFormData.medidas,
        editFormData.tiene_piso,
        ajustesMedidas
      );
      const payload = {
        ...editFormData,
        tiene_piso: editFormData.tiene_piso ? 'SI' : 'NO',
        medidas_fabricacion: inf.valido ? inf.salida.medidas_fabricacion : '',
      };
      await api.updatePuerta(editingPuerta.sku_puerta, payload);
      
      // Si se editó el estado o datos de una puerta archivada, desarchivarla si el usuario cambió el estado
      if (editFormData.estado && editFormData.estado.toLowerCase() !== 'entregada') {
        setArchivedSprintSkus((prev) => prev.filter((s) => s !== editingPuerta.sku_puerta));
      }

      setEditingPuerta(null);
      fetchPuertas();
      showToast(`✔ Especificaciones de ${editingPuerta.sku_puerta} actualizadas.`);
    } catch (err) {
      alert('Error al actualizar puerta: ' + err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  const getStatusColor = (estado) => {
    const est = (estado || '').toLowerCase();
    if (est.includes('entregad')) {
      return {
        badge: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
        select: 'text-emerald-400 border-emerald-500/30 bg-emerald-950/40',
        colHeader: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
        dot: 'bg-emerald-400',
        icon: CheckCircle,
      };
    }
    if (est.includes('listo')) {
      return {
        badge: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
        select: 'text-cyan-400 border-cyan-500/30 bg-cyan-950/40',
        colHeader: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300',
        dot: 'bg-cyan-400',
        icon: Truck,
      };
    }
    if (est.includes('pintura')) {
      return {
        badge: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
        select: 'text-purple-400 border-purple-500/30 bg-purple-950/40',
        colHeader: 'border-purple-500/40 bg-purple-500/10 text-purple-300',
        dot: 'bg-purple-400',
        icon: Paintbrush,
      };
    }
    if (est.includes('armado')) {
      return {
        badge: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
        select: 'text-amber-400 border-amber-500/30 bg-amber-950/40',
        colHeader: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
        dot: 'bg-amber-400',
        icon: Hammer,
      };
    }
    if (est.includes('proceso')) {
      return {
        badge: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
        select: 'text-orange-400 border-orange-500/30 bg-orange-950/40',
        colHeader: 'border-orange-500/40 bg-orange-500/10 text-orange-300',
        dot: 'bg-orange-400',
        icon: Clock,
      };
    }
    return {
      badge: 'bg-slate-700/20 text-slate-400 border-slate-700/30',
      select: 'text-slate-300 border-slate-700 bg-slate-900',
      colHeader: 'border-slate-700 bg-slate-800/60 text-slate-300',
      dot: 'bg-slate-500',
      icon: Clock,
    };
  };

  const filteredPuertas = puertas.filter((p) => {
    const s = search.toLowerCase();
    const matchSearch =
      (p.sku_puerta || '').toLowerCase().includes(s) ||
      (p.cliente || '').toLowerCase().includes(s) ||
      (p.modelo || '').toLowerCase().includes(s) ||
      (p.taller || '').toLowerCase().includes(s) ||
      (p.color || '').toLowerCase().includes(s);

    const matchEstado =
      filterEstado === 'Todos' ||
      (p.estado || '').toLowerCase().includes(filterEstado.toLowerCase());

    const matchTaller =
      filterTaller === 'Todos' ||
      (p.taller || '').toLowerCase().includes(filterTaller.toLowerCase());

    // En vista Cuadrícula, filtro de Sprint:
    if (viewMode === 'grid') {
      const isArchived = archivedSprintSkus.includes(p.sku_puerta);
      if (filterSprint === 'activas' && isArchived) return false;
      if (filterSprint === 'archivadas' && !isArchived) return false;
    }

    return matchSearch && matchEstado && matchTaller;
  });

  // Render Card Component (reusable in both Kanban and Grid)
  const renderPuertaCard = (p, isKanbanItem = false) => {
    const isExpanded = Boolean(expandedCards[p.sku_puerta]);
    const isUpdatingThis = updatingSku === p.sku_puerta;
    const isBeingDragged = draggingSku === p.sku_puerta;
    const currentStatus = p.estado || 'Por fabricar';
    const statusConfig = getStatusColor(currentStatus);
    const isArchivedInSprint = archivedSprintSkus.includes(p.sku_puerta);

    return (
      <div
        key={p.sku_puerta}
        draggable={true}
        onDragStart={(e) => handleDragStart(e, p.sku_puerta)}
        onDragEnd={handleDragEnd}
        className={`bg-slate-900 border rounded-2xl p-4 shadow-xl transition-all flex flex-col justify-between group relative overflow-hidden cursor-grab active:cursor-grabbing ${
          isBeingDragged
            ? 'opacity-40 scale-95 border-amber-500/80 shadow-amber-500/20'
            : isArchivedInSprint
            ? 'border-emerald-500/30 bg-slate-900/90'
            : 'border-slate-800 hover:border-slate-700'
        } ${isKanbanItem ? 'mb-3' : ''}`}
      >
        {/* Barra lateral de color de taller */}
        <div
          className={`absolute left-0 top-0 bottom-0 w-1 ${
            (p.taller || '').toLowerCase().includes('sonsonate')
              ? 'bg-sky-500'
              : (p.taller || '').toLowerCase().includes('santa ana')
              ? 'bg-amber-500'
              : 'bg-emerald-500'
          }`}
        />

        <div>
          {/* Encabezado: Handle drag + SKU + Dropdown de Estado */}
          <div className="flex items-center justify-between gap-1.5 mb-2.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <GripVertical className="w-3.5 h-3.5 text-slate-600 group-hover:text-slate-400 transition" />
              <span className="font-mono font-black text-xs text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-md">
                {p.sku_puerta}
              </span>
              {isArchivedInSprint && (
                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-950/80 text-emerald-300 border border-emerald-500/30 flex items-center gap-0.5" title="Completada y archivada en sprint anterior">
                  <Archive className="w-2.5 h-2.5" />
                  Sprint Cerrado
                </span>
              )}
            </div>

            {/* Selector de Estado */}
            <div className="relative flex items-center">
              <select
                value={currentStatus}
                disabled={isUpdatingThis}
                onChange={(e) => handleQuickStatusChange(p.sku_puerta, e.target.value)}
                className={`text-[10px] font-bold rounded-md px-2 py-0.5 border transition cursor-pointer focus:outline-none appearance-none pr-5 ${statusConfig.select}`}
                title="Cambiar estado"
              >
                {ESTADOS_PUERTA.map((st) => (
                  <option key={st} value={st} className="bg-slate-900 text-slate-100">
                    {st}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3 h-3 absolute right-1 pointer-events-none opacity-70" />
              {isUpdatingThis && (
                <RefreshCw className="w-3 h-3 animate-spin text-amber-400 absolute -left-4" />
              )}
            </div>
          </div>

          {/* Cliente y Modelo */}
          <h3 className="text-xs sm:text-sm font-bold text-slate-100 truncate" title={p.cliente}>
            {p.cliente || 'Cliente no especificado'}
          </h3>
          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
            <span className="text-[11px] font-semibold text-slate-300">
              {p.modelo || 'Modelo estándar'}
            </span>
            <span className="text-[9px] px-1 py-0.2 rounded bg-slate-800 text-slate-400 font-mono">
              {p.posicion || 'Principal'}
            </span>
            {p.vidrio && p.vidrio !== 'No' && (
              <span className="text-[9px] px-1.5 py-0.2 rounded bg-sky-500/10 text-sky-300 border border-sky-500/20 font-semibold" title={`Vidrio: ${p.vidrio}`}>
                Vidrio: {p.vidrio}
              </span>
            )}
            {p.platina && p.platina !== 'Sin platina' && p.platina !== 'No' && (
              <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 font-semibold" title={`Platina: ${p.platina}`}>
                Platina: {p.platina}
              </span>
            )}
          </div>

          {/* Datos Resumidos */}
          <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="p-1.5 bg-slate-950/70 rounded-lg border border-slate-800/80">
              <span className="text-[9px] text-slate-500 block uppercase font-bold">Medidas</span>
              <span className="font-semibold text-slate-200 truncate block">
                {p.medidas || 'Estándar'}
              </span>
            </div>

            <div className="p-1.5 bg-slate-950/70 rounded-lg border border-slate-800/80">
              <span className="text-[9px] text-slate-500 block uppercase font-bold">Taller</span>
              <span className="font-semibold text-sky-400 truncate block">
                {p.taller || 'Santa Ana'}
              </span>
            </div>

            <div className="p-1.5 bg-slate-950/70 rounded-lg border border-slate-800/80">
              <span className="text-[9px] text-slate-500 block uppercase font-bold">Color</span>
              <span className="font-semibold text-slate-200 truncate block">
                {p.color || '-'}
              </span>
            </div>

            <div className="p-1.5 bg-slate-950/70 rounded-lg border border-slate-800/80">
              <span className="text-[9px] text-slate-500 block uppercase font-bold">Entrega</span>
              <span className="font-semibold text-amber-300 font-mono truncate block">
                {p.dia_entrega || '-'}
              </span>
            </div>
          </div>

          {/* Acordeón de Detalles Técnicos */}
          {isExpanded && (
            <div className="mt-2.5 p-2.5 bg-slate-950 rounded-xl border border-slate-800/90 space-y-1.5 text-[11px] animate-in fade-in duration-150">
              {(() => {
                const infCard = calcularInformeMedidasPuerta(
                  p.medidas,
                  p.tiene_piso,
                  ajustesMedidas
                );
                if (!infCard.valido) return null;
                return (
                  <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[10px] space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-300 uppercase">
                        Queda (Fabricación)
                      </span>
                      <span
                        className={`px-1.5 py-0.2 rounded font-bold border ${
                          infCard.tiene_piso
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {infCard.tiene_piso
                          ? `Con piso (-${infCard.descuentos.alto_cm} cm)`
                          : `Sin piso (-${infCard.descuentos.alto_cm} cm)`}
                      </span>
                    </div>
                    <div className="font-mono font-black text-emerald-200">
                      Alto {infCard.salida.alto_cm} cm × Ancho {infCard.salida.ancho_cm} cm
                      <span className="text-emerald-400/75 font-normal">
                        {' '}
                        (Tubo -{infCard.descuentos.ancho_cm} cm)
                      </span>
                    </div>
                  </div>
                );
              })()}
              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                <div>
                  <span className="text-slate-500 block">Vidrio:</span>
                  <span className="font-semibold text-slate-200">{p.vidrio || 'No'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Platina:</span>
                  <span className="font-semibold text-amber-300">{p.platina || 'Sin platina'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Chambrana:</span>
                  <span className="font-semibold text-slate-200">{p.chambrana || 'No'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Cerradura:</span>
                  <span className="font-semibold text-slate-200">{p.cerradura || 'Sin detalle'}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-500 block">Haladera:</span>
                  <span className="font-semibold text-slate-200">{p.haladera || 'Sin detalle'}</span>
                </div>
              </div>

              {p.notas_tecnicas && (
                <div className="pt-1.5 border-t border-slate-800 text-[10px]">
                  <span className="text-amber-400 font-semibold block mb-0.5">Notas Técnicas:</span>
                  <p className="text-slate-300 bg-slate-900/80 p-1.5 rounded font-mono text-[9px] leading-relaxed">
                    {p.notas_tecnicas}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer de Tarjeta */}
        <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={() => toggleExpand(p.sku_puerta)}
            className="flex items-center gap-1 text-[10px] font-semibold text-amber-400 hover:text-amber-300 transition cursor-pointer"
          >
            {isExpanded ? (
              <>
                <ChevronUp className="w-3 h-3" /> Menos
              </>
            ) : (
              <>
                <ChevronDown className="w-3 h-3" /> Detalles
              </>
            )}
          </button>

          <div className="flex items-center gap-1.5">
            {isArchivedInSprint && (
              <button
                type="button"
                onClick={() => handleUnarchivePuerta(p.sku_puerta)}
                className="px-2 py-0.5 text-[10px] text-amber-400 hover:text-amber-300 font-bold bg-amber-500/10 hover:bg-amber-500/20 rounded-md border border-amber-500/20 transition cursor-pointer flex items-center gap-1"
                title="Devolver al tablero Kanban activo"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Al Tablero</span>
              </button>
            )}
            <span className="text-[10px] text-slate-500 font-mono">
              Cant: <strong className="text-slate-200">{p.unidades || 1}</strong>
            </span>
            {onOpenReqMetales && (
              <button
                type="button"
                onClick={() => onOpenReqMetales(p.sku_puerta)}
                className="p-1 text-teal-400 hover:text-teal-300 bg-teal-500/10 hover:bg-teal-500/20 rounded-md transition cursor-pointer border border-teal-500/30"
                title="Material metálico de esta puerta (SDD-016)"
              >
                <Hammer className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={() => openEditModal(p)}
              className="p-1 text-slate-400 hover:text-amber-400 bg-slate-800 hover:bg-slate-700 rounded-md transition cursor-pointer border border-slate-700"
              title="Editar puerta"
            >
              <Edit2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  const deliveredActiveCount = puertas.filter(
    (p) => (p.estado || '').toLowerCase() === 'entregada' && !archivedSprintSkus.includes(p.sku_puerta)
  ).length;

  const entregadasPendientesCierre = puertas.filter(
    (p) => (p.estado || '').toLowerCase() === 'entregada' && !archivedSprintSkus.includes(p.sku_puerta)
  );

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 bg-emerald-500 text-slate-950 font-bold px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 border border-emerald-400 animate-fade-in">
          <CheckCircle2 className="w-5 h-5" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header and Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-100 flex items-center gap-2">
              <span className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                <DoorOpen className="w-6 h-6" />
              </span>
              Agenda de Puertas en Producción
              <span className="text-xs font-bold bg-amber-500/20 text-amber-300 px-2.5 py-0.5 rounded-full border border-amber-500/30">
                Arrastrar y Soltar
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Tablero interactivo: arrastra y suelta tarjetas entre estados para actualizar el flujo de taller en Google Sheets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Toggle de Vista: Kanban vs Grid */}
            <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  viewMode === 'kanban'
                    ? 'bg-amber-500 text-slate-950 shadow-md'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Tablero Kanban con arrastrar y soltar"
              >
                <Kanban className="w-3.5 h-3.5" />
                <span>Tablero</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-amber-500 text-slate-950 shadow-md'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Vista en cuadrícula"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Cuadrícula</span>
              </button>
            </div>

            {/* Botón Completar Entregas / Cerrar Sprint (Estilo Trello) */}
            {deliveredActiveCount > 0 && (
              <button
                onClick={() => setShowSprintModal(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-emerald-600/25 transition cursor-pointer"
                title="Cerrar sprint de entregas: archiva del tablero para iniciar el nuevo ciclo en 0"
              >
                <CheckCheck className="w-4 h-4" />
                <span>Completar Entregas ({deliveredActiveCount})</span>
              </button>
            )}

            {/* Indicador de Smart Polling (CacheService GAS) */}
            <div
              className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] text-slate-300 font-mono"
              title="Sincronización en tiempo real entre talleres vía CacheService"
            >
              <span className={`w-2 h-2 rounded-full ${isPollingSyncing ? 'bg-amber-400 animate-ping' : 'bg-emerald-400'}`} />
              <span className="hidden sm:inline">{isPollingSyncing ? 'Sincronizando...' : 'En vivo (Talleres)'}</span>
            </div>

            <button
              type="button"
              onClick={() => setShowAjustesModal(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
              title="Configurar descuentos de alto (con/sin piso) y ancho de tubo"
            >
              <Sliders className="w-4 h-4 text-amber-400" />
              <span>Ajustes de Medidas</span>
            </button>

            <button
              onClick={() => setShowModal(true)}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva Puerta</span>
            </button>
            <button
              onClick={fetchPuertas}
              disabled={loading}
              className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-xl border border-slate-700 transition cursor-pointer"
              title="Refrescar agenda"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-400' : ''}`} />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-5 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por código (DEC-26-...), cliente, modelo..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-800/80 border border-slate-700 rounded-xl pl-10 pr-4 py-2 text-xs text-slate-100 placeholder-slate-400 focus:outline-none focus:border-amber-500 transition-colors"
            />
          </div>

          {/* Filtros horizontales desplazables en móvil (< 768px) */}
          <div className="md:hidden space-y-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
              {['Todos', 'Santa Ana', 'Sonsonate', 'Taller Central'].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterTaller(t)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border shrink-0 transition cursor-pointer ${
                    filterTaller === t
                      ? 'bg-sky-500 text-slate-950 border-sky-400'
                      : 'bg-slate-950 text-slate-300 border-slate-800'
                  }`}
                >
                  {t === 'Todos' ? 'Todos talleres' : t}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
              {['Todos', ...ESTADOS_PUERTA].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilterEstado(st)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border shrink-0 transition cursor-pointer ${
                    filterEstado === st
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-950 text-slate-300 border-slate-800'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="hidden md:flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5 bg-slate-800/60 border border-slate-700 rounded-xl px-2.5 py-1">
              <Building className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={filterTaller}
                onChange={(e) => setFilterTaller(e.target.value)}
                className="bg-transparent text-slate-200 text-xs font-semibold focus:outline-none cursor-pointer"
              >
                <option value="Todos" className="bg-slate-900">Todos los Talleres</option>
                <option value="Santa Ana" className="bg-slate-900">Santa Ana</option>
                <option value="Sonsonate" className="bg-slate-900">Sonsonate</option>
                <option value="Taller Central" className="bg-slate-900">Taller Central</option>
              </select>
            </div>

            {viewMode === 'grid' && (
              <>
                <div className="flex items-center gap-1.5 bg-slate-800/60 border border-slate-700 rounded-xl px-2.5 py-1">
                  <Sliders className="w-3.5 h-3.5 text-slate-400" />
                  <select
                    value={filterEstado}
                    onChange={(e) => setFilterEstado(e.target.value)}
                    className="bg-transparent text-slate-200 text-xs font-semibold focus:outline-none cursor-pointer"
                  >
                    <option value="Todos" className="bg-slate-900">Todos los Estados</option>
                    {ESTADOS_PUERTA.map((st) => (
                      <option key={st} value={st} className="bg-slate-900">
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5 bg-slate-800/60 border border-slate-700 rounded-xl px-2.5 py-1">
                  <Archive className="w-3.5 h-3.5 text-slate-400" />
                  <select
                    value={filterSprint}
                    onChange={(e) => setFilterSprint(e.target.value)}
                    className="bg-transparent text-slate-200 text-xs font-semibold focus:outline-none cursor-pointer"
                  >
                    <option value="todos" className="bg-slate-900">Todas (Histórico)</option>
                    <option value="activas" className="bg-slate-900">Solo Activas en Tablero</option>
                    <option value="archivadas" className="bg-slate-900">Solo Entregadas Archivadas</option>
                  </select>
                </div>
              </>
            )}

            <span className="text-[11px] text-slate-400 font-mono ml-2">
              {filteredPuertas.length} {filteredPuertas.length === 1 ? 'puerta' : 'puertas'}
            </span>
          </div>
        </div>
      </div>

      {/* VISTA MÓVIL (< 768px): TARJETAS APILADAS SIN SCROLL HORIZONTAL */}
      <div className="md:hidden space-y-3">
        {loading && puertas.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl py-10 text-center text-xs text-slate-400">
            Cargando puertas...
          </div>
        ) : filteredPuertas.filter((p) =>
            filterEstado === 'Todos'
              ? true
              : (p.estado || 'Por fabricar').toLowerCase() === filterEstado.toLowerCase()
          ).length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl py-10 text-center text-xs text-slate-500">
            No hay puertas con estos filtros.
          </div>
        ) : (
          filteredPuertas
            .filter((p) =>
              filterEstado === 'Todos'
                ? true
                : (p.estado || 'Por fabricar').toLowerCase() === filterEstado.toLowerCase()
            )
            .map((p) => renderPuertaCard(p))
        )}
      </div>

      {/* VISTA ESCRITORIO (>= 768px): KANBAN / GRID INTACTO */}
      <div className="hidden md:block">
      {viewMode === 'kanban' ? (
        <div className="overflow-x-auto pb-4">
          <div className="min-w-[1200px] grid grid-cols-6 gap-3.5 items-start">
            {ESTADOS_PUERTA.map((colEstado) => {
              const statusCfg = getStatusColor(colEstado);
              const ColIcon = statusCfg.icon;
              const isEntregadaCol = colEstado.toLowerCase() === 'entregada';

              const allItemsInCol = filteredPuertas.filter(
                (p) => (p.estado || 'Por fabricar').toLowerCase() === colEstado.toLowerCase()
              );
              const activeItemsInCol = isEntregadaCol
                ? allItemsInCol.filter((p) => !archivedSprintSkus.includes(p.sku_puerta))
                : allItemsInCol;
              const archivedItemsInCol = isEntregadaCol
                ? allItemsInCol.filter((p) => archivedSprintSkus.includes(p.sku_puerta))
                : [];

              const itemsInCol = isEntregadaCol
                ? (showArchivedInKanban ? allItemsInCol : activeItemsInCol)
                : allItemsInCol;

              const isOverThis = dragOverColumn === colEstado;

              return (
                <div
                  key={colEstado}
                  onDragOver={(e) => handleDragOver(e, colEstado)}
                  onDragLeave={() => setDragOverColumn(null)}
                  onDrop={(e) => handleDropOnColumn(e, colEstado)}
                  className={`rounded-2xl p-3 border transition-all flex flex-col min-h-[500px] ${
                    isOverThis
                      ? 'border-amber-500/80 bg-amber-500/[0.08] shadow-lg shadow-amber-500/10'
                      : 'border-slate-800/80 bg-slate-950/60'
                  }`}
                >
                  {/* Encabezado de Columna */}
                  <div className={`p-2.5 rounded-xl border mb-3 flex items-center justify-between gap-1.5 ${statusCfg.colHeader}`}>
                    <div className="flex items-center gap-1.5 truncate">
                      <ColIcon className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-[11px] font-bold uppercase tracking-wider truncate">
                        {colEstado}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isEntregadaCol && activeItemsInCol.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowSprintModal(true)}
                          className="px-2 py-0.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[10px] shadow transition cursor-pointer flex items-center gap-1"
                          title="Cerrar sprint de entregas: archiva del tablero y abre nuevo ciclo en 0"
                        >
                          <CheckCheck className="w-3 h-3" />
                          <span>Cerrar</span>
                        </button>
                      )}
                      <span className="w-5 h-5 rounded-full bg-slate-950/60 font-mono font-bold text-[10px] flex items-center justify-center shrink-0">
                        {isEntregadaCol && !showArchivedInKanban ? activeItemsInCol.length : itemsInCol.length}
                      </span>
                    </div>
                  </div>

                  {/* Widget informativo de Sprint Cerrado (Estilo Trello) */}
                  {isEntregadaCol && archivedItemsInCol.length > 0 && (
                    <div className="mb-3 p-2 rounded-xl bg-emerald-950/50 border border-emerald-500/30 text-center">
                      <div className="flex items-center justify-between text-[10px] text-emerald-400 font-semibold">
                        <span className="flex items-center gap-1">
                          <Archive className="w-3 h-3 text-emerald-400" />
                          {archivedItemsInCol.length} archivadas (Sprint)
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowArchivedInKanban(!showArchivedInKanban)}
                          className="text-[10px] underline hover:text-emerald-300 font-bold cursor-pointer"
                        >
                          {showArchivedInKanban ? 'Ocultar' : 'Ver'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Zona de Drop y Tarjetas */}
                  <div className="flex-1 space-y-3">
                    {itemsInCol.length === 0 ? (
                      isEntregadaCol && archivedItemsInCol.length > 0 && !showArchivedInKanban ? (
                        <div className="h-36 border-2 border-dashed border-emerald-500/20 rounded-xl flex flex-col items-center justify-center text-slate-500 text-[11px] text-center p-3">
                          <CheckCircle className="w-6 h-6 text-emerald-400 mb-1.5 opacity-80" />
                          <span className="font-bold text-slate-200">Sprint Cerrado</span>
                          <span className="text-[10px] text-slate-400 mt-0.5">
                            {archivedItemsInCol.length} puertas completadas
                          </span>
                          <span className="text-[9px] text-slate-500 mt-1">
                            Listo para nuevo lote de entregas
                          </span>
                        </div>
                      ) : (
                        <div className="h-32 border-2 border-dashed border-slate-800/80 rounded-xl flex items-center justify-center text-slate-600 text-[11px] text-center p-2">
                          <span>Arrastra una puerta aquí</span>
                        </div>
                      )
                    ) : (
                      itemsInCol.map((p) => renderPuertaCard(p, true))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* VISTA 2: CUADRÍCULA */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {loading ? (
            <div className="col-span-full py-16 text-center text-slate-400">
              <RefreshCw className="w-8 h-8 animate-spin mx-auto text-amber-500 mb-3" />
              Cargando agenda de puertas...
            </div>
          ) : filteredPuertas.length === 0 ? (
            <div className="col-span-full py-16 text-center text-slate-500 bg-slate-900/40 border border-slate-800 rounded-2xl p-8">
              <DoorOpen className="w-10 h-10 mx-auto text-slate-600 mb-2 opacity-50" />
              <p className="text-sm font-semibold">No se encontraron puertas con los filtros seleccionados.</p>
            </div>
          ) : (
            filteredPuertas.map((p) => renderPuertaCard(p, false))
          )}
        </div>
      )}
      </div>

      {/* Modal Nueva Puerta (Create) */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title="Crear Nueva Puerta en Agenda de Producción"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreatePuerta} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                SKU Puerta (Código)
              </label>
              <input
                type="text"
                required
                placeholder="Ej: DEC-26-015"
                value={formData.sku_puerta}
                onChange={(e) => setFormData({ ...formData, sku_puerta: e.target.value.toUpperCase() })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 font-mono font-bold text-amber-400 focus:outline-none focus:border-amber-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-300 mb-1">
                Nombre del Cliente / Proyecto
              </label>
              <input
                type="text"
                required
                placeholder="Nombre completo del cliente"
                value={formData.cliente}
                onChange={(e) => setFormData({ ...formData, cliente: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Modelo</label>
              <input
                type="text"
                placeholder="Ej: LYNUX, NIRYX, ANDRÓMEDA"
                value={formData.modelo}
                onChange={(e) => setFormData({ ...formData, modelo: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Posición</label>
              <input
                type="text"
                placeholder="Ej: Principal, Interior"
                value={formData.posicion}
                onChange={(e) => setFormData({ ...formData, posicion: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Taller Asignado</label>
              <select
                value={formData.taller}
                onChange={(e) => setFormData({ ...formData, taller: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none cursor-pointer"
              >
                <option value="Santa Ana">Santa Ana</option>
                <option value="Sonsonate">Sonsonate</option>
                <option value="Taller Central">Taller Central</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Estado Inicial</label>
              <select
                value={formData.estado}
                onChange={(e) => setFormData({ ...formData, estado: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-amber-400 font-bold focus:outline-none cursor-pointer"
              >
                {ESTADOS_PUERTA.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Medidas</label>
              <input
                type="text"
                placeholder="Ej: 2.15 x 1.50 m"
                value={formData.medidas}
                onChange={(e) => setFormData({ ...formData, medidas: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Día / Fecha Entrega</label>
              <input
                type="text"
                placeholder="Ej: Martes o 2026-11-25"
                value={formData.dia_entrega}
                onChange={(e) => setFormData({ ...formData, dia_entrega: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
              />
            </div>
          </div>

          {/* Check de Piso + Informe en tiempo real: Cómo entra → Cómo queda */}
          <PuertaMedidasReportCard
            medidas={formData.medidas}
            tienePiso={formData.tiene_piso}
            onChangeTienePiso={(val) => setFormData({ ...formData, tiene_piso: val })}
            ajustes={ajustesMedidas}
            onOpenAjustes={() => setShowAjustesModal(true)}
            onCopySuccess={(msg) => showToast(msg)}
            onInjectIntoNotas={(inf) =>
              setFormData((prev) => ({
                ...prev,
                notas_tecnicas: prev.notas_tecnicas
                  ? `${prev.notas_tecnicas}\n${inf.informe_texto}`
                  : inf.informe_texto,
              }))
            }
          />

          {/* Datalists de Vidrio y Platina */}
          <datalist id="vidrio-options">
            <option value="Nevado" />
            <option value="Oscuro normal" />
            <option value="Claro 5mm" />
            <option value="Espejo" />
            <option value="Reflejante" />
            <option value="Bronce" />
            <option value="No" />
            <option value="Por confirmar" />
          </datalist>

          <datalist id="platina-options">
            <option value="Sin platina" />
            <option value='Platina 1" x 1/8"' />
            <option value='Platina 1 1/2" x 1/8"' />
            <option value='Platina 2" x 1/8"' />
            <option value="Platina decorativa" />
            <option value="Platina reforzada" />
            <option value="Por confirmar" />
          </datalist>

          <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
            <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wide block">
              Especificaciones de Herrería, Vidrio y Cerrajería
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Color / Acabado</label>
                <input
                  type="text"
                  placeholder="Ej: Negro mate"
                  value={formData.color}
                  onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Vidrio</label>
                <input
                  type="text"
                  list="vidrio-options"
                  placeholder="Ej: Nevado, Oscuro"
                  value={formData.vidrio}
                  onChange={(e) => setFormData({ ...formData, vidrio: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Chambrana</label>
                <input
                  type="text"
                  placeholder="Ej: 17 cm, No"
                  value={formData.chambrana}
                  onChange={(e) => setFormData({ ...formData, chambrana: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Cerradura</label>
                <input
                  type="text"
                  placeholder="Ej: WADFOW manillón"
                  value={formData.cerradura}
                  onChange={(e) => setFormData({ ...formData, cerradura: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Haladera</label>
                <input
                  type="text"
                  placeholder="Ej: Tubular plata"
                  value={formData.haladera}
                  onChange={(e) => setFormData({ ...formData, haladera: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Platina</label>
                <input
                  type="text"
                  list="platina-options"
                  placeholder='Ej: Platina 1" x 1/8", Sin platina'
                  value={formData.platina}
                  onChange={(e) => setFormData({ ...formData, platina: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Unidades</label>
                <input
                  type="number"
                  min="1"
                  value={formData.unidades}
                  onChange={(e) => setFormData({ ...formData, unidades: Number(e.target.value) })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs font-mono font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Notas Técnicas</label>
              <textarea
                rows={2}
                placeholder="Instrucciones para taller..."
                value={formData.notas_tecnicas}
                onChange={(e) => setFormData({ ...formData, notas_tecnicas: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl font-bold shadow-lg shadow-amber-500/20 cursor-pointer flex items-center gap-1.5"
            >
              {saving ? 'Guardando en Sheets...' : 'Crear Puerta en Agenda'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Editar Puerta (Update) */}
      <Modal
        isOpen={Boolean(editingPuerta)}
        onClose={() => setEditingPuerta(null)}
        title={`Editar Especificaciones — ${editingPuerta?.sku_puerta}`}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleUpdatePuerta} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-300 mb-1">Cliente</label>
              <input
                type="text"
                required
                value={editFormData.cliente || ''}
                onChange={(e) => setEditFormData({ ...editFormData, cliente: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Estado</label>
              <select
                value={editFormData.estado || 'En proceso'}
                onChange={(e) => setEditFormData({ ...editFormData, estado: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-amber-400 font-bold focus:outline-none cursor-pointer"
              >
                {ESTADOS_PUERTA.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Modelo</label>
              <input
                type="text"
                value={editFormData.modelo || ''}
                onChange={(e) => setEditFormData({ ...editFormData, modelo: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Taller</label>
              <select
                value={editFormData.taller || 'Santa Ana'}
                onChange={(e) => setEditFormData({ ...editFormData, taller: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 cursor-pointer"
              >
                <option value="Santa Ana">Santa Ana</option>
                <option value="Sonsonate">Sonsonate</option>
                <option value="Taller Central">Taller Central</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Día de Entrega</label>
              <input
                type="text"
                value={editFormData.dia_entrega || ''}
                onChange={(e) => setEditFormData({ ...editFormData, dia_entrega: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
              />
            </div>
          </div>

          <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
            <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wide block">
              Especificaciones de Fabricación
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Medidas</label>
                <input
                  type="text"
                  value={editFormData.medidas || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, medidas: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Color / Acabado</label>
                <input
                  type="text"
                  value={editFormData.color || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, color: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Vidrio</label>
                <input
                  type="text"
                  list="vidrio-options"
                  placeholder="Ej: Nevado, Oscuro"
                  value={editFormData.vidrio || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, vidrio: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Chambrana</label>
                <input
                  type="text"
                  value={editFormData.chambrana || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, chambrana: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
                />
              </div>
            </div>

            {/* Check de Piso + Informe en tiempo real en modal de edición */}
            <PuertaMedidasReportCard
              medidas={editFormData.medidas}
              tienePiso={editFormData.tiene_piso}
              onChangeTienePiso={(val) => setEditFormData({ ...editFormData, tiene_piso: val })}
              ajustes={ajustesMedidas}
              onOpenAjustes={() => setShowAjustesModal(true)}
              onCopySuccess={(msg) => showToast(msg)}
              onInjectIntoNotas={(inf) =>
                setEditFormData((prev) => ({
                  ...prev,
                  notas_tecnicas: prev.notas_tecnicas
                    ? `${prev.notas_tecnicas}\n${inf.informe_texto}`
                    : inf.informe_texto,
                }))
              }
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Cerradura</label>
                <input
                  type="text"
                  value={editFormData.cerradura || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, cerradura: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Haladera</label>
                <input
                  type="text"
                  value={editFormData.haladera || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, haladera: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Platina</label>
                <input
                  type="text"
                  list="platina-options"
                  placeholder='Ej: Platina 1" x 1/8", Sin platina'
                  value={editFormData.platina || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, platina: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Notas Técnicas</label>
              <textarea
                rows={2}
                value={editFormData.notas_tecnicas || ''}
                onChange={(e) => setEditFormData({ ...editFormData, notas_tecnicas: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs"
              />
            </div>
          </div>

          <div className="pt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800">
            {onOpenReqMetales && editingPuerta?.sku_puerta ? (
              <button
                type="button"
                onClick={() => {
                  const skuP = editingPuerta.sku_puerta;
                  setEditingPuerta(null);
                  onOpenReqMetales(skuP);
                }}
                className="px-3.5 py-2 bg-teal-500/15 hover:bg-teal-500/25 text-teal-300 border border-teal-500/40 rounded-xl font-bold cursor-pointer flex items-center gap-1.5"
              >
                <Hammer className="w-3.5 h-3.5" />
                <span>Material Metálico (SDD-016)</span>
              </button>
            ) : (
              <div />
            )}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setEditingPuerta(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl font-bold shadow-lg shadow-amber-500/20 cursor-pointer"
              >
                {savingEdit ? 'Actualizando...' : 'Guardar Cambios en Sheets'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal Cerrar Sprint de Entregas (Estilo Trello) */}
      <Modal
        isOpen={showSprintModal}
        onClose={() => setShowSprintModal(false)}
        title="Cerrar Sprint de Entregas (Completar Ciclo)"
        maxWidth="max-w-lg"
      >
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-slate-100 text-sm">
                ¿Completar y archivar {entregadasPendientesCierre.length} puertas entregadas?
              </h4>
              <p className="text-slate-300 mt-1 leading-relaxed">
                Al cerrar el sprint, estas puertas se <strong>archivarán del tablero Kanban</strong> para iniciar el nuevo ciclo de fabricación y entrega con la columna en 0.
              </p>
              <div className="mt-2.5 p-2 bg-slate-950/60 rounded-lg border border-slate-800 text-[11px] text-amber-400">
                📌 <strong>100% disponibles en Cuadrícula:</strong> Seguirán mostrándose en la vista Cuadrícula con todo su historial. Si cambias el estado de alguna de ellas, volverá automáticamente al tablero.
              </div>
            </div>
          </div>

          {/* Lista previa de puertas a cerrar */}
          <div>
            <span className="text-[11px] font-bold text-slate-400 block mb-1.5 uppercase tracking-wider">
              Puertas en este sprint ({entregadasPendientesCierre.length}):
            </span>
            <div className="max-h-48 overflow-y-auto divide-y divide-slate-800 bg-slate-950 rounded-xl border border-slate-800 p-2 font-mono">
              {entregadasPendientesCierre.map((p) => (
                <div key={p.sku_puerta} className="py-2 px-2 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded text-[10px] border border-amber-500/20">
                      {p.sku_puerta}
                    </span>
                    <span className="text-slate-200 font-sans font-medium">{p.cliente}</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-sans">{p.modelo} · {p.taller}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setShowSprintModal(false)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleCerrarSprintEntregas}
              className="px-5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold rounded-xl shadow-lg shadow-emerald-600/25 flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Confirmar y Cerrar Sprint</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal Espacio de Ajustes de Parámetros de Medidas */}
      <AjustesMedidasPuertaModal
        isOpen={showAjustesModal}
        onClose={() => setShowAjustesModal(false)}
        ajustes={ajustesMedidas}
        onSave={handleSaveAjustesMedidas}
        saving={savingAjustes}
      />
    </div>
  );
}

export default PuertasView;
