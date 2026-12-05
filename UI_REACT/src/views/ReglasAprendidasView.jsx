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
  BookOpen,
  Hammer,
  Send,
  Edit2,
  ShieldAlert,
  ListChecks,
} from 'lucide-react';
import { api, agenteApi, puertasAjustesApi } from '../services/api';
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

export function ReglasAprendidasView() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('reglas'); // 'reglas' | 'habilidades' | 'maestro' | 'eventos'
  const [reglas, setReglas] = useState([]);
  const [habilidades, setHabilidades] = useState([]);
  const [puertasList, setPuertasList] = useState([]);
  const [eventos, setEventos] = useState([]);
  const [search, setSearch] = useState('');
  const [filterModulo, setFilterModulo] = useState('Todos');
  const [filterEstado, setFilterEstado] = useState('Todos');

  // Modales Reglas / Auditoría / Habilidades / Ajustes
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showSkillModal, setShowSkillModal] = useState(false);
  const [showAuditoriaModal, setShowAuditoriaModal] = useState(false);
  const [runningAuditoria, setRunningAuditoria] = useState(false);
  const [auditoriaReport, setAuditoriaReport] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);

  // Ajustes de medidas compartidos con PuertasView
  const [ajustesMedidas, setAjustesMedidas] = useState(() => loadAjustesMedidasLocal());
  const [showAjustesModal, setShowAjustesModal] = useState(false);
  const [savingAjustes, setSavingAjustes] = useState(false);

  // Formulario de Habilidad (Skill IA)
  const [skillForm, setSkillForm] = useState({
    id_skill: '',
    nombre: '',
    modulo: 'PUERTAS',
    descripcion: '',
    contenido_prompt: '',
    prioridad: 10,
    estado: 'ACTIVA',
  });
  const [savingSkill, setSavingSkill] = useState(false);

  // Consulta Maestro Herrero IA
  const [maestroPuertaSku, setMaestroPuertaSku] = useState('');
  const [maestroMedidas, setMaestroMedidas] = useState('2.15 x 1.50 m');
  const [maestroTienePiso, setMaestroTienePiso] = useState(true);
  const [maestroModelo, setMaestroModelo] = useState('LYNUX');
  const [maestroConsulta, setMaestroConsulta] = useState(
    'Genera el despiece, lista de materiales y pasos de fabricación aplicando los descuentos configurados.'
  );
  const [consultingMaestro, setConsultingMaestro] = useState(false);
  const [maestroResultado, setMaestroResultado] = useState(null);
  const [maestroError, setMaestroError] = useState(null);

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
      const [reglasRes, eventosRes, skillsRes, puertasRes, ajustesRes] = await Promise.all([
        agenteApi.getReglas({ soloActivas: false }),
        agenteApi.getEventos({ limit: 100 }),
        agenteApi.getHabilidades({ soloActivas: false }).catch(() => ({ habilidades: [] })),
        api.getPuertas({ pageSize: 150 }).catch(() => ({ rows: [] })),
        puertasAjustesApi.get().catch(() => null),
      ]);
      setReglas(reglasRes?.reglas || reglasRes?.data?.reglas || []);
      setEventos(eventosRes?.eventos || eventosRes?.data?.eventos || []);
      setHabilidades(skillsRes?.habilidades || skillsRes?.data?.habilidades || []);
      setPuertasList(puertasRes?.rows || []);
      if (ajustesRes?.parametros) {
        setAjustesMedidas(saveAjustesMedidasLocal(ajustesRes.parametros));
      }
    } catch (err) {
      console.error('Error al cargar datos del Agente Guardián:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSaveSkill = async (e) => {
    e.preventDefault();
    if (!skillForm.nombre.trim() || !skillForm.contenido_prompt.trim()) {
      alert('Completa el nombre y el contenido del prompt de la habilidad.');
      return;
    }
    setSavingSkill(true);
    try {
      await agenteApi.guardarHabilidad(skillForm);
      setShowSkillModal(false);
      setSkillForm({
        id_skill: '',
        nombre: '',
        modulo: 'PUERTAS',
        descripcion: '',
        contenido_prompt: '',
        prioridad: 10,
        estado: 'ACTIVA',
      });
      await fetchData();
      showToast('✔ Habilidad guardada en Agente_Habilidades.');
    } catch (err) {
      alert('Error al guardar habilidad: ' + err.message);
    } finally {
      setSavingSkill(false);
    }
  };

  const handleCambiarEstadoSkill = async (id_skill, estado) => {
    try {
      await agenteApi.setEstadoHabilidad(id_skill, estado);
      setHabilidades((prev) =>
        prev.map((s) => (s.id_skill === id_skill ? { ...s, estado } : s))
      );
      showToast(`✔ Habilidad ${id_skill} actualizada a ${estado}.`);
    } catch (err) {
      alert('Error al actualizar habilidad: ' + err.message);
    }
  };

  const handleSaveAjustesMedidas = async (nuevos) => {
    setSavingAjustes(true);
    try {
      const res = await puertasAjustesApi.save(nuevos);
      setAjustesMedidas(saveAjustesMedidasLocal(res?.parametros || nuevos));
      setShowAjustesModal(false);
      showToast('✔ Parámetros de medidas actualizados.');
    } catch (err) {
      alert('Error al guardar ajustes: ' + err.message);
    } finally {
      setSavingAjustes(false);
    }
  };

  const handleSelectDoorForMaestro = (sku) => {
    setMaestroPuertaSku(sku);
    const door = puertasList.find((p) => p.sku_puerta === sku);
    if (door) {
      setMaestroMedidas(door.medidas || '2.15 x 1.50 m');
      setMaestroTienePiso(parseTienePiso(door.tiene_piso));
      setMaestroModelo(door.modelo || 'LYNUX');
    }
  };

  const handleConsultarMaestro = async (e) => {
    e.preventDefault();
    setConsultingMaestro(true);
    setMaestroError(null);
    try {
      const inf = calcularInformeMedidasPuerta(
        maestroMedidas,
        maestroTienePiso,
        ajustesMedidas
      );
      const selectedDoor = puertasList.find((p) => p.sku_puerta === maestroPuertaSku);
      const res = await agenteApi.consultarMaestroHerrero({
        modulo: 'PUERTAS',
        consulta: maestroConsulta,
        puerta: {
          ...(selectedDoor || {}),
          sku_puerta: maestroPuertaSku || 'CONSULTA-LIBRE',
          modelo: maestroModelo,
          medidas_entrada_vano: maestroMedidas,
          tiene_piso: maestroTienePiso ? 'SI' : 'NO',
          informe_ajuste_medidas: inf.valido ? inf : null,
        },
      });
      setMaestroResultado(res?.respuesta || res?.data?.respuesta || res);
      await fetchData();
      showToast('✔ Consulta al Maestro Herrero completada.');
    } catch (err) {
      setMaestroError(err?.message || 'No se pudo consultar al Maestro Herrero (verifica que GAS v4.6 esté publicado).');
    } finally {
      setConsultingMaestro(false);
    }
  };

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
        <div className="flex flex-wrap items-center bg-slate-900 border border-slate-800 rounded-xl p-1 self-start gap-1">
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
            <span>Reglas ({reglas.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('habilidades')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeTab === 'habilidades'
                ? 'bg-purple-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Habilidades IA ({habilidades.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('maestro')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeTab === 'maestro'
                ? 'bg-amber-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Hammer className="w-3.5 h-3.5" />
            <span>Maestro Herrero IA</span>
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
            <span>Log ({eventos.length})</span>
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
              <option value="PUERTAS">PUERTAS</option>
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

      {/* PESTAÑA 2: HABILIDADES IA (Agente_Habilidades) */}
      {activeTab === 'habilidades' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div>
              <h2 className="text-sm font-black text-slate-100">
                Repositorio Editable de Habilidades (Agente_Habilidades)
              </h2>
              <p className="text-xs text-slate-400">
                Las habilidades con estado ACTIVA se inyectan automáticamente en el prompt del Maestro Herrero y del Guardián IA.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSkillForm({
                  id_skill: '',
                  nombre: '',
                  modulo: 'PUERTAS',
                  descripcion: '',
                  contenido_prompt: '',
                  prioridad: 10,
                  estado: 'ACTIVA',
                });
                setShowSkillModal(true);
              }}
              className="px-3.5 py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva Habilidad</span>
            </button>
          </div>

          <div className="space-y-3">
            {habilidades.length === 0 ? (
              <div className="p-8 text-center bg-slate-900 border border-slate-800 rounded-2xl text-slate-400 text-xs">
                No hay habilidades cargadas todavía.
              </div>
            ) : (
              habilidades.map((sk) => {
                const activa = String(sk.estado || '').toUpperCase() === 'ACTIVA';
                return (
                  <div
                    key={sk.id_skill}
                    className={`bg-slate-900 border rounded-2xl p-4 space-y-2.5 ${
                      activa ? 'border-purple-500/30' : 'border-slate-800 opacity-65'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-black text-xs text-purple-300 bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 rounded-md">
                            {sk.id_skill}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                            {sk.modulo || 'PUERTAS'}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            Prioridad: {sk.prioridad || 10}
                          </span>
                          <span
                            className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${
                              activa
                                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            {sk.estado || 'ACTIVA'}
                          </span>
                        </div>
                        <h3 className="text-sm font-black text-slate-100">{sk.nombre}</h3>
                        {sk.descripcion && (
                          <p className="text-xs text-slate-400">{sk.descripcion}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSkillForm({
                              id_skill: sk.id_skill,
                              nombre: sk.nombre || '',
                              modulo: sk.modulo || 'PUERTAS',
                              descripcion: sk.descripcion || '',
                              contenido_prompt: sk.contenido_prompt || '',
                              prioridad: sk.prioridad || 10,
                              estado: sk.estado || 'ACTIVA',
                            });
                            setShowSkillModal(true);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleCambiarEstadoSkill(sk.id_skill, activa ? 'INACTIVA' : 'ACTIVA')
                          }
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                            activa
                              ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                          }`}
                        >
                          {activa ? 'Desactivar' : 'Activar'}
                        </button>
                      </div>
                    </div>

                    <pre className="text-[11px] text-slate-300 bg-slate-950/80 border border-slate-800 rounded-xl p-3 whitespace-pre-wrap font-mono max-h-48 overflow-y-auto">
                      {sk.contenido_prompt}
                    </pre>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* PESTAÑA 3: CONSULTA AL MAESTRO HERRERO IA */}
      {activeTab === 'maestro' && (
        <div className="space-y-4">
          <form
            onSubmit={handleConsultarMaestro}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-slate-100 flex items-center gap-2">
                  <Hammer className="w-4 h-4 text-amber-400" />
                  <span>Consulta al Maestro Herrero IA (SKL-001 + RGL-006..014)</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Envía las medidas del vano, condición de piso y parámetros de descuento para obtener despiece, lista de materiales y pasos de fabricación.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAjustesModal(true)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Sliders className="w-3.5 h-3.5 text-amber-400" />
                <span>Parámetros ({ajustesMedidas.descuento_alto_con_piso_cm} / {ajustesMedidas.descuento_alto_sin_piso_cm} / {ajustesMedidas.descuento_ancho_tubo_cm} cm)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Cargar desde Agenda de Puertas (opcional)
                </label>
                <select
                  value={maestroPuertaSku}
                  onChange={(e) => handleSelectDoorForMaestro(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 cursor-pointer"
                >
                  <option value="">-- Consulta libre --</option>
                  {puertasList.map((p) => (
                    <option key={p.sku_puerta} value={p.sku_puerta}>
                      {p.sku_puerta} · {p.cliente} ({p.modelo})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Modelo de Puerta
                </label>
                <input
                  type="text"
                  value={maestroModelo}
                  onChange={(e) => setMaestroModelo(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Medidas de Entrada (Vano)
                </label>
                <input
                  type="text"
                  value={maestroMedidas}
                  onChange={(e) => setMaestroMedidas(e.target.value)}
                  placeholder="Ej: 2.15 x 1.50 m"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono"
                />
              </div>
            </div>

            <PuertaMedidasReportCard
              medidas={maestroMedidas}
              tienePiso={maestroTienePiso}
              onChangeTienePiso={setMaestroTienePiso}
              ajustes={ajustesMedidas}
              onOpenAjustes={() => setShowAjustesModal(true)}
              onCopySuccess={(msg) => showToast(msg)}
            />

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Consulta o instrucción técnica para el Maestro Herrero
              </label>
              <textarea
                rows={3}
                required
                value={maestroConsulta}
                onChange={(e) => setMaestroConsulta(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 leading-relaxed"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={consultingMaestro}
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl shadow-lg shadow-amber-500/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {consultingMaestro ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{consultingMaestro ? 'Consultando al Maestro Herrero...' : 'Consultar Maestro Herrero IA'}</span>
              </button>
            </div>
          </form>

          {maestroError && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{maestroError}</span>
            </div>
          )}

          {maestroResultado && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4 text-xs">
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30">
                <div className="text-[11px] font-black uppercase text-amber-400 mb-1">
                  Resumen del Diseño
                </div>
                <p className="text-slate-100 leading-relaxed">
                  {maestroResultado.resumen_diseno || 'Respuesta recibida del Maestro Herrero.'}
                </p>
              </div>

              {maestroResultado.preguntas_faltantes?.length > 0 && (
                <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-1">
                  <div className="text-[11px] font-black uppercase text-sky-300">
                    Preguntas / Datos Faltantes
                  </div>
                  <ul className="list-disc list-inside text-slate-200 space-y-0.5">
                    {maestroResultado.preguntas_faltantes.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              {maestroResultado.lista_materiales?.length > 0 && (
                <div>
                  <div className="text-[11px] font-black uppercase text-slate-400 mb-2">
                    Lista de Materiales Estimados
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                        <tr>
                          <th className="p-2.5">Material</th>
                          <th className="p-2.5">Calibre / Perfil</th>
                          <th className="p-2.5 text-right">Cantidad</th>
                          <th className="p-2.5">Unidad</th>
                          <th className="p-2.5 text-right">Peso Est. (kg)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {maestroResultado.lista_materiales.map((m, i) => (
                          <tr key={i}>
                            <td className="p-2.5 font-semibold text-slate-100">{m.material}</td>
                            <td className="p-2.5 text-slate-300">{m.calibre_o_perfil || '—'}</td>
                            <td className="p-2.5 text-right font-mono font-bold text-amber-300">{m.cantidad}</td>
                            <td className="p-2.5 text-slate-400">{m.unidad}</td>
                            <td className="p-2.5 text-right font-mono text-slate-300">{m.peso_est_kg ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {maestroResultado.tabla_despiece?.length > 0 && (
                <div>
                  <div className="text-[11px] font-black uppercase text-slate-400 mb-2">
                    Tabla de Despiece
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                        <tr>
                          <th className="p-2.5">Pieza</th>
                          <th className="p-2.5">Material</th>
                          <th className="p-2.5 text-right">Cant.</th>
                          <th className="p-2.5 text-right">Longitud (cm)</th>
                          <th className="p-2.5">Ángulo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {maestroResultado.tabla_despiece.map((d, i) => (
                          <tr key={i}>
                            <td className="p-2.5 font-semibold text-slate-100">{d.pieza}</td>
                            <td className="p-2.5 text-slate-300">{d.material}</td>
                            <td className="p-2.5 text-right font-mono font-bold text-emerald-300">{d.cantidad}</td>
                            <td className="p-2.5 text-right font-mono font-bold text-amber-300">{d.longitud_cm}</td>
                            <td className="p-2.5 font-mono text-slate-300">{d.angulo || '90°'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {maestroResultado.pasos_fabricacion?.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                    <div className="text-[11px] font-black uppercase text-emerald-400 flex items-center gap-1.5">
                      <ListChecks className="w-3.5 h-3.5" />
                      <span>Pasos de Fabricación</span>
                    </div>
                    <ol className="list-decimal list-inside text-slate-300 space-y-1">
                      {maestroResultado.pasos_fabricacion.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {maestroResultado.alertas_seguridad?.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-1.5">
                    <div className="text-[11px] font-black uppercase text-rose-300 flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Alertas de Seguridad y Taller</span>
                    </div>
                    <ul className="list-disc list-inside text-rose-200 space-y-1">
                      {maestroResultado.alertas_seguridad.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* PESTAÑA 4: LOG DE EVENTOS INTERCEPTADOS */}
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
                <option value="PUERTAS">PUERTAS</option>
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
      {/* Modal Crear / Editar Habilidad IA */}
      <Modal
        isOpen={showSkillModal}
        onClose={() => setShowSkillModal(false)}
        title={skillForm.id_skill ? `Editar Habilidad ${skillForm.id_skill}` : 'Nueva Habilidad del Agente IA'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveSkill} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-400 mb-1 font-semibold">Nombre de la Habilidad *</label>
              <input
                type="text"
                required
                value={skillForm.nombre}
                onChange={(e) => setSkillForm({ ...skillForm, nombre: e.target.value })}
                placeholder="Ej: Experto en construcción de puertas metálicas"
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1 font-semibold">Módulo</label>
              <select
                value={skillForm.modulo}
                onChange={(e) => setSkillForm({ ...skillForm, modulo: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 cursor-pointer"
              >
                <option value="PUERTAS">PUERTAS</option>
                <option value="COMPRAS">COMPRAS</option>
                <option value="MOVIMIENTOS">MOVIMIENTOS</option>
                <option value="BOM">BOM</option>
                <option value="TODOS">TODOS</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-400 mb-1 font-semibold">Descripción corta</label>
              <input
                type="text"
                value={skillForm.descripcion}
                onChange={(e) => setSkillForm({ ...skillForm, descripcion: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1 font-semibold">Prioridad</label>
              <input
                type="number"
                min="1"
                max="100"
                value={skillForm.prioridad}
                onChange={(e) => setSkillForm({ ...skillForm, prioridad: Number(e.target.value) })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1 font-semibold">
              Contenido del Prompt / Conocimiento Experto *
            </label>
            <textarea
              rows={8}
              required
              value={skillForm.contenido_prompt}
              onChange={(e) => setSkillForm({ ...skillForm, contenido_prompt: e.target.value })}
              placeholder="Instrucciones, estándares, descuentos y criterios que el agente aplicará..."
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono leading-relaxed"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setShowSkillModal(false)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingSkill}
              className="px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl cursor-pointer disabled:opacity-50"
            >
              {savingSkill ? 'Guardando...' : 'Guardar Habilidad'}
            </button>
          </div>
        </form>
      </Modal>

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

export default ReglasAprendidasView;
