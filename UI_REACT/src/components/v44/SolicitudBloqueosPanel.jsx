import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { aprendizajeApi } from '../../services/api';

export function SolicitudBloqueosPanel({ onNavigate, onRefreshDemand }) {
  const [data, setData] = useState({ bloqueos: [], advertencias: [], total: 0 });
  const [loading, setLoading] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  const fetchBloqueos = async () => {
    setLoading(true);
    try {
      const res = await aprendizajeApi.bloqueos();
      setData(res || { bloqueos: [], advertencias: [], total: 0 });
    } catch (err) {
      console.warn('Error cargando bloqueos de calidad:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBloqueos();
  }, []);

  const totalBloqueos = data.bloqueos?.length || 0;
  const totalAdvertencias = data.advertencias?.length || 0;

  // Nivel de confianza según SDD-014 §5
  let confianza = 'ALTA';
  let badgeColor = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
  if (totalBloqueos > 0) {
    confianza = 'BAJA';
    badgeColor = 'bg-rose-500/10 text-rose-400 border-rose-500/30';
  } else if (totalAdvertencias > 0) {
    confianza = 'MEDIA';
    badgeColor = 'bg-amber-500/10 text-amber-400 border-amber-500/30';
  }

  const handleResolveClick = (actionTab) => {
    if (onNavigate && actionTab) {
      onNavigate(actionTab);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm transition-all">
      {/* Banner Principal Colapsable */}
      <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3 bg-slate-900/80">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`p-2 rounded-xl shrink-0 ${totalBloqueos > 0 ? 'bg-rose-500/20 text-rose-400' : totalAdvertencias > 0 ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'}`}>
            {totalBloqueos > 0 ? <ShieldAlert className="w-5 h-5" /> : totalAdvertencias > 0 ? <AlertTriangle className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-100">
                Auditoría de Calidad y Bloqueos (G-01 a G-10)
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${badgeColor}`}>
                Confianza {confianza}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">
              {totalBloqueos === 0 && totalAdvertencias === 0
                ? 'Todos los datos de puertas, recetas y catálogo están sincronizados al 100%.'
                : `${totalBloqueos} bloqueos críticos · ${totalAdvertencias} advertencias detectadas antes de comprar.`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={fetchBloqueos}
            disabled={loading}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            title="Refrescar auditoría"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-500' : ''}`} />
          </button>
          {(totalBloqueos > 0 || totalAdvertencias > 0) && (
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition flex items-center gap-1"
            >
              <span>{isExpanded ? 'Ocultar' : 'Ver Detalles'}</span>
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Contenido Expandido */}
      {isExpanded && (totalBloqueos > 0 || totalAdvertencias > 0) && (
        <div className="p-4 border-t border-slate-800/80 bg-slate-950/50 space-y-2.5 text-xs">
          {/* Bloqueos Críticos */}
          {data.bloqueos?.map((b, idx) => (
            <div
              key={`b-${idx}`}
              className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                <div className="min-w-0">
                  <span className="font-bold text-rose-300 font-mono text-[11px] block">{b.codigo}: {b.titulo}</span>
                  <p className="text-slate-300 text-[11px] mt-0.5">{b.descripcion || b.detalle}</p>
                </div>
              </div>
              {b.accionTab && (
                <button
                  type="button"
                  onClick={() => handleResolveClick(b.accionTab)}
                  className="px-3 py-1 bg-rose-500 hover:bg-rose-400 text-slate-950 font-bold rounded-lg text-[11px] transition shrink-0 flex items-center gap-1"
                >
                  <span>Resolver</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}

          {/* Advertencias */}
          {data.advertencias?.map((a, idx) => (
            <div
              key={`a-${idx}`}
              className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <span className="font-bold text-amber-300 font-mono text-[11px] block">{a.codigo}: {a.titulo}</span>
                  <p className="text-slate-300 text-[11px] mt-0.5">{a.descripcion || a.detalle}</p>
                </div>
              </div>
              {a.accionTab && (
                <button
                  type="button"
                  onClick={() => handleResolveClick(a.accionTab)}
                  className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-[11px] transition shrink-0 flex items-center gap-1"
                >
                  <span>Revisar</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
