import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Hammer,
  Search,
  RefreshCw,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Copy,
  FileSpreadsheet,
  FileText,
  Edit2,
  Trash2,
  History,
  CheckSquare,
  Square,
  Layers,
  X,
  MessageSquare,
  Save,
  LayoutGrid,
  Table2,
  Clock,
  Wrench,
  ArrowRight,
  PackageCheck,
  ListChecks,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import {
  api,
  reqMetalApi,
  getVersions,
  isSkuActivo,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useSmartPolling } from '../hooks/useSmartPolling';
import SearchableSkuSelect from '../components/SearchableSkuSelect';

const USOS = ['Marco', 'Hoja', 'Refuerzo', 'Cerco-forro', 'Otro'];

const ESTADOS_FABRICACION_CANON = ['Por fabricar', 'En proceso', 'En armado'];
const ESTADOS_FABRICACION_NORM = ['POR FABRICAR', 'EN PROCESO', 'EN ARMADO', 'ARMADO'];

function normalizarEstado(estado) {
  return String(estado || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

function isPuertaEnFabricacion(estado) {
  return ESTADOS_FABRICACION_NORM.includes(normalizarEstado(estado));
}

function getEstadoCanonico(estado) {
  const n = normalizarEstado(estado);
  if (n === 'POR FABRICAR') return 'Por fabricar';
  if (n === 'EN PROCESO') return 'En proceso';
  if (n === 'EN ARMADO' || n === 'ARMADO') return 'En armado';
  return String(estado || 'Sin estado').trim();
}

function getEstadoBadgeStyle(estado) {
  const canon = getEstadoCanonico(estado);
  if (canon === 'Por fabricar') {
    return {
      pill: 'bg-slate-800/90 text-slate-200 border-slate-600/70',
      dot: 'bg-slate-300',
      label: 'Por fabricar',
    };
  }
  if (canon === 'En proceso') {
    return {
      pill: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
      dot: 'bg-orange-400',
      label: 'En proceso',
    };
  }
  if (canon === 'En armado') {
    return {
      pill: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
      dot: 'bg-amber-400',
      label: 'En armado',
    };
  }
  return {
    pill: 'bg-slate-800 text-slate-400 border-slate-700',
    dot: 'bg-slate-500',
    label: canon,
  };
}

const EMPTY_FORM = {
  req_id: '',
  draft_id: '',
  sku: '',
  material: '',
  cantidad: '1',
  unidad: 'barra 6 m',
  uso: 'Marco',
  nota: '',
  confirmada: true,
};

function formatResumenUnidades(mapObj) {
  const entries = Object.entries(mapObj || {}).filter(([, v]) => Number(v) > 0);
  if (!entries.length) return 'Sin líneas';
  return entries
    .map(([u, v]) => `${Number(Number(v).toFixed(2))} ${u}`)
    .join(' · ');
}

export function ReqMetalesView({ initialPuertaSku = '' }) {
  const { user } = useAuth();
  const role = user?.role || 'lectura';
  const puedeEditar = ['admin', 'compras', 'taller'].includes(role);
  const puedeAnular = ['admin', 'compras'].includes(role);
  const puedeExportar = ['admin', 'compras', 'bodega'].includes(role);

  const [loading, setLoading] = useState(true);
  const [puertasRaw, setPuertasRaw] = useState([]);
  const [catalogoRaw, setCatalogoRaw] = useState([]);
  const [lineasRaw, setLineasRaw] = useState([]);
  const [ultimaExportPorPuerta, setUltimaExportPorPuerta] = useState({});
  const [pedidosHistorial, setPedidosHistorial] = useState([]);
  const [resumenGeneralBackend, setResumenGeneralBackend] = useState(null);

  // Modo principal de pantalla: 'CAPTURA' | 'GENERAL'
  const [modoVista, setModoVista] = useState('CAPTURA');
  const [formatoGeneral, setFormatoGeneral] = useState('TARJETAS'); // 'TARJETAS' | 'TABLA'

  // Filtros y selección
  const [filtroTaller, setFiltroTaller] = useState('TODOS');
  const [filtroEstado, setFiltroEstado] = useState('TODOS');
  const [filtroAsignacion, setFiltroAsignacion] = useState('TODAS'); // 'TODAS' | 'CON_METALES' | 'SIN_METALES'
  const [busqueda, setBusqueda] = useState('');
  const [puertaActivaId, setPuertaActivaId] = useState(initialPuertaSku || '');
  const [seleccionadas, setSeleccionadas] = useState(
    initialPuertaSku ? [initialPuertaSku] : []
  );
  const [tabSalida, setTabSalida] = useState('INDIVIDUAL'); // 'INDIVIDUAL' | 'CONSOLIDADO' | 'HISTORIAL'

  // Borrador local por puerta (staging antes de pulsar "Guardar Registro")
  const [borradorPorPuerta, setBorradorPorPuerta] = useState({});

  // Formulario captura / edición
  const [modoLibre, setModoLibre] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [loadingBom, setLoadingBom] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const fetchAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [pRes, cRes, rRes, pedRes, genRes] = await Promise.all([
        api.getPuertas({ pageSize: 500 }).catch(() => ({ rows: [] })),
        api.getCatalogo({ pageSize: 500 }).catch(() => ({ rows: [] })),
        reqMetalApi.list().catch(() => ({ items: [], ultima_exportacion_por_puerta: {} })),
        reqMetalApi.pedidosList().catch(() => ({ items: [] })),
        reqMetalApi.resumenGeneral({ solo_etapa_fabricacion: true }).catch(() => null),
      ]);

      setPuertasRaw(pRes?.rows || []);
      setCatalogoRaw(cRes?.rows || []);
      setLineasRaw(rRes?.items || []);
      setUltimaExportPorPuerta(
        rRes?.ultima_exportacion_por_puerta ||
          genRes?.ultima_exportacion_por_puerta ||
          {}
      );
      setPedidosHistorial(pedRes?.items || []);
      setResumenGeneralBackend(genRes && Array.isArray(genRes.puertas) ? genRes : null);
    } catch (err) {
      console.error('Error cargando SDD-016 Req_Metales:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (initialPuertaSku) {
      setPuertaActivaId(initialPuertaSku);
      setModoVista('CAPTURA');
      setSeleccionadas((prev) =>
        prev.includes(initialPuertaSku) ? prev : [...prev, initialPuertaSku]
      );
    }
  }, [initialPuertaSku]);

  // Smart Polling para sincronización entre talleres y compras
  const handleDomainChange = useCallback(
    (changed) => {
      if (changed.includes('reqmetales') || changed.includes('puertas')) {
        fetchAll(true);
      }
    },
    [fetchAll]
  );

  useSmartPolling({
    domains: ['reqmetales', 'puertas'],
    fetchVersions: getVersions,
    onDomainChange: handleDomainChange,
    intervalMs: 30000,
    enabled: true,
  });

  // 1. Puertas estrictamente en etapas de fabricación: Por fabricar, En proceso, En armado
  const puertasFabricacionBase = useMemo(() => {
    return puertasRaw.filter((p) => {
      const pid = String(p.sku_puerta || '').trim();
      if (!pid) return false;
      if (isPuertaEnFabricacion(p.estado)) return true;
      return Boolean(initialPuertaSku && pid === initialPuertaSku);
    });
  }, [puertasRaw, initialPuertaSku]);

  // Contadores por etapa de fabricación
  const conteoPorEstado = useMemo(() => {
    const counts = { 'Por fabricar': 0, 'En proceso': 0, 'En armado': 0 };
    puertasFabricacionBase.forEach((p) => {
      const canon = getEstadoCanonico(p.estado);
      if (counts[canon] !== undefined) counts[canon] += 1;
    });
    return counts;
  }, [puertasFabricacionBase]);

  // Puertas filtradas por búsqueda, taller y estado
  const puertas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return puertasFabricacionBase.filter((p) => {
      const pid = String(p.sku_puerta || '').trim();
      if (filtroTaller !== 'TODOS' && String(p.taller || '').trim() !== filtroTaller) {
        return false;
      }
      if (
        filtroEstado !== 'TODOS' &&
        normalizarEstado(p.estado) !== normalizarEstado(filtroEstado)
      ) {
        return false;
      }
      if (q) {
        return (
          pid.toLowerCase().includes(q) ||
          String(p.cliente || '').toLowerCase().includes(q) ||
          String(p.modelo || '').toLowerCase().includes(q) ||
          String(p.taller || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [puertasFabricacionBase, filtroTaller, filtroEstado, busqueda]);

  // Catálogo filtrado a metales activos (SDD-015 + SDD-016)
  const metalesCatalogo = useMemo(() => {
    return catalogoRaw.filter((c) => {
      if (!isSkuActivo(c)) return false;
      const sku = String(c.sku || '').toUpperCase();
      const cat = String(c.categoria || '').toLowerCase();
      return sku.startsWith('MET-') || cat.includes('metal') || cat.includes('estructura');
    });
  }, [catalogoRaw]);

  const puertaActiva = useMemo(() => {
    if (puertaActivaId) {
      const match = puertas.find((p) => p.sku_puerta === puertaActivaId);
      if (match) return match;
      const fallback = puertasFabricacionBase.find((p) => p.sku_puerta === puertaActivaId);
      if (fallback) return fallback;
    }
    return puertas[0] || null;
  }, [puertas, puertasFabricacionBase, puertaActivaId]);

  const lineasActivas = useMemo(
    () =>
      lineasRaw.filter(
        (l) => String(l.estado || 'Activa').trim().toUpperCase() !== 'ANULADA'
      ),
    [lineasRaw]
  );

  const lineasPuertaActiva = useMemo(() => {
    if (!puertaActiva) return [];
    return lineasActivas.filter((l) => l.puerta_id === puertaActiva.sku_puerta);
  }, [lineasActivas, puertaActiva]);

  // Borrador local de la puerta activa
  const borradorActual = useMemo(() => {
    if (!puertaActiva) return [];
    return borradorPorPuerta[puertaActiva.sku_puerta] || [];
  }, [borradorPorPuerta, puertaActiva]);

  const totalBorradoresGlobales = useMemo(() => {
    return Object.values(borradorPorPuerta).reduce((acc, arr) => acc + (arr?.length || 0), 0);
  }, [borradorPorPuerta]);

  // Detectar si una puerta fue modificada después de la última exportación (R-07)
  const isPuertaModificadaPostExport = useCallback(
    (pid) => {
      const lastExp = ultimaExportPorPuerta[pid];
      if (!lastExp) return false;
      return lineasActivas.some(
        (l) => l.puerta_id === pid && String(l.modificado_en || '') > String(lastExp)
      );
    },
    [ultimaExportPorPuerta, lineasActivas]
  );

  // Subtotales individuales agrupados por unidad (incluye guardadas + borrador para vista previa en vivo)
  const subtotalesIndividual = useMemo(() => {
    const combinadas = [...lineasPuertaActiva, ...borradorActual];
    return combinadas.reduce((acc, l) => {
      const u = String(l.unidad || 'unidad').trim();
      acc[u] = Math.round(((acc[u] || 0) + (Number(l.cantidad) || 0)) * 100) / 100;
      return acc;
    }, {});
  }, [lineasPuertaActiva, borradorActual]);

  // Vista General unificada (usa respuesta directa del backend reqmetal.resumenGeneral si existe, con espejo local reactivo)
  const vistaGeneralData = useMemo(() => {
    const basePuertas =
      resumenGeneralBackend?.puertas && resumenGeneralBackend.puertas.length > 0
        ? resumenGeneralBackend.puertas
        : puertasFabricacionBase.map((p) => {
            const pid = p.sku_puerta;
            const lns = lineasActivas.filter((l) => l.puerta_id === pid);
            const resumenU = {};
            let conf = 0;
            let pend = 0;
            lns.forEach((l) => {
              const u = String(l.unidad || 'unidad').trim();
              resumenU[u] = Math.round(((resumenU[u] || 0) + Number(l.cantidad || 0)) * 100) / 100;
              if (String(l.confirmada || '').toUpperCase() === 'SI') conf++;
              else pend++;
            });
            return {
              puerta_id: pid,
              cliente: p.cliente || '',
              modelo: p.modelo || '',
              taller: p.taller || '',
              estado: p.estado || '',
              medidas: p.medidas || '',
              color: p.color || '',
              dia_entrega: p.dia_entrega || '',
              unidades: Number(p.unidades || 1),
              lineas: lns,
              total_lineas: lns.length,
              confirmadas: conf,
              pendientes_confirmar: pend,
              resumen_unidades: resumenU,
              resumen_unidades_texto: formatResumenUnidades(resumenU),
              modificado_post_export: isPuertaModificadaPostExport(pid),
            };
          });

    const q = busqueda.trim().toLowerCase();
    const filtradas = basePuertas.filter((p) => {
      if (!isPuertaEnFabricacion(p.estado)) return false;
      if (filtroTaller !== 'TODOS' && String(p.taller || '').trim() !== filtroTaller) return false;
      if (
        filtroEstado !== 'TODOS' &&
        normalizarEstado(p.estado) !== normalizarEstado(filtroEstado)
      ) {
        return false;
      }
      if (filtroAsignacion === 'CON_METALES' && (p.lineas?.length || 0) === 0) return false;
      if (filtroAsignacion === 'SIN_METALES' && (p.lineas?.length || 0) > 0) return false;
      if (q) {
        const matchDoor =
          String(p.puerta_id || '').toLowerCase().includes(q) ||
          String(p.cliente || '').toLowerCase().includes(q) ||
          String(p.modelo || '').toLowerCase().includes(q) ||
          String(p.taller || '').toLowerCase().includes(q);
        const matchMetal = (p.lineas || []).some(
          (l) =>
            String(l.sku || '').toLowerCase().includes(q) ||
            String(l.material || '').toLowerCase().includes(q) ||
            String(l.uso || '').toLowerCase().includes(q) ||
            String(l.nota || '').toLowerCase().includes(q)
        );
        return matchDoor || matchMetal;
      }
      return true;
    });

    const totalesGlobalesUnidad = {};
    let conMetales = 0;
    let sinMetales = 0;
    let totalLineas = 0;
    let lineasPendientes = 0;
    const flatRows = [];

    filtradas.forEach((p) => {
      const lns = p.lineas || [];
      if (lns.length > 0) conMetales++;
      else sinMetales++;
      totalLineas += lns.length;
      lns.forEach((l) => {
        const u = String(l.unidad || 'unidad').trim();
        const cant = Number(l.cantidad || 0);
        totalesGlobalesUnidad[u] = Math.round(((totalesGlobalesUnidad[u] || 0) + cant) * 100) / 100;
        if (String(l.confirmada || '').toUpperCase() !== 'SI') lineasPendientes++;
        flatRows.push({
          ...l,
          puerta_id: p.puerta_id,
          cliente: p.cliente,
          modelo: p.modelo,
          taller: p.taller,
          estado_puerta: p.estado,
          dia_entrega: p.dia_entrega,
        });
      });
    });

    return {
      puertas: filtradas,
      flatRows,
      totalesGlobalesUnidad,
      kpis: {
        total_puertas: filtradas.length,
        con_metales: conMetales,
        sin_metales: sinMetales,
        total_lineas: totalLineas,
        lineas_pendientes: lineasPendientes,
      },
    };
  }, [
    resumenGeneralBackend,
    puertasFabricacionBase,
    lineasActivas,
    busqueda,
    filtroTaller,
    filtroEstado,
    filtroAsignacion,
    isPuertaModificadaPostExport,
  ]);

  // Consolidado reactivo para 1..N puertas
  const consolidado = useMemo(() => {
    const setIds = new Set(seleccionadas);
    const mapa = {};
    const totalesUnidad = {};

    lineasActivas
      .filter((l) => setIds.has(l.puerta_id))
      .forEach((l) => {
        const sku = String(l.sku || 'NUEVO').trim().toUpperCase();
        const material = String(l.material || '').trim();
        const unidad = String(l.unidad || 'unidad').trim();
        const key = `${sku !== 'NUEVO' ? sku : material.toUpperCase()}|${unidad.toLowerCase()}`;
        const cant = Number(l.cantidad) || 0;
        const conf = String(l.confirmada || '').trim().toUpperCase() === 'SI';

        if (!mapa[key]) {
          mapa[key] = {
            key,
            sku,
            material,
            unidad,
            porPuerta: {},
            total: 0,
            confirmado: 0,
          };
        }
        mapa[key].porPuerta[l.puerta_id] =
          Math.round(((mapa[key].porPuerta[l.puerta_id] || 0) + cant) * 100) / 100;
        mapa[key].total = Math.round((mapa[key].total + cant) * 100) / 100;
        if (conf) {
          mapa[key].confirmado = Math.round((mapa[key].confirmado + cant) * 100) / 100;
        }
        totalesUnidad[unidad] = Math.round(((totalesUnidad[unidad] || 0) + cant) * 100) / 100;
      });

    const filas = Object.values(mapa).sort((a, b) =>
      a.material.localeCompare(b.material, 'es')
    );
    return {
      filas,
      totalesUnidad,
      sinConfirmar: filas.filter((f) => f.total - f.confirmado > 0).length,
    };
  }, [lineasActivas, seleccionadas]);

  const togglePuerta = (id) => {
    setSeleccionadas((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSelectCatalogoMetal = (sku, item) => {
    if (!sku || !item) {
      setForm((f) => ({ ...f, sku: '', material: '' }));
      return;
    }
    setModoLibre(false);
    setForm((f) => ({
      ...f,
      sku: item.sku,
      material: item.descripcion || item.sku,
      unidad: item.unidad_compra || item.unidad || 'barra 6 m',
    }));
  };

  // Agregar línea al borrador local (o actualizar si se está editando una línea existente en Sheets)
  const handleAgregarALista = async (e) => {
    e.preventDefault();
    if (!puertaActiva) return;
    if (!form.material.trim()) {
      showToast('Selecciona o escribe el material metálico antes de agregar.', 'error');
      return;
    }
    const cantNum = Number(form.cantidad);
    if (!(cantNum > 0)) {
      showToast('La cantidad debe ser mayor a 0.', 'error');
      return;
    }

    const pid = puertaActiva.sku_puerta;

    // Caso A: Edición de una línea ya guardada en Sheets -> actualizar en backend
    if (form.req_id) {
      setSaving(true);
      try {
        await reqMetalApi.upsert(pid, {
          req_id: form.req_id,
          sku: modoLibre ? 'NUEVO' : form.sku || 'NUEVO',
          material: form.material.trim(),
          cantidad: cantNum,
          unidad: form.unidad.trim() || 'barra 6 m',
          uso: form.uso,
          nota: form.nota.trim(),
          confirmada: form.confirmada,
        });
        setForm(EMPTY_FORM);
        setModoLibre(false);
        await fetchAll(true);
        showToast(`✔ Línea ${form.req_id} actualizada en Sheets.`);
      } catch (err) {
        showToast(err?.message || 'Error al actualizar la línea.', 'error');
      } finally {
        setSaving(false);
      }
      return;
    }

    // Caso B: Línea nueva o edición de borrador -> encolar en borrador local para guardado por lote
    const nuevaLineaDraft = {
      draft_id: form.draft_id || `DRAFT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      puerta_id: pid,
      sku: modoLibre ? 'NUEVO' : form.sku || 'NUEVO',
      material: form.material.trim(),
      cantidad: Math.round(cantNum * 100) / 100,
      unidad: form.unidad.trim() || 'barra 6 m',
      uso: form.uso,
      nota: form.nota.trim(),
      confirmada: form.confirmada ? 'SI' : 'NO',
    };

    setBorradorPorPuerta((prev) => {
      const current = prev[pid] || [];
      const next = form.draft_id
        ? current.map((d) => (d.draft_id === form.draft_id ? nuevaLineaDraft : d))
        : [...current, nuevaLineaDraft];
      return { ...prev, [pid]: next };
    });

    setForm(EMPTY_FORM);
    setModoLibre(false);
    setTabSalida('INDIVIDUAL');
    showToast(
      form.draft_id
        ? '✔ Especificación actualizada en la lista. Pulsa "Guardar Registro" para confirmar en Sheets.'
        : `✔ "${nuevaLineaDraft.material}" agregado a la lista. Pulsa "Guardar Registro" al finalizar.`,
      'info'
    );
  };

  const handleQuitarBorrador = (pid, draftId) => {
    setBorradorPorPuerta((prev) => {
      const next = (prev[pid] || []).filter((d) => d.draft_id !== draftId);
      const copy = { ...prev };
      if (next.length === 0) delete copy[pid];
      else copy[pid] = next;
      return copy;
    });
  };

  // Botón principal "Guardar Registro": persiste todas las líneas asignadas en Google Sheets vía reqmetal.saveBatch
  const handleGuardarRegistroBatch = async () => {
    if (!puertaActiva || !puedeEditar) return;
    const pid = puertaActiva.sku_puerta;

    // Si el usuario tiene algo cargado en el formulario y aún no pulsó "+ Agregar a la lista", incluirlo automáticamente
    const lineasAGuardar = [...(borradorPorPuerta[pid] || [])];
    if (!form.req_id && !form.draft_id && form.material.trim() && Number(form.cantidad) > 0) {
      lineasAGuardar.push({
        sku: modoLibre ? 'NUEVO' : form.sku || 'NUEVO',
        material: form.material.trim(),
        cantidad: Math.round(Number(form.cantidad) * 100) / 100,
        unidad: form.unidad.trim() || 'barra 6 m',
        uso: form.uso,
        nota: form.nota.trim(),
        confirmada: form.confirmada ? 'SI' : 'NO',
      });
    }

    if (lineasAGuardar.length === 0) {
      showToast('Agrega al menos un material metálico antes de guardar el registro.', 'error');
      return;
    }

    setSavingBatch(true);
    try {
      const payloadLineas = lineasAGuardar.map((l) => ({
        sku: l.sku,
        material: l.material,
        cantidad: Number(l.cantidad),
        unidad: l.unidad,
        uso: l.uso,
        nota: l.nota || '',
        confirmada: l.confirmada === 'SI' || l.confirmada === true,
      }));

      try {
        await reqMetalApi.saveBatch(pid, payloadLineas);
      } catch (batchErr) {
        // Fallback resiliente si GAS aún no fue redesplegado con reqmetal.saveBatch
        const msg = String(batchErr?.message || '');
        if (msg.includes('ACTION_NOT_FOUND') || msg.includes('no existe')) {
          for (const ln of payloadLineas) {
            await reqMetalApi.upsert(pid, ln);
          }
        } else {
          throw batchErr;
        }
      }

      // Limpiar borrador de esta puerta y formulario
      setBorradorPorPuerta((prev) => {
        const copy = { ...prev };
        delete copy[pid];
        return copy;
      });
      setForm(EMPTY_FORM);
      setModoLibre(false);

      await fetchAll(true);
      showToast(
        `✔ Registro guardado en Google Sheets: ${lineasAGuardar.length} metal(es) asignado(s) a ${pid}.`
      );
    } catch (err) {
      showToast(err?.message || 'Error al guardar el registro en Sheets.', 'error');
    } finally {
      setSavingBatch(false);
    }
  };

  const handleToggleConfirmar = async (linea) => {
    if (!puedeEditar) return;
    setTogglingId(linea.req_id);
    try {
      const nextConf = String(linea.confirmada || '').toUpperCase() !== 'SI';
      await reqMetalApi.confirmar(linea.req_id, nextConf);
      await fetchAll(true);
    } catch (err) {
      showToast(err?.message || 'Error al cambiar confirmación.', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleAnular = async (linea) => {
    if (!puedeAnular) return;
    if (!window.confirm(`¿Anular "${linea.material}" (${linea.cantidad} ${linea.unidad})?`)) {
      return;
    }
    try {
      await reqMetalApi.anular(linea.req_id);
      await fetchAll(true);
      showToast(`✔ Línea ${linea.req_id} anulada (conservada en auditoría).`);
    } catch (err) {
      showToast(err?.message || 'Error al anular línea.', 'error');
    }
  };

  const handleCargarBom = async () => {
    if (!puertaActiva || !puedeEditar) return;
    setLoadingBom(true);
    try {
      const res = await reqMetalApi.cargarBom(puertaActiva.sku_puerta);
      await fetchAll(true);
      if (res?.insertadas > 0) {
        showToast(
          `✔ ${res.insertadas} metal(es) cargados desde BOM (${puertaActiva.modelo}) como "Por confirmar".`
        );
      } else {
        showToast(res?.message || 'No se agregaron líneas nuevas desde BOM.', 'info');
      }
    } catch (err) {
      showToast(err?.message || 'Error al cargar desde BOM.', 'error');
    } finally {
      setLoadingBom(false);
    }
  };

  const buildWhatsAppText = (mode, puertasIds, filasIndiv, consObj) => {
    if (mode === 'INDIVIDUAL' && puertaActiva) {
      const header = `*REQUERIMIENTO DE METALES — ${puertaActiva.sku_puerta} (${puertaActiva.cliente})*\nEstado: ${puertaActiva.estado || '-'} | Taller: ${puertaActiva.taller || '-'} | Medidas: ${puertaActiva.medidas || '-'}\n`;
      const body = filasIndiv
        .map(
          (l) =>
            `• ${l.material}: *${l.cantidad} ${l.unidad}* [${l.uso}]${
              l.confirmada !== 'SI' ? ' _(Por confirmar)_' : ''
            }${l.nota ? ` — ${l.nota}` : ''}`
        )
        .join('\n');
      return `${header}\n${body}\n\n*Resumen:* ${formatResumenUnidades(subtotalesIndividual)}`;
    }
    const header = `*CONSOLIDADO DE METALES (${puertasIds.length} puerta${
      puertasIds.length === 1 ? '' : 's'
    }: ${puertasIds.join(', ')})*\n`;
    const body = consObj.filas
      .map((f) => {
        const falta = Math.round((f.total - f.confirmado) * 100) / 100;
        return `• ${f.material}: *${f.total} ${f.unidad}*${
          falta > 0 ? ` _(confirmado ${f.confirmado}, falta ${falta})_` : ''
        }`;
      })
      .join('\n');
    return `${header}\n${body}\n\n*Resumen:* ${formatResumenUnidades(consObj.totalesUnidad)}`;
  };

  const copiarWhatsAppGeneral = async () => {
    const conLineas = vistaGeneralData.puertas.filter((p) => (p.lineas?.length || 0) > 0);
    if (!conLineas.length) {
      showToast('No hay puertas con metales asignados en el filtro actual.', 'error');
      return;
    }
    const bloques = conLineas.map((p) => {
      const lns = p.lineas
        .map(
          (l) =>
            `   • ${l.material}: *${l.cantidad} ${l.unidad}* [${l.uso}]${
              l.confirmada !== 'SI' ? ' _(Por confirmar)_' : ''
            }${l.nota ? ` — ${l.nota}` : ''}`
        )
        .join('\n');
      return `*${p.puerta_id}* — ${p.cliente} (${p.modelo} | ${p.estado} | ${p.taller})\n${lns}`;
    });
    const texto = `*RESUMEN GENERAL DE METALES POR PUERTA (${conLineas.length} puertas)*\n\n${bloques.join(
      '\n\n'
    )}\n\n*Totales globales:* ${formatResumenUnidades(vistaGeneralData.totalesGlobalesUnidad)}`;
    await navigator.clipboard.writeText(texto);
    showToast('✔ Resumen general copiado para WhatsApp.');
  };

  const exportarCsvGeneral = () => {
    if (!vistaGeneralData.flatRows.length) {
      showToast('No hay líneas de metales en la vista general para exportar.', 'error');
      return;
    }
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['Puerta', 'Estado', 'Cliente', 'Modelo', 'Taller', 'SKU', 'Material', 'Cantidad', 'Unidad', 'Uso', 'Confirmada', 'Nota']
        .map(esc)
        .join(','),
      ...vistaGeneralData.flatRows.map((r) =>
        [
          r.puerta_id,
          r.estado_puerta,
          r.cliente,
          r.modelo,
          r.taller,
          r.sku,
          r.material,
          r.cantidad,
          r.unidad,
          r.uso,
          r.confirmada,
          r.nota || '',
        ]
          .map(esc)
          .join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + rows.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Resumen_General_Metales_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('✔ Resumen General descargado en Excel (.csv).');
  };

  const copiarWhatsApp = async () => {
    const targetPuertas =
      tabSalida === 'INDIVIDUAL' && puertaActiva
        ? [puertaActiva.sku_puerta]
        : seleccionadas;
    if (!targetPuertas.length) {
      showToast('Selecciona al menos una puerta.', 'error');
      return;
    }
    const texto = buildWhatsAppText(
      tabSalida === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'CONSOLIDADO',
      targetPuertas,
      lineasPuertaActiva,
      consolidado
    );
    await navigator.clipboard.writeText(texto);
    showToast('✔ Pedido copiado en formato WhatsApp.');
  };

  const copiarTSV = async () => {
    let filasTsv = [];
    if (tabSalida === 'INDIVIDUAL') {
      filasTsv = [
        ['SKU', 'Material', 'Cantidad', 'Unidad', 'Uso', 'Confirmada', 'Nota'].join('\t'),
        ...lineasPuertaActiva.map((l) =>
          [l.sku, l.material, l.cantidad, l.unidad, l.uso, l.confirmada, l.nota || ''].join('\t')
        ),
      ];
    } else {
      filasTsv = [
        ['SKU', 'Material', ...seleccionadas, 'Total', 'Confirmado', 'Unidad'].join('\t'),
        ...consolidado.filas.map((f) =>
          [
            f.sku,
            f.material,
            ...seleccionadas.map((id) => f.porPuerta[id] || 0),
            f.total,
            f.confirmado,
            f.unidad,
          ].join('\t')
        ),
      ];
    }
    await navigator.clipboard.writeText(filasTsv.join('\n'));
    showToast('✔ Tabla copiada en TSV lista para pegar en Excel / Google Sheets.');
  };

  const handleExportarArchivo = async (formato) => {
    const mode = tabSalida === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'CONSOLIDADO';
    const targetPuertas =
      mode === 'INDIVIDUAL' && puertaActiva
        ? [puertaActiva.sku_puerta]
        : seleccionadas;
    if (!targetPuertas.length) {
      showToast('Marca al menos 1 puerta para exportar.', 'error');
      return;
    }

    setExporting(true);
    let pedidoId = `PMT-${new Date().toISOString().slice(0, 10)}`;
    try {
      if (puedeExportar) {
        const res = await reqMetalApi.exportar(mode, targetPuertas, formato);
        if (res?.pedido_id) pedidoId = res.pedido_id;
        await fetchAll(true);
      }

      if (formato === 'XLSX') {
        const sep = ',';
        const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        let csvRows = [];
        if (mode === 'INDIVIDUAL') {
          csvRows = [
            ['Pedido', 'Puerta', 'SKU', 'Material', 'Cantidad', 'Unidad', 'Uso', 'Confirmada', 'Nota'].map(esc).join(sep),
            ...lineasPuertaActiva.map((l) =>
              [pedidoId, l.puerta_id, l.sku, l.material, l.cantidad, l.unidad, l.uso, l.confirmada, l.nota || '']
                .map(esc)
                .join(sep)
            ),
          ];
        } else {
          csvRows = [
            ['Pedido', 'SKU', 'Material', ...targetPuertas, 'Total', 'Confirmado', 'Falta', 'Unidad'].map(esc).join(sep),
            ...consolidado.filas.map((f) =>
              [
                pedidoId,
                f.sku,
                f.material,
                ...targetPuertas.map((pid) => f.porPuerta[pid] || 0),
                f.total,
                f.confirmado,
                Math.max(0, Math.round((f.total - f.confirmado) * 100) / 100),
                f.unidad,
              ]
                .map(esc)
                .join(sep)
            ),
          ];
        }
        const blob = new Blob(['\uFEFF' + csvRows.join('\n')], {
          type: 'text/csv;charset=utf-8;',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${pedidoId}_Metales.csv`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(`✔ Pedido ${pedidoId} registrado en Req_Pedidos y descargado para Excel.`);
      } else if (formato === 'PDF') {
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text(`GRUPO DECORM — ${pedidoId} (REQUERIMIENTO DE METALES)`, 14, 16);
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.text(
          `Tipo: ${mode} | Puertas (${targetPuertas.length}): ${targetPuertas.join(', ')}`,
          14,
          23
        );
        doc.text(`Fecha: ${new Date().toLocaleString('es-SV')}`, 14, 28);

        let y = 37;
        doc.setFont('helvetica', 'bold');
        doc.text('SKU', 14, y);
        doc.text('Material', 40, y);
        doc.text('Total', 142, y, { align: 'right' });
        doc.text('Conf.', 160, y, { align: 'right' });
        doc.text('Unidad', 165, y);
        doc.line(14, y + 2, 200, y + 2);
        y += 7;
        doc.setFont('helvetica', 'normal');

        const rowsPrint =
          mode === 'INDIVIDUAL'
            ? lineasPuertaActiva.map((l) => ({
                sku: l.sku,
                material: `${l.material} [${l.uso}]`,
                total: l.cantidad,
                confirmado: l.confirmada === 'SI' ? l.cantidad : 0,
                unidad: l.unidad,
              }))
            : consolidado.filas;

        rowsPrint.forEach((f) => {
          if (y > 255) {
            doc.addPage();
            y = 20;
          }
          doc.text(String(f.sku || ''), 14, y);
          doc.text(String(f.material || '').slice(0, 52), 40, y);
          doc.text(String(f.total), 142, y, { align: 'right' });
          doc.text(String(f.confirmado), 160, y, { align: 'right' });
          doc.text(String(f.unidad || ''), 165, y);
          y += 6;
        });

        y += 4;
        doc.line(14, y, 200, y);
        y += 6;
        doc.setFont('helvetica', 'bold');
        const resText =
          mode === 'INDIVIDUAL'
            ? formatResumenUnidades(subtotalesIndividual)
            : formatResumenUnidades(consolidado.totalesUnidad);
        doc.text(`Resumen por unidad: ${resText}`, 14, y);

        doc.save(`${pedidoId}_Metales.pdf`);
        showToast(`✔ PDF ${pedidoId} generado y guardado en Req_Pedidos.`);
      }
    } catch (err) {
      showToast(err?.message || 'Error al exportar pedido.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const hayPendientesIndividual = lineasPuertaActiva.some(
    (l) => String(l.confirmada || '').toUpperCase() !== 'SI'
  );

  const formTieneDatosPendientes =
    !form.req_id && !form.draft_id && form.material.trim().length > 0 && Number(form.cantidad) > 0;
  const countParaGuardar = borradorActual.length + (formTieneDatosPendientes ? 1 : 0);

  return (
    <div className="space-y-5">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl font-bold text-xs flex items-center gap-2 border ${
            toast.type === 'error'
              ? 'bg-rose-500 text-slate-950 border-rose-400'
              : toast.type === 'info'
              ? 'bg-sky-500 text-slate-950 border-sky-400'
              : 'bg-emerald-500 text-slate-950 border-emerald-400'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Header + Switch de Vista (Captura vs Vista General) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-100 flex items-center gap-2.5 flex-wrap">
              <span className="p-2 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
                <Hammer className="w-5 h-5" />
              </span>
              <span>Requerimiento de Metales por Puerta</span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-teal-500/15 text-teal-300 border border-teal-500/30">
                SDD-016 · Solo Fabricación
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Muestra únicamente puertas en{' '}
              <strong className="text-slate-200">Por fabricar</strong>,{' '}
              <strong className="text-orange-300">En proceso</strong> y{' '}
              <strong className="text-amber-300">En armado</strong>. Asigna metales y especificaciones, guarda el registro y consulta el panorama general.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Switch principal de vistas */}
            <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setModoVista('CAPTURA')}
                className={`px-3.5 py-2 rounded-lg text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                  modoVista === 'CAPTURA'
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Asignar Metales</span>
                {totalBorradoresGlobales > 0 && (
                  <span className="ml-1 px-1.5 py-0.2 rounded-full bg-slate-950/30 text-[10px]">
                    {totalBorradoresGlobales}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setModoVista('GENERAL')}
                className={`px-3.5 py-2 rounded-lg text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                  modoVista === 'GENERAL'
                    ? 'bg-teal-500 text-slate-950 shadow-md shadow-teal-500/20'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Vista General ({puertasFabricacionBase.length})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => fetchAll()}
              disabled={loading}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-400' : ''}`} />
              <span>Sincronizar</span>
            </button>
          </div>
        </div>

        {/* Barra de Etapas de Fabricación Permitidas (estilo Kanban) */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80">
          <button
            type="button"
            onClick={() => setFiltroEstado('TODOS')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer flex items-center gap-2 ${
              filtroEstado === 'TODOS'
                ? 'bg-slate-100 text-slate-950 border-white'
                : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
            }`}
          >
            <span>Todas las etapas</span>
            <span className="px-1.5 py-0.5 rounded-full bg-slate-800/30 text-[11px]">
              {puertasFabricacionBase.length}
            </span>
          </button>

          {ESTADOS_FABRICACION_CANON.map((est) => {
            const active = filtroEstado === est;
            const count = conteoPorEstado[est] || 0;
            const isProceso = est === 'En proceso';
            const isArmado = est === 'En armado';
            return (
              <button
                key={est}
                type="button"
                onClick={() => setFiltroEstado(active ? 'TODOS' : est)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer flex items-center gap-2 ${
                  active
                    ? isArmado
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : isProceso
                      ? 'bg-orange-500 text-slate-950 border-orange-400'
                      : 'bg-sky-500 text-slate-950 border-sky-400'
                    : isArmado
                    ? 'bg-amber-500/10 text-amber-300 border-amber-500/30 hover:bg-amber-500/20'
                    : isProceso
                    ? 'bg-orange-500/10 text-orange-300 border-orange-500/30 hover:bg-orange-500/20'
                    : 'bg-slate-950 text-slate-200 border-slate-700 hover:border-slate-500'
                }`}
              >
                {isArmado ? (
                  <Hammer className="w-3.5 h-3.5" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
                <span className="uppercase tracking-wide">{est}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono ${
                    active ? 'bg-slate-950/25' : 'bg-slate-900/90'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* =================================================================== */}
      {/* MODO 2: VISTA GENERAL — PUERTAS, METALES Y CANTIDADES               */}
      {/* =================================================================== */}
      {modoVista === 'GENERAL' && (
        <div className="space-y-4">
          {/* KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="text-[11px] font-bold uppercase text-slate-400">
                Puertas en Fabricación
              </div>
              <div className="text-2xl font-black text-slate-100 mt-1 font-mono">
                {vistaGeneralData.kpis.total_puertas}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                Por fabricar: <strong className="text-slate-200">{conteoPorEstado['Por fabricar']}</strong> ·
                En proceso: <strong className="text-orange-300">{conteoPorEstado['En proceso']}</strong> ·
                En armado: <strong className="text-amber-300">{conteoPorEstado['En armado']}</strong>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="text-[11px] font-bold uppercase text-slate-400">
                Cobertura de Metales
              </div>
              <div className="text-2xl font-black text-emerald-400 mt-1 font-mono">
                {vistaGeneralData.kpis.con_metales}{' '}
                <span className="text-sm text-slate-500 font-bold">
                  / {vistaGeneralData.kpis.total_puertas}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                Sin asignar aún:{' '}
                <strong className={vistaGeneralData.kpis.sin_metales > 0 ? 'text-amber-400' : 'text-emerald-400'}>
                  {vistaGeneralData.kpis.sin_metales} puerta(s)
                </strong>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="text-[11px] font-bold uppercase text-slate-400">
                Líneas de Metales Activas
              </div>
              <div className="text-2xl font-black text-amber-400 mt-1 font-mono">
                {vistaGeneralData.kpis.total_lineas}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                Por confirmar:{' '}
                <strong className={vistaGeneralData.kpis.lineas_pendientes > 0 ? 'text-amber-300' : 'text-emerald-400'}>
                  {vistaGeneralData.kpis.lineas_pendientes}
                </strong>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="text-[11px] font-bold uppercase text-slate-400">
                Totales Globales por Unidad
              </div>
              <div className="text-sm font-black text-teal-300 mt-1.5 font-mono leading-snug">
                {formatResumenUnidades(vistaGeneralData.totalesGlobalesUnidad)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Agrupado por unidad (sin mezclar barras y planchas)
              </div>
            </div>
          </div>

          {/* Barra de filtros y acciones de Vista General */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar puerta, cliente, modelo o material..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-teal-500"
                />
              </div>

              <select
                value={filtroTaller}
                onChange={(e) => setFiltroTaller(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-teal-500 cursor-pointer"
              >
                <option value="TODOS">Todos los talleres</option>
                <option value="Sonsonate">Sonsonate</option>
                <option value="Santa Ana">Santa Ana</option>
                <option value="Taller Central">Taller Central</option>
              </select>

              <select
                value={filtroAsignacion}
                onChange={(e) => setFiltroAsignacion(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-teal-500 cursor-pointer"
              >
                <option value="TODAS">Todas las puertas</option>
                <option value="CON_METALES">Solo con metales asignados</option>
                <option value="SIN_METALES">Solo sin metales asignados</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setFormatoGeneral('TARJETAS')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                    formatoGeneral === 'TARJETAS'
                      ? 'bg-teal-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Por Puerta</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormatoGeneral('TABLA')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                    formatoGeneral === 'TABLA'
                      ? 'bg-teal-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Tabla Plana</span>
                </button>
              </div>

              <button
                type="button"
                onClick={copiarWhatsAppGeneral}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={exportarCsvGeneral}
                className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel (.csv)</span>
              </button>
            </div>
          </div>

          {/* Contenido Vista General: Por Puerta (Tarjetas detalladas) */}
          {formatoGeneral === 'TARJETAS' && (
            <div className="space-y-3">
              {vistaGeneralData.puertas.length === 0 ? (
                <div className="bg-slate-900 border border-slate-800 rounded-2xl py-12 text-center text-xs text-slate-400">
                  No hay puertas en fabricación (Por fabricar / En proceso / En armado) con los filtros seleccionados.
                </div>
              ) : (
                vistaGeneralData.puertas.map((p) => {
                  const badge = getEstadoBadgeStyle(p.estado);
                  const lns = p.lineas || [];
                  return (
                    <div
                      key={p.puerta_id}
                      className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg"
                    >
                      {/* Cabecera de puerta */}
                      <div className="px-5 py-3.5 bg-slate-950/70 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono font-black text-sm text-amber-400">
                            {p.puerta_id}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${badge.pill}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                            {badge.label}
                          </span>
                          <span className="font-bold text-sm text-slate-100">
                            {p.cliente || 'Cliente sin nombre'}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[11px] font-bold">
                            {p.modelo || 'Modelo'} ×{p.unidades || 1}
                          </span>
                          <span className="text-xs text-sky-400 font-semibold">
                            {p.taller || 'Sin taller'}
                          </span>
                          {p.medidas && (
                            <span className="text-xs text-slate-400">· {p.medidas}</span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-teal-300 bg-teal-500/10 border border-teal-500/30 px-2.5 py-1 rounded-lg">
                            {p.resumen_unidades_texto || formatResumenUnidades(p.resumen_unidades)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setPuertaActivaId(p.puerta_id);
                              setModoVista('CAPTURA');
                              setTabSalida('INDIVIDUAL');
                            }}
                            className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <span>{lns.length > 0 ? 'Editar Metales' : 'Asignar Metales'}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Detalle de metales de la puerta */}
                      {lns.length === 0 ? (
                        <div className="px-5 py-4 text-xs text-slate-500 flex items-center justify-between">
                          <span>Aún no se han asignado metales ni especificaciones para esta puerta.</span>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-900/60 text-[10px] uppercase text-slate-400 border-b border-slate-800/80">
                              <tr>
                                <th className="py-2 px-4">SKU</th>
                                <th className="py-2 px-4">Material Metálico</th>
                                <th className="py-2 px-4 text-right">Cantidad</th>
                                <th className="py-2 px-4">Unidad</th>
                                <th className="py-2 px-4">Uso</th>
                                <th className="py-2 px-4 text-center">Confirmación</th>
                                <th className="py-2 px-4">Nota / Especificación</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/50">
                              {lns.map((l) => {
                                const conf = String(l.confirmada || '').toUpperCase() === 'SI';
                                return (
                                  <tr key={l.req_id} className="hover:bg-slate-800/30">
                                    <td className="py-2 px-4 font-mono font-bold text-amber-400 whitespace-nowrap">
                                      {l.sku}
                                    </td>
                                    <td className="py-2 px-4 font-semibold text-slate-100">
                                      {l.material}
                                    </td>
                                    <td className="py-2 px-4 text-right font-mono font-black text-emerald-300 text-sm">
                                      {l.cantidad}
                                    </td>
                                    <td className="py-2 px-4 text-slate-300 whitespace-nowrap">
                                      {l.unidad}
                                    </td>
                                    <td className="py-2 px-4">
                                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                                        {l.uso}
                                      </span>
                                    </td>
                                    <td className="py-2 px-4 text-center">
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                          conf
                                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                            : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                        }`}
                                      >
                                        {conf ? 'Confirmado' : 'Por confirmar'}
                                      </span>
                                    </td>
                                    <td className="py-2 px-4 text-slate-400">
                                      {l.nota || '—'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Contenido Vista General: Tabla Plana (Puerta × Metal) */}
          {formatoGeneral === 'TABLA' && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/80 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3">Puerta</th>
                      <th className="py-2.5 px-3">Estado</th>
                      <th className="py-2.5 px-3">Cliente</th>
                      <th className="py-2.5 px-3">Taller</th>
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3">Material</th>
                      <th className="py-2.5 px-3 text-right">Cantidad</th>
                      <th className="py-2.5 px-3">Unidad</th>
                      <th className="py-2.5 px-3">Uso</th>
                      <th className="py-2.5 px-3 text-center">Estado Línea</th>
                      <th className="py-2.5 px-3">Especificación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {vistaGeneralData.flatRows.length === 0 ? (
                      <tr>
                        <td colSpan="11" className="py-10 text-center text-slate-500">
                          No hay metales registrados para las puertas en este filtro.
                        </td>
                      </tr>
                    ) : (
                      vistaGeneralData.flatRows.map((r) => {
                        const badge = getEstadoBadgeStyle(r.estado_puerta);
                        const conf = String(r.confirmada || '').toUpperCase() === 'SI';
                        return (
                          <tr
                            key={r.req_id}
                            onClick={() => {
                              setPuertaActivaId(r.puerta_id);
                              setModoVista('CAPTURA');
                            }}
                            className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                          >
                            <td className="py-2.5 px-3 font-mono font-black text-amber-400 whitespace-nowrap">
                              {r.puerta_id}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.pill}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-200 font-semibold max-w-[160px] truncate">
                              {r.cliente}
                            </td>
                            <td className="py-2.5 px-3 text-sky-400 whitespace-nowrap">
                              {r.taller}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-amber-300 whitespace-nowrap">
                              {r.sku}
                            </td>
                            <td className="py-2.5 px-3 text-slate-100 font-semibold">
                              {r.material}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-black text-emerald-300">
                              {r.cantidad}
                            </td>
                            <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
                              {r.unidad}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                                {r.uso}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  conf
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                }`}
                              >
                                {conf ? 'Confirmado' : 'Por confirmar'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-400 max-w-[180px] truncate" title={r.nota}>
                              {r.nota || '—'}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* MODO 1: ASIGNAR METALES + GUARDAR REGISTRO + CONSOLIDADO            */}
      {/* =================================================================== */}
      {modoVista === 'CAPTURA' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* COLUMNA IZQUIERDA: SELECTOR DE PUERTAS EN FABRICACIÓN */}
          <aside className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-black text-slate-100">
                En Fabricación ({puertas.length})
              </h2>
              <div className="flex items-center gap-2 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setSeleccionadas(puertas.map((p) => p.sku_puerta))}
                  className="text-teal-400 hover:text-teal-300 cursor-pointer"
                >
                  Marcar todas
                </button>
                <span className="text-slate-700">·</span>
                <button
                  type="button"
                  onClick={() => setSeleccionadas([])}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  Limpiar
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar SKU o cliente..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>
              <select
                value={filtroTaller}
                onChange={(e) => setFiltroTaller(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500 cursor-pointer"
              >
                <option value="TODOS">Todos</option>
                <option value="Sonsonate">Sonsonate</option>
                <option value="Santa Ana">Santa Ana</option>
                <option value="Taller Central">Taller Central</option>
              </select>
            </div>

            <div className="space-y-2 max-h-[68vh] overflow-y-auto pr-1">
              {loading && puertas.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Cargando puertas en fabricación...
                </div>
              ) : puertas.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 px-3">
                  No hay puertas en estado <strong className="text-slate-300">Por fabricar</strong>,{' '}
                  <strong className="text-orange-300">En proceso</strong> o{' '}
                  <strong className="text-amber-300">En armado</strong> con este filtro.
                </div>
              ) : (
                puertas.map((p) => {
                  const id = p.sku_puerta;
                  const doorLines = lineasActivas.filter((l) => l.puerta_id === id);
                  const draftCount = (borradorPorPuerta[id] || []).length;
                  const pendingCount = doorLines.filter(
                    (l) => String(l.confirmada || '').toUpperCase() !== 'SI'
                  ).length;
                  const activa = puertaActiva?.sku_puerta === id;
                  const checked = seleccionadas.includes(id);
                  const modPostExport = isPuertaModificadaPostExport(id);
                  const badge = getEstadoBadgeStyle(p.estado);

                  return (
                    <div
                      key={id}
                      onClick={() => {
                        setPuertaActivaId(id);
                        setForm(EMPTY_FORM);
                        setModoLibre(false);
                      }}
                      className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start gap-2.5 ${
                        activa
                          ? 'border-amber-500 bg-amber-500/10 shadow-md shadow-amber-500/10'
                          : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePuerta(id);
                        }}
                        className="mt-0.5 text-amber-400 hover:text-amber-300 cursor-pointer shrink-0"
                        title="Incluir en consolidado"
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-600" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-black text-xs text-amber-400">
                            {id}
                          </span>
                          <div className="flex items-center gap-1">
                            {draftCount > 0 && (
                              <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/40">
                                +{draftCount} sin guardar
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${
                                doorLines.length === 0
                                  ? 'bg-slate-800 text-slate-400 border-slate-700'
                                  : pendingCount > 0
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              }`}
                            >
                              {doorLines.length} lín.
                              {pendingCount > 0 ? ` · ${pendingCount} pend.` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="text-xs font-bold text-slate-100 truncate mt-0.5">
                          {p.cliente || 'Cliente sin nombre'}
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-1">
                          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap">
                            <span>{p.modelo || 'Modelo'}</span>
                            <span>·</span>
                            <span className="text-sky-400">{p.taller || 'Sin taller'}</span>
                            <span>·</span>
                            <span>{p.unidades || 1} u.</span>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase border shrink-0 ${badge.pill}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                            {badge.label}
                          </span>
                        </div>

                        {modPostExport && (
                          <span className="inline-block mt-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">
                            Modificado después de exportar
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* COLUMNA DERECHA: FICHA ACTIVA + CAPTURA + GUARDAR REGISTRO + HOJA */}
          <section className="lg:col-span-8 space-y-5">
            {!puertaActiva && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400">
                No hay puertas activas en etapas <strong className="text-slate-200">Por fabricar</strong>,{' '}
                <strong className="text-orange-300">En proceso</strong> o{' '}
                <strong className="text-amber-300">En armado</strong> para asignar metales.
              </div>
            )}

            {puertaActiva && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-black text-base text-amber-400">
                        {puertaActiva.sku_puerta}
                      </span>
                      {(() => {
                        const badge = getEstadoBadgeStyle(puertaActiva.estado);
                        return (
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${badge.pill}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                            {badge.label}
                          </span>
                        );
                      })()}
                      <span className="text-slate-600">·</span>
                      <h2 className="text-base font-black text-slate-100">
                        {puertaActiva.cliente}
                      </h2>
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 text-[11px] font-bold">
                        {puertaActiva.modelo} (×{puertaActiva.unidades || 1})
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Taller: <strong className="text-sky-400">{puertaActiva.taller || '-'}</strong> ·
                      Entrega: <strong className="text-amber-300">{puertaActiva.dia_entrega || '-'}</strong> ·
                      Medidas: <strong className="text-slate-200">{puertaActiva.medidas || '-'}</strong> ·
                      Color: <strong className="text-slate-200">{puertaActiva.color || '-'}</strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-3 py-1 rounded-full text-[11px] font-bold border ${
                        lineasPuertaActiva.length === 0
                          ? 'bg-slate-800 text-slate-400 border-slate-700'
                          : hayPendientesIndividual
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      }`}
                    >
                      {lineasPuertaActiva.length === 0
                        ? 'Sin metales guardados'
                        : hayPendientesIndividual
                        ? 'Hay cantidades por confirmar'
                        : 'Todo confirmado'}
                    </span>

                    {puedeEditar && (
                      <button
                        type="button"
                        disabled={loadingBom}
                        onClick={handleCargarBom}
                        className="px-3 py-1.5 rounded-xl bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/40 text-teal-300 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                      >
                        {loadingBom ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>Cargar desde BOM</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Formulario de Asignación de Metales y Especificaciones */}
                {puedeEditar && (
                  <form
                    onSubmit={handleAgregarALista}
                    className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider text-amber-400">
                        {form.req_id
                          ? `Editando línea guardada ${form.req_id}`
                          : form.draft_id
                          ? 'Editando línea pendiente en lista'
                          : `Asignar material metálico a ${puertaActiva.sku_puerta}`}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setModoLibre((prev) => !prev);
                            setForm((f) => ({
                              ...f,
                              sku: !modoLibre ? 'NUEVO' : '',
                              material: !modoLibre ? f.material : '',
                            }));
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                            modoLibre
                              ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                              : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {modoLibre ? '← Usar Catálogo Metales' : '+ Material libre (NUEVO)'}
                        </button>

                        {(form.req_id || form.draft_id) && (
                          <button
                            type="button"
                            onClick={() => {
                              setForm(EMPTY_FORM);
                              setModoLibre(false);
                            }}
                            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                            title="Cancelar edición"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {!modoLibre ? (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Material de Catálogo (Metales — DataGrid) *
                        </label>
                        <SearchableSkuSelect
                          items={metalesCatalogo}
                          value={form.sku}
                          onChange={handleSelectCatalogoMetal}
                          placeholder="Buscar tubo, varilla, lámina, platina, ángulo..."
                          title="Seleccionar Metal del Catálogo (DataGrid)"
                          required={!modoLibre}
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Nombre de Material Libre (SKU = NUEVO) *
                        </label>
                        <input
                          type="text"
                          required
                          value={form.material}
                          onChange={(e) => setForm({ ...form, material: e.target.value })}
                          placeholder="Ej: Varilla 5/8 lisa 6m, Platina decorativa especial..."
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Cantidad *
                        </label>
                        <input
                          type="number"
                          step="0.25"
                          min="0.25"
                          required
                          value={form.cantidad}
                          onChange={(e) => setForm({ ...form, cantidad: e.target.value })}
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-amber-300 font-mono font-bold focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Unidad
                        </label>
                        <input
                          type="text"
                          value={form.unidad}
                          readOnly={!modoLibre && Boolean(form.sku)}
                          onChange={(e) => setForm({ ...form, unidad: e.target.value })}
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500 read-only:opacity-75"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Dónde se usa
                        </label>
                        <select
                          value={form.uso}
                          onChange={(e) => setForm({ ...form, uso: e.target.value })}
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500 cursor-pointer"
                        >
                          {USOS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-2 sm:col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Nota técnica / Especificación
                        </label>
                        <input
                          type="text"
                          value={form.nota}
                          onChange={(e) => setForm({ ...form, nota: e.target.value })}
                          placeholder="Ej: corte a 1.99 m, 3 lados, chapa 20"
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="flex items-center gap-2 text-xs text-slate-300 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.confirmada}
                          onChange={(e) => setForm({ ...form, confirmada: e.target.checked })}
                          className="accent-amber-500"
                        />
                        <span>Cantidad confirmada por taller / maestro</span>
                      </label>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="submit"
                          disabled={saving}
                          className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl shadow-lg shadow-amber-500/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {saving ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-4 h-4" />
                          )}
                          <span>
                            {form.req_id
                              ? 'Actualizar Línea'
                              : form.draft_id
                              ? 'Actualizar en Lista'
                              : 'Agregar a la Lista'}
                          </span>
                        </button>

                        {!form.req_id && (
                          <button
                            type="button"
                            disabled={savingBatch || countParaGuardar === 0}
                            onClick={handleGuardarRegistroBatch}
                            className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs rounded-xl shadow-lg shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {savingBatch ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Save className="w-4 h-4" />
                            )}
                            <span>
                              Guardar Registro{countParaGuardar > 0 ? ` (${countParaGuardar})` : ''}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </form>
                )}

                {/* Banner destacado cuando hay líneas pendientes de guardar en Sheets */}
                {puedeEditar && borradorActual.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-xs">
                      <PackageCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                      <div>
                        <div className="font-black text-emerald-300">
                          {borradorActual.length} metal(es) listo(s) para guardar en {puertaActiva.sku_puerta}
                        </div>
                        <div className="text-[11px] text-slate-300">
                          Revisa las cantidades y especificaciones abajo y pulsa{' '}
                          <strong>Guardar Registro en Sheets</strong> para confirmar el lote atómico.
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setBorradorPorPuerta((prev) => {
                            const copy = { ...prev };
                            delete copy[puertaActiva.sku_puerta];
                            return copy;
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                      >
                        Descartar borrador
                      </button>
                      <button
                        type="button"
                        disabled={savingBatch}
                        onClick={handleGuardarRegistroBatch}
                        className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-lg shadow-emerald-500/25 cursor-pointer disabled:opacity-50"
                      >
                        {savingBatch ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                        <span>Guardar Registro en Sheets ({countParaGuardar})</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* HOJA PARA EL PEDIDO (INDIVIDUAL / CONSOLIDADO N / HISTORIAL) */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Tabs */}
                <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl p-1">
                  <button
                    type="button"
                    onClick={() => setTabSalida('INDIVIDUAL')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                      tabSalida === 'INDIVIDUAL'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <ListChecks className="w-3.5 h-3.5" />
                    <span>
                      Individual ({lineasPuertaActiva.length}
                      {borradorActual.length > 0 ? ` +${borradorActual.length}` : ''})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTabSalida('CONSOLIDADO')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                      tabSalida === 'CONSOLIDADO'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Consolidado ({seleccionadas.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTabSalida('HISTORIAL')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                      tabSalida === 'HISTORIAL'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Pedidos ({pedidosHistorial.length})</span>
                  </button>
                </div>

                {/* Barra de Exportación */}
                {tabSalida !== 'HISTORIAL' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={copiarWhatsApp}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </button>
                    <button
                      type="button"
                      onClick={copiarTSV}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>TSV</span>
                    </button>
                    <button
                      type="button"
                      disabled={exporting}
                      onClick={() => handleExportarArchivo('XLSX')}
                      className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Excel (.csv)</span>
                    </button>
                    <button
                      type="button"
                      disabled={exporting}
                      onClick={() => handleExportarArchivo('PDF')}
                      className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                  </div>
                )}
              </div>

              {/* TAB 1: INDIVIDUAL (BORRADOR SIN GUARDAR + GUARDADAS EN SHEETS) */}
              {tabSalida === 'INDIVIDUAL' && (
                <div className="space-y-3">
                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950/80 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="py-2.5 px-3">SKU</th>
                          <th className="py-2.5 px-3">Material</th>
                          <th className="py-2.5 px-3 text-right">Cant.</th>
                          <th className="py-2.5 px-3">Unidad</th>
                          <th className="py-2.5 px-3">Uso</th>
                          <th className="py-2.5 px-3 text-center">Confirmación</th>
                          <th className="py-2.5 px-3">Nota</th>
                          <th className="py-2.5 px-3 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {borradorActual.length === 0 && lineasPuertaActiva.length === 0 ? (
                          <tr>
                            <td colSpan="8" className="py-10 text-center text-slate-500">
                              No hay metales registrados para esta puerta. Asigna materiales arriba, agrega a la lista y pulsa{' '}
                              <strong className="text-emerald-400">Guardar Registro</strong> (o usa{' '}
                              <strong className="text-teal-400">Cargar desde BOM</strong>).
                            </td>
                          </tr>
                        ) : (
                          <>
                            {/* Filas en borrador (pendientes de guardar en Sheets) */}
                            {borradorActual.map((d) => {
                              const conf = String(d.confirmada || '').toUpperCase() === 'SI';
                              return (
                                <tr
                                  key={d.draft_id}
                                  className="bg-sky-500/[0.08] hover:bg-sky-500/15 border-l-2 border-l-sky-400 transition-colors"
                                >
                                  <td className="py-2.5 px-3 font-mono font-bold text-sky-300 whitespace-nowrap">
                                    <div>{d.sku}</div>
                                    <span className="text-[9px] uppercase px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40">
                                      Sin guardar
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 font-semibold text-slate-100">
                                    {d.material}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono font-black text-sky-200">
                                    {d.cantidad}
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                                    {d.unidad}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[10px]">
                                      {d.uso}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    <span
                                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                        conf
                                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                      }`}
                                    >
                                      {conf ? 'Confirmado' : 'Por confirmar'}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-300 max-w-[180px] truncate" title={d.nota}>
                                    {d.nota || '—'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setModoLibre(d.sku === 'NUEVO');
                                          setForm({
                                            req_id: '',
                                            draft_id: d.draft_id,
                                            sku: d.sku,
                                            material: d.material,
                                            cantidad: String(d.cantidad),
                                            unidad: d.unidad,
                                            uso: d.uso || 'Marco',
                                            nota: d.nota || '',
                                            confirmada: conf,
                                          });
                                        }}
                                        className="p-1.5 rounded-lg text-sky-300 hover:bg-sky-500/20 cursor-pointer"
                                        title="Editar en lista"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleQuitarBorrador(puertaActiva.sku_puerta, d.draft_id)}
                                        className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                                        title="Quitar de la lista"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}

                            {/* Filas ya guardadas en Google Sheets */}
                            {lineasPuertaActiva.map((l) => {
                              const conf = String(l.confirmada || '').toUpperCase() === 'SI';
                              return (
                                <tr key={l.req_id} className="hover:bg-slate-800/40 transition-colors">
                                  <td className="py-2.5 px-3 font-mono font-bold text-amber-400 whitespace-nowrap">
                                    {l.sku}
                                  </td>
                                  <td className="py-2.5 px-3 font-semibold text-slate-100">
                                    {l.material}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono font-black text-slate-100">
                                    {l.cantidad}
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
                                    {l.unidad}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                                      {l.uso}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    <button
                                      type="button"
                                      disabled={!puedeEditar || togglingId === l.req_id}
                                      onClick={() => handleToggleConfirmar(l)}
                                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition cursor-pointer disabled:opacity-50 ${
                                        conf
                                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25'
                                      }`}
                                    >
                                      {conf ? 'Confirmado' : 'Por confirmar'}
                                    </button>
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-400 max-w-[180px] truncate" title={l.nota}>
                                    {l.nota || '—'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1">
                                      {puedeEditar && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setModoLibre(l.sku === 'NUEVO');
                                            setForm({
                                              req_id: l.req_id,
                                              draft_id: '',
                                              sku: l.sku,
                                              material: l.material,
                                              cantidad: String(l.cantidad),
                                              unidad: l.unidad,
                                              uso: l.uso || 'Marco',
                                              nota: l.nota || '',
                                              confirmada: conf,
                                            });
                                          }}
                                          className="p-1.5 rounded-lg text-amber-400 hover:bg-amber-500/15 cursor-pointer"
                                          title="Editar línea"
                                        >
                                          <Edit2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {puedeAnular && (
                                        <button
                                          type="button"
                                          onClick={() => handleAnular(l)}
                                          className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                                          title="Anular línea (R-05)"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Subtotales por unidad */}
                  <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-400">
                      Guardadas:{' '}
                      <strong className="text-slate-100">{lineasPuertaActiva.length}</strong>
                      {borradorActual.length > 0 && (
                        <>
                          {' '}· Sin guardar:{' '}
                          <strong className="text-sky-300">{borradorActual.length}</strong>
                        </>
                      )}
                    </span>
                    <span className="font-mono font-bold text-amber-300">
                      Resumen por unidad: {formatResumenUnidades(subtotalesIndividual)}
                    </span>
                  </div>
                </div>
              )}

              {/* TAB 2: CONSOLIDADO (1..N PUERTAS) */}
              {tabSalida === 'CONSOLIDADO' && (
                <div className="space-y-3">
                  {seleccionadas.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-400 rounded-xl border border-dashed border-slate-800">
                      Marca las casillas de 1, 3 o N puertas en el panel izquierdo para consolidar el pedido de metales.
                    </div>
                  ) : (
                    <>
                      <div className="overflow-x-auto rounded-xl border border-slate-800">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-950/80 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                            <tr>
                              <th className="py-2.5 px-3">SKU</th>
                              <th className="py-2.5 px-3">Material</th>
                              {seleccionadas.length <= 4 ? (
                                seleccionadas.map((pid) => (
                                  <th key={pid} className="py-2.5 px-3 text-right font-mono text-sky-400">
                                    {pid}
                                  </th>
                                ))
                              ) : (
                                <th className="py-2.5 px-3">
                                  Desglose ({seleccionadas.length} puertas)
                                </th>
                              )}
                              <th className="py-2.5 px-3 text-right text-amber-400">Total</th>
                              <th className="py-2.5 px-3 text-right">Confirmado</th>
                              <th className="py-2.5 px-3">Unidad</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60">
                            {consolidado.filas.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={seleccionadas.length <= 4 ? 5 + seleccionadas.length : 6}
                                  className="py-10 text-center text-slate-500"
                                >
                                  Las puertas seleccionadas aún no tienen líneas de metales guardadas.
                                </td>
                              </tr>
                            ) : (
                              consolidado.filas.map((f) => {
                                const falta = Math.max(
                                  0,
                                  Math.round((f.total - f.confirmado) * 100) / 100
                                );
                                return (
                                  <tr
                                    key={f.key}
                                    className={`transition-colors ${
                                      falta > 0
                                        ? 'bg-amber-500/[0.04] hover:bg-amber-500/10'
                                        : 'hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <td className="py-2.5 px-3 font-mono font-bold text-amber-400 whitespace-nowrap">
                                      {f.sku}
                                    </td>
                                    <td className="py-2.5 px-3 font-semibold text-slate-100">
                                      {f.material}
                                    </td>
                                    {seleccionadas.length <= 4 ? (
                                      seleccionadas.map((pid) => (
                                        <td
                                          key={pid}
                                          className="py-2.5 px-3 text-right font-mono text-slate-300"
                                        >
                                          {f.porPuerta[pid] || 0}
                                        </td>
                                      ))
                                    ) : (
                                      <td className="py-2.5 px-3 text-[11px] text-slate-400 font-mono">
                                        {Object.entries(f.porPuerta)
                                          .map(([pid, c]) => `${pid}: ${c}`)
                                          .join(' · ')}
                                      </td>
                                    )}
                                    <td className="py-2.5 px-3 text-right font-mono font-black text-amber-300 text-sm">
                                      {f.total}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                                      <span className="text-emerald-400 font-bold">
                                        {f.confirmado}
                                      </span>
                                      {falta > 0 && (
                                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                                          Falta {falta}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
                                      {f.unidad}
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>

                      <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-slate-400">
                          Consolidado de <strong className="text-slate-100">{seleccionadas.length}</strong>{' '}
                          puerta(s) · <strong className="text-slate-100">{consolidado.filas.length}</strong>{' '}
                          materiales
                          {consolidado.sinConfirmar > 0 && (
                            <span className="ml-2 text-amber-400 font-bold">
                              ({consolidado.sinConfirmar} con cantidad pendiente)
                            </span>
                          )}
                        </span>
                        <span className="font-mono font-bold text-emerald-300">
                          {formatResumenUnidades(consolidado.totalesUnidad)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 3: HISTORIAL DE PEDIDOS EXPORTADOS (Req_Pedidos) */}
              {tabSalida === 'HISTORIAL' && (
                <div className="overflow-x-auto rounded-xl border border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950/80 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-2.5 px-3">Pedido ID</th>
                        <th className="py-2.5 px-3">Fecha</th>
                        <th className="py-2.5 px-3">Tipo / Formato</th>
                        <th className="py-2.5 px-3">Puertas</th>
                        <th className="py-2.5 px-3">Resumen Unidades</th>
                        <th className="py-2.5 px-3">Generado Por</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {pedidosHistorial.length === 0 ? (
                        <tr>
                          <td colSpan="6" className="py-10 text-center text-slate-500">
                            Aún no se han exportado pedidos de metales (Req_Pedidos).
                          </td>
                        </tr>
                      ) : (
                        pedidosHistorial.map((ped) => {
                          let pList = [];
                          try {
                            pList = JSON.parse(ped.puertas_json || '[]');
                          } catch (_) {}
                          return (
                            <tr key={ped.pedido_id} className="hover:bg-slate-800/40">
                              <td className="py-2.5 px-3 font-mono font-black text-amber-400 whitespace-nowrap">
                                {ped.pedido_id}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap">
                                {String(ped.fecha || '').slice(0, 16).replace('T', ' ')}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded bg-slate-800 text-sky-300 font-bold text-[10px]">
                                  {ped.tipo} · {ped.formato}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-200">
                                {pList.join(', ')} ({ped.cant_puertas})
                              </td>
                              <td className="py-2.5 px-3 font-mono text-emerald-300">
                                {ped.resumen_unidades || '—'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-400">
                                {ped.generado_por || '—'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default ReqMetalesView;
