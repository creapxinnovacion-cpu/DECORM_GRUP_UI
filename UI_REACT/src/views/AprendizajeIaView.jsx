import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Sparkles,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Play,
  Sliders,
  MessageCircleQuestion,
  ShieldCheck,
  XCircle,
  Send,
  Plus,
  Edit2,
  Save,
  X,
  Clock,
  BookOpen,
} from 'lucide-react';
import { aprendizajeDiarioApi, costeoApi, getVersions } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useSmartPolling } from '../hooks/useSmartPolling';

const CATEGORIA_STYLE = {
  COSTEO_CONSUMIBLE: {
    label: 'Costeo Consumible',
    cls: 'bg-teal-500/15 text-teal-300 border-teal-500/35',
  },
  BOM_METAL: {
    label: 'BOM Metal',
    cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
  HERRAJE_ESTANDAR: {
    label: 'Herraje Estándar',
    cls: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
  },
  PRECIO_FALTANTE: {
    label: 'Precio Faltante',
    cls: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  },
};

const CONDICIONES_RECETA = [
  { value: 'SIEMPRE', label: 'SIEMPRE (todas las puertas)' },
  { value: 'SI_PLATINA', label: 'SI_PLATINA (si lleva platina)' },
  { value: 'SI_ABATIBLE', label: 'SI_ABATIBLE (vidrio abatible/ventana)' },
  { value: 'POR_COLOR', label: 'POR_COLOR (pintura estándar según color)' },
];

const EMPTY_RECETA_FORM = {
  receta_id: '',
  modelo: 'GENERAL',
  sku: '',
  descripcion: '',
  cantidad_estandar: '1',
  unidad: 'unidad',
  condicion: 'SIEMPRE',
  activo: 'SI',
};

function formatUSD(n) {
  return `$${Number(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function AprendizajeIaView() {
  const { user } = useAuth();
  const role = user?.role || 'lectura';
  const puedeResponder = ['admin', 'compras'].includes(role);

  const [activeSubTab, setActiveSubTab] = useState('PREGUNTAS'); // 'PREGUNTAS' | 'RECETA'
  const [loading, setLoading] = useState(true);
  const [runningCierre, setRunningCierre] = useState(false);
  const [respondingId, setRespondingId] = useState(null);
  const [toast, setToast] = useState(null);

  // Preguntas diarias
  const [preguntas, setPreguntas] = useState([]);
  const [resumen, setResumen] = useState({ pendientes: 0, respondidas: 0, descartadas: 0, total: 0 });
  const [filtroEstado, setFiltroEstado] = useState('PENDIENTE');
  const [notaPorPregunta, setNotaPorPregunta] = useState({});
  const [openNotaId, setOpenNotaId] = useState('');

  // Receta Capa 3
  const [recetas, setRecetas] = useState([]);
  const [recetaForm, setRecetaForm] = useState(EMPTY_RECETA_FORM);
  const [showRecetaForm, setShowRecetaForm] = useState(false);
  const [savingReceta, setSavingReceta] = useState(false);

  const showToast = useCallback((msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4500);
  }, []);

  const fetchAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [pRes, rRes] = await Promise.all([
        aprendizajeDiarioApi.list({ estado: 'TODAS' }).catch(() => null),
        costeoApi.recetaList({}).catch(() => null),
      ]);
      if (pRes?.ok) {
        setPreguntas(pRes.preguntas || []);
        setResumen({
          pendientes: Number(pRes.pendientes || 0),
          respondidas: Number(pRes.respondidas || 0),
          descartadas: Number(pRes.descartadas || 0),
          total: Number(pRes.total || 0),
        });
      }
      if (rRes?.ok) {
        setRecetas(rRes.items || []);
      }
    } catch (err) {
      console.error('Error cargando Aprendizaje IA SDD-018:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useSmartPolling({
    domains: ['reglas', 'reqmetales'],
    fetchVersions: getVersions,
    onDomainChange: () => fetchAll(true),
    intervalMs: 45000,
    enabled: true,
  });

  const preguntasFiltradas = useMemo(() => {
    if (filtroEstado === 'TODAS') return preguntas;
    return preguntas.filter((p) => String(p.estado || 'PENDIENTE').toUpperCase() === filtroEstado);
  }, [preguntas, filtroEstado]);

  const handleEjecutarCierre = async (forzar = false) => {
    if (!puedeResponder) return;
    setRunningCierre(true);
    try {
      const res = await aprendizajeDiarioApi.ejecutarCierre({ forzar });
      await fetchAll(true);
      if (res?.idempotent) {
        showToast(
          res.mensaje || 'El cierre de hoy ya fue ejecutado. Puedes usar "Forzar nuevo análisis" si deseas re-escanear.',
          'info'
        );
      } else if (res?.preguntas_generadas > 0) {
        setFiltroEstado('PENDIENTE');
        showToast(
          `✔ Cierre ejecutado (${res.fecha_cierre}): ${res.preguntas_generadas} pregunta(s) generada(s) de ${res.total_senales_detectadas} señal(es).`
        );
      } else {
        showToast(
          `✔ Cierre ejecutado (${res?.fecha_cierre || 'hoy'}): sin nuevas desviaciones pendientes.`,
          'info'
        );
      }
    } catch (err) {
      showToast(err?.message || 'Error al ejecutar cierre diario de aprendizaje IA.', 'error');
    } finally {
      setRunningCierre(false);
    }
  };

  const handleResponder = async (pregunta, opcion = null, opts = {}) => {
    if (!puedeResponder) return;
    setRespondingId(pregunta.pregunta_id);
    try {
      const notaCustom = String(notaPorPregunta[pregunta.pregunta_id] || '').trim();
      const res = await aprendizajeDiarioApi.responder({
        pregunta_id: pregunta.pregunta_id,
        opcion_id: opcion?.id || '',
        accion: opts.accion || opcion?.action || 'KEEP',
        respuesta_usuario: notaCustom || opcion?.label || opts.label || '',
        descartar: Boolean(opts.descartar),
      });
      setOpenNotaId('');
      setNotaPorPregunta((prev) => {
        const copy = { ...prev };
        delete copy[pregunta.pregunta_id];
        return copy;
      });
      await fetchAll(true);
      showToast(`✔ ${res?.accion_aplicada || 'Respuesta registrada correctamente.'}`);
    } catch (err) {
      showToast(err?.message || 'Error al responder pregunta.', 'error');
    } finally {
      setRespondingId(null);
    }
  };

  const handleSaveReceta = async (e) => {
    e.preventDefault();
    if (!puedeResponder) return;
    if (!recetaForm.sku.trim()) {
      showToast('Indica el SKU del consumible (ej. ABR-001).', 'error');
      return;
    }
    setSavingReceta(true);
    try {
      await costeoApi.recetaUpsert({
        ...recetaForm,
        sku: recetaForm.sku.trim().toUpperCase(),
        modelo: recetaForm.modelo.trim().toUpperCase() || 'GENERAL',
        cantidad_estandar: Number(recetaForm.cantidad_estandar),
        origen_dato: 'VALIDADO_ADMIN',
        confianza: 'ALTA',
      });
      setRecetaForm(EMPTY_RECETA_FORM);
      setShowRecetaForm(false);
      await fetchAll(true);
      showToast('✔ Receta de costeo estándar actualizada (Capa 3).');
    } catch (err) {
      showToast(err?.message || 'Error al guardar receta estándar.', 'error');
    } finally {
      setSavingReceta(false);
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

      {/* Cabecera */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-100 flex items-center gap-2.5 flex-wrap">
              <span className="p-2 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
                <Sparkles className="w-5 h-5" />
              </span>
              <span>Aprendizaje IA · Preguntas del Día</span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-teal-500/15 text-teal-300 border border-teal-500/30">
                Cierre Diario 18:30
              </span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Sin afectación a stock</span>
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              El agente analiza desviaciones de consumibles, patrones BOM, precios en $0.00 y herrajes faltantes. Tus respuestas calibran automáticamente{' '}
              <strong className="text-slate-200">Receta_Costeo_Puerta</strong>,{' '}
              <strong className="text-slate-200">Reglas_Aprendidas</strong> y{' '}
              <strong className="text-slate-200">BOM_Observaciones</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setActiveSubTab('PREGUNTAS')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                  activeSubTab === 'PREGUNTAS'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <MessageCircleQuestion className="w-3.5 h-3.5" />
                <span>Preguntas del Día</span>
                {resumen.pendientes > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px]">
                    {resumen.pendientes}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('RECETA')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                  activeSubTab === 'RECETA'
                    ? 'bg-teal-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Receta Costeo Estándar ({recetas.length})</span>
              </button>
            </div>

            {puedeResponder && activeSubTab === 'PREGUNTAS' && (
              <button
                type="button"
                disabled={runningCierre}
                onClick={() => handleEjecutarCierre(false)}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-lg shadow-amber-500/20 cursor-pointer disabled:opacity-50"
              >
                {runningCierre ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                <span>Ejecutar cierre de hoy</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fetchAll()}
              disabled={loading}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
              <span>Sincronizar</span>
            </button>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: PREGUNTAS DEL DÍA                                          */}
      {/* ================================================================= */}
      {activeSubTab === 'PREGUNTAS' && (
        <div className="space-y-4">
          {/* KPIs + Filtros */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="text-[11px] font-bold uppercase text-amber-300">Pendientes</div>
              <div className="text-2xl font-black font-mono text-amber-400 mt-1">
                {resumen.pendientes}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Máximo 5 por cierre diario</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="text-[11px] font-bold uppercase text-emerald-300">Respondidas</div>
              <div className="text-2xl font-black font-mono text-emerald-400 mt-1">
                {resumen.respondidas}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Aprendizaje aplicado</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="text-[11px] font-bold uppercase text-slate-400">Descartadas</div>
              <div className="text-2xl font-black font-mono text-slate-300 mt-1">
                {resumen.descartadas}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Sin cambios aplicados</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="text-[11px] font-bold uppercase text-teal-300">Total Historial</div>
              <div className="text-2xl font-black font-mono text-slate-100 mt-1">
                {resumen.total}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Agente_Preguntas_Aprendizaje</div>
            </div>
          </div>

          {/* Filtros de estado */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {['PENDIENTE', 'RESPONDIDA', 'DESCARTADA', 'TODAS'].map((est) => {
                const active = filtroEstado === est;
                return (
                  <button
                    key={est}
                    type="button"
                    onClick={() => setFiltroEstado(est)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {est === 'TODAS' ? 'Todas' : est}
                  </button>
                );
              })}
            </div>

            {puedeResponder && (
              <button
                type="button"
                disabled={runningCierre}
                onClick={() => handleEjecutarCierre(true)}
                className="text-[11px] font-bold text-slate-400 hover:text-amber-300 underline cursor-pointer disabled:opacity-40"
              >
                Forzar re-escaneo de señales hoy
              </button>
            )}
          </div>

          {/* Lista de Tarjetas de Preguntas */}
          {loading && preguntas.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl py-12 text-center text-xs text-slate-400">
              Cargando preguntas de aprendizaje IA...
            </div>
          ) : preguntasFiltradas.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl py-12 px-6 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
              <div className="text-sm font-black text-slate-200">
                {filtroEstado === 'PENDIENTE'
                  ? 'No hay preguntas pendientes por responder'
                  : 'No hay registros en este filtro'}
              </div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                El cierre diario se ejecuta automáticamente a las 18:30 (El Salvador) o puedes dispararlo ahora con el botón{' '}
                <strong className="text-amber-300">Ejecutar cierre de hoy</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {preguntasFiltradas.map((p) => {
                const cat = CATEGORIA_STYLE[String(p.categoria || '').toUpperCase()] || {
                  label: p.categoria || 'General',
                  cls: 'bg-slate-800 text-slate-300 border-slate-700',
                };
                const esPendiente = String(p.estado || '').toUpperCase() === 'PENDIENTE';
                const busy = respondingId === p.pregunta_id;
                const opciones = Array.isArray(p.opciones) ? p.opciones : [];

                return (
                  <div
                    key={p.pregunta_id}
                    className={`bg-slate-900 rounded-2xl p-5 border shadow-lg space-y-3 ${
                      esPendiente ? 'border-amber-500/35' : 'border-slate-800 opacity-90'
                    }`}
                  >
                    {/* Meta cabecera */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-black text-xs text-amber-400">
                          {p.pregunta_id}
                        </span>
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${cat.cls}`}>
                          {cat.label}
                        </span>
                        {p.puerta_id && (
                          <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-800 text-sky-300">
                            Puerta: {p.puerta_id}
                          </span>
                        )}
                        {p.sku_ref && (
                          <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                            SKU: {p.sku_ref}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-400">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{p.fecha_cierre}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-black text-[10px] border ${
                            esPendiente
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                              : p.estado === 'RESPONDIDA'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}
                        >
                          {p.estado}
                        </span>
                      </div>
                    </div>

                    {/* Pregunta */}
                    <p className="text-sm font-bold text-slate-100 leading-relaxed">
                      {p.pregunta}
                    </p>

                    {/* Evidencia numérica */}
                    {p.contexto_datos && (
                      <div className="px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300 font-mono">
                        <span className="text-slate-500 font-sans font-bold uppercase text-[10px] mr-2">
                          Evidencia:
                        </span>
                        {p.contexto_datos}
                      </div>
                    )}

                    {/* Acciones 1 clic (Pendiente) */}
                    {esPendiente && puedeResponder && (
                      <div className="space-y-2.5 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {opciones.map((opt) => {
                            const isPrimary =
                              opt.action === 'UPDATE_RECETA' ||
                              opt.action === 'ADD_REGLA' ||
                              opt.action === 'ADD_BOM_OBS';
                            const isDismiss = opt.action === 'DISMISS';
                            return (
                              <button
                                key={opt.id || opt.label}
                                type="button"
                                disabled={busy}
                                onClick={() => handleResponder(p, opt)}
                                className={`px-3.5 py-2 rounded-xl text-xs font-black border transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5 ${
                                  isPrimary
                                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400 shadow-md shadow-emerald-500/20'
                                    : isDismiss
                                    ? 'bg-slate-950 hover:bg-rose-500/15 text-slate-400 hover:text-rose-300 border-slate-700'
                                    : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                                }`}
                              >
                                {busy ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                ) : isPrimary ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : isDismiss ? (
                                  <XCircle className="w-3.5 h-3.5" />
                                ) : (
                                  <BookOpen className="w-3.5 h-3.5" />
                                )}
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() =>
                              setOpenNotaId(openNotaId === p.pregunta_id ? '' : p.pregunta_id)
                            }
                            className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-950 hover:bg-slate-800 text-sky-300 border border-slate-700 cursor-pointer"
                          >
                            Responder con nota propia
                          </button>

                          {!opciones.some((o) => o.action === 'DISMISS') && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleResponder(p, null, { accion: 'DISMISS', descartar: true })
                              }
                              className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-950 hover:bg-rose-500/15 text-slate-400 hover:text-rose-300 border border-slate-800 cursor-pointer"
                            >
                              Descartar
                            </button>
                          )}
                        </div>

                        {openNotaId === p.pregunta_id && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={notaPorPregunta[p.pregunta_id] || ''}
                              onChange={(e) =>
                                setNotaPorPregunta((prev) => ({
                                  ...prev,
                                  [p.pregunta_id]: e.target.value,
                                }))
                              }
                              placeholder="Escribe tu criterio o instrucción para el agente..."
                              className="flex-1 min-w-[240px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                            />
                            <button
                              type="button"
                              disabled={busy || !(notaPorPregunta[p.pregunta_id] || '').trim()}
                              onClick={() =>
                                handleResponder(p, null, { accion: 'ADD_REGLA' })
                              }
                              className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Guardar como Regla Activa</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy || !(notaPorPregunta[p.pregunta_id] || '').trim()}
                              onClick={() => handleResponder(p, null, { accion: 'KEEP' })}
                              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold cursor-pointer disabled:opacity-40"
                            >
                              Solo registrar nota
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Resolución aplicada (Respondida / Descartada) */}
                    {!esPendiente && (
                      <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/25 text-xs space-y-1">
                        <div className="font-bold text-emerald-300">
                          Acción aplicada: {p.accion_aplicada || 'Registrada'}
                        </div>
                        {p.respuesta_usuario && (
                          <div className="text-slate-300">Respuesta: {p.respuesta_usuario}</div>
                        )}
                        <div className="text-[11px] text-slate-500">
                          Por {p.respondido_por || 'sistema'} · {p.respondido_en ? String(p.respondido_en).slice(0, 19).replace('T', ' ') : ''}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: RECETA DE COSTEO ESTÁNDAR (CAPA 3)                         */}
      {/* ================================================================= */}
      {activeSubTab === 'RECETA' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-slate-100">
                  Receta de Costeo Estándar por Puerta (Capa 3 — AUTO · SOLO COSTEO)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Estos consumibles se suman automáticamente al costo estimado de cada puerta sin exigir captura manual al taller y sin descontar stock.
                </p>
              </div>
              {puedeResponder && (
                <button
                  type="button"
                  onClick={() => {
                    setRecetaForm(EMPTY_RECETA_FORM);
                    setShowRecetaForm((v) => !v);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  {showRecetaForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{showRecetaForm ? 'Cerrar formulario' : 'Agregar consumible a receta'}</span>
                </button>
              )}
            </div>

            {showRecetaForm && puedeResponder && (
              <form
                onSubmit={handleSaveReceta}
                className="p-4 rounded-xl bg-slate-950/80 border border-teal-500/30 grid grid-cols-1 sm:grid-cols-12 gap-3"
              >
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Modelo
                  </label>
                  <input
                    type="text"
                    value={recetaForm.modelo}
                    onChange={(e) => setRecetaForm({ ...recetaForm, modelo: e.target.value })}
                    placeholder="GENERAL"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    SKU *
                  </label>
                  <input
                    type="text"
                    required
                    value={recetaForm.sku}
                    onChange={(e) => setRecetaForm({ ...recetaForm, sku: e.target.value })}
                    placeholder="ABR-001"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-amber-300 font-mono"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Descripción
                  </label>
                  <input
                    type="text"
                    value={recetaForm.descripcion}
                    onChange={(e) => setRecetaForm({ ...recetaForm, descripcion: e.target.value })}
                    placeholder="Disco de corte 4.5"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Cant. *
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    required
                    value={recetaForm.cantidad_estandar}
                    onChange={(e) =>
                      setRecetaForm({ ...recetaForm, cantidad_estandar: e.target.value })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-emerald-300 font-mono font-bold"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Unidad
                  </label>
                  <input
                    type="text"
                    value={recetaForm.unidad}
                    onChange={(e) => setRecetaForm({ ...recetaForm, unidad: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-slate-200"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Condición
                  </label>
                  <select
                    value={recetaForm.condicion}
                    onChange={(e) => setRecetaForm({ ...recetaForm, condicion: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-slate-100"
                  >
                    {CONDICIONES_RECETA.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.value}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-1 flex items-end">
                  <button
                    type="submit"
                    disabled={savingReceta}
                    className="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Guardar</span>
                  </button>
                </div>
              </form>
            )}

            {/* Receta Capa 3 en tarjetas para Móvil (< 768px) */}
            <div className="md:hidden space-y-2.5">
              {recetas.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Sin líneas en Receta_Costeo_Puerta.
                </div>
              ) : (
                recetas.map((r) => (
                  <div
                    key={r.receta_id || r.sku}
                    className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-xs text-teal-300">
                          {r.sku}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          {r.modelo} · {r.condicion}
                        </span>
                      </div>
                      <span className="font-mono font-black text-sm text-emerald-300">
                        {formatUSD(r.subtotal_est_puerta)}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-100">{r.descripcion}</div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="font-mono text-amber-300 font-bold">
                        {r.cantidad_estandar} {r.unidad}/puerta
                      </span>
                      {puedeResponder && (
                        <button
                          type="button"
                          onClick={() => {
                            setRecetaForm({
                              receta_id: r.receta_id || '',
                              modelo: r.modelo || 'GENERAL',
                              sku: r.sku || '',
                              descripcion: r.descripcion || '',
                              cantidad_estandar: String(r.cantidad_estandar ?? 0),
                              unidad: r.unidad || 'unidad',
                              condicion: r.condicion || 'SIEMPRE',
                              activo: r.activo || 'SI',
                            });
                            setShowRecetaForm(true);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[11px] font-bold"
                        >
                          Editar
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/80 text-[11px] uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">ID</th>
                    <th className="py-2.5 px-3">Modelo</th>
                    <th className="py-2.5 px-3">SKU</th>
                    <th className="py-2.5 px-3">Consumible</th>
                    <th className="py-2.5 px-3 text-right">Cant./Puerta</th>
                    <th className="py-2.5 px-3">Condición</th>
                    <th className="py-2.5 px-3 text-right">Costo Cat.</th>
                    <th className="py-2.5 px-3 text-right">Est./Puerta</th>
                    <th className="py-2.5 px-3">Origen / Confianza</th>
                    <th className="py-2.5 px-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {recetas.length === 0 ? (
                    <tr>
                      <td colSpan="10" className="py-10 text-center text-slate-500">
                        Sin líneas en Receta_Costeo_Puerta. Ejecuta setupSDD018() o agrega una línea arriba.
                      </td>
                    </tr>
                  ) : (
                    recetas.map((r) => (
                      <tr key={r.receta_id || r.sku} className="hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-mono text-slate-400">{r.receta_id}</td>
                        <td className="py-2.5 px-3 font-bold text-slate-200">{r.modelo}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-teal-300">{r.sku}</td>
                        <td className="py-2.5 px-3 text-slate-100 font-semibold">{r.descripcion}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-black text-amber-300">
                          {r.cantidad_estandar} <span className="text-slate-400 font-normal">{r.unidad}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold">
                            {r.condicion}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-300">
                          {formatUSD(r.costo_unit_catalogo)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-300">
                          {formatUSD(r.subtotal_est_puerta)}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              r.origen_dato === 'APRENDIDO_IA'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : r.origen_dato === 'VALIDADO_ADMIN'
                                ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            {r.origen_dato || 'ESTIMADO_INICIAL'} · {r.confianza || 'MEDIA'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {puedeResponder && (
                            <button
                              type="button"
                              onClick={() => {
                                setRecetaForm({
                                  receta_id: r.receta_id || '',
                                  modelo: r.modelo || 'GENERAL',
                                  sku: r.sku || '',
                                  descripcion: r.descripcion || '',
                                  cantidad_estandar: String(r.cantidad_estandar ?? 0),
                                  unidad: r.unidad || 'unidad',
                                  condicion: r.condicion || 'SIEMPRE',
                                  activo: r.activo || 'SI',
                                });
                                setShowRecetaForm(true);
                              }}
                              className="p-1.5 rounded-lg text-amber-400 hover:bg-amber-500/15 cursor-pointer"
                              title="Editar línea de receta"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
