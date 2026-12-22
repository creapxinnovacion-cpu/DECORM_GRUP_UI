import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { canAccessTab, getDefaultTabForUser } from './config/accessControl';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { LoginModal } from './components/LoginModal';
import { CambiarPasswordModal } from './components/CambiarPasswordModal';
import { QuickStockSearchModal } from './components/QuickStockSearchModal';
import { Monitor } from 'lucide-react';
import { DashboardView } from './views/DashboardView';
import { CatalogoView } from './views/CatalogoView';
import { ComprasView } from './views/ComprasView';
import { CotizacionesView } from './views/CotizacionesView';
import { MovimientosView } from './views/MovimientosView';
import { ConciliacionView } from './views/ConciliacionView';
import { PrestamosView } from './views/PrestamosView';
import { PuertasView } from './views/PuertasView';
import { InstaladoresView } from './views/InstaladoresView';
import { ForecastModuleView } from './views/forecast/ForecastModuleView';
import { BomValidadorView } from './views/BomValidadorView';
import { PoliticaSkuView } from './views/PoliticaSkuView';
import { ControlErrorView } from './views/ControlErrorView';
import { MetalesPreciosView } from './views/MetalesPreciosView';
import { SolicitudesView } from './views/SolicitudesView';
import { ReglasAprendidasView } from './views/ReglasAprendidasView';
import { ReqMetalesView } from './views/ReqMetalesView';
import { AprendizajeIaView } from './views/AprendizajeIaView';
import { ListasMaterialesView } from './views/ListasMaterialesView';
import { VentasPdfView } from './views/ventas-pdf/VentasPdfView';
import { SupervisorAgendaView } from './views/supervision/SupervisorAgendaView';
import { BodegaComprasV5View } from './views/bodega-compras/BodegaComprasV5View';

const DESKTOP_RECOMMENDED_TABS = new Set([
  'catalogo',
  'cotizaciones',
  'compras',
  'solicitudes',
  'req-metales',
  'conciliacion',
  'politicas',
  'control-error',
  'validar-bom',
  'metales-precios',
  'reglas-aprendidas',
]);

function MainLayout() {
  const { user, sessionExpired, clearSessionExpired } = useAuth();
  const [activeTab, setActiveTab] = useState(() => getDefaultTabForUser(user));
  const [reqMetalesPuertaSku, setReqMetalesPuertaSku] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showQuickStock, setShowQuickStock] = useState(false);
  const [showMoreMobile, setShowMoreMobile] = useState(false);

  // Redirigir automáticamente a la vista permitida cuando cambia el usuario o intenta abrir una vista restringida
  useEffect(() => {
    if (!canAccessTab(user, activeTab)) {
      setActiveTab(getDefaultTabForUser(user));
    }
  }, [user, activeTab]);

  const navigateSafe = (tab) => {
    if (tab === 'login') {
      setShowLoginModal(true);
      return;
    }
    if (canAccessTab(user, tab)) {
      setActiveTab(tab);
    } else {
      setActiveTab(getDefaultTabForUser(user));
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
    setTimeout(() => {
      setRefreshing(false);
    }, 800);
  };

  return (
    <div className="h-[100dvh] w-full bg-slate-950 text-slate-100 flex overflow-hidden font-sans selection:bg-amber-500 selection:text-black">
      {/* 1. Barra Lateral (Escritorio y Tablet) + Barra Inferior (Móvil) */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={navigateSafe}
        onRefresh={handleRefresh}
        refreshing={refreshing}
        onOpenPasswordModal={() => setShowPasswordModal(true)}
        showMoreMobile={showMoreMobile}
        setShowMoreMobile={setShowMoreMobile}
      />

      {/* 2. Área Central de Contenido */}
      <div className="flex-1 flex flex-col min-w-0 h-[100dvh] overflow-hidden">
        {/* Cabecera Fija de 56px (h-14) */}
        <Header
          activeTab={activeTab}
          onRefresh={handleRefresh}
          refreshing={refreshing}
          onLoginClick={() => setShowLoginModal(true)}
          onOpenPasswordModal={() => setShowPasswordModal(true)}
          onOpenQuickStock={() => setShowQuickStock(true)}
          onOpenMoreDrawer={() => setShowMoreMobile(true)}
        />

        {/* Contenedor Principal con Scroll Independiente y padding inferior en móvil para no tapar con la barra */}
        <main
          className="flex-1 overflow-y-auto px-3 sm:px-6 lg:px-8 py-4 md:py-5 pb-24 md:pb-6 w-full max-w-[1600px] mx-auto"
          key={refreshKey}
        >
          {/* Aviso discreto móvil en vistas densas recomendadas para escritorio (sin bloquear lectura) */}
          {DESKTOP_RECOMMENDED_TABS.has(activeTab) && (
            <div className="md:hidden mb-3 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] font-bold text-amber-300 flex items-center gap-2">
              <Monitor className="w-3.5 h-3.5 shrink-0" />
              <span>Vista recomendada para escritorio — lectura habilitada en móvil.</span>
            </div>
          )}
          {activeTab === 'movimientos' && canAccessTab(user, 'movimientos') && <MovimientosView />}
          {activeTab === 'instaladores' && canAccessTab(user, 'instaladores') && <InstaladoresView />}
          {activeTab === 'puertas' && canAccessTab(user, 'puertas') && (
            <PuertasView
              onOpenReqMetales={(skuPuerta) => {
                setReqMetalesPuertaSku(skuPuerta || '');
                navigateSafe('req-metales');
              }}
            />
          )}
          {activeTab === 'req-metales' && canAccessTab(user, 'req-metales') && (
            <ReqMetalesView initialPuertaSku={reqMetalesPuertaSku} />
          )}
          {activeTab === 'listas-materiales' && canAccessTab(user, 'listas-materiales') && <ListasMaterialesView />}
          {activeTab === 'forecast' && canAccessTab(user, 'forecast') && (
            <ForecastModuleView onNavigateRoot={navigateSafe} />
          )}
          {activeTab === 'solicitudes' && canAccessTab(user, 'solicitudes') && (
            <SolicitudesView onNavigateTab={navigateSafe} />
          )}
          {activeTab === 'cotizaciones' && canAccessTab(user, 'cotizaciones') && (
            <CotizacionesView onNavigateCompras={() => navigateSafe('compras')} />
          )}
          {activeTab === 'compras' && canAccessTab(user, 'compras') && <ComprasView />}
          {activeTab === 'catalogo' && canAccessTab(user, 'catalogo') && <CatalogoView />}
          {activeTab === 'dashboard' && canAccessTab(user, 'dashboard') && (
            <DashboardView onNavigateTab={navigateSafe} />
          )}
          {activeTab === 'conciliacion' && canAccessTab(user, 'conciliacion') && <ConciliacionView />}
          {activeTab === 'prestamos' && canAccessTab(user, 'prestamos') && <PrestamosView />}
          {activeTab === 'aprendizaje-ia' && canAccessTab(user, 'aprendizaje-ia') && <AprendizajeIaView />}
          {activeTab === 'politicas' && canAccessTab(user, 'politicas') && <PoliticaSkuView />}
          {activeTab === 'control-error' && canAccessTab(user, 'control-error') && <ControlErrorView />}
          {activeTab === 'validar-bom' && canAccessTab(user, 'validar-bom') && <BomValidadorView />}
          {activeTab === 'metales-precios' && canAccessTab(user, 'metales-precios') && <MetalesPreciosView />}
          {activeTab === 'reglas-aprendidas' && canAccessTab(user, 'reglas-aprendidas') && <ReglasAprendidasView />}
          {activeTab === 'ventas-pdf' && canAccessTab(user, 'ventas-pdf') && <VentasPdfView />}
          {activeTab === 'supervision-ia' && canAccessTab(user, 'supervision-ia') && <SupervisorAgendaView />}
          {activeTab === 'bodega-propuestas' && canAccessTab(user, 'bodega-propuestas') && <BodegaComprasV5View />}
        </main>
      </div>

      {/* Modal de Inicio de Sesión */}
      <LoginModal
        isOpen={showLoginModal || sessionExpired}
        sessionExpiredNotice={sessionExpired}
        onClose={(loggedIn) => {
          setShowLoginModal(false);
          clearSessionExpired();
          if (loggedIn) {
            handleRefresh();
          }
        }}
      />

      {/* Modal de Consulta Rápida de Stock (Lupa Header Móvil) */}
      <QuickStockSearchModal
        isOpen={showQuickStock}
        onClose={() => setShowQuickStock(false)}
      />

      {/* Modal de Cambio de Contraseñas (Exclusivo Cristian Cajul) */}
      <CambiarPasswordModal
        isOpen={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainLayout />
    </AuthProvider>
  );
}
