import React from 'react';
import {
  ArrowLeftRight,
  Truck,
  DoorOpen,
  Sparkles,
  FileText,
  ShoppingCart,
  Boxes,
  LayoutDashboard,
  Scale,
  Wrench,
  RefreshCw,
  ShieldCheck,
  User,
  KeyRound,
  Layers,
  AlertTriangle,
  TrendingDown,
  ClipboardList,
  Hammer,
  Brain,
  Lightbulb,
  FileDown,
  FileUp,
  Briefcase,
  Search,
  Menu,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isCristianUser, canUseQuickStockSearch } from '../config/accessControl';

const MODULE_META = {
  dashboard: {
    title: 'Tablero de Control Operativo',
    desc: 'Inventario unificado, cobertura semanal y conciliación por taller.',
    icon: LayoutDashboard,
  },
  forecast: {
    title: 'Abastecimiento Inteligente & Forecast Engine v4.1',
    desc: 'Monitoreo de riesgo de rotura, puntos de reorden (ROP) y compras sugeridas.',
    icon: Sparkles,
  },
  solicitudes: {
    title: 'Solicitudes Semanales de Compra (SDD-014)',
    desc: 'Generación por rondas (Lunes/Miércoles), matriz de 10 bloqueos de calidad y recepción en bodega.',
    icon: ClipboardList,
  },
  cotizaciones: {
    title: 'Módulo Maestro de Cotizaciones',
    desc: 'Generador multi-proveedor con checkboxes, factor 1.9x y exportación para Finanzas o WhatsApp.',
    icon: FileText,
  },
  catalogo: {
    title: 'Catálogo Maestro & Kardex',
    desc: 'Gestión unificada de SKUs, correlativos por familia y conteo físico a mano.',
    icon: Boxes,
  },
  compras: {
    title: 'Compras & Facturación Electrónica DTE',
    desc: 'Recepción de facturas de proveedores e integración automática con DTE Hacienda.',
    icon: ShoppingCart,
  },
  movimientos: {
    title: 'Movimientos Operativos de Insumos',
    desc: 'Entregas a taller, devoluciones, ajustes y consolidado de insumos.',
    icon: ArrowLeftRight,
  },
  instaladores: {
    title: 'Control de Insumos para Instaladores',
    desc: 'Despacho multi-insumo ágil a personal en obra con verificación Check.',
    icon: Truck,
  },
  conciliacion: {
    title: 'Conciliación Física & Equivalencias',
    desc: 'Auditoría entre compras registradas e inventario físico en bodega central.',
    icon: Scale,
  },
  prestamos: {
    title: 'Control de Préstamos de Equipos y Herramientas',
    desc: 'Salidas, custodia y devolución de herramientas en talleres y obras.',
    icon: Wrench,
  },
  puertas: {
    title: 'Agenda de Puertas en Producción',
    desc: 'Tablero de cancelería y herrería con arrastrar y soltar entre estados.',
    icon: DoorOpen,
  },
  'req-metales': {
    title: 'Materiales y Costeo por Puerta (SDD-018)',
    desc: 'Captura de metales y herrajes por puerta, costeo real en 3 capas con consumibles AUTO y consolidado multi-puerta.',
    icon: Hammer,
  },
  'listas-materiales': {
    title: 'Listas de Materiales (Descarga y Consolidados)',
    desc: 'Consulta, filtra por capa (Metales, Herrajes, Pintura) y descarga listas individuales o consolidadas en PDF, Excel, TSV y WhatsApp.',
    icon: FileDown,
  },
  'aprendizaje-ia': {
    title: 'Aprendizaje IA · Preguntas del Día (SDD-018)',
    desc: 'Preguntas diarias generadas a las 18:30 para calibrar receta de consumibles, BOM y reglas operativas sin afectar stock.',
    icon: Lightbulb,
  },
  politicas: {
    title: 'Políticas de Compra por Cubeta (A/B)',
    desc: 'Reglas de compra exacta contra puerta confirmada (Cubeta A) vs consumibles mín-máx (Cubeta B).',
    icon: ShieldCheck,
  },
  'control-error': {
    title: 'Control Semanal de Error de Compras',
    desc: 'Auditoría semanal de comprado real vs compra ideal, sesgo y costo de exceso.',
    icon: AlertTriangle,
  },
  'validar-bom': {
    title: 'Validador de Receta BOM Maestro',
    desc: 'Validación en taller de barras y herrajes por modelo de puerta con sincronización a BOM_Puertas.',
    icon: Layers,
  },
  'metales-precios': {
    title: 'Comparativo de Precios de Metales',
    desc: 'Precios netos sin IVA Didelco vs. Lemus para selección del proveedor más económico.',
    icon: TrendingDown,
  },
  'reglas-aprendidas': {
    title: 'Agente Guardián IA & Reglas Aprendidas (SDD-014)',
    desc: 'Gobernanza humana de reglas operativas, registro de eventos y auditoría semanal con Groq.',
    icon: Brain,
  },
  'ventas-pdf': {
    title: 'Ventas PDF · Interpretación y Precios Privados (v5.0)',
    desc: 'Carga de órdenes PDF a Drive privado, extracción asistida Groq, corrección y precios en libro aislado.',
    icon: FileUp,
  },
  'supervision-ia': {
    title: 'Supervisión IA · Agenda, Dificultad y README (v5.0)',
    desc: 'Agenda técnica validada sin precios, clasificación Nivel 1/2/3, fichas README y propuestas de parámetros IA.',
    icon: Sparkles,
  },
  'bodega-propuestas': {
    title: 'Bodega y Propuestas de Gasto (v5.0)',
    desc: 'Pedidos validados sin precios, consolidado vs. stock y resolución individual de gastos (Sonsonate y Santa Ana).',
    icon: Briefcase,
  },
};

export function Header({
  activeTab,
  onRefresh,
  refreshing,
  onLoginClick,
  onOpenPasswordModal,
  onOpenQuickStock,
  onOpenMoreDrawer,
}) {
  const { user } = useAuth();
  const meta = MODULE_META[activeTab] || MODULE_META.dashboard;
  const Icon = meta.icon;

  const esCristian = isCristianUser(user);
  const puedeBuscarStock = canUseQuickStockSearch(user);

  return (
    <header className="h-14 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 shrink-0 px-3 sm:px-6 flex items-center justify-between gap-2 z-20 select-none">
      {/* Título de la Página Activa */}
      <div className="flex items-center gap-2.5 overflow-hidden min-w-0">
        {/* Logo GD en móvil */}
        <div className="md:hidden w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-amber-700 flex items-center justify-center font-black text-slate-950 text-xs shrink-0 shadow-sm">
          GD
        </div>

        <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20 hidden sm:flex shrink-0">
          <Icon className="w-4 h-4" />
        </div>

        <div className="overflow-hidden min-w-0">
          <h1 className="text-sm sm:text-base font-black text-slate-100 tracking-tight whitespace-nowrap truncate flex items-center gap-2">
            {meta.title}
          </h1>
          <p className="text-[11px] text-slate-400 font-medium truncate hidden md:block -mt-0.5">
            {meta.desc}
          </p>
        </div>
      </div>

      {/* Controles del lado derecho */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {/* Lupa: Consulta Rápida de Stock (Móvil < 768px, solo si tiene acceso a Catálogo) */}
        {puedeBuscarStock && (
          <button
            type="button"
            onClick={onOpenQuickStock}
            title="Consulta Rápida de Stock"
            aria-label="Consulta Rápida de Stock"
            className="md:hidden flex items-center justify-center w-9 h-9 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 border border-amber-500/35 cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>
        )}

        {/* Botón de Sincronización Rápida */}
        <button
          onClick={onRefresh}
          disabled={refreshing}
          title="Recargar datos de Google Sheets"
          className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 hover:text-white border border-slate-700/60 text-xs font-semibold transition cursor-pointer min-h-[36px] sm:min-h-[38px]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-amber-400' : 'text-slate-400'}`} />
          <span className="hidden sm:inline">{refreshing ? 'Sincronizando' : 'Sincronizar'}</span>
        </button>

        {/* Badge compacto Usuario/Rol en Móvil (< 640px) */}
        {user && (
          <div className="sm:hidden flex items-center gap-1 px-2 py-1 rounded-xl bg-slate-950 border border-slate-800">
            <span className="w-5 h-5 rounded-md bg-amber-500/20 text-amber-400 font-black text-[10px] flex items-center justify-center">
              {user.username ? user.username.slice(0, 2).toUpperCase() : 'U'}
            </span>
            <span className="text-[10px] font-bold text-amber-300 uppercase max-w-[54px] truncate">
              {user.role || 'user'}
            </span>
          </div>
        )}

        {/* Botón "Más" (Drawer deslizante vistas secundarias en móvil < 768px) */}
        <button
          type="button"
          onClick={onOpenMoreDrawer}
          title="Más módulos"
          aria-label="Más módulos"
          className="md:hidden flex items-center gap-1 px-2.5 h-9 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold cursor-pointer"
        >
          <Menu className="w-4 h-4 text-amber-400" />
          <span>Más</span>
        </button>

        {/* Info de Usuario / Sesión (Desktop / Tablet >= 640px) */}
        {user ? (
          <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-800">
            <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold text-xs">
              {user.username ? user.username.slice(0, 2).toUpperCase() : 'U'}
            </div>
            <div className="text-left text-xs">
              <span className="font-bold text-slate-200 block leading-none">{user.nombre || user.username}</span>
              <span className="text-[10px] text-amber-400 block leading-none font-medium mt-0.5">
                {user.role} · {user.taller || 'Taller'}
              </span>
            </div>
            {esCristian && (
              <button
                onClick={onOpenPasswordModal}
                title="Actualizar Contraseñas / PINs (Exclusivo Cristian Cajul)"
                className="p-1.5 ml-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/20 text-xs transition cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ) : (
          <button
            onClick={onLoginClick}
            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition shadow cursor-pointer min-h-[38px]"
          >
            Ingresar
          </button>
        )}
      </div>
    </header>
  );
}

export default Header;