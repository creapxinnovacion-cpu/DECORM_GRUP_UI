# Manual de Uso y Depuración — Sistema Maestro DICORMS v4.4 (GRUPO DECORM)

**Aplica a:** Panel Web `UI_REACT` (React 19 + Tailwind v4) · Backend `dicorms_backend_unificado_v4.4.js` · Libro único `DECORM_GROUP_v4`  
**Versión:** 4.4 (Incluye Operación, Abastecimiento, Control, SDD-013 y SDD-014)  

---

## 1. Mapa Rápido del Sistema y Roles

DICORMS centraliza todo el ciclo de inventario y compras en **un solo libro maestro (`DECORM_GROUP_v4`)**. Cada usuario entra con su **usuario y PIN** y ve únicamente lo que corresponde a su rol:

| Rol | Qué hace en el sistema | Módulos clave |
|---|---|---|
| **`admin`** | Aprueba solicitudes semanales, cambios de receta $> 15\%$, ejecuta cierre semanal y gestiona PINs | Todos |
| **`compras`** | Genera solicitudes semanales (`SOL-26-NNN`), cotizaciones (`COT`), órdenes de compra (`OC`), registra compras/DTE, gestiona políticas Cubeta A/B y precios Didelco/Lemus | Abastecer + Control de Compras |
| **`bodega`** | Registra recepciones físicas, entregas a taller (con `puerta_sku`), despachos a instaladores (`LOT`), préstamos (`EQU-*`) y conteos físicos | Operar + Conciliación |
| **`taller`** | Valida recetas de metales con el maestro (`Validacion_BOM_Maestro`) y consulta agenda de puertas | Validar Receta BOM + Puertas |
| **`lectura`** | Consulta tablero, reportes, KPIs y conciliación sin modificar datos | Solo lectura |

### Puesta en marcha técnica (una sola vez al actualizar a v4.4)
1. En tu proyecto de Google Apps Script vinculado a `DECORM_GROUP_v4`, pega `dicorms_backend_unificado_v4.4.js`.
2. Ejecuta la función **`setupV4()`** → valida las 17 hojas base y crea automáticamente las hojas nuevas (`Politica_SKU`, `Control_Error_Compras`, `Validacion_BOM_Maestro`, `Metales_Precios_Ref`, `Solicitudes_Cab`, `Solicitudes_Det`, `BOM_Observaciones`).
3. Ejecuta **`installForecastTriggers()`** → deja programada la corrida diaria a las 5:30 a.m. (hora de El Salvador).
4. Publica una nueva versión del despliegue Web App y verifica que `UI_REACT/src/services/api.js` apunte a esa URL.

---

## 2. Rutina Semanal de Operación (La Regla que Evita Faltantes y Excesos)

| Día | Responsable | Acción exacta en DICORMS |
|---|---|---|
| **Lunes 8:00 a.m.** | `admin` / `compras` | Abrir **Control de Error** y ejecutar **`[Ejecutar cierre semanal]`** (cierra la semana anterior, llena `Control_Error_Compras` y `Forecast_Feedback`, y muestra propuestas de ajuste). |
| **Lunes 9:00 a.m.** | `compras` | Revisar **Agenda de Puertas**: confirmar que toda puerta `Programado` o `Por fabricar` tenga `medidas`, `lados_marco` (3 o 4), `cerradura`, `haladera`, `vidrio` y `taller`. Todo lo que siga `En confirmación` queda fuera. |
| **Lunes 10:00 a.m.** | `compras` | Ir a **Solicitudes Semanales** → **`[Generar solicitud de la semana]`** (`Ronda 1`): pide herrajes exactos por ficha + **70 % de metales** + consumibles Cubeta B bajo mínimo. Revisar panel de bloqueos (`G-01…G-09`) antes de enviar a aprobación. |
| **Lunes–Martes** | `bodega` | Al llegar Didelco, Lemus o Freund, registrar la entrada desde **Solicitudes / Recepciones** (`recepcion.registrarSolicitud`) para que sume al Kardex y actualice el estado de la solicitud. |
| **Miércoles** | `compras` | Recalcular con el consumo real y generar **`Ronda 2`** (30 % restante de metales solo si realmente hace falta). |
| **Lunes a Sábado** | `bodega` / `taller` | Registrar cada salida de material en **Movimientos**. Si sale tubo, lámina, cerradura, haladera o vidrio (`MET-*`, `HER-*`, `VID-*`), seleccionar obligatoriamente la **Puerta (`puerta_sku`)**. |
| **Viernes tarde** | `bodega` | Conteo físico rápido (10 min) de los 10 artículos críticos (tubo 4×2", 3×1", láminas, cerraduras, haladeras, masilla, discos 80, discos de corte, wipe, thinner) y capturarlo en **Conciliación**. |

---

## 3. Guía Rápida por Módulo

### 3.1 OPERAR (Taller y Bodega)
- **Movimientos de Insumos (`MovimientosView`):** registra salidas a taller, devoluciones y ajustes.
  - **Regla `G-07`:** si entregas `MET-*`, `HER-*` o `VID-*` a un taller, el sistema **bloquea el guardado si no indicas `puerta_sku`**. Para consumibles generales (`ABR-*`, `CON-*`) no exige puerta.
  - **Regla `D-5` (Stock negativo):** si intentas sacar más de lo que hay en stock, el sistema devuelve `422 INSUFFICIENT_STOCK`. Si es una entrega física real en obra y el stock del sistema está desfasado, marca `offline_override` y avisa a bodega para conciliar ese SKU ese mismo día.
- **Insumos para Instaladores (`InstaladoresView`):** despacha por lotes (`LOT-*`) con check `SI/NO`. Descuenta automáticamente del Kardex con `tipo = Salida (Instalador)`. **Nunca** registres herramientas (`EQU-*`) aquí; el sistema las rechaza.
- **Préstamos de Equipos (`PrestamosView`):** solo para `EQU-*`. **Regla `R-32`:** si un operario tiene una herramienta vencida sin devolver, el sistema bloquea nuevos préstamos hasta que devuelva o tenga autorización de gerencia.
- **Agenda de Puertas (`PuertasView`):** solo las puertas en `Programado` o `Por fabricar` con ficha completa generan compra.

### 3.2 ABASTECER (Compras y Forecast)
- **Solicitudes Semanales (`SOL-26-NNN`):** cómo leer cada columna:
  - **Calculada:** demanda de puertas + consumo diario + colchón − stock conciliado − en tránsito.
  - **Rango (`min–max`):** compra siempre dentro del rango; si compras fuera, deja la razón en `Nota`.
  - **Confianza (`ALTA` / `MEDIA` / `BAJA`):** si sale `BAJA`, revisa el panel de bloqueos y cuenta físicamente antes de emitir la orden.
- **Cotizaciones (`CotizacionesView`) y Órdenes de Compra (`OC-26-NNN`):** convierte la solicitud en cotización por proveedor (Didelco / Lemus / Freund), genera la hoja imprimible `COT-26-NNN` si la necesitas y emite la Orden de Compra formal.
- **Compras y DTE (`ComprasView`):** al recibir factura o CCF, registra el número de DTE. En **CCF (DTE-03)** el inventario entra al **neto sin IVA** (recalcula PMP perpetuo automáticamente) y separa el 13 % de IVA Crédito Fiscal. Toda compra registrada como `Pendiente` tiene un límite de **5 días** para regularizar su DTE.
- **Precios de Metales (`MetalesPreciosView`):** compara Didelco vs. Lemus siempre **sin IVA**. Como Lemus cotiza con IVA incluido, usa el botón **`[÷ 1.13]`** en el modal al ingresar precios de Lemus.

### 3.3 CONTROLAR (Auditoría, Recetas y Respaldo Gerencial)
- **Validador de Receta BOM (`BomValidadorView`):** reemplaza los mensajes de WhatsApp con el maestro. Ingresa `Cant. Marco`, `Cant. Hoja` y `Merma %`. Al tocar **`[✓ Aprobar]`**, el sistema sube la confianza a `ALTA` y sincroniza automáticamente la receta a `BOM_Puertas`.
- **Políticas SKU (`PoliticaSkuView`):**
  - **Cubeta A (`A_POR_PUERTA`):** artículos caros ($\ge \$15$ o metales/herrajes). Colchón = 0. Se compran exactos contra puerta confirmada.
  - **Cubeta B (`B_MIN_MAX`):** consumibles baratos (discos, lijas, wipe, tirro, tubos 1/2" y 3/4"). Colchón de 3–5 días para que el taller nunca pare.
- **Control Semanal de Error (`ControlErrorView`):** muestra tus 4 metas gerenciales (`Faltantes < 5%`, `Exceso > 30% en < 20%`, `Sesgo ≈ 0`, `Costo del exceso $`). Usa **`[Copiar Resumen Gerencia]`** cada viernes para enviar el reporte con datos reales.
- **Conciliación (`ConciliacionView`):** cruza Conteo Físico vs. Stock Sistema y muestra `CUADRA`, `FALTANTE`, `SOBRANTE` o `SIN CONTEO`.

---

## 4. Plan de Depuración Inicial (Limpieza de Datos en 6 Pasos)

Antes de confiar al 100 % en las sugerencias automáticas, ejecuta esta limpieza en orden estricto (1 sola vez):

1. **Conciliar los SKUs críticos con mayor desfase (`H-02`):**
   - Contar físicamente y cargar en `ConciliacionView`: **`ABR-001` (Disco velcro 80)** (sistema dice 538 vs. conteo 125) y **`SEL-001` (Sellador negro)** (sistema 58 vs. conteo 7), más los 20 SKUs con diferencia abierta.
2. **Contar metales en piso y desglosar `GEN-001` (`H-03`):**
   - Hacer conteo físico de las 13 referencias `MET-*` en Sonsonate y Santa Ana e ingresar el conteo en `Catalogo`.
   - Dejar de cargar compras de tubos/láminas al código genérico `GEN-001`; cada factura de Didelco/Lemus debe entrar desglosada por su SKU real.
3. **Crear los SKUs faltantes que el taller ya pide (`H-09`):**
   - En `CatalogoView` → `[+ Nuevo SKU]`, crear oficialmente: **Tubo 3×1" Ch16** (`NUEVO-001`), **Tubo 3/4" Ch22** (`NUEVO-003`), **Tubo 2" Ch18**, **Varilla redonda 5/8"**, **Bisagra 3/4×5" con aleta** (`NUEVO-002`) y **Lámina 4×8 pies**.
4. **Aprobar la receta base con el maestro (`H-04`):**
   - Sentarse 15 minutos con el maestro usando `BomValidadorView` y aprobar las 8 líneas `PENDIENTE` (especialmente confirmar si `MET-001` tubo 4×2" es galvanizado 1.20 mm o negro, cuántos lleva una puerta principal/secundaria y si la lámina estándar es 1.55 mm legal).
5. **Unificar parámetros y corregir catálogo en `$0` (`H-06`, `H-07`, `H-08`):**
   - Verificar en `Forecast_Params` que `REVISION_DIAS = 6` y `LEAD_TIME_DEFAULT = 2`.
   - Actualizar precios unitarios sin IVA en `Catalogo` / `Precios_Proveedor` (ya cargados en `Metales_Precios_Ref`) y regularizar los DTE marcados como `Pendiente`.
6. **Completar fichas de puertas activas (`H-13`):**
   - Registrar en `AgendaDePuertas` las puertas pendientes (Lobo, Gómez y nuevas ventas) con `medidas`, `lados_marco` (3 o 4), `cerradura` (`HER-011` WADFOW vs. `HER-007` LL-M) y `taller`.

---

## 5. Guía de Depuración y Solución de Errores Comunes

| Mensaje o bloqueo en pantalla | Causa real | Cómo resolverlo en 1 minuto |
|---|---|---|
| **`G-01: Diferencia stock sistema vs conteo > 20%`** | El inventario teórico no coincide con el último conteo físico (ej. `ABR-001`). | Ir a **Conciliación**, contar físicamente el artículo, registrar el conteo y aplicar ajuste de inventario. |
| **`G-03: Receta PENDIENTE`** | El modelo de puerta todavía no tiene receta aprobada por el maestro. | Ir a **Validar Receta BOM**, confirmar marco + hoja con el maestro y pulsar **`[✓ Aprobar]`**. |
| **`G-04: Puerta excluida (ficha incompleta)`** | A la puerta en `AgendaDePuertas` le falta `medidas` o `cerradura`. | Completar la ficha en **Agenda de Puertas** (o dejarla `En confirmación` si el cliente aún no define). |
| **`G-05: SKU no existe en Catálogo`** | Una receta usa `NUEVO-*` que todavía no se crea como SKU oficial. | Crear el SKU en **Catálogo** y actualizar la línea en **Validar Receta BOM**. |
| **`G-07: Requiere vincular puerta_sku`** | Intentaste registrar una salida a taller de `MET-*`, `HER-*` o `VID-*` sin indicar a qué puerta va. | Seleccionar la puerta en el campo `Puerta (SKU)`. Si es reposición administrativa excepcional, pedir a `admin` usar `omitir_puerta_admin`. |
| **`422 INSUFFICIENT_STOCK`** | La cantidad a sacar supera el stock disponible en `Catalogo`. | Verificar si falta registrar una compra/recepción pendiente. Si el material sí existe físicamente, usar `offline_override` y conciliar ese día. |
| **`409 CONFLICT: operation_id ya utilizado`** | Se reenvió el mismo `operation_id` con datos distintos (protección anti-duplicado `_TXN`). | Refrescar la vista (`F5`) para ver el registro ya guardado; si necesitas otra operación, abre un formulario nuevo. |
| **`R-32: Préstamos bloqueados por mora`** | La persona tiene herramientas `EQU-*` vencidas sin devolver. | Registrar primero la devolución en **Préstamos** o solicitar autorización de `admin`. |
| **`AUTH: Cuenta bloqueada 15 min`** | 5 intentos fallidos de PIN (`R-47`). | Esperar 15 minutos o pedir a Cristian Cajul (`admin`) ejecutar `cambiarPinUsuario()` en Apps Script. |
| **`FORBIDDEN: El rol no tiene permiso`** | Intentaste una acción reservada a otro rol (ej. `compras` intentando aprobar una solicitud o correr `control.cerrarSemana`). | Solicitar al usuario `admin` ejecutar la aprobación o el cierre semanal. |
