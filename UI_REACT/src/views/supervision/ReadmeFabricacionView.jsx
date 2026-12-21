import React from 'react';
import { FileText, AlertTriangle, X } from 'lucide-react';

export function ReadmeFabricacionView({ readme, onClose }) {
  if (!readme) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500">
        Selecciona una puerta y pulsa <strong>README</strong> para generar su ficha técnica (sin precios).
      </div>
    );
  }

  return (
    <div className="bg-slate-900 border border-sky-500/35 rounded-2xl p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-black text-slate-100 flex items-center gap-2">
          <FileText className="w-4 h-4 text-sky-400" />
          <span>README Técnico — {readme.door_id} ({readme.readme_id})</span>
        </h3>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {readme.advertencias?.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 space-y-1 text-xs text-amber-200">
          {readme.advertencias.map((adv, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{adv}</span>
            </div>
          ))}
        </div>
      )}

      <pre className="whitespace-pre-wrap font-mono text-xs text-slate-200 bg-slate-950 border border-slate-800 rounded-xl p-4 leading-relaxed">
        {readme.contenido_md}
      </pre>
    </div>
  );
}
