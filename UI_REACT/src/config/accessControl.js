/**
 * Control de acceso centralizado por usuario y rol para la UI de DICORMS.
 *
 * Regla de negocio:
 *  - Cristian (admin): acceso total a todos los módulos del sistema.
 *  - Saira / Daniela (ventas): acceso exclusivo a Ventas PDF (`ventas-pdf`).
 *  - Enmanuel (supervisor / emma): acceso exclusivo a Supervisión IA (`supervision-ia`).
 *  - Otros roles operativos: acceso filtrado estrictamente a sus vistas permitidas.
 */

function norm(val) {
  return String(val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function isVentasUser(user) {
  if (!user) return false;
  const u = norm(user.username);
  const n = norm(user.nombre);
  const r = norm(user.role);
  return (
    r === 'ventas' ||
    u === 'saira' ||
    u === 'daniela' ||
    u === 'daniera' ||
    n.includes('saira') ||
    n.includes('daniela') ||
    n.includes('daniera')
  );
}

export function isEnmanuelUser(user) {
  if (!user) return false;
  const u = norm(user.username);
  const n = norm(user.nombre);
  const r = norm(user.role);
  return (
    r === 'supervisor' ||
    u === 'emma' ||
    u === 'enmanuel' ||
    u === 'emanuel' ||
    n.includes('enmanuel') ||
    n.includes('emanuel')
  );
}

export function isCristianUser(user) {
  if (!user) return false;
  // Nunca tratar a Saira, Daniela o Enmanuel como acceso total aunque su fila en _USERS tenga rol admin
  if (isVentasUser(user) || isEnmanuelUser(user)) return false;
  const u = norm(user.username);
  const n = norm(user.nombre);
  const r = norm(user.role);
  return u === 'cristian' || n.includes('cristian') || r === 'admin';
}

const ROLE_TABS = {
  ventas: ['ventas-pdf'],
  supervisor: ['supervision-ia'],
  compras: [
    'movimientos',
    'instaladores',
    'puertas',
    'req-metales',
    'listas-materiales',
    'forecast',
    'solicitudes',
    'cotizaciones',
    'compras',
    'catalogo',
    'dashboard',
    'conciliacion',
    'aprendizaje-ia',
    'politicas',
    'control-error',
    'validar-bom',
    'metales-precios',
    'reglas-aprendidas',
    'bodega-propuestas',
  ],
  bodega: [
    'movimientos',
    'instaladores',
    'puertas',
    'listas-materiales',
    'catalogo',
    'dashboard',
    'conciliacion',
    'prestamos',
    'politicas',
    'control-error',
    'validar-bom',
    'metales-precios',
    'reglas-aprendidas',
    'bodega-propuestas',
  ],
  taller: ['movimientos', 'instaladores', 'puertas', 'req-metales', 'listas-materiales', 'validar-bom'],
  lectura: ['dashboard', 'puertas', 'listas-materiales', 'catalogo', 'conciliacion'],
};

/**
 * Devuelve `null` si el usuario tiene acceso total (Cristian/admin),
 * o un array explícito de IDs de vistas permitidas.
 */
export function getAllowedTabsForUser(user) {
  if (!user) return null;
  if (isCristianUser(user)) return null;
  if (isVentasUser(user)) return ['ventas-pdf'];
  if (isEnmanuelUser(user)) return ['supervision-ia'];

  const role = norm(user.role);
  return ROLE_TABS[role] || ['movimientos'];
}

export function canAccessTab(user, tabId) {
  const allowed = getAllowedTabsForUser(user);
  if (allowed === null) return true;
  return allowed.includes(tabId);
}

export function getDefaultTabForUser(user) {
  if (!user) return 'movimientos';
  if (isCristianUser(user)) return 'movimientos';
  if (isVentasUser(user)) return 'ventas-pdf';
  if (isEnmanuelUser(user)) return 'supervision-ia';
  const allowed = getAllowedTabsForUser(user);
  return (allowed && allowed[0]) || 'movimientos';
}

export function canUseQuickStockSearch(user) {
  return canAccessTab(user, 'catalogo');
}
