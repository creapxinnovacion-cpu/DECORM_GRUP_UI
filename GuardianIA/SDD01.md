Aquí tienes el plan de implementación paso a paso sobre los archivos de **DICORMS Web v4.3** para materializar el **SDD-014**, junto con los casos de prueba concretos para validar cada capa antes de ponerlo a operar en Santa Ana, Sonsonate, Taller Central y Bodega.

---

### Fase 1: Backend GAS (`dicorms_backend_unificado_v4_3.js` / `dicorms_agente_aprendizaje.js`) y Hojas en Sheets

1. **Preparar hojas en Google Sheets (`DECORM_GROUP_V4`):**
* Crea las pestañas `Reglas_Aprendidas` (columnas `A:I`: `id_regla`, `modulo`, `tipo`, `condicion_logica`, `mensaje_alerta`, `severidad`, `estado`, `origen`, `actualizado_en`) y `Log_Agente_Eventos` (columnas `A:E`: `timestamp`, `modulo`, `status`, `payload_json`, `respuesta_json`).


2. **Configurar secretos y disparadores en GAS:**
* En **Propiedades de secuencia de comandos**, agrega `GROQ_API_KEY` (nunca en código ni en `.env` de Vercel).
* Configura un trigger semanal (por ejemplo, viernes 4:30 p.m.) para `ejecutarAuditoriaSemanalArquitectura` (`openai/gpt-oss-120b`), y recuerda que cualquier webhook saliente (`UrlFetchApp.fetch`) debe ir en triggers instalables o dentro de `doPost(e)`, nunca en un `onEdit(e)` simple.


3. **Integrar versiones, reglas y endpoints:**
* Llama a `touchVersion(domain)` (`inventario`, `compras`, `bom`, `reglas`) al final de cada mutación exitosa que escriba en Sheets.
* Expón en `doGet(e)` las acciones `getVersions` (leyendo `CacheService.getScriptCache()`, sin abrir la hoja principal) y `getReglas`.
* Expón en `doPost(e)` las acciones `validarConAgente` (usando `openai/gpt-oss-20b` y `getReglasActivasDesdeCache()`), `guardarRegla`, `estadoRegla` y `auditoriaSemanal`, aplicando `LockService` al escribir en `Reglas_Aprendidas`.



---

### Fase 2: Cliente API (`src/services/api.js`) y Hooks (`src/hooks/`)

1. **Ampliar `src/services/api.js`:**
* Mantén el envío `POST` como `text/plain;charset=utf-8` para evitar *preflight* CORS y conserva tu fallback/manejo de errores actual.
* Agrega las funciones:
* `getVersions(domains)` (`GET` a `?action=getVersions&domains=...`).
* `validarConAgente({ modulo, movimiento, contexto })` (`POST` con `action: 'validarConAgente'`).
* `getReglas(soloActivas = false)` (`GET` a `?action=getReglas&soloActivas=...`).
* `guardarRegla(regla)` y `actualizarEstadoRegla(id_regla, estado)` (`POST`).
* `ejecutarAuditoriaSemanal(contexto)` (`POST`).




2. **Crear `src/hooks/useSmartPolling.js` y exportar en `src/hooks/index.js`:**
* Consulta `getVersions` cada `30000–45000` ms únicamente cuando `document.visibilityState === 'visible'`, revalida al recuperar `focus` y solo dispara `onDomainChange` cuando cambia el timestamp del dominio (en la primera lectura solo fija la línea base).


3. **Vincular con `useCatalogo.js` y `useIdempotentSubmit.js`:**
* Cuando `onDomainChange` detecte cambio en `inventario` o `bom`, invalida el caché de `useCatalogo` (TTL 5 min) para que modales y selectores no trabajen con SKUs o recetas desfasadas.
* Conserva `useIdempotentSubmit.js` (`requestId` con `crypto.randomUUID()`) en el guardado definitivo posterior a la validación del agente.



---

### Fase 3: Alerta Flotante Global (`src/App.jsx` + `src/components/v43/AgenteGuardianToast.jsx`)

1. **Crear `src/components/v43/AgenteGuardianToast.jsx`:**
* Renderiza la alerta flotante en esquina inferior derecha diferenciando `BLOQUEAR` (impide guardar, muestra motivo y corrección) de `ADVERTENCIA` (permite aplicar ajuste sugerido o continuar registrando excepción).


2. **Montar el estado global del Agente Guardián en `src/App.jsx`:**
* Centraliza `alertaAgente`, `validarMovimiento(modulo, movimiento, contexto)` y callbacks (`onAplicarAjuste`, `onForzarConExcepcion`, `onClose`) para que cualquier vista pueda disparar la validación o recibir la alerta sin duplicar lógica de UI.
* Verifica que el `requestId` de idempotencia se genere/mantenga coherente si el usuario reintenta tras corregir un dato.



---

### Fase 4: Conexión en Vistas y Gobernanza de Reglas (`src/views/`)

1. **Vistas de Operación y Abastecimiento (`MovimientosView.jsx`, `InstaladoresView.jsx`, `ComprasView.jsx`, `BomValidadorView.jsx`):**
* **Antes** de ejecutar la mutación principal en el submit del formulario, llama a `validarMovimiento(...)` con el payload actual y el contexto relevante (stock disponible, receta BOM aprobada, política Cubeta A/B, tipo de ítem `EQU-*`).
* Si `status === 'BLOQUEAR'`, detiene el guardado y muestra `AgenteGuardianToast`.
* Si `status === 'ADVERTENCIA'`, espera acción del usuario (`Aplicar corrección sugerida` actualiza campos del formulario; `Continuar de todos modos` reintenta el guardado marcando excepción).


2. **Vistas de Sincronización y Control (`CatalogoView.jsx`, `ForecastModuleView.jsx`, `ControlErrorView.jsx`, `DashboardView.jsx`):**
* Conecta `useSmartPolling` en vistas donde importe el estado multi-sucursal (`Santa Ana`, `Sonsonate`, `Taller Central`), pausando cuando la pestaña esté oculta.
* En `ControlErrorView.jsx` o `DashboardView.jsx` (restringido por RBAC a `admin` / `compras` según corresponda), agrega el disparador de **Auditoría Semanal IA** y una bandeja para revisar reglas/mejoras en estado `PROPUESTA` y enviar `estadoRegla` (`ACTIVA` o `DESCARTADA`).



---

### Casos de Prueba para Validar el SDD-014

| ID | Escenario / Capa | Acción de Prueba | Resultado Esperado |
| --- | --- | --- | --- |
| **CP-01** | **Seguridad Proxy & `.env**` | Revisar variables `VITE_*` y red del navegador al validar con el agente. | No existe `GROQ_API_KEY` en frontend ni llamadas directas a `api.groq.com`; todo pasa por GAS. |
| **CP-02** | **Bloqueo por Regla Activa (`BLOQUEAR`)** | Activar una regla en `Reglas_Aprendidas` (ej. bloquear `EQU-*` en `InstaladoresView`) e intentar guardar. | Aparece `AgenteGuardianToast` en rojo/ámbar, se explica el motivo y **no** se crea registro en Sheets. |
| **CP-03** | **Ajuste Sugerido y Excepción (`ADVERTENCIA`)** | Enviar un movimiento que dispare `ADVERTENCIA` con `ajuste_sugerido` y probar ambos botones. | "Aplicar corrección sugerida" rellena el campo en el formulario; "Continuar de todos modos" guarda el movimiento y anota en `Log_Agente_Eventos`. |
| **CP-04** | **Caché de Reglas (`CacheService`)** | Ejecutar dos validaciones seguidas y luego editar una regla en `Reglas_Aprendidas`. | Las validaciones usan el caché de 5 min; al guardar/cambiar estado de regla, el caché se invalida y la nueva regla aplica. |
| **CP-05** | **Polling Inteligente y Pestaña Oculta** | Dejar abierta una vista con `useSmartPolling`, cambiar a otra pestaña del navegador y volver. | No se lanzan peticiones `getVersions` mientras está oculta; al volver (`visibilitychange`/`focus`), consulta y solo recarga datos si cambió el timestamp del dominio. |
| **CP-06** | **Idempotencia sin Duplicados** | Simular doble clic o reintento de red al guardar un movimiento validado. | El `requestId` evita insertar filas duplicadas en la hoja operativa. |
| **CP-07** | **Auditoría Semanal (`openai/gpt-oss-120b`)** | Generar eventos en `Log_Agente_Eventos` y ejecutar `auditoriaSemanal` (desde GAS o vista admin). | Devuelve `resumen_diagnostico` y crea filas en `Reglas_Aprendidas` con `estado = "PROPUESTA"` (`VALIDACION`/`AJUSTE_FLUJO` y `PROPUESTA_ARCH`), sin activarlas automáticamente. |
| **CP-08** | **Aprobación / Descarte de Regla** | Cambiar una regla de `PROPUESTA` a `ACTIVA` y otra a `DESCARTADA` vía `estadoRegla`. | La hoja `Reglas_Aprendidas` actualiza `estado` y `actualizado_en`; solo la `ACTIVA` entra en `getReglasActivasDesdeCache()`. |
| **CP-09** | **Resiliencia ante Caída de Groq** | Simular error HTTP o timeout de Groq (`GROQ_API_KEY` inválida o red caída). | El backend responde con error controlado y el frontend libera el estado de envío sin dejar la UI bloqueada ni corromper datos. 