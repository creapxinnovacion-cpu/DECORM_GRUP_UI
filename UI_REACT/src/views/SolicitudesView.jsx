import React, { useState, useEffect } from 'react';
import {
  ClipboardList,
  Sparkles,
  RefreshCw,
  Plus,
  CheckCircle2,
  Send,
  PackageCheck,
  AlertTriangle,
  Building2,
  Calendar,
  Layers,
  Search,
  Check,
  Clock,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { solicitudApi } from '../services/api';
import { useIdempotentSubmit } from '../hooks/useIdempotentSubmit';
import { SolicitudBloqueosPanel } from '../components/v44/SolicitudBloqueosPanel';

export function SolicitudesView({ onNavigateTab }) {
  const { user } = useAuth();
  const [solicitudes, setSolicitudes] = useState([]);
  const [selectedSol, setSelectedSol] = useState(null);
  const [loading, setLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  // Parámetros de Generación
  const getSemanaActual = () => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
  };

  const [semanaIso, setSemanaIso] = useState(getSemanaActual());
  const [sede, setSede] = useState('Sonsonate');
  const [ronda, setRonda] = useState(1);

  // Modal Recepción
  const [showRecepcionModal, setShowRecepcionModal] = useState(false);
  const [recepcionLineas, setRecepcionLineas] = useState([]);
  const [isReceiving, setIsReceiving] = useState(false);

  const isAdmin = user && user.role === 'admin';
  const canCompras = user && (user.role === 'admin' || user.role === 'compras');
  const canRecepcion = user && (user.role === 'admin' || user.role === 'compras' || user.role === 'bodega');

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const fetchSolicitudes = async () => {
    setLoading(true);
    try {
      const res = await solicitudApi.list({ pageSize: 50 });
      const rows = res.rows || [];
      setSolicitudes(rows);
      if (rows.length > 0 && !selectedSol) {
        // Cargar detalle de la primera
        const det = await solicitudApi.get(rows[0].sol_id);
        setSelectedSol(det);
      } else if (selectedSol) {
        const det = await solicitudApi.get(selectedSol.sol_id);
        setSelectedSol(det);
      }
    } catch (err) {
      console.warn('Error cargando solicitudes:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSolicitudes();
  }, []);

  // Hook idempotente para generar solicitud
  const { execute: ejecutarGeneracion, isSubmitting: isGenerating } = useIdempotentSubmit(
    async (payload, reqId) => {
      const res = await solicitudApi.generar(payload, reqId);
      return res;
    },
    {
      onSuccess: async (res) => {
        showToast(`✔ Solicitud ${res.sol_id || 'semanal'} generada con éxito.`);
        await fetchSolicitudes();
        if (res.sol_id) {
          const det = await solicitudApi.get(res.sol_id);
          setSelectedSol(det);
        }
      },
      onError: (err) => {
        alert(err.message || 'Error generando solicitud');
      },
    }
  );

  const handleSelectSol = async (solId) => {
    try {
      setLoading(true);
      const det = await solicitudApi.get(solId);
      setSelectedSol(det);
    } catch (err) {
      alert(err.message || 'Error consultando detalle');
    } finally {
      setLoading(false);
    }
  };

  const handleAprobar = async () => {
    if (!selectedSol) return;
    if (!window.confirm(`¿Aprobar formalmente la solicitud ${selectedSol.sol_id}?`)) return;
    try {
      await solicitudApi.aprobar(selectedSol.sol_id);
      showToast(`✔ Solicitud ${selectedSol.sol_id} APROBADA.`);
      const updated = await solicitudApi.get(selectedSol.sol_id);
      setSelectedSol(updated);
      fetchSolicitudes();
    } catch (err) {
      alert(err.message || 'Error al aprobar solicitud');
    }
  };

  const handleEnviar = async () => {
    if (!selectedSol) return;
    if (!window.confirm(`¿Marcar la solicitud ${selectedSol.sol_id} como ENVIADA (material en tránsito)?`)) return;
    try {
      await solicitudApi.enviar(selectedSol.sol_id);
      showToast(`✔ Solicitud ${selectedSol.sol_id} ENVIADA.`);
      const updated = await solicitudApi.get(selectedSol.sol_id);
      setSelectedSol(updated);
      fetchSolicitudes();
    } catch (err) {
      alert(err.message || 'Error al enviar solicitud');
    }
  };

  const handleOpenRecepcion = () => {
    if (!selectedSol) return;
    const lineasPrep = (selectedSol.lineas || []).map((l) => ({
      sku: l.sku,
      descripcion: l.descripcion,
      cant_solicitada: Number(l.cant_solicitada || 0),
      cant_recibida_previa: Number(l.cant_recibida || 0),
      cant_a_recibir: Math.max(0, Number(l.cant_solicitada || 0) - Number(l.cant_recibida || 0)),
    }));
    setRecepcionLineas(lineasPrep);
    setShowRecepcionModal(true);
  };

  const handleConfirmarRecepcion = async () => {
    if (!selectedSol) return;
    setIsReceiving(true);
    try {
      await solicitudApi.registrarRecepcion(selectedSol.sol_id, recepcionLineas);
      showToast(`✔ Recepción de ${selectedSol.sol_id} registrada en Bodega e impactada en Kardex.`);
      setShowRecepcionModal(false);
      const updated = await solicitudApi.get(selectedSol.sol_id);
      setSelectedSol(updated);
      fetchSolicitudes();
    } catch (err) {
      alert(err.message || 'Error al registrar recepción');
    } finally {
      setIsReceiving(false);
    }
  };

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
            <ClipboardList className="w-6 h-6 text-amber-500" />
            <h1 className="text-xl font-bold text-slate-100">
              Solicitudes Semanales de Compra (SOL-26-NNN)
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-500/10 text-amber-400 border border-amber-500/30">
              SDD-014 · v4.4
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Generador automático contra agenda de puertas, empaquetado de barras en 6 m y compras en 2 rondas (70/30%).
          </p>
        </div>

        <button
          onClick={fetchSolicitudes}
          disabled={loading}
          className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer self-start sm:self-auto"
          title="Refrescar solicitudes"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-500' : ''}`} />
        </button>
      </div>

      {/* Auditoría de Calidad y Bloqueos G-01 a G-10 */}
      <SolicitudBloqueosPanel onNavigate={onNavigateTab} />

      {/* Panel de Generación en 2 Rondas */}
      {canCompras && (
        <div className="bg-slate-900 border border-slate-800 p-4 sm:p-5 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-400" />
              Generar Solicitud Semanal Automática
            </span>
            <span className="text-[11px] text-slate-400">Modelo R=6 · Empaquetado 6 m</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Semana ISO</label>
              <input
                type="text"
                value={semanaIso}
                onChange={(e) => setSemanaIso(e.target.value)}
                placeholder="Ej. 2026-W49"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Sede de Fabricación</label>
              <select
                value={sede}
                onChange={(e) => setSede(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              >
                <option value="Sonsonate">Sonsonate</option>
                <option value="Santa Ana">Santa Ana</option>
                <option value="Taller Central">Taller Central</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">Ronda de Compra</label>
              <select
                value={ronda}
                onChange={(e) => setRonda(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
              >
                <option value={1}>Ronda 1 · Lunes (70% Metales + Ficha + Cubeta B)</option>
                <option value={2}>Ronda 2 · Miércoles (30% Restante Recalculado)</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => ejecutarGeneracion({ semana_iso: semanaIso, sede, ronda })}
                className="w-full py-2 px-4 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition flex items-center justify-center gap-1.5 shadow-lg shadow-amber-500/20 disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {isGenerating ? 'Generando...' : 'Generar Solicitud'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Selector de Solicitudes Existentes */}
      {solicitudes.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs">
          <span className="text-slate-400 font-semibold shrink-0">Historial:</span>
          {solicitudes.map((s) => {
            const isSel = selectedSol?.sol_id === s.sol_id;
            return (
              <button
                key={s.sol_id}
                onClick={() => handleSelectSol(s.sol_id)}
                className={`px-3 py-1.5 rounded-xl font-mono font-bold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 ${
                  isSel
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <span>{s.sol_id}</span>
                <span className={`text-[9px] px-1.5 py-0.2 rounded-full uppercase ${
                  s.estado === 'APROBADA'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : s.estado === 'ENVIADA'
                    ? 'bg-sky-500/20 text-sky-300'
                    : s.estado === 'CERRADA'
                    ? 'bg-slate-600/30 text-slate-400'
                    : 'bg-amber-500/20 text-amber-300'
                }`}>
                  {s.estado || 'BORRADOR'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Detalle de Solicitud Seleccionada */}
      {selectedSol ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm space-y-4 p-4 sm:p-5">
          {/* Barra Superior de la Solicitud */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-lg font-black font-mono text-amber-400">{selectedSol.sol_id}</span>
                <span className="text-xs text-slate-400">· {selectedSol.semana_iso} · {selectedSol.sede}</span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-slate-800 text-slate-200 border border-slate-700">
                  {selectedSol.estado || 'BORRADOR'}
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                  selectedSol.confianza === 'ALTA'
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : selectedSol.confianza === 'MEDIA'
                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                    : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                }`}>
                  Confianza {selectedSol.confianza || 'MEDIA'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Creada por: <strong>{selectedSol.creada_por || 'Sistema'}</strong>
                {selectedSol.aprobada_por && <> · Aprobada por: <strong>{selectedSol.aprobada_por}</strong></>}
              </p>
            </div>

            {/* Botones de Flujo de Estado */}
            <div className="flex items-center gap-2 flex-wrap">
              {isAdmin && selectedSol.estado === 'BORRADOR' && (
                <button
                  type="button"
                  onClick={handleAprobar}
                  className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-md shadow-emerald-500/20 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Aprobar Solicitud
                </button>
              )}

              {canCompras && selectedSol.estado === 'APROBADA' && (
                <button
                  type="button"
                  onClick={handleEnviar}
                  className="px-3.5 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-md shadow-sky-500/20 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  Marcar Enviada
                </button>
              )}

              {canRecepcion && (selectedSol.estado === 'APROBADA' || selectedSol.estado === 'ENVIADA' || selectedSol.estado === 'RECIBIDA PARCIAL') && (
                <button
                  type="button"
                  onClick={handleOpenRecepcion}
                  className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer"
                >
                  <PackageCheck className="w-4 h-4" />
                  Registrar Recepción
                </button>
              )}
            </div>
          </div>

          {/* Tabla de Líneas de Solicitud */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 bg-slate-950/60 uppercase font-semibold">
                  <th className="py-3 px-3">Línea</th>
                  <th className="py-3 px-3">SKU</th>
                  <th className="py-3 px-3">Descripción</th>
                  <th className="py-3 px-3 text-center">Origen</th>
                  <th className="py-3 px-3 text-right">Cant. Calc.</th>
                  <th className="py-3 px-3 text-center">Rango [Mín–Máx]</th>
                  <th className="py-3 px-3 text-right font-bold text-amber-400">Cant. Pedir</th>
                  <th className="py-3 px-3 text-right">Stock Concil.</th>
                  <th className="py-3 px-3 text-right">En Tránsito</th>
                  <th className="py-3 px-3 text-right">Recibido</th>
                  <th className="py-3 px-3">Puertas Ref.</th>
                  <th className="py-3 px-3 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-medium">
                {(selectedSol.lineas || []).length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-8 text-center text-slate-500">
                      No hay líneas registradas en esta solicitud.
                    </td>
                  </tr>
                ) : (
                  (selectedSol.lineas || []).map((lin, idx) => {
                    const origen = lin.origen_demanda || 'BOM';
                    const isMet = String(lin.sku || '').startsWith('MET-');
                    const isFicha = origen === 'FICHA';

                    return (
                      <tr key={lin.uid || idx} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-3 font-mono text-slate-500 text-center">
                          {lin.linea || idx + 1}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-amber-400">
                          {lin.sku}
                        </td>
                        <td className="py-3 px-3 text-slate-200 max-w-[220px] truncate" title={lin.descripcion}>
                          {lin.descripcion}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                            isFicha
                              ? 'bg-purple-500/10 text-purple-400 border-purple-500/30'
                              : isMet
                              ? 'bg-sky-500/10 text-sky-400 border-sky-500/30'
                              : 'bg-slate-700/30 text-slate-400 border-slate-700'
                          }`}>
                            {origen}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-300">
                          {lin.cant_calculada ?? 0}
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-slate-400 text-[11px]">
                          [{lin.rango_min ?? 0} – {lin.rango_max ?? 0}]
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-amber-400 text-sm">
                          {lin.cant_solicitada ?? lin.cant_calculada ?? 0}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-400">
                          {lin.stock_conciliado ?? 0}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-400">
                          {lin.en_transito ?? 0}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-emerald-400">
                          {lin.cant_recibida ?? 0}
                        </td>
                        <td className="py-3 px-3 text-slate-400 text-[11px] max-w-[160px] truncate" title={lin.puertas_ref}>
                          {lin.puertas_ref || '-'}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                            lin.estado_linea === 'COMPLETA'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : lin.estado_linea === 'PARCIAL'
                              ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                              : 'bg-slate-700/30 text-slate-400 border-slate-700'
                          }`}>
                            {lin.estado_linea || 'PENDIENTE'}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-400 space-y-3">
          <ClipboardList className="w-12 h-12 text-slate-600 mx-auto" />
          <h3 className="text-base font-bold text-slate-200">No hay solicitud seleccionada</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Selecciona una solicitud semanal del historial superior o genera una nueva solicitud contra la agenda de producción de la semana.
          </p>
        </div>
      )}

      {/* Modal Registrar Recepción Física */}
      {showRecepcionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/50">
              <div className="flex items-center gap-2">
                <PackageCheck className="w-5 h-5 text-amber-500" />
                <h3 className="text-base font-bold text-slate-100">
                  Registrar Recepción Física ({selectedSol?.sol_id})
                </h3>
              </div>
              <button onClick={() => setShowRecepcionModal(false)} className="p-1 rounded text-slate-400 hover:text-white">
                ✕
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 flex-1 text-xs">
              <p className="text-slate-400 text-xs">
                Ingresa las cantidades recibidas físicamente. El sistema actualizará automáticamente <strong>RecepcionesBodega</strong> y sumará al Kardex de Bodega.
              </p>

              <div className="space-y-2">
                {recepcionLineas.map((lin, idx) => (
                  <div key={lin.sku} className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <span className="font-mono font-bold text-amber-400 block">{lin.sku}</span>
                      <span className="text-slate-300 text-xs truncate block">{lin.descripcion}</span>
                      <span className="text-[11px] text-slate-500">
                        Pedido: {lin.cant_solicitada} · Ya recibido: {lin.cant_recibida_previa}
                      </span>
                    </div>

                    <div className="w-32 shrink-0">
                      <label className="block text-[10px] text-slate-400 font-semibold mb-1">A Recibir Hoy:</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={lin.cant_a_recibir}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setRecepcionLineas((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, cant_a_recibir: val } : item))
                          );
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-emerald-400 font-mono font-bold focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 border-t border-slate-800 flex items-center justify-end gap-2 bg-slate-900/50">
              <button
                type="button"
                onClick={() => setShowRecepcionModal(false)}
                disabled={isReceiving}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmarRecepcion}
                disabled={isReceiving}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition flex items-center gap-1.5 shadow-lg shadow-amber-500/20 disabled:opacity-50"
              >
                <PackageCheck className="w-4 h-4" />
                {isReceiving ? 'Registrando en Kardex...' : 'Confirmar Ingreso a Bodega'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
