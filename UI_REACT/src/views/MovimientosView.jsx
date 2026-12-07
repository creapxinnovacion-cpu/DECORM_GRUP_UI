import React, { useState, useEffect } from 'react';
import {
  ArrowLeftRight,
  Plus,
  DoorOpen,
  Search,
  CheckCircle,
  AlertTriangle,
  RefreshCw,
  User,
  Calendar,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  Edit2,
  Trash2,
} from 'lucide-react';
import {
  api,
  filterCatalogoByLifecycle,
  isSkuActivo,
  getSkuEstadoCiclo,
} from '../services/api';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import SearchableSkuSelect from '../components/SearchableSkuSelect';
import ConsolidadoOperadorModal from '../components/ConsolidadoOperadorModal';
import { AgenteGuardianModal } from '../components/AgenteGuardianModal';
import { useAgenteGuardian } from '../hooks/useAgenteGuardian';
import { TALLERES, OPERADORES } from '../config/constants';
import { FileText, FileDown } from 'lucide-react';

export function MovimientosView() {
  const [loading, setLoading] = useState(true);
  const [movimientos, setMovimientos] = useState([]);
  const [search, setSearch] = useState('');
  const [catalogoItems, setCatalogoItems] = useState([]);
  const [puertas, setPuertas] = useState([]);

  // Modal Normal Movement (Create) — SDD-017: operation_id estable por apertura/edición
  const genOpId = (prefix) =>
    `OP-${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [movOperationId, setMovOperationId] = useState(() => genOpId('MOV'));
  const { validating: validatingAgente, guardianState, validarAccion, cerrarGuardianModal } = useAgenteGuardian();
  const [formData, setFormData] = useState({
    fecha: new Date().toISOString().split('T')[0],
    tipo: 'Salida',
    sku: '',
    cantidad: 1,
    taller_destino: 'Santa Ana',
    entregado_a: '',
    observaciones: '',
    puerta_sku: '',
  });

  // Regenerar operation_id solo cuando cambian los datos del movimiento
  useEffect(() => {
    setMovOperationId(genOpId('MOV'));
  }, [formData.sku, formData.cantidad, formData.tipo, formData.taller_destino, formData.puerta_sku]);

  const isMaterialNoble = (sku) => {
    const s = String(sku || '').toUpperCase();
    return s.startsWith('MET-') || s.startsWith('HER-') || s.startsWith('VID-');
  };

  // Modal Edit Movement (Update)
  const [editingMov, setEditingMov] = useState(null);
  const [editFormData, setEditFormData] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);

  // Modal Entregar a Puerta
  const [showPuertaModal, setShowPuertaModal] = useState(false);
  const [savingPuerta, setSavingPuerta] = useState(false);
  const [puertaOperationId, setPuertaOperationId] = useState(() => genOpId('PTA'));
  const [puertaFormData, setPuertaFormData] = useState({
    sku_puerta: '',
    sku: '',
    cantidad: 1,
    entregado_a: '',
    observaciones: '',
  });

  useEffect(() => {
    setPuertaOperationId(genOpId('PTA'));
  }, [puertaFormData.sku_puerta, puertaFormData.sku, puertaFormData.cantidad]);

  // Modal Consolidado por Operador (PDF / IMG)
  const [showConsolidadoModal, setShowConsolidadoModal] = useState(false);
  const [consolidadoOperador, setConsolidadoOperador] = useState('');

  const openConsolidado = (operadorName = '') => {
    setConsolidadoOperador(operadorName);
    setShowConsolidadoModal(true);
  };

  const fetchMovimientos = async () => {
    setLoading(true);
    try {
      const res = await api.getMovimientos({ pageSize: 120 });
      setMovimientos(res.rows || []);
      const catRes = await api.getCatalogo({ pageSize: 500 });
      setCatalogoItems(catRes.rows || []);
      const pRes = await api.getPuertas({ pageSize: 50 });
      setPuertas(pRes.rows || []);
    } catch (err) {
      console.error('Error al cargar movimientos:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMovimientos();
  }, []);

  const handleCreateMovimiento = async (e) => {
    e.preventDefault();
    if (saving || validatingAgente) return; // SDD-017 BUG-02: bloqueo inmediato anti-doble-clic
    if (!formData.sku) {
      alert('Seleccione un SKU válido.');
      return;
    }

    setSaving(true);
    try {
      // Interceptación de Seguridad del Agente Guardián IA (SDD-014)
      const decision = await validarAccion(
        {
          modulo: 'MOVIMIENTOS',
          movimiento: formData,
        },
        {
          onAjustar: (ajuste) => {
            if (ajuste) {
              setFormData((prev) => ({ ...prev, ...ajuste }));
            }
          },
        }
      );

      if (!decision.ok) {
        return; // Detenido por bloqueo o cancelación del usuario
      }

      if (formData.puerta_sku) {
        await api.entregarAPuerta({
          sku_puerta: formData.puerta_sku,
          sku: formData.sku,
          cantidad: formData.cantidad,
          taller_destino: formData.taller_destino,
          entregado_a: formData.entregado_a,
          observaciones: formData.observaciones,
          fecha: formData.fecha,
          operation_id: movOperationId,
        });
      } else {
        await api.createMovimiento({
          ...formData,
          operation_id: movOperationId,
        });
      }
      setShowModal(false);
      setMovOperationId(genOpId('MOV'));
      setFormData({
        fecha: new Date().toISOString().split('T')[0],
        tipo: 'Salida',
        sku: '',
        cantidad: 1,
        taller_destino: 'Santa Ana',
        entregado_a: '',
        observaciones: '',
        puerta_sku: '',
      });
      fetchMovimientos();
    } catch (err) {
      alert('Error al registrar movimiento: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (m) => {
    setEditingMov(m);
    setEditFormData({
      fecha: m.fecha || new Date().toISOString().split('T')[0],
      tipo: m.tipo || 'Salida',
      sku: m.sku || '',
      cantidad: m.cantidad ?? 1,
      taller_destino: m.taller_destino || 'Taller 1',
      entregado_a: m.entregado_a || '',
      observaciones: m.observaciones || '',
    });
  };

  const handleUpdateMovimiento = async (e) => {
    e.preventDefault();
    if (!editingMov?._rowNumber) return;
    setSavingEdit(true);
    try {
      await api.updateMovimiento(editingMov._rowNumber, editFormData);
      setEditingMov(null);
      fetchMovimientos();
    } catch (err) {
      alert('Error al actualizar movimiento: ' + err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteMovimiento = async (m) => {
    if (!m._rowNumber) return;
    if (
      !window.confirm(
        `¿Está seguro de anular/limpiar el movimiento ${m.id || ''} (${m.sku} - ${m.cantidad} u.) en la fila ${m._rowNumber}?`
      )
    ) {
      return;
    }
    try {
      await api.clearMovimiento(m._rowNumber);
      alert('Movimiento limpiado en Sheets.');
      fetchMovimientos();
    } catch (err) {
      alert('Error al limpiar movimiento: ' + err.message);
    }
  };

  const handleEntregarPuerta = async (e) => {
    e.preventDefault();
    if (savingPuerta) return;
    if (!puertaFormData.sku_puerta || !puertaFormData.sku) {
      alert('Seleccione tanto la puerta como el SKU.');
      return;
    }
    setSavingPuerta(true);
    try {
      await api.entregarAPuerta({
        ...puertaFormData,
        operation_id: puertaOperationId,
      });
      alert('¡Insumo entregado y descontado para la puerta de producción!');
      setShowPuertaModal(false);
      setPuertaOperationId(genOpId('PTA'));
      setPuertaFormData({
        sku_puerta: '',
        sku: '',
        cantidad: 1,
        entregado_a: '',
        observaciones: '',
      });
      fetchMovimientos();
    } catch (err) {
      alert('Error al entregar insumo a puerta: ' + err.message);
    } finally {
      setSavingPuerta(false);
    }
  };

  const filteredMovs = movimientos.filter((m) => {
    const s = search.toLowerCase();
    return (
      (m.id || '').toLowerCase().includes(s) ||
      (m.sku || '').toLowerCase().includes(s) ||
      (m.descripcion || '').toLowerCase().includes(s) ||
      (m.entregado_a || '').toLowerCase().includes(s) ||
      (m.taller_destino || '').toLowerCase().includes(s)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-100 flex items-center gap-2">
              <ArrowLeftRight className="w-6 h-6 text-amber-500" />
              Movimientos Operativos de Insumos
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              CRUD Completo: Salidas, Devoluciones, Ajustes, Edición y Anulación con trazabilidad
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => openConsolidado('')}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-emerald-600/25 transition-all cursor-pointer"
              title="Descargar o imprimir reporte consolidado de insumos por operador en PDF o Imagen"
            >
              <FileDown className="w-4 h-4 text-emerald-200" />
              Consolidado por Operador (PDF / IMG)
            </button>
            <button
              onClick={() => {
                setPuertaOperationId(genOpId('PTA'));
                setShowPuertaModal(true);
              }}
              className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold text-xs rounded-xl border border-amber-500/30 shadow-md transition-all cursor-pointer"
            >
              <DoorOpen className="w-4 h-4" />
              Entregar a Puerta
            </button>
            <button
              onClick={() => {
                setMovOperationId(genOpId('MOV'));
                setShowModal(true);
              }}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Registrar Movimiento
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="mt-6 max-w-md relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar por ID, SKU, insumo o persona..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-slate-800/80 border border-slate-700 rounded-xl pl-10 pr-4 py-2 text-xs text-slate-100 placeholder-slate-400 focus:outline-hidden focus:border-amber-500"
          />
        </div>
      </div>

      {/* Table with CRUD Actions */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
        {/* Vista Móvil (< 768px): Tarjetas apiladas sin scroll horizontal */}
        <div className="md:hidden divide-y divide-slate-800/70">
          {loading ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto text-amber-500 mb-2" />
              Cargando movimientos...
            </div>
          ) : filteredMovs.length === 0 ? (
            <div className="py-12 text-center text-slate-500 text-xs">
              No se encontraron movimientos registrados.
            </div>
          ) : (
            filteredMovs.map((m, idx) => (
              <div key={m._rowNumber || idx} className="p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge
                      variant={
                        m.tipo === 'Salida'
                          ? 'warning'
                          : m.tipo === 'Devolución'
                          ? 'success'
                          : 'info'
                      }
                    >
                      {m.tipo}
                    </Badge>
                    <span className="font-mono font-black text-xs text-amber-400">
                      {m.sku}
                    </span>
                  </div>
                  <span
                    className={`font-mono font-black text-base ${
                      m.tipo === 'Salida' ? 'text-amber-300' : 'text-emerald-400'
                    }`}
                  >
                    {m.tipo === 'Salida' ? `-${m.cantidad}` : `+${m.cantidad}`}
                  </span>
                </div>

                <div className="text-xs font-semibold text-slate-100 leading-snug">
                  {m.descripcion || m.sku}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono">{m.fecha}</span>
                    <span>·</span>
                    <span className="text-sky-400 font-semibold">{m.taller_destino || 'Sin taller'}</span>
                    <span>·</span>
                    <span className="text-slate-200 font-semibold">{m.entregado_a || '-'}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {m.entregado_a && (
                      <button
                        type="button"
                        onClick={() => openConsolidado(m.entregado_a)}
                        className="p-1.5 text-emerald-400 bg-emerald-500/10 rounded-lg border border-emerald-500/20"
                        title={`Consolidado de ${m.entregado_a}`}
                      >
                        <FileText className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModal(m)}
                      className="p-1.5 text-amber-400 bg-amber-500/10 rounded-lg border border-amber-500/20"
                      title="Editar"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMovimiento(m)}
                      className="p-1.5 text-rose-400 bg-rose-500/10 rounded-lg border border-rose-500/20"
                      title="Anular"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Vista Escritorio (>= 768px): Tabla completa intacta */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-slate-400 uppercase font-bold tracking-wider">
                <th className="py-3.5 px-3">Fila</th>
                <th className="py-3.5 px-4">ID</th>
                <th className="py-3.5 px-4">Fecha</th>
                <th className="py-3.5 px-3">Tipo</th>
                <th className="py-3.5 px-3">SKU</th>
                <th className="py-3.5 px-4">Descripción</th>
                <th className="py-3.5 px-3 text-right">Cantidad</th>
                <th className="py-3.5 px-4">Taller / Destino</th>
                <th className="py-3.5 px-4">Entregado a</th>
                <th className="py-3.5 px-3 text-right">Costo Est. $</th>
                <th className="py-3.5 px-4">Observaciones</th>
                <th className="py-3.5 px-4 text-center">Acciones CRUD</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              {loading ? (
                <tr>
                  <td colSpan="12" className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-amber-500 mb-2" />
                    Cargando movimientos...
                  </td>
                </tr>
              ) : filteredMovs.length === 0 ? (
                <tr>
                  <td colSpan="12" className="py-12 text-center text-slate-500">
                    No se encontraron movimientos registrados.
                  </td>
                </tr>
              ) : (
                filteredMovs.map((m, idx) => (
                  <tr key={idx} className="hover:bg-slate-800/50 transition-colors">
                    <td className="py-3 px-3 font-mono text-slate-500">
                      R{m._rowNumber || idx + 2}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-slate-300">
                      {m.id || `MOV-${String(idx + 1).padStart(4, '0')}`}
                    </td>
                    <td className="py-3 px-4 text-slate-300 font-mono whitespace-nowrap">
                      {m.fecha}
                    </td>
                    <td className="py-3 px-3">
                      <Badge
                        variant={
                          m.tipo === 'Salida'
                            ? 'warning'
                            : m.tipo === 'Devolución'
                            ? 'success'
                            : 'info'
                        }
                      >
                        {m.tipo}
                      </Badge>
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-amber-400">
                      {m.sku}
                    </td>
                    <td className="py-3 px-4 text-slate-200 max-w-xs truncate" title={m.descripcion}>
                      {m.descripcion || '-'}
                    </td>
                    <td className="py-3 px-3 text-right font-black text-slate-100 font-mono">
                      {m.tipo === 'Salida' ? `-${m.cantidad}` : `+${m.cantidad}`}
                    </td>
                    <td className="py-3 px-4 text-slate-300">
                      {m.taller_destino}
                    </td>
                    <td className="py-3 px-4 text-slate-300 font-semibold">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate">{m.entregado_a || '-'}</span>
                        {m.entregado_a && (
                          <button
                            type="button"
                            onClick={() => openConsolidado(m.entregado_a)}
                            className="p-1 text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 rounded transition border border-emerald-500/20 shrink-0 cursor-pointer"
                            title={`Ver e imprimir consolidado de insumos de ${m.entregado_a}`}
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right text-slate-400 font-mono">
                      ${Number(m.costo_estimado || 0).toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-slate-400 truncate max-w-xs" title={m.observaciones}>
                      {m.observaciones || '-'}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {/* Edit */}
                        <button
                          onClick={() => openEditModal(m)}
                          className="p-1.5 text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 rounded-lg transition-colors cursor-pointer border border-amber-500/20"
                          title="Editar movimiento"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {/* Delete / Clear */}
                        <button
                          onClick={() => handleDeleteMovimiento(m)}
                          className="p-1.5 text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 rounded-lg transition-colors cursor-pointer border border-rose-500/20"
                          title="Anular / Limpiar fila"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Registrar Movimiento (Create) */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title="Registrar Movimiento de Insumo"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreateMovimiento} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Fecha
              </label>
              <input
                type="date"
                required
                value={formData.fecha}
                onChange={(e) => setFormData({ ...formData, fecha: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Tipo de Movimiento
              </label>
              {/* Selector táctil en móvil (< 768px) */}
              <div className="grid grid-cols-2 gap-1.5 md:hidden">
                {[
                  { val: 'Salida', label: 'Salida', activeCls: 'bg-amber-500 text-slate-950 border-amber-400' },
                  { val: 'Devolución', label: 'Devolución', activeCls: 'bg-emerald-500 text-slate-950 border-emerald-400' },
                  { val: 'Ajuste (+)', label: 'Ajuste (+)', activeCls: 'bg-sky-500 text-slate-950 border-sky-400' },
                  { val: 'Ajuste (-)', label: 'Ajuste (-)', activeCls: 'bg-rose-500 text-slate-950 border-rose-400' },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setFormData({ ...formData, tipo: opt.val })}
                    className={`min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                      formData.tipo === opt.val
                        ? opt.activeCls
                        : 'bg-slate-800/80 text-slate-300 border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <select
                value={formData.tipo}
                onChange={(e) => setFormData({ ...formData, tipo: e.target.value })}
                className="hidden md:block w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              >
                <option value="Salida">Salida (Entrega a Taller)</option>
                <option value="Devolución">Devolución (Reingreso a Bodega)</option>
                <option value="Ajuste (+)">Ajuste (+) Sobrante</option>
                <option value="Ajuste (-)">Ajuste (-) Merma/Pérdida</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              SKU del Insumo (Escribe SKU o palabra clave: lija, disco, metro...)
            </label>
            <SearchableSkuSelect
              items={filterCatalogoByLifecycle(catalogoItems, {
                allowLegacyStockOut: (formData.tipo || '').toLowerCase().includes('salida'),
              })}
              value={formData.sku}
              onChange={(sku) => setFormData({ ...formData, sku })}
              required
            />
            {(() => {
              const sel = catalogoItems.find((c) => c.sku === formData.sku);
              if (!sel) return null;
              return (
                <div className="mt-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400 truncate">
                    Stock disponible ({sel.sku}):
                  </span>
                  <span className={`font-mono font-black text-sm ${Number(sel.stock_actual ?? 0) <= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                    {Number(sel.stock_actual ?? 0)} {sel.unidad || 'u.'}
                  </span>
                </div>
              );
            })()}
            {(() => {
              const sel = catalogoItems.find((c) => c.sku === formData.sku);
              if (!sel || isSkuActivo(sel)) return null;
              const ciclo = getSkuEstadoCiclo(sel);
              return (
                <div className="mt-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200 flex items-center justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>SKU {ciclo}</strong>
                      {sel.sustituido_por ? ` — Sustituido por ${sel.sustituido_por}` : ''} · Quedan{' '}
                      <strong>{sel.stock_actual ?? 0} {sel.unidad || 'u.'}</strong>, consumir saldo restante primero (compras bloqueadas).
                    </span>
                  </div>
                  {sel.sustituido_por && (
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, sku: sel.sustituido_por })}
                      className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 font-bold text-[11px] whitespace-nowrap cursor-pointer"
                    >
                      Usar {sel.sustituido_por}
                    </button>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Cantidad
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      cantidad: Math.max(0.25, Math.round((Number(prev.cantidad || 1) - 1) * 100) / 100),
                    }))
                  }
                  className="md:hidden w-12 min-h-[44px] rounded-xl bg-slate-800 border border-slate-700 text-slate-100 font-black text-lg flex items-center justify-center active:scale-95 cursor-pointer"
                  aria-label="Restar cantidad"
                >
                  −
                </button>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.1"
                  step="any"
                  required
                  value={formData.cantidad}
                  onChange={(e) => setFormData({ ...formData, cantidad: Number(e.target.value) })}
                  className="w-full min-h-[44px] md:min-h-0 bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm md:text-xs text-center md:text-left text-slate-100 focus:outline-hidden focus:border-amber-500 font-bold"
                />
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      cantidad: Math.round((Number(prev.cantidad || 0) + 1) * 100) / 100,
                    }))
                  }
                  className="md:hidden w-12 min-h-[44px] rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 font-black text-lg flex items-center justify-center active:scale-95 cursor-pointer"
                  aria-label="Sumar cantidad"
                >
                  +
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Taller / Destino
              </label>
              {/* Chips rápidos de taller en móvil (< 768px) */}
              <div className="flex flex-wrap gap-1.5 md:hidden">
                {['Santa Ana', 'Sonsonate', 'Taller Central', 'Instaladores', 'Bodega'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFormData({ ...formData, taller_destino: t })}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      formData.taller_destino === t
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-800/80 text-slate-300 border-slate-700'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <select
                value={formData.taller_destino}
                onChange={(e) => setFormData({ ...formData, taller_destino: e.target.value })}
                className="hidden md:block w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              >
                {TALLERES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Regla G-07: Vinculación Obligatoria a Puerta para Metales, Herrajes y Vidrios */}
          {((formData.tipo || '').toLowerCase().includes('salida')) && (
            <div className={`p-3 rounded-xl border transition-all ${
              isMaterialNoble(formData.sku)
                ? 'bg-amber-500/10 border-amber-500/40'
                : 'bg-slate-800/40 border-slate-700/60'
            }`}>
              <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <DoorOpen className="w-3.5 h-3.5 text-amber-400" />
                  Puerta de Agenda {isMaterialNoble(formData.sku) ? '(Obligatorio Regla G-07)' : '(Opcional)'}
                </span>
                {isMaterialNoble(formData.sku) && (
                  <span className="text-[10px] uppercase font-black px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    MET / HER / VID
                  </span>
                )}
              </label>
              <select
                required={isMaterialNoble(formData.sku)}
                value={formData.puerta_sku || ''}
                onChange={(e) => setFormData({ ...formData, puerta_sku: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500 font-mono"
              >
                <option value="">
                  {isMaterialNoble(formData.sku)
                    ? '-- Seleccionar Puerta Requerida --'
                    : '-- Sin vincular a puerta específica --'}
                </option>
                {puertas.map((p) => (
                  <option key={p.sku_puerta} value={p.sku_puerta}>
                    {p.sku_puerta} — {p.cliente} ({p.modelo} · {p.taller})
                  </option>
                ))}
              </select>
              {isMaterialNoble(formData.sku) && !formData.puerta_sku && (
                <p className="text-[11px] text-amber-400/90 mt-1">
                  ⚠ Regla G-07: Insumos nobles exigen puerta asignada para descontar inventario y evitar desvíos.
                </p>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Entregado a (Persona Responsable / Operador)
            </label>
            <input
              type="text"
              required
              list="operadores_list"
              placeholder="Seleccionar o escribir operador"
              value={formData.entregado_a}
              onChange={(e) => setFormData({ ...formData, entregado_a: e.target.value })}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
            />
            <datalist id="operadores_list">
              {OPERADORES.map((op) => (
                <option key={op} value={op} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Observaciones
            </label>
            <input
              type="text"
              placeholder="Opcional: detalles del uso"
              value={formData.observaciones}
              onChange={(e) => setFormData({ ...formData, observaciones: e.target.value })}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <div className="pt-4 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 sm:gap-3 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="min-h-[44px] sm:min-h-0 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || validatingAgente}
              className="min-h-[48px] sm:min-h-0 px-5 py-2.5 sm:py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm sm:text-xs rounded-xl shadow-lg shadow-amber-500/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {validatingAgente ? 'Validando con IA...' : saving ? 'Guardando...' : 'Guardar Movimiento'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Editar Movimiento (Update) */}
      <Modal
        isOpen={Boolean(editingMov)}
        onClose={() => setEditingMov(null)}
        title={`Editar Movimiento — Fila ${editingMov?._rowNumber} (${editingMov?.id || ''})`}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleUpdateMovimiento} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Fecha
              </label>
              <input
                type="date"
                required
                value={editFormData.fecha || ''}
                onChange={(e) => setEditFormData({ ...editFormData, fecha: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Tipo
              </label>
              <select
                value={editFormData.tipo || 'Salida'}
                onChange={(e) => setEditFormData({ ...editFormData, tipo: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              >
                <option value="Salida">Salida</option>
                <option value="Devolución">Devolución</option>
                <option value="Ajuste (+)">Ajuste (+)</option>
                <option value="Ajuste (-)">Ajuste (-)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              SKU del Insumo (Buscador rápido)
            </label>
            <SearchableSkuSelect
              items={catalogoItems}
              value={editFormData.sku}
              onChange={(sku) => setEditFormData({ ...editFormData, sku })}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Cantidad
              </label>
              <input
                type="number"
                min="0.1"
                step="any"
                required
                value={editFormData.cantidad ?? 1}
                onChange={(e) => setEditFormData({ ...editFormData, cantidad: Number(e.target.value) })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500 font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Taller / Destino
              </label>
              <select
                value={editFormData.taller_destino || 'Santa Ana'}
                onChange={(e) => setEditFormData({ ...editFormData, taller_destino: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              >
                {TALLERES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Entregado a (Operador)
            </label>
            <input
              type="text"
              required
              list="operadores_list"
              value={editFormData.entregado_a || ''}
              onChange={(e) => setEditFormData({ ...editFormData, entregado_a: e.target.value })}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Observaciones
            </label>
            <input
              type="text"
              value={editFormData.observaciones || ''}
              onChange={(e) => setEditFormData({ ...editFormData, observaciones: e.target.value })}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setEditingMov(null)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 cursor-pointer"
            >
              {savingEdit ? 'Actualizando...' : 'Actualizar Movimiento en Sheets'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Entregar a Puerta */}
      <Modal
        isOpen={showPuertaModal}
        onClose={() => setShowPuertaModal(false)}
        title="Entregar Insumo Vinculado a Puerta de Producción"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleEntregarPuerta} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Seleccionar Puerta de Agenda
            </label>
            <select
              required
              value={puertaFormData.sku_puerta}
              onChange={(e) => setPuertaFormData({ ...puertaFormData, sku_puerta: e.target.value })}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500 font-mono"
            >
              <option value="">-- Seleccionar Puerta --</option>
              {puertas.map((p) => (
                <option key={p.sku_puerta} value={p.sku_puerta}>
                  {p.sku_puerta} — {p.cliente} ({p.modelo} · {p.taller})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              SKU del Insumo a Entregar (Escribe SKU o palabra clave)
            </label>
            <SearchableSkuSelect
              items={filterCatalogoByLifecycle(catalogoItems, { allowLegacyStockOut: true })}
              value={puertaFormData.sku}
              onChange={(sku) => setPuertaFormData({ ...puertaFormData, sku })}
              required
            />
            {(() => {
              const sel = catalogoItems.find((c) => c.sku === puertaFormData.sku);
              if (!sel || isSkuActivo(sel)) return null;
              const ciclo = getSkuEstadoCiclo(sel);
              return (
                <div className="mt-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200 flex items-center justify-between gap-2">
                  <span>
                    ⚠ <strong>SKU {ciclo}</strong>
                    {sel.sustituido_por ? ` · Sustituido por ${sel.sustituido_por}` : ''} · Quedan{' '}
                    <strong>{sel.stock_actual ?? 0} {sel.unidad || 'u.'}</strong>, consumir primero.
                  </span>
                  {sel.sustituido_por && (
                    <button
                      type="button"
                      onClick={() => setPuertaFormData({ ...puertaFormData, sku: sel.sustituido_por })}
                      className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 font-bold text-[11px] whitespace-nowrap cursor-pointer"
                    >
                      Cambiar a {sel.sustituido_por}
                    </button>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Cantidad a Despachar
              </label>
              <input
                type="number"
                min="0.1"
                step="any"
                required
                value={puertaFormData.cantidad}
                onChange={(e) => setPuertaFormData({ ...puertaFormData, cantidad: Number(e.target.value) })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500 font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Entregado a (Carpintero / Armador)
              </label>
              <input
                type="text"
                required
                placeholder="Nombre del operario"
                value={puertaFormData.entregado_a}
                onChange={(e) => setPuertaFormData({ ...puertaFormData, entregado_a: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Observaciones Técnicas
            </label>
            <input
              type="text"
              placeholder="Ej: Para ensamble de marco o chambrana"
              value={puertaFormData.observaciones}
              onChange={(e) => setPuertaFormData({ ...puertaFormData, observaciones: e.target.value })}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setShowPuertaModal(false)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingPuerta}
              className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 cursor-pointer"
            >
              {savingPuerta ? 'Despachando...' : 'Confirmar Entrega a Puerta'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Consolidado de Insumos por Operador (Control Interno PDF/PNG) */}
      <ConsolidadoOperadorModal
        isOpen={showConsolidadoModal}
        onClose={() => setShowConsolidadoModal(false)}
        movimientos={movimientos}
        catalogoItems={catalogoItems}
        initialOperador={consolidadoOperador}
      />

      {/* Alerta Flotante / Intervención del Agente Guardián IA (SDD-014) */}
      <AgenteGuardianModal
        isOpen={guardianState.isOpen}
        status={guardianState.status}
        titulo={guardianState.titulo}
        explicacion={guardianState.explicacion}
        ajusteSugerido={guardianState.ajusteSugerido}
        nuevaReglaPropuesta={guardianState.nuevaReglaPropuesta}
        onAceptarAjuste={guardianState.onAceptarAjuste}
        onContinuarExcepcion={guardianState.onContinuarExcepcion}
        onCancelar={guardianState.onCancelar || cerrarGuardianModal}
      />
    </div>
  );
}
