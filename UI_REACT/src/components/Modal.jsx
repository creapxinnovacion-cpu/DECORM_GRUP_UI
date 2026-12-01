import React, { useEffect, useState } from 'react';
import { X, Maximize2, Minimize2 } from 'lucide-react';

const WIDTH_UPGRADE_MAP = {
  'max-w-md': 'max-w-lg',
  'max-w-lg': 'max-w-2xl',
  'max-w-xl': 'max-w-4xl',
  'max-w-2xl': 'max-w-4xl',
  'max-w-3xl': 'max-w-5xl',
  'max-w-4xl': 'max-w-5xl',
  'max-w-5xl': 'max-w-6xl',
  'max-w-6xl': 'max-w-7xl',
};

export function Modal({
  isOpen,
  onClose,
  title,
  children,
  maxWidth = 'max-w-4xl',
  allowExpand = true,
}) {
  const [isExpanded, setIsExpanded] = useState(false);

  const handleClose = () => {
    setIsExpanded(false);
    onClose();
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (document.body.dataset.skuGridOpen === 'true') return;
        setIsExpanded(false);
        onClose();
      }
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const resolvedWidth = isExpanded
    ? 'max-w-[96vw] h-[94vh]'
    : WIDTH_UPGRADE_MAP[maxWidth] || maxWidth;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={() => {
        if (document.body.dataset.skuGridOpen === 'true') return;
        handleClose();
      }}
    >
      <div
        className={`w-full ${resolvedWidth} bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh] transition-all duration-200`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-800 bg-slate-950/70 shrink-0">
          <h3 className="text-base sm:text-lg font-bold text-slate-100 flex items-center gap-2 pr-4">
            {title}
          </h3>
          <div className="flex items-center gap-1.5 shrink-0">
            {allowExpand && (
              <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                className="p-1.5 text-slate-400 hover:text-amber-400 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                title={isExpanded ? 'Restaurar tamaño' : 'Ampliar ventana'}
              >
                {isExpanded ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              className="p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              title="Cerrar (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {children}
        </div>
      </div>
    </div>
  );
}
