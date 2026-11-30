import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Bot,
  Sparkles,
  Plus,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  XCircle,
  FileText,
  Clock,
  Layers,
  Check,
  RotateCcw,
  Sliders,
  Cpu,
  Brain,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import { agenteApi } from '../services/api';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';

export function ReglasAprendidasView() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('reglas'); // 'reglas' | 'eventos'
  const [reglas, setReglas] = useState([]);
  const [eventos, setEventos] = useState([]);
  const [search, setSearch] = useState('');
  const [filterModulo, setFilterModulo] = useState('Todos');
  const [filterEstado, setFilterEstado] = useState('Todos');

  // Modales
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAuditoriaModal, setShowAuditoriaModal] = useState(false);
  const [runningAuditoria, setRunningAuditoria] = useState(false);
  const [auditoriaReport, setAuditoriaReport] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);

  // Formulario de nueva regla
  const [formData, setFormData] = useState({
    modulo: 'MOVIMIENTOS',
    tipo: 'VALIDACION',
    condicion_logica: '',
    mensaje_alerta: '',
    severidad: 'ADVERTENCIA',
    estado: 'PROPUESTA', // Human-Governed por defecto
  });
  const [savingRule, setSavingRule] = useState(false);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [reglasRes, eventosRes] = await Promise.all([
        agenteApi.getReglas({ soloActivas: false }),
        agenteApi.getEventos({ limit: 100 }),
      ]);
      setReglas(reglasRes?.reglas || reglasRes?.data?.reglas || []);
      setEventos(eventosRes?.eventos || eventosRes?.data?.eventos || []);
    } catch (err) {
      console.error('Error al cargar datos del Agente Guardián:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Manejar cambio de estado de regla (Aprobar / Descartar)
  const handleCambiarEstado = async (id_regla, nuevoEstado) => {
    try {
      await agenteApi.setEstadoRegla(id_regla, nuevoEstado);
      setReglas((prev) =>
        prev.map((r) => (r.id_regla === id_regla ? { ...r, estado: nuevoEstado } : r))
      );
      showToast(`✔ Regla ${id_regla} actualizada a estado ${nuevoEstado}.`);
    } catch (err) {
      alert('Error al actualizar regla: ' + err.message);
    }
  };

  // Crear regla manual
  const handleCreateRule = async (e) => {
    e.preventDefault();
    if (!formData.mensaje_alerta || !formData.condicion_logica) {
      alert('Debe completar el criterio lógico y el mensaje de alerta.');
      return;
    }
    setSavingRule(true);
    try {
      await agenteApi.guardarRegla(formData);
      setShowCreateModal(false);
      setFormData({
        modulo: 'MOVIMIENTOS',
        tipo: 'VALIDACION',
        condicion_logica: '',
        mensaje_alerta: '',
        severidad: 'ADVERTENCIA',
        estado: 'PROPUESTA',
      });
      fetchData();
      showToast('✔ Nueva regla registrada en memoria.');
    } catch (err) {
      alert('Error al guardar regla: ' + err.message);
    } finally {
      setSavingRule(false);
    }
  };

  // Ejecutar Auditoría Semanal con Groq (openai/gpt-oss-120b)
  const handleRunAuditoria = async () => {
    setRunningAuditoria(true);
    try {
      const res = await agenteApi.auditoriaSemanal({ origen: 'UI_MANUAL_TRIGGER' });
      const aud = res?.auditoria || res?.data?.auditoria || {};
      setAuditoriaReport(aud);
      setShowAuditoriaModal(true);
      fetchData();
      showToast('✔ Auditoría Semanal de Groq ejecutada con éxito.');
    } catch (err) {
      alert('Error en auditoría semanal: ' + err.message);
    } finally {
      setRunningAuditoria(false);
    }
  };

  // Filtrado de reglas
  const filteredReglas = reglas.filter((r) => {
    const s = search.toLowerCase();
    const matchSearch =
      (r.id_regla || '').toLowerCase().includes(s) ||
      (r.condicion_logica || '').toLowerCase().includes(s) ||
      (r.mensaje_alerta || '').toLowerCase().includes(s) ||
      (r.modulo || '').toLowerCase().includes(s);

    const matchModulo =
      filterModulo === 'Todos' || (r.modulo || '').toUpperCase() === filterModulo.toUpperCase();

    const matchEstado =
      filterEstado === 'Todos' || (r.estado || '').toUpperCase() === filterEstado.toUpperCase();

    return matchSearch && matchModulo && matchEstado;
  });

  const totalActivas = reglas.filter((r) => r.estado === 'ACTIVA').length;
  const totalPropuestas = reglas.filter((r) => r.estado === 'PROPUESTA').length;
  const totalDescartadas = reglas.filter((r) => r.estado === 'DESCARTADA').length;

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 bg-emerald-500 text-slate-950 font-bold px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 border border-emerald-400 animate-fade-in text-xs">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header and Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-100 flex items-center gap-2">
              <span className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
                <Brain className="w-6 h-6" />
              </span>
              Agente Guardián IA & Reglas Aprendidas
              <span className="text-xs font-mono font-bold bg-purple-500/20 text-purple-300 px-2.5 py-0.5 rounded-full border border-purple-500/30">
                SDD-014 · Groq Proxy
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Validación en tiempo real de movimientos, aprendizaje de mermas y auditoría con modelos Groq Cloud (openai/gpt-oss-20b y 120b).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleRunAuditoria}
              disabled={runningAuditoria}
              className="flex items-center gap-2 px-3.5 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-purple-600/25 transition cursor-pointer disabled:opacity-50"
              title="Ejecutar análisis semanal de errores y generación de propuestas"
            >
              <Cpu className={`w-4 h-4 ${runningAuditoria ? 'animate-spin' : ''}`} />
              <span>{runningAuditoria ? 'Analizando con Groq...' : 'Auditoría Semanal IA'}</span>
            </button>

            <button
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-2 px-3.5 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva Regla</span>
            </button>

            <button
              onClick={fetchData}
              disabled={loading}
              className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-xl border border-slate-700 transition cursor-pointer"
              title="Refrescar reglas y logs"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-400' : ''}`} />
            </button>
          </div>
        </div>

        {/* KPIs Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5">
          <div className="p-3 bg-slate-950/70 rounded-xl border border-emerald-500/30 flex items-center justify-between">
            <div>
              <span className="text-[10px] text-slate-400 block uppercase font-bold">Reglas Activas</span>
              <span className="text-xl font-mono font-black text-emerald-400">{totalActivas}</span>
            </div>
            <ShieldCheck className="w-6 h-6 text-emerald-400/50" />
          </div>

          <div className="p-3 bg-slate-950/70 rounded-xl border border-amber-500/30 flex items-center justify-between">
            <div>
              <span className="text-[10px] text-slate-400 block uppercase font-bold">Propuestas IA</span>
              <span className="text-xl font-mono font-black text-amber-400">{totalPropuestas}</span>
            </div>
            <Sparkles className="w-6 h-6 text-amber-400/50" />
          </div>

          <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800 flex items-center justify-between">
            <div>
              <span className="text-[10px] text-slate-400 block uppercase font-bold">Descartadas</span>
              <span className="text-xl font-mono font-black text-slate-400">{totalDescartadas}</span>
            </div>
            <XCircle className="w-6 h-6 text-slate-500/50" />
          </div>

          <div className="p-3 bg-slate-950/70 rounded-xl border border-sky-500/30 flex items-center justify-between">
            <div>
              <span className="text-[10px] text-slate-400 block uppercase font-bold">Eventos Auditados</span>
              <span className="text-xl font-mono font-black text-sky-400">{eventos.length}</span>
            </div>
            <Bot className="w-6 h-6 text-sky-400/50" />
          </div>
        </div>
      </div>

      {/* Tabs and Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Toggle Pestañas */}
        <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('reglas')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeTab === 'reglas'
                ? 'bg-purple-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Reglas Aprendidas ({reglas.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('eventos')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeTab === 'eventos'
                ? 'bg-purple-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Log de Eventos ({eventos.length})</span>
          </button>
        </div>

        {/* Barra de Filtros (solo en pestaña Reglas) */}
        {activeTab === 'reglas' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar regla..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="bg-slate-900 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-slate-200 text-xs focus:outline-none"
              />
            </div>

            <select
              value={filterModulo}
              onChange={(e) => setFilterModulo(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-slate-200 text-xs font-semibold focus:outline-none cursor-pointer"
            >
              <option value="Todos">Todos los Módulos</option>
              <option value="MOVIMIENTOS">MOVIMIENTOS</option>
              <option value="INSTALADORES">INSTALADORES</option>
              <option value="COMPRAS">COMPRAS</option>
              <option value="BOM">BOM</option>
              <option value="ARQUITECTURA">ARQUITECTURA</option>
            </select>

            <select
              value={filterEstado}
              onChange={(e) => setFilterEstado(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-slate-200 text-xs font-semibold focus:outline-none cursor-pointer"
            >
              <option value="Todos">Todos los Estados</option>
              <option value="ACTIVA">Solo Activas</option>
              <option value="PROPUESTA">Solo Propuestas</option>
              <option value="DESCARTADA">Solo Descartadas</option>
            </select>
          </div>
        )}
      </div>

      {/* PESTAÑA 1: REGLAS APRENDIDAS */}
      {activeTab === 'reglas' && (
        <div className="space-y-3">
          {filteredReglas.length === 0 ? (
            <div className="p-8 text-center bg-slate-900 border border-slate-800 rounded-2xl text-slate-400 text-xs">
              No se encontraron reglas con los filtros seleccionados.
            </div>
          ) : (
            filteredReglas.map((r) => {
              const isActiva = r.estado === 'ACTIVA';
              const isPropuesta = r.estado === 'PROPUESTA';
              const isBloqueo = r.severidad === 'BLOQUEO';

              return (
                <div
                  key={r.id_regla}
                  className={`bg-slate-900 border rounded-2xl p-4 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all ${
                    isPropuesta
                      ? 'border-amber-500/40 bg-slate-900/90'
                      : isActiva
                      ? 'border-slate-800 hover:border-slate-700'
                      : 'border-slate-800/50 opacity-60'
                  }`}
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-black text-xs text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-md">
                        {r.id_regla}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        {r.modulo}
                      </span>
                      <span
                        className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${
                          isBloqueo
                            ? 'bg-red-500/10 text-red-300 border-red-500/30'
                            : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {r.severidad}
                      </span>
                      <span
                        className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${
                          isActiva
                            ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                            : isPropuesta
                            ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        {r.estado}
                      </span>
                      {r.origen && (
                        <span className="text-[9px] text-slate-500 font-mono">
                          Origen: {r.origen}
                        </span>
                      )}
                    </div>

                    <h3 className="text-xs sm:text-sm font-bold text-slate-100">
                      {r.condicion_logica}
                    </h3>

                    <p className="text-xs text-slate-300 bg-slate-950/60 p-2 rounded-lg border border-slate-800/80 font-mono text-[11px]">
                      💬 {r.mensaje_alerta}
                    </p>
                  </div>

                  {/* Acciones de Gobernanza Humana */}
                  <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                    {isPropuesta && (
                      <button
                        type="button"
                        onClick={() => handleCambiarEstado(r.id_regla, 'ACTIVA')}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg shadow-emerald-600/25 flex items-center gap-1 transition cursor-pointer"
                        title="Aprobar regla y ponerla en vigor inmediato"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Aprobar y Activar</span>
                      </button>
                    )}

                    {isActiva && (
                      <button
                        type="button"
                        onClick={() => handleCambiarEstado(r.id_regla, 'DESCARTADA')}
                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-red-400 border border-slate-700 font-bold text-xs transition cursor-pointer"
                        title="Desactivar regla"
                      >
                        Desactivar
                      </button>
                    )}

                    {r.estado === 'DESCARTADA' && (
                      <button
                        type="button"
                        onClick={() => handleCambiarEstado(r.id_regla, 'ACTIVA')}
                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700 font-bold text-xs flex items-center gap-1 transition cursor-pointer"
                        title="Reactivar regla"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reactivar</span>
                      </button>
                    )}

                    {isPropuesta && (
                      <button
                        type="button"
                        onClick={() => handleCambiarEstado(r.id_regla, 'DESCARTADA')}
                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-red-400 border border-slate-700 font-bold text-xs transition cursor-pointer"
                        title="Descartar propuesta"
                      >
                        Descartar
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* PESTAÑA 2: LOG DE EVENTOS INTERCEPTADOS */}
      {activeTab === 'eventos' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800">
                <tr>
                  <th className="p-3">Timestamp</th>
                  <th className="p-3">Módulo</th>
                  <th className="p-3">Estado Dictamen</th>
                  <th className="p-3">Detalle del Movimiento</th>
                  <th className="p-3">Resolución del Guardián</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 font-mono text-[11px]">
                {eventos.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-500 font-sans">
                      No hay eventos registrados en el log aún.
                    </td>
                  </tr>
                ) : (
                  eventos.map((ev, i) => {
                    const isBloqueo = ev.status === 'BLOQUEAR';
                    const isAdv = ev.status === 'ADVERTENCIA';

                    return (
                      <tr key={i} className="hover:bg-slate-800/40 transition">
                        <td className="p-3 text-slate-400 whitespace-nowrap">
                          {ev.timestamp ? ev.timestamp.replace('T', ' ').slice(0, 19) : '-'}
                        </td>
                        <td className="p-3 font-bold text-slate-200">
                          {ev.modulo}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-bold border ${
                              isBloqueo
                                ? 'bg-red-500/10 text-red-300 border-red-500/30'
                                : isAdv
                                ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                                : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                            }`}
                          >
                            {ev.status}
                          </span>
                        </td>
                        <td className="p-3 max-w-xs truncate text-slate-300" title={ev.payload_json}>
                          {ev.payload_json}
                        </td>
                        <td className="p-3 max-w-sm truncate text-slate-300" title={ev.respuesta_json}>
                          {ev.respuesta_json}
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

      {/* Modal Nueva Regla */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Crear Nueva Regla de Operación"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreateRule} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1 font-semibold">Módulo</label>
              <select
                value={formData.modulo}
                onChange={(e) => setFormData({ ...formData, modulo: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 cursor-pointer"
              >
                <option value="MOVIMIENTOS">MOVIMIENTOS</option>
                <option value="INSTALADORES">INSTALADORES</option>
                <option value="COMPRAS">COMPRAS</option>
                <option value="BOM">BOM</option>
                <option value="ARQUITECTURA">ARQUITECTURA</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1 font-semibold">Severidad</label>
              <select
                value={formData.severidad}
                onChange={(e) => setFormData({ ...formData, severidad: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 cursor-pointer"
              >
                <option value="ADVERTENCIA">ADVERTENCIA</option>
                <option value="BLOQUEO">BLOQUEO</option>
                <option value="INFO">INFO</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1 font-semibold">
              Condición Lógica / Criterio
            </label>
            <input
              type="text"
              required
              placeholder="Ej: Insumos nobles exigen vincular puerta"
              value={formData.condicion_logica}
              onChange={(e) => setFormData({ ...formData, condicion_logica: e.target.value })}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1 font-semibold">
              Mensaje de Alerta al Usuario
            </label>
            <textarea
              rows={3}
              required
              placeholder="Mensaje que se desplegará en la alerta flotante..."
              value={formData.mensaje_alerta}
              onChange={(e) => setFormData({ ...formData, mensaje_alerta: e.target.value })}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 leading-relaxed"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingRule}
              className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl shadow-lg shadow-amber-500/20 cursor-pointer"
            >
              {savingRule ? 'Guardando...' : 'Guardar en Memoria'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Reporte de Auditoría Semanal */}
      <Modal
        isOpen={showAuditoriaModal}
        onClose={() => setShowAuditoriaModal(false)}
        title="Reporte de Auditoría Semanal (Groq openai/gpt-oss-120b)"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-purple-950/40 border border-purple-500/30 flex items-start gap-3">
            <Brain className="w-6 h-6 text-purple-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-slate-100 text-sm">
                Diagnóstico de Aprendizaje Operativo
              </h4>
              <p className="text-slate-300 mt-1 leading-relaxed">
                {auditoriaReport?.resumen_semanal || 'Análisis completado sin incidentes mayores.'}
              </p>
            </div>
          </div>

          {/* Errores frecuentes */}
          {auditoriaReport?.errores_frecuentes?.length > 0 && (
            <div>
              <span className="text-[11px] font-bold text-slate-400 block mb-1 uppercase tracking-wide">
                Patrones de Error Detectados:
              </span>
              <ul className="list-disc list-inside space-y-1 text-slate-300 bg-slate-950 p-3 rounded-xl border border-slate-800 font-mono text-[11px]">
                {auditoriaReport.errores_frecuentes.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Propuestas de Arquitectura */}
          {auditoriaReport?.propuestas_arquitectura?.length > 0 && (
            <div>
              <span className="text-[11px] font-bold text-slate-400 block mb-1 uppercase tracking-wide">
                Mejoras Arquitectónicas Recomendadas:
              </span>
              <div className="space-y-2">
                {auditoriaReport.propuestas_arquitectura.map((prop, i) => (
                  <div key={i} className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <span className="font-bold text-amber-400 block">{prop.titulo}</span>
                    <p className="text-slate-300 mt-0.5 text-[11px]">{prop.detalle}</p>
                    {prop.beneficio_esperado && (
                      <span className="text-[10px] text-emerald-400 block mt-1 font-mono">
                        Beneficio: {prop.beneficio_esperado}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-3 flex items-center justify-end border-t border-slate-800">
            <button
              type="button"
              onClick={() => setShowAuditoriaModal(false)}
              className="px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl shadow-lg shadow-purple-600/25 cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default ReglasAprendidasView;
