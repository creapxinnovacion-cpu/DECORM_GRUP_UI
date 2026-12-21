import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  FileText,
  Sliders,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSupervisorIA } from '../../hooks/useSupervisorIA';
import { supervisionApi } from '../../services/supervisionApi';
import { DificultadPuertasView } from './DificultadPuertasView';
import { ReadmeFabricacionView } from './ReadmeFabricacionView';
import { PropuestasParametrosView } from './PropuestasParametrosView';

export function SupervisorAgendaView() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const {
    agenda,
    paramData,
    readme,
    setReadme,
    loading,
    busy,
    loadAll,
    classifyDoor,
    fetchReadme,
    proposeParam,
    resolveParam,
  } = useSupervisorIA();

  const [tab, setTab] = useState('AGENDA'); // 'AGENDA' | 'README' | 'PARAMETROS'
  const [sortBy, setSortBy] = useState('entrega'); // 'entrega' | 'dificultad' | 'cliente'
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const sortedAgenda = useMemo(() => {
    const copy = [...agenda];
    if (sortBy === 'dificultad') {
      copy.sort((a, b) => Number(b.clasificacion?.nivel || 0) - Number(a.clasificacion?.nivel || 0));
    } else if (sortBy === 'cliente') {
      copy.sort((a, b) => String(a.cliente || '').localeCompare(String(b.cliente || ''), 'es'));
    } else {
      copy.sort((a, b) => String(a.fecha_entrega || '9999').localeCompare(String(b.fecha_entrega || '9999')));
    }
    return copy;
  }, [agenda, sortBy]);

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
              <span className="p-2 rounded-xl bg-sky-500/15 text-sky-400 border border-sky-500/30">
                <Sparkles className="w-5 h-5" />
              </span>
              <span>Supervisión IA · Agenda, Dificultad y README</span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                <span>Solo lectura técnica · Sin precios</span>
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Consulta puertas validadas, clasifica dificultad (Nivel 1/2/3), genera fichas README con reglas dimensionales y propone ajustes de parámetros IA.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await supervisionApi.exportSupervisorPdf();
                  showToast(`✔ Exportación técnica lista (${res?.items?.length || 0} puertas, incluye_precios: false).`);
                } catch (err) {
                  showToast(err?.message || 'Error al exportar agenda técnica.', 'error');
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Exportar Agenda (Sin precios)</span>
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
          <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl p-1">
            {[
              { id: 'AGENDA', label: `Agenda y Dificultad (${agenda.length})` },
              { id: 'README', label: 'README Técnico' },
              { id: 'PARAMETROS', label: `Parámetros IA (${paramData.propuestas.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer ${
                  tab === t.id ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'AGENDA' && (
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-200"
            >
              <option value="entrega">Ordenar: Fecha entrega</option>
              <option value="dificultad">Ordenar: Dificultad (3→1)</option>
              <option value="cliente">Ordenar: Cliente (A→Z)</option>
            </select>
          )}
        </div>
      </div>

      {tab === 'AGENDA' && (
        <DificultadPuertasView
          items={sortedAgenda}
          busy={busy}
          onClassify={async (doorId) => {
            try {
              const res = await classifyDoor(doorId);
              showToast(`✔ ${doorId} clasificada: Nivel ${res.nivel} (${res.etiqueta}, ${res.puntuacion} pts).`);
            } catch (err) {
              showToast(err?.message || 'Error al clasificar puerta.', 'error');
            }
          }}
          onOpenReadme={async (doorId) => {
            try {
              await fetchReadme(doorId);
              setTab('README');
            } catch (err) {
              showToast(err?.message || 'Error al generar README.', 'error');
            }
          }}
        />
      )}

      {tab === 'README' && (
        <ReadmeFabricacionView readme={readme} onClose={() => setReadme(null)} />
      )}

      {tab === 'PARAMETROS' && (
        <PropuestasParametrosView
          propuestas={paramData.propuestas}
          parametros={paramData.parametros}
          isAdmin={isAdmin}
          busy={busy}
          onPropose={async (payload) => {
            try {
              const res = await proposeParam(payload);
              showToast(`✔ Propuesta IA ${res.propuesta_ia_id} enviada para revisión de admin.`);
            } catch (err) {
              showToast(err?.message || 'Error al enviar propuesta.', 'error');
            }
          }}
          onResolve={async (payload) => {
            try {
              await resolveParam(payload);
              showToast(`✔ Propuesta ${payload.propuesta_ia_id} marcada como ${payload.decision}.`);
            } catch (err) {
              showToast(err?.message || 'Error al resolver propuesta.', 'error');
            }
          }}
        />
      )}
    </div>
  );
}
