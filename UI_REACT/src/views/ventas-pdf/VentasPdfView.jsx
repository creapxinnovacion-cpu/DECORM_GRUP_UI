import React, { useState, useEffect, useRef } from 'react';
import {
  FileUp,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Sparkles,
  ShieldCheck,
  FileText,
  Trash2,
} from 'lucide-react';
import { useInterpretadorPDF } from '../../hooks/useInterpretadorPDF';
import { ventasPdfApi } from '../../services/ventasPdfApi';
import { extractPdfTextFromFile } from '../../utils/pdfTextExtractor';
import { InterpretarOrdenView } from './InterpretarOrdenView';
import { ValidarPedidoView } from './ValidarPedidoView';

export function VentasPdfView() {
  const {
    orders,
    extraction,
    prices,
    loading,
    busy,
    loadOrders,
    loadOrderDetail,
    uploadPdf,
    interpretPdf,
    correctField,
    savePrice,
    validateOrder,
    deleteOrder,
  } = useInterpretadorPDF();

  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [subTab, setSubTab] = useState('INTERPRETAR'); // 'INTERPRETAR' | 'VALIDAR'
  const [clienteInput, setClienteInput] = useState('');
  const [ubicacionInput, setUbicacionInput] = useState('');
  const [entregaInput, setEntregaInput] = useState('');
  const [processStage, setProcessStage] = useState(''); // 'Leyendo PDF…' | 'Subiendo orden…' | 'Interpretando puertas con IA…'
  const [openManualOcr, setOpenManualOcr] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 5000);
  };

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    if (selectedOrderId) loadOrderDetail(selectedOrderId);
  }, [selectedOrderId, loadOrderDetail]);

  const selectedOrder = orders.find((o) => o.order_id === selectedOrderId) || orders[0] || null;

  // Flujo automático 1-clic: extraer texto con pdfjs-dist -> sales.uploadPdf -> sales.interpretPdf
  const handleProcesarPdf = async (fileToProcess) => {
    const file = fileToProcess || selectedFile;
    if (!file) {
      if (fileInputRef.current) fileInputRef.current.click();
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showToast('Solo se admiten archivos .pdf.', 'error');
      return;
    }

    setOpenManualOcr(false);
    try {
      // Paso 1: Extraer texto de todas las páginas en el navegador con pdfjs-dist
      setProcessStage('Leyendo PDF…');
      const { text: textoPdf, numPages, hasText } = await extractPdfTextFromFile(file);

      // Paso 2: Registrar orden en Sheets (sin requerir Drive)
      setProcessStage(`Guardando orden (${numPages} pág.)…`);
      const uploadRes = await uploadPdf({
        fileName: file.name,
        texto_pdf: hasText ? textoPdf : `[PDF SIN TEXTO SELECCIONABLE: ${file.name}]`,
        cliente: clienteInput || 'PENDIENTE DE CONFIRMACIÓN',
        ubicacion: ubicacionInput,
        fecha_entrega: entregaInput,
      });

      const orderId = uploadRes?.order_id;
      if (orderId) {
        setSelectedOrderId(orderId);
        setSubTab('INTERPRETAR');
      }

      if (!hasText) {
        setOpenManualOcr(true);
        showToast(
          `⚠ Orden ${orderId} creada, pero el PDF parece escaneado (sin texto). Usa "Pegar texto manual / OCR".`,
          'info'
        );
        return;
      }

      // Paso 3: Interpretar puertas automáticamente con Groq
      setProcessStage('Interpretando puertas con IA…');
      const interpRes = await interpretPdf(orderId, textoPdf);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      const dupMsg = uploadRes?.duplicado_detectado
        ? ` (⚠ PDF similar a ${uploadRes.duplicado_de_order_id})`
        : '';
      showToast(
        `✔ ${orderId} procesada (${numPages} pág.): ${interpRes?.puertas_detectadas || 0} puerta(s) interpretadas con IA.${dupMsg}`,
        uploadRes?.duplicado_detectado ? 'info' : 'success'
      );
    } catch (err) {
      showToast(err?.message || 'Error al leer o interpretar el PDF.', 'error');
    } finally {
      setProcessStage('');
    }
  };

  const handleExportCommercial = async () => {
    try {
      const res = await ventasPdfApi.exportSalesPdf(
        selectedOrder ? { order_id: selectedOrder.order_id } : {}
      );
      showToast(
        `✔ Resumen comercial generado (${res?.ordenes?.length || 0} órdenes, ${res?.precios?.length || 0} precios privados).`
      );
    } catch (err) {
      showToast(err?.message || 'Error al exportar resumen comercial.', 'error');
    }
  };

  const handleDeleteOrder = async (e, orderId) => {
    e.stopPropagation();
    if (!orderId || isWorking) return;
    if (!window.confirm(`¿Quitar la orden ${orderId} de la lista? (Se marcará como ANULADA con trazabilidad).`)) {
      return;
    }
    try {
      await deleteOrder(orderId);
      if (selectedOrderId === orderId) {
        setSelectedOrderId('');
      }
      showToast(`✔ Orden ${orderId} quitada de la lista.`);
    } catch (err) {
      showToast(err?.message || `Error al quitar la orden ${orderId}.`, 'error');
    }
  };

  const isWorking = busy || Boolean(processStage);

  return (
    <div className="space-y-5">
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl font-bold text-xs flex items-start gap-2 border max-w-md max-h-48 overflow-y-auto ${
            toast.type === 'error'
              ? 'bg-rose-500 text-slate-950 border-rose-400'
              : toast.type === 'info'
              ? 'bg-amber-400 text-slate-950 border-amber-300'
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

      {/* Cabecera + Carga Automática de PDF */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-slate-100 flex items-center gap-2 flex-wrap">
              <span className="p-2 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
                <FileUp className="w-5 h-5" />
              </span>
              <span>Ventas PDF · Lectura Automática e Interpretación IA</span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                <Lock className="w-3 h-3" />
                <span>Precios aislados · v5.0</span>
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Selecciona tu PDF y pulsa <strong className="text-amber-300">Subir Orden PDF</strong>: lee todas las páginas automáticamente en el navegador y extrae cada puerta con Groq sin copiar ni pegar.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadOrders()}
            disabled={loading || isWorking}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-400' : ''}`} />
            <span>Sincronizar</span>
          </button>
        </div>

        {/* Barra de carga PDF */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-slate-800">
          <input
            type="text"
            value={clienteInput}
            onChange={(e) => setClienteInput(e.target.value)}
            placeholder="Cliente (opcional, la IA lo detecta)"
            className="md:col-span-3 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          />
          <input
            type="text"
            value={ubicacionInput}
            onChange={(e) => setUbicacionInput(e.target.value)}
            placeholder="Taller / Ubicación (ej. Santa Ana)"
            className="md:col-span-2 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          />
          <input
            type="date"
            value={entregaInput}
            onChange={(e) => setEntregaInput(e.target.value)}
            className="md:col-span-2 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          />

          <label className="md:col-span-2 min-h-[40px] px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 font-semibold flex items-center gap-1.5 cursor-pointer truncate">
            <FileText className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate">
              {selectedFile ? selectedFile.name : 'Elegir .pdf…'}
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              disabled={isWorking}
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setSelectedFile(f);
              }}
              className="hidden"
            />
          </label>

          <button
            type="button"
            disabled={isWorking}
            onClick={() => handleProcesarPdf(selectedFile)}
            className="md:col-span-3 min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-amber-500/20 disabled:opacity-50"
          >
            {isWorking ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <FileUp className="w-4 h-4" />
            )}
            <span>{processStage || 'Subir Orden PDF'}</span>
          </button>
        </div>

        {/* Indicador de progreso claro */}
        {processStage && (
          <div className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs font-bold text-amber-300 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
            <span>{processStage}</span>
          </div>
        )}
      </div>

      {/* Selector horizontal compacto de órdenes PDF + Switch Puertas / Validar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {orders.length === 0 ? (
            <span className="text-xs text-slate-500">Sin órdenes PDF registradas aún.</span>
          ) : (
            orders.map((o) => {
              const active = selectedOrder?.order_id === o.order_id;
              return (
                <div
                  key={o.order_id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedOrderId(o.order_id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedOrderId(o.order_id);
                    }
                  }}
                  className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer shrink-0 flex items-start gap-2 ${
                    active
                      ? 'border-amber-500 bg-amber-500/15 text-slate-100'
                      : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-xs text-amber-400">
                        {o.order_id}
                      </span>
                      <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-950 text-slate-300">
                        {o.num_puertas || 0} pta.
                      </span>
                    </div>
                    <div className="text-[11px] font-semibold truncate max-w-[160px] mt-0.5">
                      {o.cliente || o.pdf_nombre || 'Orden PDF'}
                    </div>
                  </div>
                  <button
                    type="button"
                    title={`Quitar orden ${o.order_id}`}
                    disabled={isWorking}
                    onClick={(e) => handleDeleteOrder(e, o.order_id)}
                    className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/15 transition cursor-pointer shrink-0 disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-xl p-1 shrink-0 w-fit">
          <button
            type="button"
            onClick={() => setSubTab('INTERPRETAR')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer ${
              subTab === 'INTERPRETAR'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Puertas Extraídas</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('VALIDAR')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer ${
              subTab === 'VALIDAR'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Resumen y Validación</span>
          </button>
        </div>
      </div>

      {subTab === 'INTERPRETAR' ? (
        <InterpretarOrdenView
          order={selectedOrder}
          extraction={extraction}
          prices={prices}
          busy={isWorking}
          openManualOcr={openManualOcr}
          onInterpret={async (oid, txt) => {
            try {
              setProcessStage('Interpretando puertas con IA…');
              const res = await interpretPdf(oid, txt);
              showToast(`✔ Interpretadas ${res?.puertas_detectadas || 0} puerta(s) para ${oid}.`);
            } catch (err) {
              showToast(err?.message || 'Error al interpretar PDF.', 'error');
            } finally {
              setProcessStage('');
            }
          }}
          onCorrect={async (payload, oid) => {
            try {
              await correctField(payload, oid);
              showToast(`✔ Corrección registrada en Ventas_Correcciones (${payload.campo}).`);
            } catch (err) {
              showToast(err?.message || 'Error al corregir campo.', 'error');
            }
          }}
          onSavePrice={async (payload) => {
            try {
              await savePrice(payload);
              showToast(`✔ Precio privado guardado para ${payload.door_id}.`);
            } catch (err) {
              showToast(err?.message || 'Error al guardar precio.', 'error');
            }
          }}
          onValidate={async (oid) => {
            try {
              await validateOrder(oid);
              showToast(`✔ Pedido ${oid} validado y liberado a Supervisión y Bodega.`);
            } catch (err) {
              showToast(err?.message || 'Error al validar pedido.', 'error');
            }
          }}
        />
      ) : (
        <ValidarPedidoView
          order={selectedOrder}
          extraction={extraction}
          busy={isWorking}
          onValidate={async (oid) => {
            try {
              await validateOrder(oid);
              showToast(`✔ Orden ${oid} validada y liberada a Supervisión y Bodega.`);
            } catch (err) {
              showToast(err?.message || 'Error al validar orden.', 'error');
            }
          }}
          onExportCommercial={handleExportCommercial}
        />
      )}
    </div>
  );
}
