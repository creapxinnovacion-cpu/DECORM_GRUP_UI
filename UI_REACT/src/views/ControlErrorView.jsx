import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Plus,
  RefreshCw,
  Search,
  Copy,
  Check,
  Edit2,
  Trash2,
  BarChart3,
  TrendingDown,
  TrendingUp,
  DollarSign,
  CheckCircle2,
  Calendar,
  Sliders,
  ChevronDown,
  ChevronUp,
  Zap,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
  CartesianGrid,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { controlErrorApi, aprendizajeApi } from '../services/api';
import { ControlErrorModal } from '../components/v43/ControlErrorModal';

export function ControlErrorView() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Filtros
  const [semanaFilter, setSemanaFilter] = useState('TODAS');
  const [searchTerm, setSearchTerm] = useState('');

  // Modales y Copiar
  const [showModal, setShowModal] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const [copied, setCopied] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  // SDD-014 v4.4: Tolerancias y Cierre Semanal
  const [tolerancias, setTolerancias] = useState([]);
  const [showTolerancias, setShowTolerancias] = useState(false);
  const [loadingTolerancias, setLoadingTolerancias] = useState(false);
  const [closingWeek, setClosingWeek] = useState(false);

  const canEdit = user && (user.role === 'admin' || user.role === 'compras');
  const isAdmin = user && user.role === 'admin';

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [listRes, sumRes] = await Promise.all([
        controlErrorApi.list({ pageSize: 1000 }),
        controlErrorApi.summary(semanaFilter),
      ]);
      setItems(listRes.rows || []);
      setSummary(sumRes || null);
    } catch (err) {
      console.error('Error cargando control de compras:', err);
      setError(err.message || 'Error al conectar con Control_Error_Compras');
    } finally {
      setLoading(false);
    }
  };

  const fetchTolerancias = async () => {
    setLoadingTolerancias(true);
    try {
      const res = await aprendizajeApi.tolerancias();
      setTolerancias(res.items || []);
    } catch (err) {
      console.error('Error cargando tolerancias:', err);
    } finally {
      setLoadingTolerancias(false);
    }
  };

  useEffect(() => {
    fetchData();
    fetchTolerancias();
  }, [semanaFilter]);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleCerrarSemana = async () => {
    const targetWeek = semanaFilter !== 'TODAS' && semanaFilter !== 'TODOS'
      ? semanaFilter
      : prompt('Ingrese la semana ISO a cerrar (ej: 2026-W48):');
    if (!targetWeek) return;

    if (!window.confirm(`¿Ejecutar Cierre Semanal para la semana ${targetWeek}? Esta acción auditará lo comprado vs consumido real y registrará las desviaciones para aprendizaje continuo.`)) {
      return;
    }

    setClosingWeek(true);
    try {
      const res = await aprendizajeApi.cerrarSemana(targetWeek);
      showToast(`✔ Cierre de la semana ${targetWeek} completado: ${res.registros_creados || (res.creados ? res.creados.length : 'OK')}`);
      fetchData();
      fetchTolerancias();
    } catch (err) {
      alert(err.message || 'Error al ejecutar cierre semanal');
    } finally {
      setClosingWeek(false);
    }
  };

  const handleDelete = async (row) => {
    if (!window.confirm(`¿Eliminar registro de la semana ${row.semana} para SKU ${row.sku}?`)) {
      return;
    }
    try {
      await controlErrorApi.clear(row._rowNumber);
      showToast('Registro de control eliminado.');
      fetchData();
    } catch (err) {
      alert(err.message || 'Error al eliminar');
    }
  };

  // Copiar Resumen Gerencia a Portapapeles (SDD-013 §4.C.2)
  const handleCopiarGerencia = () => {
    if (!summary) return;
    const txt = `*GRUPO DECORM — CONTROL SEMANAL DE COMPRAS*
Semana: ${semanaFilter}
Líneas Auditadas: ${summary.lineas_medidas || 0}
• Faltantes (Riesgo Paro): ${summary.pct_faltantes ?? 0}% (Meta < 5%)
• Sobrantes > 30%: ${summary.pct_exceso_30 ?? 0}% (Meta < 20%)
• Sesgo Neto: ${summary.sesgo_neto_unidades > 0 ? '+' : ''}${summary.sesgo_neto_unidades ?? 0} unidades
• Costo del Exceso: $${Number(summary.costo_total_exceso || 0).toFixed(2)} USD sin IVA
_Generado automáticamente desde Sistema DICORMS v4.3_`;

    navigator.clipboard.writeText(txt);
    setCopied(true);
    showToast('✔ Resumen gerencial copiado al portapapeles listo para enviar.');
    setTimeout(() => setCopied(false), 3000);
  };

  // Semanas únicas
  const uniqueSemanas = Array.from(new Set(items.map((i) => String(i.semana || '').trim()))).filter(Boolean);

  // Filtrado
  const filtered = items.filter((it) => {
    const matchSemana = semanaFilter === 'TODOS' || semanaFilter === 'TODAS' || it.semana === semanaFilter;
    const s = searchTerm.trim().toLowerCase();
    const matchSearch =
      !s ||
      (it.sku || '').toLowerCase().includes(s) ||
      (it.descripcion || '').toLowerCase().includes(s) ||
      (it.ajuste_regla || '').toLowerCase().includes(s);
    return matchSemana && matchSearch;
  });

  // Datos para Recharts (Top 12 ítems comparativa Ideal vs Real)
  const chartData = filtered.slice(0, 12).map((it) => {
    const ideal = Math.max(0, Number(it.consumido_salidas || 0) + Number(it.stock_min_objetivo || 0) - Number(it.stock_inicial || 0));
    const real = Number(it.comprado_real || 0);
    return {
      sku: it.sku,
      CompraIdeal: ideal,
      CompradoReal: real,
    };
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
            <AlertTriangle className="w-6 h-6 text-amber-500" />
            <h1 className="text-xl font-bold text-slate-100">
              Control Semanal de Error de Compras
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-500/10 text-amber-400 border border-amber-500/30">
              Módulo C · v4.4
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Compara semanalmente <strong>Comprado Real</strong> vs <strong>Compra Ideal</strong>, cuantifica el costo del exceso y calibra automáticamente los colchones de seguridad.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={fetchData}
            disabled={loading}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
            title="Refrescar datos"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-500' : ''}`} />
          </button>

          <button
            onClick={() => setShowTolerancias(!showTolerancias)}
            className={`px-3 py-2.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 border cursor-pointer ${
              showTolerancias
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
            }`}
            title="Ver propuestas automáticas de ajuste de colchón y cubetas"
          >
            <Sliders className="w-4 h-4 text-amber-400" />
            <span>Tolerancias {tolerancias.filter(t => t.propuesta && t.propuesta !== 'MANTENER').length > 0 && `(${tolerancias.filter(t => t.propuesta && t.propuesta !== 'MANTENER').length})`}</span>
            {showTolerancias ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            onClick={handleCopiarGerencia}
            className="px-3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-semibold rounded-xl text-xs transition flex items-center gap-1.5 border border-slate-700 cursor-pointer"
            title="Copiar texto con métricas para WhatsApp o correo de Gerencia"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            Copiar Resumen
          </button>

          {canEdit && (
            <button
              onClick={handleCerrarSemana}
              disabled={closingWeek}
              className="px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-lg shadow-indigo-600/25 cursor-pointer disabled:opacity-50"
              title="Audita automáticamente las compras y salidas de la semana para registrar errores y calibrar tolerancias"
            >
              <Zap className={`w-4 h-4 ${closingWeek ? 'animate-spin text-amber-300' : ''}`} />
              {closingWeek ? 'Cerrando...' : 'Ejecutar Cierre Semanal'}
            </button>
          )}

          {canEdit && (
            <button
              onClick={() => {
                setSelectedRow(null);
                setShowModal(true);
              }}
              className="px-3.5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-lg shadow-amber-500/20 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Manual
            </button>
          )}
        </div>
      </div>

      {/* Panel Desplegable de Propuestas de Tolerancia / Colchón (SDD-014 §7) */}
      {showTolerancias && (
        <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-5 space-y-4 shadow-xl animate-fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Sliders className="w-5 h-5 text-amber-400" />
                <h3 className="text-sm font-bold text-slate-100">
                  Calibración Continua de Tolerancias y Días de Colchón
                </h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                  SDD-014 v4.4
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Reglas de autoaprendizaje: Alerta si sesgo &gt; 15%, ajuste ±1 día en Cubeta B por error persistente, y protección inmediata ante faltantes.
              </p>
            </div>
            <button
              onClick={fetchTolerancias}
              disabled={loadingTolerancias}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded-lg flex items-center gap-1 cursor-pointer w-fit"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingTolerancias ? 'animate-spin text-amber-400' : ''}`} />
              Recalcular
            </button>
          </div>

          {tolerancias.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-500">
              No hay propuestas de calibración activas en este momento.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase text-[10px]">
                    <th className="py-2.5 px-3">SKU</th>
                    <th className="py-2.5 px-3">Cubeta Actual</th>
                    <th className="py-2.5 px-3 text-right">Colchón Actual</th>
                    <th className="py-2.5 px-3 text-right">Sesgo Histórico</th>
                    <th className="py-2.5 px-3">Propuesta</th>
                    <th className="py-2.5 px-3 text-right">Nuevo Colchón</th>
                    <th className="py-2.5 px-3">Motivo / Criterio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {tolerancias.map((tol, idx) => {
                    const hasAction = tol.propuesta && tol.propuesta !== 'MANTENER';
                    return (
                      <tr
                        key={tol.sku || idx}
                        className={`hover:bg-slate-800/40 transition ${hasAction ? 'bg-amber-500/5' : ''}`}
                      >
                        <td className="py-2.5 px-3 font-bold text-slate-200">{tol.sku}</td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            tol.cubeta === 'A' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30' :
                            tol.cubeta === 'B' ? 'bg-sky-500/10 text-sky-400 border border-sky-500/30' :
                            'bg-purple-500/10 text-purple-400 border border-purple-500/30'
                          }`}>
                            Cubeta {tol.cubeta}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-300">{tol.colchon_actual ?? tol.dias_colchon ?? '—'} d</td>
                        <td className="py-2.5 px-3 text-right">
                          {(() => {
                            const sesgo = Number(tol.sesgo_pct ?? tol.sesgo ?? 0);
                            const isHigh = Math.abs(sesgo) > 15;
                            return (
                              <span className={`font-semibold ${isHigh ? 'text-amber-400' : 'text-slate-400'}`}>
                                {sesgo > 0 ? `+${sesgo.toFixed(1)}%` : `${sesgo.toFixed(1)}%`}
                                {isHigh && ' ⚠'}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                            tol.propuesta === 'AUMENTAR_COLCHON' ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' :
                            tol.propuesta === 'REDUCIR_COLCHON' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                            tol.propuesta === 'CAMBIAR_A_CUBETA_A' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                            'bg-slate-800 text-slate-400'
                          }`}>
                            {tol.propuesta || 'MANTENER'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-200">
                          {tol.prop_nuevo_colchon ?? tol.nuevo_colchon ?? tol.colchon_actual ?? '—'} d
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-400 text-xs">
                          {tol.motivo || 'Comportamiento dentro de rango normal'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 4 KPI Cards (SDD-013 §4.C.1) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* 1. % Faltante */}
        {(() => {
          const pctFalt = summary ? Number(summary.pct_faltantes ?? 0) : 0;
          const isFaltOk = pctFalt < 5;
          return (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Líneas con Faltante</span>
                <TrendingDown className={`w-4 h-4 ${isFaltOk ? 'text-emerald-400' : 'text-rose-400'}`} />
              </div>
              <div className={`text-2xl font-black font-mono ${isFaltOk ? 'text-emerald-400' : 'text-rose-400'}`}>
                {pctFalt}%
              </div>
              <span className="text-[11px] text-slate-500">Meta: &lt; 5% (Riesgo Paro)</span>
            </div>
          );
        })()}

        {/* 2. % Sobrante > 30% */}
        {(() => {
          const pctSob = summary ? Number(summary.pct_exceso_30 ?? 0) : 0;
          const isSobOk = pctSob < 20;
          return (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Sobrante &gt; 30%</span>
                <TrendingUp className={`w-4 h-4 ${isSobOk ? 'text-emerald-400' : 'text-amber-400'}`} />
              </div>
              <div className={`text-2xl font-black font-mono ${isSobOk ? 'text-emerald-400' : 'text-amber-400'}`}>
                {pctSob}%
              </div>
              <span className="text-[11px] text-slate-500">Meta: &lt; 20% (Dinero Inmovilizado)</span>
            </div>
          );
        })()}

        {/* 3. Sesgo Neto */}
        {(() => {
          const sesgo = summary ? Number(summary.sesgo_neto_unidades ?? 0) : 0;
          return (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Sesgo Neto Compras</span>
                <BarChart3 className="w-4 h-4 text-sky-400" />
              </div>
              <div className={`text-2xl font-black font-mono ${sesgo > 0 ? 'text-amber-400' : sesgo < 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                {sesgo > 0 ? `+${sesgo}` : sesgo} u
              </div>
              <span className="text-[11px] text-slate-500">
                {sesgo > 0 ? 'Tendencia a comprar de más' : sesgo < 0 ? 'Tendencia a comprar de menos' : 'Balance exacto'}
              </span>
            </div>
          );
        })()}

        {/* 4. Costo del Exceso */}
        {(() => {
          const costo = summary ? Number(summary.costo_total_exceso ?? 0) : 0;
          return (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1 shadow-sm">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Costo del Exceso</span>
                <DollarSign className="w-4 h-4 text-amber-400" />
              </div>
              <div className="text-2xl font-black text-amber-400 font-mono">
                ${costo.toFixed(2)}
              </div>
              <span className="text-[11px] text-slate-500">Valor USD sin IVA en bodega</span>
            </div>
          );
        })()}
      </div>

      {/* Gráfico Recharts de Comparativa */}
      {chartData.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 p-4 sm:p-5 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-amber-400" />
              Comparativo por SKU: Compra Ideal vs. Comprado Real (Unidades)
            </h3>
            <span className="text-[11px] text-slate-500">Top 12 materiales</span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="sku" stroke="#64748b" tick={{ fontSize: 11 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: '0.75rem',
                    fontSize: '11px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="CompraIdeal" name="Compra Ideal" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="CompradoReal" name="Comprado Real" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Barra de Filtros */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-slate-400" />
          <select
            value={semanaFilter}
            onChange={(e) => setSemanaFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
          >
            <option value="TODAS">Todas las Semanas</option>
            {uniqueSemanas.map((w) => (
              <option key={w} value={w}>{w}</option>
            ))}
          </select>
        </div>

        <div className="relative min-w-[200px]">
          <input
            type="text"
            placeholder="Buscar por SKU, descripción o motivo..."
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
                <th className="py-3 px-3">Semana</th>
                <th className="py-3 px-3">SKU</th>
                <th className="py-3 px-3">Descripción</th>
                <th className="py-3 px-3 text-right">Stock Ini.</th>
                <th className="py-3 px-3 text-right">Sugerido</th>
                <th className="py-3 px-3 text-right">Comprado Real</th>
                <th className="py-3 px-3 text-right">Consumido</th>
                <th className="py-3 px-3 text-right">Compra Ideal [Auto]</th>
                <th className="py-3 px-3 text-right">Error Unid</th>
                <th className="py-3 px-3 text-right">Costo Exceso</th>
                <th className="py-3 px-3 text-center">Estado [Auto]</th>
                <th className="py-3 px-3">Ajuste Regla / Motivo</th>
                <th className="py-3 px-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              {loading ? (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-slate-500">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-amber-500 mb-2" />
                    Cargando auditoría de compras...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-slate-500">
                    No se encontraron registros de control para la semana seleccionada.
                  </td>
                </tr>
              ) : (
                filtered.map((r, idx) => {
                  const ideal = Math.max(0, Number(r.consumido_salidas || 0) + Number(r.stock_min_objetivo || 0) - Number(r.stock_inicial || 0));
                  const real = Number(r.comprado_real || 0);
                  const errUnid = real - ideal;
                  const errPct = ideal > 0 ? (errUnid / ideal) * 100 : 0;
                  const costoEx = Math.max(0, errUnid) * Number(r.costo_unit_sin_iva || 0);

                  let estado = 'OK';
                  if (errUnid < 0) estado = 'FALTANTE';
                  else if (ideal > 0 && errUnid / ideal > 0.3) estado = 'EXCESO';

                  return (
                    <tr key={r._rowNumber || idx} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-3 font-mono font-bold text-slate-300">
                        {r.semana}
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-amber-400">
                        {r.sku}
                      </td>
                      <td className="py-3 px-3 text-slate-200 max-w-[200px] truncate" title={r.descripcion}>
                        {r.descripcion}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-400">
                        {r.stock_inicial ?? 0}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-400">
                        {r.compra_sugerida ?? 0}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-100">
                        {real}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-300">
                        {r.consumido_salidas ?? 0}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-sky-400">
                        {ideal}
                      </td>
                      <td className={`py-3 px-3 text-right font-mono font-bold ${errUnid > 0 ? 'text-amber-400' : errUnid < 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                        {errUnid > 0 ? `+${errUnid}` : errUnid} ({errPct.toFixed(0)}%)
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-amber-400">
                        ${costoEx.toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                            estado === 'OK'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : estado === 'FALTANTE'
                              ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                              : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                          }`}
                        >
                          {estado}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-400 max-w-[180px] truncate" title={r.ajuste_regla}>
                        {r.ajuste_regla || '-'}
                      </td>
                      <td className="py-3 px-3 text-right space-x-1 whitespace-nowrap">
                        {canEdit && (
                          <button
                            onClick={() => {
                              setSelectedRow(r);
                              setShowModal(true);
                            }}
                            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                            title="Editar registro"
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

      {/* Modal Crear / Editar */}
      <ControlErrorModal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          setSelectedRow(null);
        }}
        initialData={selectedRow}
        onSaved={() => {
          showToast('Registro de control guardado correctamente.');
          fetchData();
        }}
      />
    </div>
  );
}
