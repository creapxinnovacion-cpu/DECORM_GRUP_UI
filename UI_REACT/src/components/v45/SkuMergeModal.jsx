import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  GitMerge,
  ArrowRight,
  AlertTriangle,
  ShieldAlert,
  RefreshCw,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { Modal } from '../Modal';
import { DataGrid } from '../DataGrid';
import SearchableSkuSelect from '../SearchableSkuSelect';
import { catalogoLifecycleApi, isSkuActivo } from '../../services/api';
import { useIdempotentSubmit } from '../../hooks/useIdempotentSubmit';
import { invalidateCatalogoCache } from '../../hooks/useCatalogo';

/**
 * SDD-015 §7.2 — SkuMergeModal (Exclusivo rol admin)
 * Fusión atómica de SKUs duplicados en 2 pasos:
 *  Paso 1: Seleccionar destino y revisar impacto en 14+ hojas + PMP + B-06 (mergePreview)
 *  Paso 2: Confirmar escribiendo el SKU destino + LockService/_TXN/_LOG (catalogo.merge)
 */
export function SkuMergeModal({
  isOpen,
  onClose,
  origenItem,
  catalogoItems = [],
  onMerged,
}) {
  const [destinoSku, setDestinoSku] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState(null);

  const [step, setStep] = useState(1); // 1 = Selección & Preview, 2 = Confirmación escrita
  const [confirmText, setConfirmText] = useState('');
  const [motivo, setMotivo] = useState('DUPLICADO_FUSION');
  const [nuevoConteo, setNuevoConteo] = useState('');
  const [ackWarnings, setAckWarnings] = useState(false);

  const destinoCandidates = useMemo(() => {
    if (!origenItem) return [];
    const selfSku = String(origenItem.sku || '').toUpperCase();
    return catalogoItems.filter((c) => {
      const s = String(c.sku || '').toUpperCase();
      if (!s || s === selfSku || /^GEN-/i.test(s)) return false;
      return isSkuActivo(c);
    });
  }, [catalogoItems, origenItem]);

  useEffect(() => {
    if (isOpen) {
      setDestinoSku('');
      setPreview(null);
      setPreviewError(null);
      setStep(1);
      setConfirmText('');
      setMotivo('DUPLICADO_FUSION');
      setNuevoConteo('');
      setAckWarnings(false);
    }
  }, [isOpen, origenItem]);

  const loadPreview = useCallback(async (orig, dest) => {
    if (!orig || !dest) return;
    setLoadingPreview(true);
    setPreviewError(null);
    setPreview(null);
    setAckWarnings(false);
    try {
      const res = await catalogoLifecycleApi.mergePreview(orig, dest);
      setPreview(res);
    } catch (err) {
      setPreviewError(err?.message || 'Error al calcular vista previa de fusión.');
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  const handleSelectDestino = (sku) => {
    setDestinoSku(sku);
    setStep(1);
    setConfirmText('');
    if (sku && origenItem?.sku) {
      loadPreview(origenItem.sku, sku);
    } else {
      setPreview(null);
      setPreviewError(null);
    }
  };

  const submitMerge = useCallback(
    async (payload, requestId) => catalogoLifecycleApi.merge(payload, requestId),
    []
  );

  const { execute, isSubmitting, error: mergeError, reset: resetSubmit } = useIdempotentSubmit(
    submitMerge,
    {
      onSuccess: (res) => {
        invalidateCatalogoCache();
        if (onMerged) onMerged(res);
        onClose();
      },
    }
  );

  if (!isOpen || !origenItem) return null;

  const bloqueos = preview?.bloqueos || [];
  const advertencias = preview?.advertencias || [];
  const hasWarnings = advertencias.length > 0;
  const canProceedToStep2 =
    Boolean(preview?.puede_fusionar) &&
    !loadingPreview &&
    (!hasWarnings || ackWarnings);

  const isConfirmMatch =
    confirmText.trim().toUpperCase() === String(destinoSku || '').trim().toUpperCase();

  const handleExecuteMerge = async (e) => {
    e.preventDefault();
    if (!isConfirmMatch) return;
    resetSubmit();

    await execute({
      origen: origenItem.sku,
      destino: destinoSku,
      motivo,
      nuevo_conteo_confirmado: nuevoConteo !== '' ? Number(nuevoConteo) : null,
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Fusión Atómica de SKU Duplicado — ${origenItem.sku} (Solo Admin)`}
      maxWidth="max-w-5xl"
    >
      <div className="space-y-5">
        {/* Indicador de pasos */}
        <div className="flex items-center gap-3 text-xs">
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border font-bold ${
              step === 1
                ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            }`}
          >
            <span>1. Selección y Simulación de Impacto</span>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-600" />
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border font-bold ${
              step === 2
                ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                : 'bg-slate-900 border-slate-800 text-slate-500'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>2. Confirmación Atómica (_TXN + _LOG)</span>
          </div>
        </div>

        {/* Origen -> Destino */}
        <div className="grid grid-cols-1 md:grid-cols-11 gap-3 items-center p-4 rounded-xl bg-slate-950/80 border border-slate-800">
          <div className="md:col-span-5 p-3 rounded-xl bg-rose-500/5 border border-rose-500/25">
            <span className="text-[10px] uppercase font-bold tracking-wider text-rose-400 block">
              SKU Origen (Se archivará)
            </span>
            <div className="flex items-center gap-2 mt-1">
              <span className="font-mono font-black text-sm text-rose-300">{origenItem.sku}</span>
              <span className="text-[11px] font-mono text-slate-400">
                Stock: {origenItem.stock_actual ?? 0} {origenItem.unidad || ''}
              </span>
            </div>
            <p className="text-xs text-slate-200 mt-1 line-clamp-2">{origenItem.descripcion}</p>
          </div>

          <div className="md:col-span-1 flex justify-center">
            <div className="p-2 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <GitMerge className="w-5 h-5" />
            </div>
          </div>

          <div className="md:col-span-5 space-y-1.5">
            <label className="text-[10px] uppercase font-bold tracking-wider text-emerald-400 block">
              SKU Destino (Conservará todo el historial) *
            </label>
            <SearchableSkuSelect
              items={destinoCandidates}
              value={destinoSku}
              disabled={step === 2}
              onChange={handleSelectDestino}
              placeholder="Elegir SKU destino en DataGrid..."
              title="Seleccionar SKU Destino para Fusión (DataGrid)"
            />
          </div>
        </div>

        {/* Loading / Error */}
        {loadingPreview && (
          <div className="py-10 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
            <RefreshCw className="w-6 h-6 animate-spin text-amber-400" />
            <span>Simulando impacto en 14+ hojas y estimando PMP consolidado...</span>
          </div>
        )}

        {previewError && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs text-rose-300">
            {previewError}
          </div>
        )}

        {/* Resultados de Preview */}
        {preview && !loadingPreview && (
          <div className="space-y-4">
            {/* KPIs de Impacto */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  Filas a Reasignar
                </span>
                <span className="text-xl font-black font-mono text-sky-400">
                  {preview.total_filas_reasignar}
                </span>
                <span className="text-[11px] text-slate-500 block">
                  En {preview.por_hoja?.length || 0} hoja(s) dependiente(s)
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  Stock Combinado Estimado
                </span>
                <span className="text-xl font-black font-mono text-emerald-400">
                  {preview.stock_combinado} {preview.destino?.unidad || ''}
                </span>
                <span className="text-[11px] text-slate-500 block font-mono">
                  {preview.origen?.stock_actual} + {preview.destino?.stock_actual}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  Impacto en PMP (NIC 2)
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="text-sm font-mono text-slate-400">
                    ${Number(preview.pmp_destino_actual || 0).toFixed(2)}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-xl font-black font-mono text-amber-400">
                    ${Number(preview.pmp_estimado_post_fusion || 0).toFixed(2)}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 block">
                  Recalculado con compras consolidadas
                </span>
              </div>
            </div>

            {/* Bloqueos Duros */}
            {bloqueos.map((b) => (
              <div
                key={b.codigo}
                className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5"
              >
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-mono font-black mr-1.5">[{b.codigo}]</span>
                  <span>{b.mensaje}</span>
                </div>
              </div>
            ))}

            {/* Advertencias B-06 */}
            {advertencias.length > 0 && (
              <div className="space-y-2 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/40">
                {advertencias.map((w, idx) => (
                  <div key={idx} className="text-xs text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-mono font-black mr-1.5">[{w.codigo}]</span>
                      <span>{w.mensaje}</span>
                    </div>
                  </div>
                ))}

                {preview.conflicto_conteo && (
                  <div className="pt-2 border-t border-amber-500/20">
                    <label className="block text-xs font-bold text-amber-300 mb-1">
                      Nuevo conteo físico único confirmado (opcional — dejar vacío para exigir reconteo):
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={nuevoConteo}
                      onChange={(e) => setNuevoConteo(e.target.value)}
                      placeholder="Ej: 14 (o vacío para limpiar último conteo)"
                      className="w-full sm:w-64 bg-slate-950 border border-amber-500/40 rounded-lg px-3 py-1.5 text-xs text-slate-100 font-mono focus:outline-none"
                    />
                  </div>
                )}

                <label className="flex items-center gap-2 pt-2 text-xs text-amber-200 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ackWarnings}
                    onChange={(e) => setAckWarnings(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span>Confirmo haber revisado las advertencias B-06 y autorizo continuar.</span>
                </label>
              </div>
            )}

            {/* DataGrid de Hojas Afectadas */}
            {preview.por_hoja?.length > 0 ? (
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Detalle de Reasignación por Hoja (DataGrid)
                </p>
                <DataGrid
                  compact
                  maxHeight="max-h-48"
                  rows={preview.por_hoja}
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
                      label: 'Hoja Dependiente',
                      sortable: true,
                      render: (r) => (
                        <span className="font-mono font-bold text-slate-100">{r.hoja}</span>
                      ),
                    },
                    {
                      key: 'registros',
                      label: 'Filas a Migrar',
                      sortable: true,
                      align: 'right',
                      render: (r) => (
                        <span className="font-mono font-bold text-sky-400">{r.registros}</span>
                      ),
                    },
                  ]}
                />
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-400 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>El SKU origen no tiene filas históricas; solo se consolidará el alias y stock inicial.</span>
              </div>
            )}

            {/* Paso 2: Confirmación Escrita */}
            {step === 2 && (
              <form
                onSubmit={handleExecuteMerge}
                className="p-4 rounded-xl bg-rose-500/5 border border-rose-500/30 space-y-3"
              >
                <p className="text-xs text-rose-200 font-semibold">
                  Esta operación es irreversible: reasignará el historial de{' '}
                  <strong className="font-mono text-rose-300">{origenItem.sku}</strong> hacia{' '}
                  <strong className="font-mono text-emerald-300">{destinoSku}</strong>, agregará{' '}
                  <code className="text-amber-300">{origenItem.sku}</code> como alias en{' '}
                  <code>sku_anterior</code>, archivará el origen y registrará snapshot completo en{' '}
                  <code>_LOG</code>.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-200 mb-1">
                      Escribe el SKU destino (<span className="font-mono text-emerald-400">{destinoSku}</span>) para confirmar *
                    </label>
                    <input
                      type="text"
                      autoFocus
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      placeholder={destinoSku}
                      className="w-full bg-slate-950 border border-rose-500/40 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono uppercase focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Motivo de Auditoría
                    </label>
                    <input
                      type="text"
                      value={motivo}
                      onChange={(e) => setMotivo(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none"
                    />
                  </div>
                </div>

                {mergeError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
                    {mergeError}
                  </div>
                )}

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    disabled={isSubmitting}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Volver al Paso 1
                  </button>
                  <button
                    type="submit"
                    disabled={!isConfirmMatch || isSubmitting}
                    className="px-5 py-2 bg-rose-500 hover:bg-rose-400 text-slate-950 font-black text-xs rounded-xl shadow-lg shadow-rose-500/20 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" /> Ejecutando Fusión Atómica...
                      </>
                    ) : (
                      <>
                        <GitMerge className="w-4 h-4" /> Ejecutar Fusión Atómica
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* Footer Paso 1 */}
            {step === 1 && (
              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!canProceedToStep2}
                  onClick={() => setStep(2)}
                  className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1.5"
                >
                  Continuar a Confirmación <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

export default SkuMergeModal;
