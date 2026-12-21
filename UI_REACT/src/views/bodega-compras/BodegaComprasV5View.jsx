import React, { useState, useEffect } from 'react';
import {
  Briefcase,
  RefreshCw,
  ShieldCheck,
  FileText,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAbastecimientoPedidos } from '../../hooks/useAbastecimientoPedidos';
import { abastecimientoPedidosApi } from '../../services/abastecimientoPedidosApi';
import { supervisionApi } from '../../services/supervisionApi';
import { BandejaPedidosNuevosView } from './BandejaPedidosNuevosView';
import { MaterialesConsolidadosView } from './MaterialesConsolidadosView';
import { PropuestasCompraView } from './PropuestasCompraView';
import { ReadmeFabricacionView } from '../supervision/ReadmeFabricacionView';

export function BodegaComprasV5View() {
  const { user } = useAuth();
  const canResolve = ['admin', 'compras', 'bodega'].includes(user?.role || '');
  const {
    orders,
    consolidated,
    proposals,
    loading,
    busy,
    loadAll,
    prepareProposal,
    resolveProposal,
  } = useAbastecimientoPedidos();

  const [tab, setTab] = useState('PROPUESTAS'); // 'BANDEJA' | 'CONSOLIDADO' | 'PROPUESTAS'
  const [readme, setReadme] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  return (
    <div className="space-y-5">
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl font-bold text-xs flex items-center gap-2 border max-w-md ${
            toast.type === 'error'
              ? 'bg-rose-500 text-slate-950 border-rose-400'
              : 'bg-emerald-500 text-slate-950 border-emerald-400'
          }`}
        >
          {toast.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{toast.msg}</span>
        </div>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-slate-100 flex items-center gap-2 flex-wrap">
              <span className="p-2 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
                <Briefcase className="w-5 h-5" />
              </span>
              <span>Bodega y Propuestas de Gasto (v5.0)</span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                <span>Sonsonate · Santa Ana · Sin precios comerciales</span>
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Consulta órdenes validadas por Ventas, materiales consolidados vs. stock y resuelve propuestas individuales de compra/gasto con auditoría.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await abastecimientoPedidosApi.exportSupplyPdf();
                  showToast(`✔ Informe técnico listo (${res?.items?.length || 0} SKUs, incluye_precios: false).`);
                } catch (err) {
                  showToast(err?.message || 'Error al exportar informe técnico.', 'error');
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Exportar Técnico (Sin precios)</span>
            </button>
            <button
              type="button"
              onClick={loadAll}
              disabled={loading}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-400' : ''}`} />
              <span>Sincronizar</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1 w-fit">
          {[
            { id: 'PROPUESTAS', label: `Propuestas de Gasto (${proposals.length})` },
            { id: 'BANDEJA', label: `Pedidos Validados (${orders.length})` },
            { id: 'CONSOLIDADO', label: `Consolidado vs Stock (${consolidated.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer ${
                tab === t.id ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {readme && <ReadmeFabricacionView readme={readme} onClose={() => setReadme(null)} />}

      {tab === 'BANDEJA' && (
        <BandejaPedidosNuevosView
          orders={orders}
          onOpenReadme={async (doorId) => {
            try {
              const res = await supervisionApi.getReadme(doorId);
              setReadme(res);
            } catch (err) {
              showToast(err?.message || 'Error al cargar README.', 'error');
            }
          }}
        />
      )}

      {tab === 'CONSOLIDADO' && <MaterialesConsolidadosView items={consolidated} />}

      {tab === 'PROPUESTAS' && (
        <PropuestasCompraView
          proposals={proposals}
          canResolve={canResolve}
          busy={busy}
          onPrepare={async (payload) => {
            try {
              const res = await prepareProposal(payload);
              showToast(`✔ Propuesta ${res.proposal_id} guardada (${res.estado}).`);
            } catch (err) {
              showToast(err?.message || 'Error al guardar propuesta.', 'error');
            }
          }}
          onResolve={async (payload) => {
            try {
              const res = await resolveProposal(payload);
              showToast(`✔ Propuesta ${payload.proposal_id} resuelta: ${res.resolucion} (${res.approval_id}).`);
            } catch (err) {
              showToast(err?.message || 'Error al resolver propuesta.', 'error');
            }
          }}
        />
      )}
    </div>
  );
}
