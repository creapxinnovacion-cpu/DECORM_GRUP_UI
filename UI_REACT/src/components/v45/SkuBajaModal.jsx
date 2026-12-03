import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  AlertTriangle,
  ShieldAlert,
  Trash2,
  ArrowRightCircle,
  Archive,
  RefreshCw,
  CheckCircle2,
  PackageX,
  Info,
} from 'lucide-react';
import { Modal } from '../Modal';
import { DataGrid } from '../DataGrid';
import SearchableSkuSelect from '../SearchableSkuSelect';
import { catalogoLifecycleApi, isSkuActivo } from '../../services/api';
import { useIdempotentSubmit } from '../../hooks/useIdempotentSubmit';
import { invalidateCatalogoCache } from '../../hooks/useCatalogo';

/**
 * SDD-015 §7.2 — SkuBajaModal
 * Maneja Caso A (Eliminar sin historial), Caso C (Descontinuar con sucesor)
 * y Caso D (Inactivar sin sustituto + Ajuste (-) opcional por obsolescencia).
 */
export function SkuBajaModal({
  isOpen,
  onClose,
  item,
  catalogoItems = [],
  userRole = 'compras',
  initialTab = 'descontinuar', // 'descontinuar' | 'inactivar' | 'eliminar'
  onCompleted,
}) {
  const [loadingCheck, setLoadingCheck] = useState(false);
  const [checkData, setCheckData] = useState(null);
  const [checkError, setCheckError] = useState(null);

  const [activeTab, setActiveTab] = useState(initialTab);
  const [sucesorSku, setSucesorSku] = useState('');
  const [motivoBaja, setMotivoBaja] = useState('SUSTITUIDO');
  const [detalleMotivo, setDetalleMotivo] = useState('');
  const [migrarBom, setMigrarBom] = useState(true);
  const [migrarPolitica, setMigrarPolitica] = useState(true);
  const [confirmarSinBom, setConfirmarSinBom] = useState(false);
  const [manejoStock, setManejoStock] = useState('consumir'); // 'consumir' | 'ajuste_obsolescencia'

  const isAdmin = userRole === 'admin';

  // Candidatos activos para sucesor (excluyendo el propio SKU y GEN-*)
  const sucesorCandidates = useMemo(() => {
    if (!item) return [];
    const selfSku = String(item.sku || '').toUpperCase();
    return catalogoItems.filter((c) => {
      const s = String(c.sku || '').toUpperCase();
      if (!s || s === selfSku || /^GEN-/i.test(s)) return false;
      return isSkuActivo(c);
    });
  }, [catalogoItems, item]);

  const loadRefs = useCallback(async (sku) => {
    if (!sku) return;
    setLoadingCheck(true);
    setCheckError(null);
    try {
      const res = await catalogoLifecycleApi.checkRefs(sku);
      setCheckData(res);
    } catch (err) {
      setCheckError(err?.message || 'Error al inspeccionar referencias del SKU.');
    } finally {
      setLoadingCheck(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && item?.sku) {
      setActiveTab(initialTab);
      setSucesorSku('');
      setMotivoBaja(initialTab === 'inactivar' ? 'OBSOLETO' : 'SUSTITUIDO');
      setDetalleMotivo('');
      setMigrarBom(true);
      setMigrarPolitica(true);
      setConfirmarSinBom(false);
      setManejoStock('consumir');
      loadRefs(item.sku);
    }
  }, [isOpen, item, initialTab, loadRefs]);

  const submitAction = useCallback(
    async (payload, requestId) => {
      if (payload.mode === 'eliminar') {
        return catalogoLifecycleApi.delete(payload.sku, requestId);
      }
      if (payload.mode === 'descontinuar') {
        return catalogoLifecycleApi.descontinuar(
          {
            sku: payload.sku,
            sustituido_por: payload.sucesorSku,
            motivo_baja: payload.motivoFinal,
            migrar_bom: payload.migrarBom,
            migrar_politica: payload.migrarPolitica,
          },
          requestId
        );
      }
      return catalogoLifecycleApi.inactivar(
        {
          sku: payload.sku,
          motivo_baja: payload.motivoFinal,
          baja_fisica_obsolescencia: payload.bajaFisica,
          confirmar_eliminar_bom: payload.confirmarSinBom,
        },
        requestId
      );
    },
    []
  );

  const { execute, isSubmitting, error: submitError, reset: resetSubmit } = useIdempotentSubmit(
    submitAction,
    {
      onSuccess: (res) => {
        invalidateCatalogoCache();
        if (onCompleted) onCompleted(res, activeTab);
        onClose();
      },
    }
  );

  if (!isOpen || !item) return null;

  const stockActual = Number(checkData?.stock_actual ?? item.stock_actual ?? 0);
  const pmp = Number(checkData?.pmp ?? item.pmp ?? item.precio_ref_neto ?? 0);
  const valorObsolescencia = Number((stockActual * pmp).toFixed(2));
  const bloqueos = checkData?.bloqueos || [];
  const tieneBloqueoDuro = Boolean(checkData?.tiene_bloqueo_duro);
  const puedeEliminar = Boolean(checkData?.puede_eliminar);
  const bomRefs = Number(checkData?.bom_refs || 0);

  const handleConfirm = async (e) => {
    e.preventDefault();
    resetSubmit();

    const motivoFinal = detalleMotivo.trim()
      ? `${motivoBaja}: ${detalleMotivo.trim()}`
      : motivoBaja;

    await execute({
      mode: activeTab,
      sku: item.sku,
      sucesorSku,
      motivoFinal,
      migrarBom,
      migrarPolitica,
      confirmarSinBom,
      bajaFisica: activeTab === 'inactivar' && stockActual > 0 && manejoStock === 'ajuste_obsolescencia',
    });
  };

  const canSubmit =
    !loadingCheck &&
    !isSubmitting &&
    !tieneBloqueoDuro &&
    (activeTab === 'eliminar'
      ? puedeEliminar
      : activeTab === 'descontinuar'
      ? Boolean(sucesorSku)
      : bomRefs === 0 || confirmarSinBom);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Ciclo de Vida y Baja Controlada — ${item.sku}`}
      maxWidth="max-w-5xl"
    >
      <div className="space-y-5">
        {/* Ficha Resumen del SKU */}
        <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono font-black text-sm text-amber-400 bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 rounded-lg">
                {item.sku}
              </span>
              <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                {item.categoria || 'General'}
              </span>
              <span className="text-xs text-slate-400 font-mono">
                Unidad: {item.unidad || 'und'}
              </span>
            </div>
            <p className="text-sm font-bold text-slate-100 mt-1.5">{item.descripcion}</p>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                Stock Actual
              </span>
              <span
                className={`text-base font-black font-mono ${
                  stockActual > 0 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {stockActual} {item.unidad || ''}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                PMP / Ref.
              </span>
              <span className="text-base font-bold font-mono text-slate-200">
                ${pmp.toFixed(2)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
                Referencias
              </span>
              <span className="text-base font-black font-mono text-sky-400">
                {loadingCheck ? '...' : checkData?.total_refs ?? 0}
              </span>
            </div>
          </div>
        </div>

        {/* Estado de inspección */}
        {loadingCheck ? (
          <div className="py-10 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
            <RefreshCw className="w-6 h-6 animate-spin text-amber-400" />
            <span>Inspeccionando integridad referencial en las 14 hojas de DECORM_GROUP_v4...</span>
          </div>
        ) : checkError ? (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center justify-between gap-3">
            <span>{checkError}</span>
            <button
              type="button"
              onClick={() => loadRefs(item.sku)}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg font-bold cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        ) : (
          <>
            {/* Pre-checks y Bloqueos B-01..B-05 */}
            {bloqueos.length > 0 && (
              <div className="space-y-2">
                {bloqueos.map((b) => {
                  const isHard = b.severidad === 'BLOQUEO';
                  const isDec = b.severidad === 'DECISION';
                  return (
                    <div
                      key={b.codigo}
                      className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                        isHard
                          ? 'bg-rose-500/10 border-rose-500/40 text-rose-200'
                          : isDec
                          ? 'bg-sky-500/10 border-sky-500/40 text-sky-200'
                          : 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                      }`}
                    >
                      {isHard ? (
                        <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <span className="font-mono font-black mr-1.5">[{b.codigo}]</span>
                        <span>{b.mensaje}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* DataGrid de Referencias por Hoja */}
            {checkData?.por_hoja?.length > 0 ? (
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Mapa de Integridad Referencial — {checkData.total_refs} registros encontrados
                </p>
                <DataGrid
                  compact
                  maxHeight="max-h-44"
                  rows={checkData.por_hoja}
                  rowKey={(r) => r.hoja}
                  columns={[
                    {
                      key: 'grupo',
                      label: 'Grupo',
                      sortable: true,
                      render: (r) => (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[11px]">
                          {r.grupo}
                        </span>
                      ),
                    },
                    {
                      key: 'hoja',
                      label: 'Hoja en DECORM_GROUP_v4',
                      sortable: true,
                      render: (r) => (
                        <span className="font-mono font-semibold text-slate-100">{r.hoja}</span>
                      ),
                    },
                    {
                      key: 'registros',
                      label: 'Filas Vinculadas',
                      sortable: true,
                      align: 'right',
                      render: (r) => (
                        <span className="font-mono font-bold text-amber-400">{r.registros}</span>
                      ),
                    },
                  ]}
                />
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Sin historial en las 14 hojas dependientes (0 referencias). Si el stock es 0, puedes
                  eliminarlo como error de captura o inactivarlo.
                </span>
              </div>
            )}

            {/* Selector de Operación (Tabs) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('descontinuar');
                  setMotivoBaja('SUSTITUIDO');
                }}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  activeTab === 'descontinuar'
                    ? 'bg-sky-500/15 border-sky-500 text-sky-200'
                    : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-xs">
                  <ArrowRightCircle className="w-4 h-4 text-sky-400" />
                  <span>Descontinuar con Sucesor</span>
                </div>
                <p className="text-[11px] opacity-80 mt-1">
                  Caso C · Reemplazado por otro SKU (permite consumir saldo restante).
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('inactivar');
                  setMotivoBaja('OBSOLETO');
                }}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  activeTab === 'inactivar'
                    ? 'bg-amber-500/15 border-amber-500 text-amber-200'
                    : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-xs">
                  <Archive className="w-4 h-4 text-amber-400" />
                  <span>Inactivar sin Sustituto</span>
                </div>
                <p className="text-[11px] opacity-80 mt-1">
                  Caso D · Producto obsoleto. Oculta de compras y Forecast.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('eliminar');
                  setMotivoBaja('ERROR_CAPTURA');
                }}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  activeTab === 'eliminar'
                    ? 'bg-rose-500/15 border-rose-500 text-rose-200'
                    : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-xs">
                  <Trash2 className="w-4 h-4 text-rose-400" />
                  <span>Eliminar (Sin Historial)</span>
                </div>
                <p className="text-[11px] opacity-80 mt-1">
                  Caso A · Solo permitido con 0 referencias y stock en 0.
                </p>
              </button>
            </div>

            {/* Formulario específico según pestaña */}
            <form onSubmit={handleConfirm} className="space-y-4">
              {activeTab === 'descontinuar' && (
                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      SKU Sucesor Activo (Reemplazo oficial) *
                    </label>
                    <SearchableSkuSelect
                      items={sucesorCandidates}
                      value={sucesorSku}
                      onChange={(sku) => setSucesorSku(sku)}
                      placeholder="Seleccionar SKU sucesor desde el DataGrid..."
                      title="Seleccionar SKU Sucesor Activo (DataGrid)"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-900/70 border border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={migrarBom}
                        onChange={(e) => setMigrarBom(e.target.checked)}
                        className="mt-0.5 accent-sky-500"
                      />
                      <span className="text-xs text-slate-200">
                        <strong className="block">Migrar recetas BOM ({bomRefs} línea/s)</strong>
                        <span className="text-[11px] text-slate-400">
                          Reasigna líneas en BOM_Puertas y Validacion_BOM_Maestro al sucesor sin duplicar.
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-900/70 border border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={migrarPolitica}
                        onChange={(e) => setMigrarPolitica(e.target.checked)}
                        className="mt-0.5 accent-sky-500"
                      />
                      <span className="text-xs text-slate-200">
                        <strong className="block">Migrar Política de Compra (Cubeta A/B)</strong>
                        <span className="text-[11px] text-slate-400">
                          Transfiere Politica_SKU al sucesor si aún no tiene una definida.
                        </span>
                      </span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Nota / Razón de sustitución (opcional)
                    </label>
                    <input
                      type="text"
                      value={detalleMotivo}
                      onChange={(e) => setDetalleMotivo(e.target.value)}
                      placeholder="Ej: Proveedor reemplazó cerradura por modelo nuevo"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>
              )}

              {activeTab === 'inactivar' && (
                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Motivo Canónico
                      </label>
                      <select
                        value={motivoBaja}
                        onChange={(e) => setMotivoBaja(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                      >
                        <option value="OBSOLETO">OBSOLETO (Ya no se utiliza en taller)</option>
                        <option value="SUSTITUIDO">SUSTITUIDO</option>
                        <option value="ERROR_CAPTURA">ERROR_CAPTURA</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Detalle adicional
                      </label>
                      <input
                        type="text"
                        value={detalleMotivo}
                        onChange={(e) => setDetalleMotivo(e.target.value)}
                        placeholder="Ej: Color descontinuado por línea de diseño"
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  {bomRefs > 0 && (
                    <label className="flex items-start gap-2.5 p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmarSinBom}
                        onChange={(e) => setConfirmarSinBom(e.target.checked)}
                        className="mt-0.5 accent-sky-500"
                      />
                      <span className="text-xs text-sky-200">
                        <strong>[B-04] Confirmo inactivar sin migrar las {bomRefs} línea(s) de BOM</strong>{' '}
                        (se recomienda usar "Descontinuar con Sucesor" si otro material ocupará su lugar).
                      </span>
                    </label>
                  )}

                  {stockActual > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-xs font-bold text-amber-300">
                        Existencia Remanente ({stockActual} {item.unidad || 'u.'}) — Elige el destino del saldo:
                      </p>

                      <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-900 border border-slate-700 cursor-pointer">
                        <input
                          type="radio"
                          name="manejoStock"
                          checked={manejoStock === 'consumir'}
                          onChange={() => setManejoStock('consumir')}
                          className="mt-0.5 accent-amber-500"
                        />
                        <span className="text-xs text-slate-200">
                          <strong className="block">1. Consumir hasta agotar (Recomendado)</strong>
                          <span className="text-[11px] text-slate-400">
                            Queda en estado <code>INACTIVO</code>, bloqueado para compras/Forecast pero visible en Movimientos para salidas hasta llegar a 0 (pasa automáticamente a <code>ARCHIVADO</code>).
                          </span>
                        </span>
                      </label>

                      <label
                        className={`flex items-start gap-2.5 p-3 rounded-xl border ${
                          isAdmin
                            ? 'bg-rose-500/5 border-rose-500/30 cursor-pointer'
                            : 'bg-slate-900/40 border-slate-800 opacity-50 cursor-not-allowed'
                        }`}
                      >
                        <input
                          type="radio"
                          name="manejoStock"
                          disabled={!isAdmin}
                          checked={manejoStock === 'ajuste_obsolescencia'}
                          onChange={() => setManejoStock('ajuste_obsolescencia')}
                          className="mt-0.5 accent-rose-500"
                        />
                        <div className="text-xs text-slate-200 flex-1">
                          <strong className="block text-rose-300">
                            2. Dar de baja física por obsolescencia / merma (Solo admin)
                          </strong>
                          <span className="text-[11px] text-slate-400 block">
                            Emite atómicamente <code>Ajuste (-)</code> por {stockActual} u. en Kardex con motivo <code>OBSOLESCENCIA</code>, deja stock en 0 y pasa directo a <code>ARCHIVADO</code>.
                          </span>
                          {manejoStock === 'ajuste_obsolescencia' && isAdmin && (
                            <div className="mt-2 p-2.5 rounded-lg bg-slate-950 border border-rose-500/30 text-[11px] font-mono text-slate-300">
                              <div className="text-rose-300 font-bold mb-1">
                                Reflejo Contable NIC 2 estimado (${valorObsolescencia.toFixed(2)}):
                              </div>
                              <div>• Debe: Pérdida por mermas / obsolescencia — ${valorObsolescencia.toFixed(2)}</div>
                              <div>• Haber: Inventarios – Insumos — ${valorObsolescencia.toFixed(2)}</div>
                            </div>
                          )}
                        </div>
                      </label>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'eliminar' && (
                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2 text-xs">
                  {puedeEliminar ? (
                    <div className="flex items-start gap-2.5 text-emerald-300">
                      <PackageX className="w-5 h-5 shrink-0 mt-0.5" />
                      <div>
                        <strong className="block">Eliminación segura habilitada (0 referencias y stock = 0)</strong>
                        <p className="text-slate-400 mt-1">
                          El sistema limpiará únicamente las columnas de captura de esta fila en{' '}
                          <code>Catalogo</code> (sin borrar la fila ni romper fórmulas) y guardará registro{' '}
                          <code>DELETE</code> en <code>_LOG</code>.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2.5 text-rose-300">
                      <Info className="w-5 h-5 shrink-0 mt-0.5" />
                      <div>
                        <strong className="block">No se puede eliminar físicamente este SKU</strong>
                        <p className="text-slate-300 mt-1">
                          Regla de control interno (SDD-015): un SKU con historial ({checkData?.total_refs || 0}{' '}
                          referencias) o stock ({stockActual}) nunca se elimina. Usa{' '}
                          <strong>Descontinuar con Sucesor</strong>, <strong>Inactivar</strong> o{' '}
                          <strong>Fusionar</strong> (si es duplicado).
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs text-rose-300">
                  {submitError}
                </div>
              )}

              {/* Footer */}
              <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className={`px-5 py-2 rounded-xl text-xs font-bold shadow-lg transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 ${
                    activeTab === 'eliminar'
                      ? 'bg-rose-500 hover:bg-rose-400 text-slate-950 shadow-rose-500/20'
                      : activeTab === 'descontinuar'
                      ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-sky-500/20'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/20'
                  }`}
                >
                  {isSubmitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  {activeTab === 'eliminar'
                    ? 'Eliminar Fila de Captura'
                    : activeTab === 'descontinuar'
                    ? 'Confirmar Sustitución y Descontinuar'
                    : 'Confirmar Inactivación'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </Modal>
  );
}
export default SkuBajaModal;
