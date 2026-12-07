import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  FileDown,
  Search,
  RefreshCw,
  CheckSquare,
  Square,
  MessageSquare,
  Copy,
  FileSpreadsheet,
  FileText,
  History,
  Layers,
  ListChecks,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Filter,
  PackageOpen,
} from 'lucide-react';
import { reqMetalApi, getVersions } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useSmartPolling } from '../hooks/useSmartPolling';
import {
  CAPA_FILTROS_EXPORT,
  getCapaFiltroMeta,
  matchesCapaFiltro,
  getCapaBadgeExport,
  calcularTotalesPorUnidad,
  formatResumenUnidades,
  buildWhatsAppMateriales,
  buildTsvMateriales,
  downloadCsvMateriales,
  downloadPdfMateriales,
} from '../utils/materialesExport';

function normalizarTxt(v) {
  return String(v || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

function getEstadoPill(estado) {
  const n = normalizarTxt(estado);
  if (n === 'POR FABRICAR') return 'bg-slate-800/90 text-slate-200 border-slate-600/70';
  if (n === 'EN PROCESO') return 'bg-orange-500/15 text-orange-300 border-orange-500/40';
  if (n === 'EN ARMADO' || n === 'ARMADO') return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
  if (n === 'LISTA' || n === 'ENTREGADA' || n === 'INSTALADA') {
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
  }
  return 'bg-slate-800 text-slate-300 border-slate-700';
}

function parseJsonSafe(str, fallback) {
  if (!str) return fallback;
  if (typeof str === 'object') return str;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export function ListasMaterialesView() {
  const { user } = useAuth();
  const role = user?.role || 'lectura';
  const puedeRegistrarExport = ['admin', 'compras', 'bodega'].includes(role);

  const [activeTab, setActiveTab] = useState('GENERAR'); // 'GENERAR' | 'HISTORIAL'
  const [loading, setLoading] = useState(true);
  const [loadingDetalle, setLoadingDetalle] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState(null);

  // Datos desde backend v4.8.1 (100% lectura/planeación)
  const [puertasRaw, setPuertasRaw] = useState([]);
  const [pedidosHistorial, setPedidosHistorial] = useState([]);

  // Filtros del panel izquierdo
  const [busqueda, setBusqueda] = useState('');
  const [filtroTaller, setFiltroTaller] = useState('TODOS');
  const [filtroEstado, setFiltroEstado] = useState('TODOS');
  const [soloConMateriales, setSoloConMateriales] = useState(true);

  // Selección de puertas (checklist) y paso móvil (1: Puertas | 2: Lista y Envío)
  const [seleccionadas, setSeleccionadas] = useState([]);
  const [mobileStep, setMobileStep] = useState(1);

  // Detalle cargado vía reqmetal.list (1 puerta) o reqmetal.consolidar (2+ puertas)
  const [lineasIndividualApi, setLineasIndividualApi] = useState([]);
  const [consolidadoApi, setConsolidadoApi] = useState(null);

  // Filtro por capa antes de ver / exportar
  const [capaFiltro, setCapaFiltro] = useState('TODOS'); // 'TODOS' | 'MET' | 'HER' | 'PIN'

  const showToast = useCallback((msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const fetchBase = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [genRes, pedRes] = await Promise.all([
        reqMetalApi.resumenGeneral({ solo_etapa_fabricacion: false }).catch(() => null),
        reqMetalApi.pedidosList().catch(() => ({ items: [] })),
      ]);

      const doors = Array.isArray(genRes?.puertas) ? genRes.puertas : [];
      setPuertasRaw(doors);
      setPedidosHistorial(Array.isArray(pedRes?.items) ? pedRes.items : []);
    } catch (err) {
      console.error('Error cargando Listas de Materiales:', err);
      showToast('Error al cargar puertas y listas de materiales.', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchBase();
  }, [fetchBase]);

  useSmartPolling({
    domains: ['reqmetales', 'puertas'],
    fetchVersions: getVersions,
    onDomainChange: () => fetchBase(true),
    intervalMs: 45000,
    enabled: true,
  });

  // Talleres y estados disponibles dinámicamente
  const talleresDisponibles = useMemo(() => {
    const set = new Set(['Santa Ana', 'Sonsonate']);
    puertasRaw.forEach((p) => {
      const t = String(p.taller || '').trim();
      if (t) set.add(t);
    });
    return Array.from(set);
  }, [puertasRaw]);

  const estadosDisponibles = useMemo(() => {
    const orden = ['Por fabricar', 'En proceso', 'En armado'];
    const set = new Set(orden);
    puertasRaw.forEach((p) => {
      const e = String(p.estado || '').trim();
      if (e) set.add(e);
    });
    return Array.from(set);
  }, [puertasRaw]);

  const puertasById = useMemo(() => {
    const map = {};
    puertasRaw.forEach((p) => {
      map[p.puerta_id] = p;
    });
    return map;
  }, [puertasRaw]);

  // Puertas filtradas en el panel izquierdo
  const puertasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return puertasRaw.filter((p) => {
      if (soloConMateriales && Number(p.total_lineas || (p.lineas?.length || 0)) === 0) {
        return false;
      }
      if (filtroTaller !== 'TODOS' && String(p.taller || '').trim() !== filtroTaller) {
        return false;
      }
      if (
        filtroEstado !== 'TODOS' &&
        normalizarTxt(p.estado) !== normalizarTxt(filtroEstado)
      ) {
        return false;
      }
      if (q) {
        return (
          String(p.puerta_id || '').toLowerCase().includes(q) ||
          String(p.cliente || '').toLowerCase().includes(q) ||
          String(p.modelo || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [puertasRaw, busqueda, filtroTaller, filtroEstado, soloConMateriales]);

  // Modo automático: 1 puerta = INDIVIDUAL | 2+ puertas = CONSOLIDADO
  const modoActual = seleccionadas.length <= 1 ? 'INDIVIDUAL' : 'CONSOLIDADO';
  const puertaIndividualInfo =
    seleccionadas.length === 1 ? puertasById[seleccionadas[0]] || null : null;

  // Consumir reqmetal.list (1 puerta) o reqmetal.consolidar (2+ puertas) cuando cambia selección
  const selKey = seleccionadas.join(',');
  useEffect(() => {
    let cancelled = false;
    const ids = selKey ? selKey.split(',') : [];

    if (ids.length === 0) {
      setLineasIndividualApi([]);
      setConsolidadoApi(null);
      setLoadingDetalle(false);
      return;
    }

    setLoadingDetalle(true);
    if (ids.length === 1) {
      const pid = ids[0];
      // Vista previa instantánea desde resumenGeneral mientras refresca reqmetal.list
      const precarga = puertasById[pid]?.lineas || [];
      setLineasIndividualApi(precarga);
      setConsolidadoApi(null);

      reqMetalApi.list(pid, false)
        .then((res) => {
          if (!cancelled && Array.isArray(res?.items)) {
            setLineasIndividualApi(res.items);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoadingDetalle(false);
        });
    } else {
      setLineasIndividualApi([]);
      reqMetalApi.consolidar(ids)
        .then((res) => {
          if (!cancelled && res?.ok) {
            setConsolidadoApi(res);
          }
        })
        .catch(() => {
          if (!cancelled) setConsolidadoApi(null);
        })
        .finally(() => {
          if (!cancelled) setLoadingDetalle(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [selKey, puertasById]);

  // Fallback local reactivo de consolidado mientras responde reqmetal.consolidar
  const filasConsolidadoBase = useMemo(() => {
    if (consolidadoApi && Array.isArray(consolidadoApi.filas)) {
      return consolidadoApi.filas;
    }
    if (seleccionadas.length < 2) return [];
    const mapa = {};
    seleccionadas.forEach((pid) => {
      const door = puertasById[pid];
      (door?.lineas || []).forEach((l) => {
        const sku = String(l.sku || 'NUEVO').trim().toUpperCase();
        const material = String(l.material || '').trim();
        const unidad = String(l.unidad || 'unidad').trim();
        const key = `${sku !== 'NUEVO' ? sku : material.toUpperCase()}|${unidad.toLowerCase()}`;
        const cant = Number(l.cantidad || 0);
        const conf = String(l.confirmada || '').toUpperCase() === 'SI';
        if (!mapa[key]) {
          mapa[key] = {
            key,
            sku,
            material,
            unidad,
            capa: l.capa,
            por_puerta: {},
            total: 0,
            confirmado: 0,
            pendiente: 0,
          };
        }
        mapa[key].por_puerta[pid] = Math.round(((mapa[key].por_puerta[pid] || 0) + cant) * 100) / 100;
        mapa[key].total = Math.round((mapa[key].total + cant) * 100) / 100;
        if (conf) mapa[key].confirmado = Math.round((mapa[key].confirmado + cant) * 100) / 100;
        mapa[key].pendiente = Math.max(0, Math.round((mapa[key].total - mapa[key].confirmado) * 100) / 100);
      });
    });
    return Object.values(mapa).sort((a, b) => a.material.localeCompare(b.material, 'es'));
  }, [consolidadoApi, seleccionadas, puertasById]);

  // Filas base antes de filtro de capa (para conteos en los chips)
  const filasBaseSinFiltro =
    modoActual === 'INDIVIDUAL' ? lineasIndividualApi : filasConsolidadoBase;

  const conteoPorCapa = useMemo(() => {
    const c = { TODOS: filasBaseSinFiltro.length, MET: 0, HER: 0, PIN: 0 };
    filasBaseSinFiltro.forEach((item) => {
      if (matchesCapaFiltro(item, 'MET')) c.MET += 1;
      else if (matchesCapaFiltro(item, 'HER')) c.HER += 1;
      else if (matchesCapaFiltro(item, 'PIN')) c.PIN += 1;
    });
    return c;
  }, [filasBaseSinFiltro]);

  // Filas filtradas por capa (usadas tanto en la tabla en pantalla como en las 4 exportaciones)
  const filasIndividualFiltradas = useMemo(
    () => (lineasIndividualApi || []).filter((l) => matchesCapaFiltro(l, capaFiltro)),
    [lineasIndividualApi, capaFiltro]
  );

  const filasConsolidadoFiltradas = useMemo(
    () => (filasConsolidadoBase || []).filter((f) => matchesCapaFiltro(f, capaFiltro)),
    [filasConsolidadoBase, capaFiltro]
  );

  const filasVisibles =
    modoActual === 'INDIVIDUAL' ? filasIndividualFiltradas : filasConsolidadoFiltradas;

  const totalesUnidadFiltrados = useMemo(
    () =>
      calcularTotalesPorUnidad(
        filasVisibles,
        modoActual === 'INDIVIDUAL' ? 'cantidad' : 'total'
      ),
    [filasVisibles, modoActual]
  );

  const togglePuerta = (pid) => {
    setSeleccionadas((prev) =>
      prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]
    );
  };

  const handleSeleccionarTodasFiltradas = () => {
    const ids = puertasFiltradas.map((p) => p.puerta_id);
    setSeleccionadas(ids);
  };

  const handleLimpiarSeleccion = () => {
    setSeleccionadas([]);
  };

  // Exportación unificada: registra PMT-AA-NNN en Req_Pedidos vía reqmetal.exportar y ejecuta formato elegido
  const handleExportar = async (formato) => {
    if (!seleccionadas.length || !filasVisibles.length) {
      showToast('Selecciona al menos una puerta con materiales visibles para exportar.', 'error');
      return;
    }

    setExporting(true);
    let pedidoId = `PMT-${new Date().toISOString().slice(0, 10)}`;
    const metaCapa = getCapaFiltroMeta(capaFiltro);

    try {
      if (puedeRegistrarExport) {
        try {
          const res = await reqMetalApi.exportar(modoActual, seleccionadas, formato);
          if (res?.pedido_id) pedidoId = res.pedido_id;
          // Refrescar historial en segundo plano
          reqMetalApi
            .pedidosList()
            .then((pedRes) => {
              if (Array.isArray(pedRes?.items)) setPedidosHistorial(pedRes.items);
            })
            .catch(() => {});
        } catch (regErr) {
          console.warn('No se pudo registrar snapshot en Req_Pedidos:', regErr);
        }
      }

      if (formato === 'WHATSAPP') {
        const texto = buildWhatsAppMateriales({
          mode: modoActual,
          pedidoId,
          puertaInfo: puertaIndividualInfo,
          puertasIds: seleccionadas,
          filasIndividual: filasIndividualFiltradas,
          filasConsolidado: filasConsolidadoFiltradas,
          totalesUnidad: totalesUnidadFiltrados,
          capaFiltro,
        });
        const isSmallMobile = typeof window !== 'undefined' && window.innerWidth < 768;
        if (isSmallMobile && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          try {
            await navigator.share({
              title: `${metaCapa.pdfTitle} (${pedidoId})`,
              text: texto,
            });
            showToast(`✔ Lista ${pedidoId} (${metaCapa.short}) compartida.`);
          } catch (shareErr) {
            if (shareErr?.name !== 'AbortError') {
              await navigator.clipboard.writeText(texto);
              showToast(`✔ Lista ${pedidoId} (${metaCapa.short}) copiada para WhatsApp.`);
            }
          }
        } else {
          await navigator.clipboard.writeText(texto);
          showToast(`✔ Lista ${pedidoId} (${metaCapa.short}) copiada para WhatsApp.`);
        }
      } else if (formato === 'TSV') {
        const tsv = buildTsvMateriales({
          mode: modoActual,
          puertasIds: seleccionadas,
          filasIndividual: filasIndividualFiltradas,
          filasConsolidado: filasConsolidadoFiltradas,
        });
        await navigator.clipboard.writeText(tsv);
        showToast(`✔ Tabla ${pedidoId} copiada en TSV para pegar directo en Excel / Sheets.`);
      } else if (formato === 'CSV') {
        downloadCsvMateriales({
          pedidoId,
          mode: modoActual,
          puertasIds: seleccionadas,
          filasIndividual: filasIndividualFiltradas,
          filasConsolidado: filasConsolidadoFiltradas,
          capaFiltro,
        });
        showToast(`✔ Excel (.csv) ${pedidoId} descargado y registrado en Req_Pedidos.`);
      } else if (formato === 'PDF') {
        downloadPdfMateriales({
          pedidoId,
          mode: modoActual,
          puertaInfo: puertaIndividualInfo,
          puertasIds: seleccionadas,
          filasIndividual: filasIndividualFiltradas,
          filasConsolidado: filasConsolidadoFiltradas,
          totalesUnidad: totalesUnidadFiltrados,
          capaFiltro,
        });
        showToast(`✔ PDF ${pedidoId} (${metaCapa.pdfTitle}) descargado y registrado en Req_Pedidos.`);
      }
    } catch (err) {
      showToast(err?.message || 'Error al generar exportación.', 'error');
    } finally {
      setExporting(false);
    }
  };

  // Re-descarga directa desde snapshot_json en Historial (Req_Pedidos) sin re-armar
  const handleRedescargarHistorial = async (ped, formato) => {
    const snapshot = parseJsonSafe(ped.snapshot_json, null);
    const puertasIds = parseJsonSafe(ped.puertas_json, snapshot?.puertas || []);
    const filas = Array.isArray(snapshot?.filas) ? snapshot.filas : [];

    if (!filas.length) {
      showToast(`El pedido ${ped.pedido_id} no contiene snapshot_json descargable.`, 'error');
      return;
    }

    const totales =
      snapshot?.totales_por_unidad && Object.keys(snapshot.totales_por_unidad).length > 0
        ? snapshot.totales_por_unidad
        : calcularTotalesPorUnidad(filas, 'total');
    const fechaStr = ped.fecha ? new Date(ped.fecha).toLocaleString('es-SV') : '';

    try {
      if (formato === 'PDF') {
        downloadPdfMateriales({
          pedidoId: ped.pedido_id,
          mode: 'CONSOLIDADO',
          puertasIds,
          filasConsolidado: filas,
          totalesUnidad: totales,
          capaFiltro: 'TODOS',
          fechaTexto: fechaStr,
        });
        showToast(`✔ PDF ${ped.pedido_id} re-descargado desde snapshot.`);
      } else if (formato === 'CSV') {
        downloadCsvMateriales({
          pedidoId: ped.pedido_id,
          mode: 'CONSOLIDADO',
          puertasIds,
          filasConsolidado: filas,
          capaFiltro: 'TODOS',
        });
        showToast(`✔ Excel (.csv) ${ped.pedido_id} re-descargado desde snapshot.`);
      } else if (formato === 'WHATSAPP') {
        const txt = buildWhatsAppMateriales({
          mode: 'CONSOLIDADO',
          pedidoId: ped.pedido_id,
          puertasIds,
          filasConsolidado: filas,
          totalesUnidad: totales,
          capaFiltro: 'TODOS',
        });
        await navigator.clipboard.writeText(txt);
        showToast(`✔ Pedido ${ped.pedido_id} copiado para WhatsApp desde snapshot.`);
      }
    } catch (err) {
      showToast(err?.message || 'Error al re-descargar desde historial.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl font-bold text-xs flex items-center gap-2 border max-w-md ${
            toast.type === 'error'
              ? 'bg-rose-500 text-slate-950 border-rose-400'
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

      {/* Cabecera Principal */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-100 flex items-center gap-2.5 flex-wrap">
              <span className="p-2 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
                <FileDown className="w-5 h-5" />
              </span>
              <span>Listas de Materiales</span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Solo lectura y exportación — sin salida de inventario</span>
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Selecciona 1 puerta para lista <strong className="text-slate-200">Individual</strong> o 2+ puertas para lista{' '}
              <strong className="text-amber-300">Consolidada por SKU</strong>. Filtra por capa para separar pedidos de metales, herrajes o pintura.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setActiveTab('GENERAR')}
                className={`px-3.5 py-2 rounded-lg text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'GENERAR'
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Generar Lista</span>
                {seleccionadas.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-slate-950/30 text-[10px]">
                    {seleccionadas.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('HISTORIAL')}
                className={`px-3.5 py-2 rounded-lg text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'HISTORIAL'
                    ? 'bg-teal-500 text-slate-950 shadow-md shadow-teal-500/20'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Historial de Listas ({pedidosHistorial.length})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => fetchBase()}
              disabled={loading}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-400' : ''}`} />
              <span>Sincronizar</span>
            </button>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: GENERADOR DE LISTAS (2 PASOS EN MÓVIL / SPLIT EN DESKTOP)  */}
      {/* ================================================================= */}
      {activeTab === 'GENERAR' && (
        <div className="space-y-4">
          {/* Switch de 2 pasos exclusivo Móvil (< 768px) */}
          <div className="md:hidden grid grid-cols-2 gap-1.5 bg-slate-900 border border-slate-800 rounded-2xl p-1.5">
            <button
              type="button"
              onClick={() => setMobileStep(1)}
              className={`min-h-[44px] rounded-xl text-xs font-black transition cursor-pointer flex items-center justify-center gap-1.5 ${
                mobileStep === 1
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>1. Puertas</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${mobileStep === 1 ? 'bg-slate-950/25' : 'bg-slate-800'}`}>
                {seleccionadas.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMobileStep(2)}
              className={`min-h-[44px] rounded-xl text-xs font-black transition cursor-pointer flex items-center justify-center gap-1.5 ${
                mobileStep === 2
                  ? 'bg-emerald-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>2. Lista y Envío</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${mobileStep === 2 ? 'bg-slate-950/25' : 'bg-slate-800'}`}>
                {filasVisibles.length}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* PANEL IZQUIERDO: SELECCIÓN DE PUERTAS (CHECKLIST) */}
          <aside className={`${mobileStep === 1 ? 'block' : 'hidden'} md:block md:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-xl`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-black text-slate-100">
                Puertas ({puertasFiltradas.length})
              </h2>
              <div className="flex items-center gap-2 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={handleSeleccionarTodasFiltradas}
                  className="text-teal-400 hover:text-teal-300 cursor-pointer"
                >
                  Seleccionar todas ({puertasFiltradas.length})
                </button>
                <span className="text-slate-700">·</span>
                <button
                  type="button"
                  onClick={handleLimpiarSeleccion}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  Limpiar
                </button>
              </div>
            </div>

            {/* Buscador */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar DEC-10-12, cliente o modelo..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            {/* Filtros rápidos: Taller + Estado */}
            <div className="grid grid-cols-2 gap-2">
              <select
                value={filtroTaller}
                onChange={(e) => setFiltroTaller(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500 cursor-pointer"
              >
                <option value="TODOS">Taller: Todos</option>
                {talleresDisponibles.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={filtroEstado}
                onChange={(e) => setFiltroEstado(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500 cursor-pointer"
              >
                <option value="TODOS">Estado: Todos</option>
                {estadosDisponibles.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </select>
            </div>

            {/* Toggle "Solo puertas con materiales guardados" (activo por defecto) */}
            <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800 cursor-pointer">
              <span className="text-[11px] font-bold text-slate-300">
                Solo puertas con materiales guardados
              </span>
              <input
                type="checkbox"
                checked={soloConMateriales}
                onChange={(e) => setSoloConMateriales(e.target.checked)}
                className="accent-emerald-500 w-4 h-4 cursor-pointer"
              />
            </label>

            {/* Checklist de Tarjetas */}
            <div className="space-y-2 max-h-[62vh] overflow-y-auto pr-1">
              {loading && puertasRaw.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Cargando puertas con materiales...
                </div>
              ) : puertasFiltradas.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 px-3">
                  No hay puertas que coincidan con estos filtros.
                </div>
              ) : (
                puertasFiltradas.map((p) => {
                  const id = p.puerta_id;
                  const checked = seleccionadas.includes(id);
                  const totalLins = Number(p.total_lineas ?? p.lineas?.length ?? 0);

                  return (
                    <div
                      key={id}
                      onClick={() => togglePuerta(id)}
                      className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start gap-2.5 ${
                        checked
                          ? 'border-amber-500 bg-amber-500/10 shadow-md shadow-amber-500/10'
                          : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                      }`}
                    >
                      <span className="mt-0.5 text-amber-400 shrink-0">
                        {checked ? (
                          <CheckSquare className="w-4 h-4" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-600" />
                        )}
                      </span>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-black text-xs text-amber-400">
                            {id}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              totalLins > 0
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            {totalLins} lín.
                          </span>
                        </div>

                        <div className="text-xs font-bold text-slate-100 truncate mt-0.5">
                          {p.cliente || 'Cliente sin nombre'}
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-1">
                          <div className="text-[11px] text-slate-400 truncate">
                            {p.modelo || 'Modelo'} ·{' '}
                            <span className="text-sky-400">{p.taller || 'Sin taller'}</span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase border shrink-0 ${getEstadoPill(
                              p.estado
                            )}`}
                          >
                            {p.estado || 'Sin estado'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Botón móvil Paso 1 -> Paso 2 */}
            {seleccionadas.length > 0 && (
              <button
                type="button"
                onClick={() => setMobileStep(2)}
                className="md:hidden w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 cursor-pointer"
              >
                Continuar a Lista y Envío ({seleccionadas.length}{' '}
                {seleccionadas.length === 1 ? 'puerta' : 'puertas'}) →
              </button>
            )}
          </aside>

          {/* PANEL DERECHO: VISTA PREVIA Y DESCARGA */}
          <section className={`${mobileStep === 2 ? 'block pb-20 md:pb-5' : 'hidden'} md:block md:col-span-8 bg-slate-900 border border-slate-800 rounded-2xl p-4 md:p-5 shadow-xl space-y-4`}>
            {seleccionadas.length === 0 ? (
              <div className="py-16 px-6 text-center space-y-3">
                <PackageOpen className="w-10 h-10 text-amber-400/70 mx-auto" />
                <div className="text-sm font-black text-slate-200">
                  Selecciona una o más puertas en el panel izquierdo
                </div>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  • <strong className="text-slate-200">1 puerta</strong> abre vista{' '}
                  <strong className="text-amber-300">Individual</strong> con uso, confirmación y notas.
                  <br />• <strong className="text-slate-200">2 o más puertas</strong> abre vista{' '}
                  <strong className="text-emerald-300">Consolidada por SKU</strong> lista para proveedor o bodega.
                </p>
              </div>
            ) : (
              <>
                {/* Cabecera del Panel Derecho: Modo Automático + Barra de Exportación */}
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-800">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-black uppercase border ${
                          modoActual === 'INDIVIDUAL'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        }`}
                      >
                        {modoActual === 'INDIVIDUAL' ? (
                          <ListChecks className="w-3.5 h-3.5" />
                        ) : (
                          <Layers className="w-3.5 h-3.5" />
                        )}
                        <span>
                          Modo {modoActual} ({seleccionadas.length}{' '}
                          {seleccionadas.length === 1 ? 'puerta' : 'puertas'})
                        </span>
                      </span>
                      {loadingDetalle && (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
                      )}
                    </div>

                    {modoActual === 'INDIVIDUAL' && puertaIndividualInfo ? (
                      <div className="text-xs text-slate-300 mt-1.5">
                        <strong className="font-mono text-amber-400">
                          {puertaIndividualInfo.puerta_id}
                        </strong>{' '}
                        · <strong>{puertaIndividualInfo.cliente}</strong> ({puertaIndividualInfo.modelo}) ·{' '}
                        <span className="text-sky-400">{puertaIndividualInfo.taller}</span>
                        {puertaIndividualInfo.medidas ? ` · ${puertaIndividualInfo.medidas}` : ''}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {seleccionadas.map((pid) => (
                          <span
                            key={pid}
                            className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-amber-300"
                          >
                            {pid}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Barra de 4 botones de exportación (Desktop >= 768px) */}
                  {filasVisibles.length > 0 && (
                    <div className="hidden md:flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={() => handleExportar('WHATSAPP')}
                        className="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </button>
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={() => handleExportar('TSV')}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>TSV</span>
                      </button>
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={() => handleExportar('CSV')}
                        className="px-3 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Excel (.csv)</span>
                      </button>
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={() => handleExportar('PDF')}
                        className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-lg shadow-amber-500/20 cursor-pointer disabled:opacity-50"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Chips de Filtro por Capa (se aplica a pantalla y a los 4 formatos) */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1 mr-1">
                      <Filter className="w-3 h-3" />
                      <span>Capa:</span>
                    </span>
                    {CAPA_FILTROS_EXPORT.map((chip) => {
                      const active = capaFiltro === chip.id;
                      const count = conteoPorCapa[chip.id] || 0;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setCapaFiltro(chip.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition cursor-pointer flex items-center gap-1.5 ${
                            active
                              ? chip.id === 'HER'
                                ? 'bg-violet-500 text-slate-950 border-violet-400'
                                : chip.id === 'PIN'
                                ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                                : chip.id === 'MET'
                                ? 'bg-amber-500 text-slate-950 border-amber-400'
                                : 'bg-slate-100 text-slate-950 border-white'
                              : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          <span>{chip.label}</span>
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                              active ? 'bg-slate-950/25' : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <span className="text-[11px] text-slate-400">
                    Título PDF:{' '}
                    <strong className="text-amber-300">
                      {getCapaFiltroMeta(capaFiltro).pdfTitle}
                    </strong>
                  </span>
                </div>

                {/* Tarjetas Móvil (< 768px): Cero scroll horizontal */}
                <div className="md:hidden space-y-2.5">
                  {filasVisibles.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500 bg-slate-950/60 rounded-xl border border-slate-800">
                      No hay líneas en esta capa para las puertas seleccionadas.
                    </div>
                  ) : modoActual === 'INDIVIDUAL' ? (
                    filasIndividualFiltradas.map((l) => {
                      const conf = String(l.confirmada || '').toUpperCase() === 'SI';
                      const cb = getCapaBadgeExport(l.capa, l.sku);
                      return (
                        <div
                          key={l.req_id || `${l.sku}-${l.material}`}
                          className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-black text-xs text-amber-400">
                                {l.sku}
                              </span>
                              <span className={`text-[9px] font-black px-1.5 py-0.2 rounded border ${cb.cls}`}>
                                {cb.code}
                              </span>
                              <span
                                className={`px-2 py-0.2 rounded-full text-[9px] font-bold border ${
                                  conf
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                }`}
                              >
                                {conf ? 'Confirmado' : 'Por confirmar'}
                              </span>
                            </div>
                            <span className="font-mono font-black text-sm text-emerald-300 whitespace-nowrap">
                              {l.cantidad} <span className="text-[11px] font-normal text-slate-400">{l.unidad}</span>
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-slate-100 leading-snug">
                            {l.material}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                            {l.uso && (
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                                {l.uso}
                              </span>
                            )}
                            {l.nota && <span className="text-slate-400">{l.nota}</span>}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    filasConsolidadoFiltradas.map((f) => {
                      const cb = getCapaBadgeExport(f.capa, f.sku);
                      const porP = f.por_puerta || f.porPuerta || {};
                      return (
                        <div
                          key={f.key || `${f.sku}-${f.unidad}`}
                          className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-black text-xs text-amber-400">
                                {f.sku}
                              </span>
                              <span className={`text-[9px] font-black px-1.5 py-0.2 rounded border ${cb.cls}`}>
                                {cb.code}
                              </span>
                            </div>
                            <div className="text-right whitespace-nowrap">
                              <div className="font-mono font-black text-sm text-emerald-300">
                                {f.total} <span className="text-[11px] font-normal text-slate-400">{f.unidad}</span>
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                Conf: {f.confirmado}
                              </div>
                            </div>
                          </div>
                          <div className="text-xs font-semibold text-slate-100 leading-snug">
                            {f.material}
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {Object.entries(porP)
                              .filter(([, q]) => Number(q) > 0)
                              .map(([pid, q]) => (
                                <span
                                  key={pid}
                                  className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300"
                                >
                                  {pid}: <strong className="text-amber-300">{q}</strong>
                                </span>
                              ))}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Tabla de Vista Previa (Desktop >= 768px) */}
                <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-800">
                  {modoActual === 'INDIVIDUAL' ? (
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
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {filasIndividualFiltradas.length === 0 ? (
                          <tr>
                            <td colSpan="7" className="py-10 text-center text-slate-500">
                              No hay líneas en esta capa para la puerta seleccionada.
                            </td>
                          </tr>
                        ) : (
                          filasIndividualFiltradas.map((l) => {
                            const conf = String(l.confirmada || '').toUpperCase() === 'SI';
                            const cb = getCapaBadgeExport(l.capa, l.sku);
                            return (
                              <tr key={l.req_id || `${l.sku}-${l.material}`} className="hover:bg-slate-800/40">
                                <td className="py-2.5 px-3 font-mono font-bold text-amber-400 whitespace-nowrap">
                                  <div className="flex items-center gap-1.5">
                                    <span>{l.sku}</span>
                                    <span className={`text-[9px] font-black px-1.5 py-0.2 rounded border ${cb.cls}`}>
                                      {cb.code}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 font-semibold text-slate-100">
                                  {l.material}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-black text-emerald-300">
                                  {l.cantidad}
                                </td>
                                <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                                  {l.unidad}
                                </td>
                                <td className="py-2.5 px-3">
                                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                                    {l.uso || '—'}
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
                                <td className="py-2.5 px-3 text-slate-400">
                                  {l.nota || '—'}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950/80 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="py-2.5 px-3">SKU</th>
                          <th className="py-2.5 px-3">Material</th>
                          <th className="py-2.5 px-3">Desglose por Puerta</th>
                          <th className="py-2.5 px-3 text-right">Total</th>
                          <th className="py-2.5 px-3 text-right">Conf.</th>
                          <th className="py-2.5 px-3">Unidad</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {filasConsolidadoFiltradas.length === 0 ? (
                          <tr>
                            <td colSpan="6" className="py-10 text-center text-slate-500">
                              No hay materiales en esta capa para las puertas seleccionadas.
                            </td>
                          </tr>
                        ) : (
                          filasConsolidadoFiltradas.map((f) => {
                            const cb = getCapaBadgeExport(f.capa, f.sku);
                            const porP = f.por_puerta || f.porPuerta || {};
                            const falta = Math.max(
                              0,
                              Math.round((Number(f.total || 0) - Number(f.confirmado || 0)) * 100) / 100
                            );
                            return (
                              <tr key={f.key || `${f.sku}-${f.unidad}`} className="hover:bg-slate-800/40">
                                <td className="py-2.5 px-3 font-mono font-bold text-amber-400 whitespace-nowrap">
                                  <div className="flex items-center gap-1.5">
                                    <span>{f.sku}</span>
                                    <span className={`text-[9px] font-black px-1.5 py-0.2 rounded border ${cb.cls}`}>
                                      {cb.code}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 font-semibold text-slate-100">
                                  {f.material}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="flex flex-wrap gap-1">
                                    {Object.entries(porP)
                                      .filter(([, q]) => Number(q) > 0)
                                      .map(([pid, q]) => (
                                        <span
                                          key={pid}
                                          className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-300"
                                        >
                                          {pid}: <strong className="text-amber-300">{q}</strong>
                                        </span>
                                      ))}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-black text-emerald-300 text-sm">
                                  {f.total}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono">
                                  <span className={falta > 0 ? 'text-amber-300 font-bold' : 'text-emerald-400'}>
                                    {f.confirmado}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                                  {f.unidad}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  )}
                </div>

                {/* Pie: Resumen por unidad */}
                <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">
                    Líneas visibles:{' '}
                    <strong className="text-slate-100">{filasVisibles.length}</strong>
                    {capaFiltro !== 'TODOS' && (
                      <span className="ml-2 text-amber-300 font-bold">
                        (Filtrado: {getCapaFiltroMeta(capaFiltro).label})
                      </span>
                    )}
                  </span>
                  <span className="font-mono font-black text-emerald-300">
                    Resumen por unidad: {formatResumenUnidades(totalesUnidadFiltrados)}
                  </span>
                </div>
              </>
            )}
          </section>
          </div>

          {/* Barra fija inferior móvil de exportación (Paso 2) */}
          {mobileStep === 2 && filasVisibles.length > 0 && (
            <div className="md:hidden fixed bottom-16 inset-x-0 z-30 bg-slate-950/95 backdrop-blur-md border-t border-slate-800 px-3 py-2.5 pb-[calc(env(safe-area-inset-bottom)+6px)] shadow-2xl">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handleExportar('WHATSAPP')}
                  className="flex-1 min-h-[46px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-50"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>WhatsApp</span>
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handleExportar('PDF')}
                  className="min-h-[46px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <FileText className="w-4 h-4" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handleExportar('CSV')}
                  className="min-h-[46px] px-3 rounded-xl bg-sky-500/20 border border-sky-500/40 text-sky-300 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handleExportar('TSV')}
                  className="min-h-[46px] px-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center cursor-pointer disabled:opacity-50"
                  title="Copiar TSV"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: HISTORIAL DE LISTAS (Req_Pedidos)                          */}
      {/* ================================================================= */}
      {activeTab === 'HISTORIAL' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-slate-100">
                Historial de Listas Generadas (Req_Pedidos)
              </h2>
              <p className="text-xs text-slate-400">
                Re-descarga cualquier pedido histórico directamente desde su{' '}
                <code className="text-teal-300">snapshot_json</code> sin volver a armarlo.
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-slate-400">
              {pedidosHistorial.length} registro(s)
            </span>
          </div>

          {/* Historial en tarjetas para Móvil (< 768px) */}
          <div className="md:hidden space-y-2.5">
            {pedidosHistorial.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Aún no se han exportado listas registradas en Req_Pedidos.
              </div>
            ) : (
              pedidosHistorial.map((ped) => {
                const puertasArr = parseJsonSafe(ped.puertas_json, []);
                const hasSnapshot = Boolean(parseJsonSafe(ped.snapshot_json, null)?.filas?.length);
                return (
                  <div
                    key={ped.pedido_id}
                    className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-black text-xs text-amber-400">
                        {ped.pedido_id}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-300 border border-teal-500/35">
                        {ped.tipo || 'CONSOLIDADO'} · {ped.total_lineas ?? 0} lín.
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {ped.fecha ? new Date(ped.fecha).toLocaleString('es-SV') : '—'}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {puertasArr.map((pid) => (
                        <span
                          key={pid}
                          className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-slate-900 border border-slate-700 text-slate-300"
                        >
                          {pid}
                        </span>
                      ))}
                    </div>
                    <div className="text-[11px] font-mono text-emerald-300">
                      {ped.resumen_unidades || '—'}
                    </div>
                    {hasSnapshot && (
                      <div className="grid grid-cols-3 gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => handleRedescargarHistorial(ped, 'WHATSAPP')}
                          className="min-h-[38px] rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-black cursor-pointer"
                        >
                          WhatsApp
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRedescargarHistorial(ped, 'PDF')}
                          className="min-h-[38px] rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 text-xs font-black cursor-pointer"
                        >
                          PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRedescargarHistorial(ped, 'CSV')}
                          className="min-h-[38px] rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-300 text-xs font-black cursor-pointer"
                        >
                          Excel
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Historial en tabla para Escritorio (>= 768px) */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/80 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">Pedido ID</th>
                  <th className="py-2.5 px-3">Fecha</th>
                  <th className="py-2.5 px-3">Tipo</th>
                  <th className="py-2.5 px-3">Puertas Incluidas</th>
                  <th className="py-2.5 px-3 text-right">Líneas</th>
                  <th className="py-2.5 px-3">Resumen Unidades</th>
                  <th className="py-2.5 px-3 text-right">Re-descargar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {pedidosHistorial.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="py-10 text-center text-slate-500">
                      Aún no se han exportado listas registradas en Req_Pedidos.
                    </td>
                  </tr>
                ) : (
                  pedidosHistorial.map((ped) => {
                    const puertasArr = parseJsonSafe(ped.puertas_json, []);
                    const hasSnapshot = Boolean(parseJsonSafe(ped.snapshot_json, null)?.filas?.length);
                    return (
                      <tr key={ped.pedido_id} className="hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-mono font-black text-amber-400 whitespace-nowrap">
                          {ped.pedido_id}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                          {ped.fecha ? new Date(ped.fecha).toLocaleString('es-SV') : '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                              String(ped.tipo || '').toUpperCase() === 'INDIVIDUAL'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                : 'bg-teal-500/15 text-teal-300 border-teal-500/35'
                            }`}
                          >
                            {ped.tipo || 'CONSOLIDADO'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap gap-1 max-w-xs">
                            {puertasArr.map((pid) => (
                              <span
                                key={pid}
                                className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-slate-950 border border-slate-700 text-slate-300"
                              >
                                {pid}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-100">
                          {ped.total_lineas ?? 0}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-emerald-300">
                          {ped.resumen_unidades || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {hasSnapshot ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleRedescargarHistorial(ped, 'PDF')}
                                className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-[10px] font-black cursor-pointer"
                                title="Re-descargar PDF"
                              >
                                PDF
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRedescargarHistorial(ped, 'CSV')}
                                className="px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-[10px] font-black cursor-pointer"
                                title="Re-descargar Excel (.csv)"
                              >
                                Excel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRedescargarHistorial(ped, 'WHATSAPP')}
                                className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[10px] font-black cursor-pointer"
                                title="Copiar para WhatsApp"
                              >
                                WA
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-500">Sin snapshot</span>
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
      )}
    </div>
  );
}
