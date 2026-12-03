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

const EMPTY_FORM = {
  req_id: '',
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
    .map(([u, v]) => `${Number(v.toFixed(2))} ${u}`)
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

  // Filtros y selección
  const [filtroTaller, setFiltroTaller] = useState('TODOS');
  const [busqueda, setBusqueda] = useState('');
  const [puertaActivaId, setPuertaActivaId] = useState(initialPuertaSku || '');
  const [seleccionadas, setSeleccionadas] = useState(
    initialPuertaSku ? [initialPuertaSku] : []
  );
  const [tabSalida, setTabSalida] = useState('INDIVIDUAL'); // 'INDIVIDUAL' | 'CONSOLIDADO' | 'HISTORIAL'

  // Formulario captura / edición
  const [modoLibre, setModoLibre] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [loadingBom, setLoadingBom] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const fetchAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [pRes, cRes, rRes, pedRes] = await Promise.all([
        api.getPuertas({ pageSize: 200 }).catch(() => ({ rows: [] })),
        api.getCatalogo({ pageSize: 500 }).catch(() => ({ rows: [] })),
        reqMetalApi.list().catch(() => ({ items: [], ultima_exportacion_por_puerta: {} })),
        reqMetalApi.pedidosList().catch(() => ({ items: [] })),
      ]);

      setPuertasRaw(pRes?.rows || []);
      setCatalogoRaw(cRes?.rows || []);
      setLineasRaw(rRes?.items || []);
      setUltimaExportPorPuerta(rRes?.ultima_exportacion_por_puerta || {});
      setPedidosHistorial(pedRes?.items || []);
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

  // Puertas activas (excluye Entregada / Cancelada salvo si coincide con initialPuertaSku para consulta)
  const puertas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return puertasRaw.filter((p) => {
      const est = String(p.estado || '').trim().toUpperCase();
      const pid = String(p.sku_puerta || '').trim();
      if ((est === 'ENTREGADA' || est === 'CANCELADA') && pid !== initialPuertaSku) {
        return false;
      }
      if (filtroTaller !== 'TODOS' && String(p.taller || '').trim() !== filtroTaller) {
        return false;
      }
      if (q) {
        return (
          pid.toLowerCase().includes(q) ||
          String(p.cliente || '').toLowerCase().includes(q) ||
          String(p.modelo || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [puertasRaw, filtroTaller, busqueda, initialPuertaSku]);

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
    }
    return puertas[0] || null;
  }, [puertas, puertaActivaId]);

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

  // Subtotales individuales agrupados por unidad (nunca suma unidades heterogéneas)
  const subtotalesIndividual = useMemo(() => {
    return lineasPuertaActiva.reduce((acc, l) => {
      const u = String(l.unidad || 'unidad').trim();
      acc[u] = Math.round(((acc[u] || 0) + (Number(l.cantidad) || 0)) * 100) / 100;
      return acc;
    }, {});
  }, [lineasPuertaActiva]);

  // Consolidado reactivo para 1..N puertas (espejo exacto de handleReqMetalConsolidar_)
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

  const handleSubmitLinea = async (e) => {
    e.preventDefault();
    if (!puertaActiva) return;
    if (!form.material.trim()) {
      showToast('Indica el material metálico antes de guardar.', 'error');
      return;
    }
    const cantNum = Number(form.cantidad);
    if (!(cantNum > 0)) {
      showToast('La cantidad debe ser mayor a 0.', 'error');
      return;
    }

    setSaving(true);
    try {
      await reqMetalApi.upsert(puertaActiva.sku_puerta, {
        req_id: form.req_id || undefined,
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
      showToast(
        form.req_id
          ? `✔ Línea ${form.req_id} actualizada.`
          : `✔ Metal agregado a ${puertaActiva.sku_puerta}.`
      );
    } catch (err) {
      showToast(err?.message || 'Error al guardar requerimiento.', 'error');
    } finally {
      setSaving(false);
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
      const header = `*REQUERIMIENTO DE METALES — ${puertaActiva.sku_puerta} (${puertaActiva.cliente})*\nTaller: ${puertaActiva.taller || '-'} | Medidas: ${puertaActiva.medidas || '-'}\n`;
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

      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-100 flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
              <Hammer className="w-5 h-5" />
            </span>
            Requerimiento de Metales por Puerta
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-teal-500/15 text-teal-300 border border-teal-500/30">
              SDD-016 · 1 a N Puertas
            </span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Captura técnica por puerta (tubos, varillas, láminas, ángulos, platinas), precarga BOM y consolidado multi-puerta sin mezclar unidades.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchAll()}
          disabled={loading}
          className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 text-xs font-bold flex items-center gap-2 cursor-pointer self-start md:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-400' : ''}`} />
          <span>Sincronizar</span>
        </button>
      </div>

      {/* Layout 2 columnas: Selector N Puertas (Izq) + Ficha & Hoja de Pedido (Der) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* COLUMNA IZQUIERDA: SELECTOR DE 1..N PUERTAS */}
        <aside className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-black text-slate-100">
              Puertas Activas ({puertas.length})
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
                Cargando puertas...
              </div>
            ) : puertas.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No hay puertas activas con este filtro.
              </div>
            ) : (
              puertas.map((p) => {
                const id = p.sku_puerta;
                const doorLines = lineasActivas.filter((l) => l.puerta_id === id);
                const pendingCount = doorLines.filter(
                  (l) => String(l.confirmada || '').toUpperCase() !== 'SI'
                ).length;
                const activa = puertaActiva?.sku_puerta === id;
                const checked = seleccionadas.includes(id);
                const modPostExport = isPuertaModificadaPostExport(id);

                return (
                  <div
                    key={id}
                    onClick={() => setPuertaActivaId(id)}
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
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${
                            doorLines.length === 0
                              ? 'bg-slate-800 text-slate-400 border-slate-700'
                              : pendingCount > 0
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          {doorLines.length} lín.{pendingCount > 0 ? ` · ${pendingCount} pend.` : ''}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-slate-100 truncate mt-0.5">
                        {p.cliente || 'Cliente sin nombre'}
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap mt-0.5">
                        <span>{p.modelo || 'Modelo'}</span>
                        <span>·</span>
                        <span className="text-sky-400">{p.taller || 'Sin taller'}</span>
                        <span>·</span>
                        <span>{p.unidades || 1} u.</span>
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

        {/* COLUMNA DERECHA: FICHA ACTIVA + CAPTURA + HOJA DE PEDIDO */}
        <section className="lg:col-span-8 space-y-5">
          {/* Ficha activa + Formulario de Captura */}
          {puertaActiva && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-black text-base text-amber-400">
                      {puertaActiva.sku_puerta}
                    </span>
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
                      ? 'Sin metales cargados'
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

              {/* Formulario de Captura / Edición */}
              {puedeEditar && (
                <form
                  onSubmit={handleSubmitLinea}
                  className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-amber-400">
                      {form.req_id
                        ? `Editando línea ${form.req_id}`
                        : `Agregar material metálico a ${puertaActiva.sku_puerta}`}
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

                      {form.req_id && (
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
                        Nota técnica (opcional)
                      </label>
                      <input
                        type="text"
                        value={form.nota}
                        onChange={(e) => setForm({ ...form, nota: e.target.value })}
                        placeholder="Ej: corte a 1.99 m, 3 lados"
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
                      <span>{form.req_id ? 'Guardar Cambios' : 'Agregar Material'}</span>
                    </button>
                  </div>
                </form>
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
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    tabSalida === 'INDIVIDUAL'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Individual ({lineasPuertaActiva.length})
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

            {/* TAB 1: INDIVIDUAL */}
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
                      {lineasPuertaActiva.length === 0 ? (
                        <tr>
                          <td colSpan="8" className="py-10 text-center text-slate-500">
                            No hay metales registrados para esta puerta. Agrega una línea arriba o pulsa{' '}
                            <strong className="text-teal-400">Cargar desde BOM</strong>.
                          </td>
                        </tr>
                      ) : (
                        lineasPuertaActiva.map((l) => {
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
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Subtotales por unidad */}
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">
                    Total líneas activas:{' '}
                    <strong className="text-slate-100">{lineasPuertaActiva.length}</strong>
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
                                Las puertas seleccionadas aún no tienen líneas de metales registradas.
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
    </div>
  );
}

export default ReqMetalesView;
