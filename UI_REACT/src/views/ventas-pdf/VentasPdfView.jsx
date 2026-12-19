import React, { useState, useEffect } from 'react';
import {
  FileUp,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import { useInterpretadorPDF } from '../../hooks/useInterpretadorPDF';
import { ventasPdfApi } from '../../services/ventasPdfApi';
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
  } = useInterpretadorPDF();

  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [subTab, setSubTab] = useState('INTERPRETAR'); // 'INTERPRETAR' | 'VALIDAR'
  const [clienteInput, setClienteInput] = useState('');
  const [ubicacionInput, setUbicacionInput] = useState('');
  const [entregaInput, setEntregaInput] = useState('');
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4500);
  };

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    if (selectedOrderId) loadOrderDetail(selectedOrderId);
  }, [selectedOrderId, loadOrderDetail]);

  const selectedOrder = orders.find((o) => o.order_id === selectedOrderId) || orders[0] || null;

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showToast('Solo se admiten archivos PDF.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const resultStr = String(reader.result || '');
        const base64 = resultStr.includes(',') ? resultStr.split(',')[1] : resultStr;
        const res = await uploadPdf({
          fileName: file.name,
          base64,
          cliente: clienteInput || 'PENDIENTE DE CONFIRMACIÓN',
          ubicacion: ubicacionInput,
          fecha_entrega: entregaInput,
        });
        if (res?.order_id) {
          setSelectedOrderId(res.order_id);
        }
        showToast(
          res?.duplicado_detectado
            ? `⚠ PDF cargado como ${res.order_id} (ADVERTENCIA: coincide por SHA-256 con ${res.duplicado_de_order_id}).`
            : `✔ PDF guardado en Drive privado (${res.order_id}).`,
          res?.duplicado_detectado ? 'info' : 'success'
        );
      } catch (err) {
        showToast(err?.message || 'Error al subir PDF.', 'error');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExportCommercial = async () => {
    try {
      const res = await ventasPdfApi.exportSalesPdf(selectedOrder ? { order_id: selectedOrder.order_id } : {});
      showToast(`✔ Resumen comercial generado (${res?.ordenes?.length || 0} órdenes, ${res?.precios?.length || 0} precios privados).`);
    } catch (err) {
      showToast(err?.message || 'Error al exportar resumen comercial.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl font-bold text-xs flex items-center gap-2 border max-w-md ${
            toast.type === 'error'
              ? 'bg-rose-500 text-slate-950 border-rose-400'
              : toast.type === 'info'
              ? 'bg-amber-400 text-slate-950 border-amber-300'
              : 'bg-emerald-500 text-slate-950 border-emerald-400'
          }`}
        >
          {toast.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Cabecera */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-slate-100 flex items-center gap-2 flex-wrap">
              <span className="p-2 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
                <FileUp className="w-5 h-5" />
              </span>
              <span>Ventas PDF · Interpretación y Precios Privados</span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                <Lock className="w-3 h-3" />
                <span>Precios aislados · SDD-019 v5.0</span>
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Sube órdenes PDF a Drive privado, interpreta con Groq sin alucinaciones, corrige campos y gestiona precios en el libro restringido <code className="text-emerald-300">Ventas_Precios</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadOrders()}
            disabled={loading}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-400' : ''}`} />
            <span>Sincronizar</span>
          </button>
        </div>

        {/* Carga rápida de PDF */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-slate-800">
          <input
            type="text"
            value={clienteInput}
            onChange={(e) => setClienteInput(e.target.value)}
            placeholder="Cliente (opcional antes de IA)"
            className="md:col-span-3 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          />
          <input
            type="text"
            value={ubicacionInput}
            onChange={(e) => setUbicacionInput(e.target.value)}
            placeholder="Ubicación / Zona (ej. San Diego)"
            className="md:col-span-3 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          />
          <input
            type="date"
            value={entregaInput}
            onChange={(e) => setEntregaInput(e.target.value)}
            className="md:col-span-3 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
          />
          <label className="md:col-span-3 min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-amber-500/20">
            <FileUp className="w-4 h-4" />
            <span>{busy ? 'Subiendo...' : 'Subir Orden PDF'}</span>
            <input type="file" accept="application/pdf,.pdf" onChange={handleFileChange} className="hidden" disabled={busy} />
          </label>
        </div>
      </div>

      {/* Layout Bandeja + Detalle */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-400">
            Órdenes PDF ({orders.length})
          </h2>
          <div className="space-y-2 max-h-[60vh] overflow-y-auto">
            {orders.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Sin órdenes PDF registradas aún.
              </div>
            ) : (
              orders.map((o) => {
                const active = selectedOrder?.order_id === o.order_id;
                return (
                  <button
                    key={o.order_id}
                    type="button"
                    onClick={() => setSelectedOrderId(o.order_id)}
                    className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                      active
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-black text-xs text-amber-400">{o.order_id}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-200">
                        {o.estado}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-100 truncate mt-1">{o.cliente}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {o.num_puertas || 0} puerta(s) · {o.pdf_nombre || 'PDF'}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className="lg:col-span-8 space-y-4">
          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-xl p-1 w-fit">
            <button
              type="button"
              onClick={() => setSubTab('INTERPRETAR')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                subTab === 'INTERPRETAR' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Interpretar y Corregir</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('VALIDAR')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                subTab === 'VALIDAR' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Validar Pedido</span>
            </button>
          </div>

          {subTab === 'INTERPRETAR' ? (
            <InterpretarOrdenView
              order={selectedOrder}
              extraction={extraction}
              prices={prices}
              busy={busy}
              onInterpret={async (oid, txt) => {
                try {
                  const res = await interpretPdf(oid, txt);
                  showToast(`✔ Interpretadas ${res?.puertas_detectadas || 0} puerta(s) para ${oid}.`);
                } catch (err) {
                  showToast(err?.message || 'Error al interpretar PDF.', 'error');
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
            />
          ) : (
            <ValidarPedidoView
              order={selectedOrder}
              extraction={extraction}
              busy={busy}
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
        </section>
      </div>
    </div>
  );
}
