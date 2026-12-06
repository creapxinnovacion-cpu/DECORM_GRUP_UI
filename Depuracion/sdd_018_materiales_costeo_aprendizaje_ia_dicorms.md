# SDD-018: Requerimiento Integral de Materiales por Puerta, Costeo Real y Aprendizaje Diario del Agente IA

| Campo | Valor |
| :--- | :--- |
| **Documento** | SDD-018 |
| **Sistema** | GRUPO DECORM — Sistema Maestro Unificado (DICORMS) |
| **Versión objetivo** | `v4.8.0.0` (sobre base `v4.7.2.0` + `SDD-016` + `SDD-017`) |
| **Fecha** | 2026-12-06 |
| **Autor / Product Owner** | Cristian Alejandro Cajul Blanco (Grupo Decorm) |
| **Destinatario técnico** | Agente de desarrollo Antigravity (Apps Script + Google Sheets + React Frontend) |
| **Prioridad** | Alta — Arranque operativo lunes 7 de diciembre de 2026 |

---

## 1. Propósito y Principio Inviolable de Inventario

Extender el flujo actual de **Requerimiento de Metales por Puerta (`SDD-016`)** para incorporar **herrajes específicos por puerta**, **costeo directo real por puerta** (incluyendo consumibles estándar sin captura manual) y un **ciclo diario de aprendizaje del Agente IA** con sección de preguntas de mejora continua al cierre de cada jornada.

### Regla Inviolable (Hard Invariant — Cero Salidas Automáticas)

> **PROHIBICIÓN ABSOLUTA:** Asignar, confirmar, consolidar o costear materiales en una puerta (`Req_Metales` / `Receta_Costeo_Puerta`) **NUNCA** debe crear filas de salida en `MOVIMIENTOSInsumosOperativo` ni descontar `Catalogo!R` (`STOCK ACTUAL`).

1. La ficha de materiales de una puerta es estrictamente una capa de **planeación técnica, consolidado de compras, alistado (picking) y costeo por puerta**.
2. El inventario físico en `Catalogo` **solo** se descuenta cuando Bodega, Taller o Instaladores registran explícitamente una entrega real mediante `movs.create` o `instaladores.createBatch`.
3. Toda función nueva de `SDD-018` tiene prohibido invocar `movs.create`, `appendRow` sobre `MOVIMIENTOSInsumosOperativo` o modificar `Catalogo!I:S`.

---

## 2. Arquitectura de 3 Capas por Puerta (Dos Cubetas + Costeo Estándar)

Para evitar fricción operativa en taller y doble conteo, los materiales de cada puerta se dividen en **3 capas claras** respetando la política existente en `Politica_SKU` (`A_POR_PUERTA` vs `B_MIN_MAX`):

| Capa | Familias / SKUs reales en `Catalogo` | Captura en pantalla por puerta | Entra a consolidado de compra / picking | Entra a Costeo Real por Puerta | Descuenta Stock (`Movimientos`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Capa 1: Metales** *(heredada SDD-016)* | `MET-001`..`MET-014` (tubos 4x2, 2x1, 1½", 1" `MET-008`, 3/4", láminas, platinas) | **Sí** (manual o `Cargar desde BOM`) | **Sí** | **Sí** | **NO** |
| **Capa 2: Herrajes y Accesorios 1-a-1** *(nuevo)* | Haladeras (`HER-009` redonda, `HER-010` cuadrada, `HER-015` tubular), Cerradura cromada LL-M (`HER-007`, `HER-006`, `HER-011`..`014`), Pasador de cadena (`HER-017`), Pasador de pie (`HER-016`), Pasador embutir / pestillo abatible (`HER-004` + nuevos `HER-*`), Pintura especial bajo pedido (`PIN-*`) | **Sí** (misma UI con filtro `Metales` / `Herrajes` / `Especial`) | **Sí** | **Sí** | **NO** |
| **Capa 3: Consumibles Estándar Estimados** *(nuevo, automático)* | Discos velcro (`ABR-001`), Lijas P80 (`ABR-003`), Lijas P320 (`ABR-002`), Adhesivo Hi-Bond para platina (`SEL-008`), Pintura estándar según color (`PIN-*`) | **NO** (cero captura manual; cálculo automático desde `Receta_Costeo_Puerta`) | **NO** (se reabastecen por `B_MIN_MAX` en `Abastecimiento`) | **Sí** (estimado fijo por receta/modelo) | **NO** |

### Catálogo de SKUs de referencia ya existentes

No duplicar SKUs existentes. Los siguientes códigos ya viven en `Catalogo` y deben enlazarse por clave exacta:

- **Abrasivos (Capa 3):** `ABR-001` (Disco velcro 127 mm Pferd grano 80), `ABR-002` (Lija flexible P320), `ABR-003` (Lija flexible P80).
- **Adhesivos (Capa 3, condicional a `Platina`):** `SEL-008` (Adhesivo híbrido blanco Hi-Bond).
- **Pintura estándar (Capa 3, según `Color` en `AgendaDePuertas`):** `PIN-001`, `PIN-008`, `PIN-014`, `PIN-015`, `PIN-020`, `PIN-031`..`PIN-033`.
- **Herrajes (Capa 2):** `HER-004` (Pasador de embutir cromo 6"), `HER-007` (Cerradura entrada LL-M cromo), `HER-009` (Haladera H redonda), `HER-010` (Haladera cuadrada cromada plata), `HER-015` (Haladera tubular 1.20 m), `HER-016` (Pasador de pie zincado 4"), `HER-017` (Pasador de cadena galvanizado).
- **Alta pendiente opcional:** Si el **pestillo para puertas abatibles** es un artículo distinto a `HER-004`, dar de alta `HER-018` (`Pestillo para puerta abatible`) en `Catalogo` antes de asignarlo.

---

## 3. Modelo de Datos en Google Sheets (100% Compatible con Excel)

### 3.1 Extensión no destructiva de `Req_Metales` (sin romper SDD-016)

Conservar el nombre físico de la hoja `Req_Metales` para compatibilidad total con `reqmetal.*` y agregar **3 columnas al final** (después de `uid`):

| Columna nueva | Tipo | Valores / Regla |
| :--- | :--- | :--- |
| `capa` | Texto | `'METAL'` (default retrocompatible para filas previas), `'HERRAJE'`, `'PINTURA_ESPECIAL'` |
| `costo_unit_ref` | Número | Snapshot opcional o fórmula `IFERROR(INDEX(Catalogo!$V$4:$V$1050, MATCH(C2, Catalogo!$A$4:$A$1050, 0)), 0)` |
| `subtotal_est` | Número | `=IF(E2="", 0, E2 * costo_unit_ref)` |

> **Regla de separador de fórmulas (Lección aprendida SDD-017):** Si Apps Script escribe fórmulas con `setFormulas()`, **debe auto-detectar** si la hoja usa `,` o `;` (probando en una celda y verificando `getDisplayValue() !== '#ERROR!'`) antes de escribir en bloque. Prohibido hardcodear comas sin detección de locale.

### 3.2 Nueva Hoja: `Receta_Costeo_Puerta` (Capa 3 — Consumibles Estándar)

Define el consumo estándar estimado **solo para costeo** (sin afectar stock ni pedir captura manual).

| Columna | Descripción | Ejemplo |
| :--- | :--- | :--- |
| `receta_id` | PK secuencial (`REC-0001`) | `REC-0001` |
| `modelo` | Modelo de puerta o `*` (default universal) | `*` o `LYNUX` |
| `sku` | SKU exacto de `Catalogo` | `ABR-001` |
| `descripcion` | Nombre del insumo | `Disco de lija seco 127 mm Pferd grano 80 (velcro)` |
| `cantidad_estandar` | Consumo promedio estimado por 1 puerta | `4` (discos), `0.25` (galón), `0.33` (tubo Hi-Bond) |
| `unidad` | Unidad de consumo | `disco`, `pliego`, `unidad`, `galon` |
| `condicion` | Regla de aplicación automática | `SIEMPRE`, `SI_PLATINA`, `SI_ABATIBLE`, `POR_COLOR` |
| `origen_dato` | Cómo se calibró el valor | `ESTIMADO_INICIAL`, `APRENDIDO_IA`, `VALIDADO_ADMIN` |
| `confianza` | Nivel de certeza (`BAJA`, `MEDIA`, `ALTA`) | `MEDIA` |
| `activo` | `SI` / `NO` | `SI` |
| `updated_at` | Fecha/hora última calibración | `2026-12-06 18:30:00` |
| `uid` | UUID de concurrencia optimista | `REC-a1b2c3d4` |

**Semilla inicial recomendada (`setupSDD018()`):**

| `modelo` | `sku` | `cantidad_estandar` | `unidad` | `condicion` | `origen_dato` |
| :--- | :--- | ---: | :--- | :--- | :--- |
| `*` | `ABR-001` | `4` | `disco` | `SIEMPRE` | `ESTIMADO_INICIAL` |
| `*` | `ABR-003` | `2` | `pliego` | `SIEMPRE` | `ESTIMADO_INICIAL` |
| `*` | `ABR-002` | `2` | `pliego` | `SIEMPRE` | `ESTIMADO_INICIAL` |
| `*` | `SEL-008` | `0.35` | `unidad` | `SI_PLATINA` | `ESTIMADO_INICIAL` |
| `*` | `PIN-031` | `0.25` | `unidad` | `POR_COLOR` | `ESTIMADO_INICIAL` |

*(Los valores iniciales son editables por Cristian y se irán refinando automáticamente con las preguntas diarias del Agente IA.)*

### 3.3 Nueva Hoja: `Agente_Preguntas_Aprendizaje` (Ciclo Diario de Mejora IA)

Almacena las preguntas concretas que genera el Agente IA al finalizar el día y las respuestas humanas que alimentan `Receta_Costeo_Puerta`, `Reglas_Aprendidas` y `BOM_Observaciones`.

| Columna | Descripción | Valores / Ejemplo |
| :--- | :--- | :--- |
| `pregunta_id` | PK secuencial (`PRG-YYYYMMDD-NN`) | `PRG-20261207-01` |
| `fecha_cierre` | Fecha de la jornada analizada (`yyyy-MM-dd`) | `2026-12-07` |
| `categoria` | Tipo de aprendizaje | `COSTEO_CONSUMIBLE`, `BOM_METAL`, `HERRAJE_ESTANDAR`, `PRECIO_FALTANTE`, `DESVIACION_STOCK` |
| `puerta_id` | Puerta relacionada (opcional) | `DEC-10-13` |
| `sku_ref` | SKU involucrado (opcional) | `ABR-001` |
| `contexto_datos` | Evidencia numérica resumida que disparó la pregunta | `Hoy se fabricaron 3 puertas y Taller sacó 18 discos ABR-001 (6/puerta vs receta 4/puerta).` |
| `pregunta` | Pregunta breve y directa en español | `¿Subimos el consumo estándar de ABR-001 de 4 a 6 discos por puerta para costeo?` |
| `opciones_json` | JSON con 2–4 botones de respuesta rápida | `[{"label":"Sí, subir a 6","action":"UPDATE_RECETA","value":6},{"label":"Mantener en 4","action":"KEEP"},{"label":"Ajustar a 5","action":"UPDATE_RECETA","value":5}]` |
| `estado` | Ciclo de vida | `PENDIENTE`, `RESPONDIDA`, `DESCARTADA`, `EXPIRADA` |
| `respuesta_usuario` | Opción elegida o texto libre de Cristian/maestro | `Sí, subir a 6` |
| `accion_aplicada` | Efecto trazable ejecutado en el libro | `Receta REC-0001 actualizada a 6; regla REG-042 creada` |
| `respondido_por` | Usuario que respondió | `cristian` |
| `respondido_en` | Timestamp de respuesta | `2026-12-07 19:05:12` |
| `uid` | UUID | `PRG-9f8e7d6c` |

---

## 4. Cálculo de Costeo Real Estimado por Puerta

Al consultar el costeo de una puerta (`costeo.porPuerta`), el backend calcula en tiempo real sin modificar stock:

1. **Valoración unitaria por SKU:** Se toma `Catalogo!V` (`Costo unit. valoración $`, que prioriza `PMP $` y usa `Precio ref. neto $` como respaldo). Si un SKU tiene costo `0`, se marca en `alertas_sin_precio[]` (esto mismo alimenta una pregunta del Agente al cierre del día).
2. **Desglose en 3 subtotales:**
   - `costo_metales`: suma de líneas activas en `Req_Metales` con `capa = 'METAL'`.
   - `costo_herrajes`: suma de líneas activas en `Req_Metales` con `capa IN ('HERRAJE', 'PINTURA_ESPECIAL')`.
   - `costo_consumibles_est`: suma automática desde `Receta_Costeo_Puerta` filtrando por `modelo` (o fallback `*`) y condiciones de la puerta en `AgendaDePuertas`:
     - `SIEMPRE`: aplica siempre.
     - `SI_PLATINA`: aplica si `AgendaDePuertas.Platina` indica que lleva platina (no vacío y distinto de `NO`).
     - `SI_ABATIBLE`: aplica si `Modelo` / `Posición` / `Notas Técnicas` indica abatible.
     - `POR_COLOR`: mapea `AgendaDePuertas.Color` al SKU de pintura correspondiente (o usa el default `PIN-031` si es negro mate), **excepto** si la puerta ya tiene una línea manual `PINTURA_ESPECIAL` en Capa 2 (evita duplicar pintura en el costeo).
3. **Total por puerta y por unidad:**
   - `costo_directo_total = costo_metales + costo_herrajes + costo_consumibles_est`
   - Si `AgendaDePuertas.Unidades > 1`, devolver tanto el total de la orden como `costo_por_unidad = costo_directo_total / unidades`.

---

## 5. Motor de Aprendizaje Diario del Agente IA (Cierre de Jornada)

### 5.1 Disparo (Trigger + Manual)
- **Trigger automático:** `installDailyLearningTrigger()` programa la ejecución diaria a las **18:30** (`America/El_Salvador`) llamando a `ejecutarCierreAprendizajeDiario_()`.
- **Disparo manual:** Endpoint `agente.aprendizaje.ejecutarCierre` (botón `"Ejecutar cierre IA de hoy"` en la UI) con idempotencia por fecha para evitar preguntas duplicadas el mismo día.

### 5.2 Pipeline de Análisis al Finalizar el Día
1. **Recolección de evidencia del día (`hoy`):**
   - Puertas en fabricación o marcadas terminadas hoy (`AgendaDePuertas` + `Req_Metales` actualizados hoy).
   - Salidas reales registradas hoy en `MOVIMIENTOSInsumosOperativo` (excluyendo `Entrada (Compra)` y ajustes administrativos).
   - Receta actual en `Receta_Costeo_Puerta` y reglas activas en `Reglas_Aprendidas`.
   - SKUs usados en puertas hoy con `Costo unit. valoración $ = 0` en `Catalogo`.
2. **Detección determinística de señales (antes de llamar al LLM):**
   - **Señal A (Desviación de consumibles):** Si `(salidas_reales_hoy / puertas_fabricadas_hoy)` difiere en `>= 25%` respecto a `Receta_Costeo_Puerta.cantidad_estandar` para `ABR-001`, `ABR-002`, `ABR-003`, `SEL-008` o `PIN-*`.
   - **Señal B (Patrón de herraje / metal repetido):** Si en `>= 2` puertas del mismo `modelo` se agregó manualmente el mismo `HER-*` o `MET-*` que no estaba en `BOM_Puertas`.
   - **Señal C (Hueco de costeo):** Si una puerta en fabricación tiene líneas sin costo unitario (`$0.00`) en `Catalogo`, impidiendo cerrar su costo real.
   - **Señal D (Inconsistencia de atributos):** Si `AgendaDePuertas.Cerradura` o `Haladera` indica un accesorio que no fue asignado en Capa 2 (`Req_Metales`).
3. **Síntesis con Agente IA (Groq / fallback determinístico):**
   - Se envía el resumen compacto de señales + `Agente_Habilidades` + `Reglas_Aprendidas` activas al motor IA para redactar **entre 1 y 5 preguntas máximo por día**, priorizadas por impacto económico.
   - Si la API de Groq no responde o excede timeout, un generador determinístico crea las preguntas directamente desde las Señales A–D (cero fallos silenciosos).
   - Cada pregunta incluye `opciones_json` con acciones estructuradas (`UPDATE_RECETA`, `ADD_REGLA`, `ADD_BOM_OBS`, `KEEP`, `DISMISS`).
4. **Cierre del ciclo (cuando Cristian o el maestro responde):**
   - Endpoint `agente.aprendizaje.responder` valida la respuesta y ejecuta la acción correspondiente:
     - `UPDATE_RECETA`: actualiza `cantidad_estandar`, sube `origen_dato = 'APRENDIDO_IA'`, `confianza = 'ALTA'` en `Receta_Costeo_Puerta`.
     - `ADD_REGLA`: inserta una nueva regla activa en `Reglas_Aprendidas` (respetando el esquema existente).
     - `ADD_BOM_OBS`: registra observación validada en `BOM_Observaciones`.
   - Registra evento de auditoría en `Log_Agente_Eventos`.
   - **Nunca** toca `MOVIMIENTOSInsumosOperativo` ni modifica stock.

---

## 6. Contratos de API (Backend `Code.gs` v4.8.0.0)

Mantener todos los endpoints `reqmetal.*` existentes funcionando sin cambios de firma; agregar los campos opcionales y nuevos endpoints:

| Acción (`action`) | Método lógico | Descripción |
| :--- | :--- | :--- |
| `reqmetal.upsert` *(extendido)* | Write | Acepta `linea.capa` (`METAL`, `HERRAJE`, `PINTURA_ESPECIAL`). Default `'METAL'`. **Nunca descuenta stock.** |
| `reqmetal.saveBatch` *(extendido)* | Write | Permite guardar mezcla de metales y herrajes en lote por puerta. **Nunca descuenta stock.** |
| `costeo.porPuerta` *(nuevo)* | Read | Recibe `puerta_id`. Devuelve desglose de 3 capas (`metales`, `herrajes`, `consumibles_est`), `costo_directo_total`, `costo_por_unidad` y `alertas_sin_precio`. |
| `costeo.resumenFabricacion` *(nuevo)* | Read | Devuelve tabla de costeo estimado de todas las puertas activas (`POR FABRICAR` / `EN FABRICACIÓN`). |
| `costeo.receta.list` *(nuevo)* | Read | Lista `Receta_Costeo_Puerta` para consulta y edición por admin. |
| `costeo.receta.upsert` *(nuevo)* | Write (Admin) | Crea/edita una fila de consumo estándar en `Receta_Costeo_Puerta`. |
| `agente.aprendizaje.list` *(nuevo)* | Read | Lista preguntas de `Agente_Preguntas_Aprendizaje` filtrables por `estado` (`PENDIENTE`, `RESPONDIDA`) y rango de fechas. |
| `agente.aprendizaje.ejecutarCierre` *(nuevo)* | Write (Admin) | Ejecuta el análisis diario de cierre de jornada y genera hasta 5 preguntas nuevas sin duplicar las del mismo día. |
| `agente.aprendizaje.responder` *(nuevo)* | Write (Admin/Maestro) | Guarda la respuesta del usuario, aplica automáticamente la mejora en `Receta_Costeo_Puerta` / `Reglas_Aprendidas` / `BOM_Observaciones` y registra en `Log_Agente_Eventos`. |

---

## 7. Diseño de Interfaz (React Frontend)

### 7.1 Evolución de la pantalla `Metales / Puerta` → `Materiales y Costeo / Puerta`
1. **Selector con filtro de capa en el DataGrid:** Chips rápidos `Metales (MET)` | `Herrajes (HER)` | `Pintura Especial (PIN)` | `Todos` para asignar sin perder la velocidad actual.
2. **Badge de seguridad visible:** Leyenda discreta junto al botón Guardar: *"Planeación y costeo — no genera salida de inventario"*.
3. **Tarjeta colapsable `Costeo Real Estimado de la Puerta`:**
   - Muestra en tiempo real: **Metales `$X`** + **Herrajes `$Y`** + **Consumibles Estándar (Automático) `$Z`** = **Costo Directo Total `$T`**.
   - Permite desplegar el detalle de los consumibles estándar (`ABR-001`, `ABR-002`, `ABR-003`, `SEL-008`, `PIN-*`) marcados con etiqueta `AUTO · SOLO COSTEO` (sin inputs obligatorios).
   - Alerta en ámbar si algún SKU tiene costo `$0.00` en `Catalogo`.

### 7.2 Nueva Sección: `Aprendizaje IA (Preguntas del Día)`
Ubicada en el menú lateral bajo `CONTROLAR` (con badge numérico rojo/ámbar cuando existan preguntas `PENDIENTE`):
- **Encabezado:** Botón `"Ejecutar cierre de hoy"` + contador de reglas aprendidas y recetas calibradas.
- **Tarjetas de preguntas pendientes (máx. 5/día):**
  - Muestra categoría, evidencia numérica (`contexto_datos`) y la pregunta clara.
  - Botones de **1 clic** generados desde `opciones_json` + opción `"Responder con nota propia"` + `"Descartar"`.
  - Al responder, feedback inmediato mostrando qué aprendió el sistema (ej. *"Receta de ABR-001 actualizada a 6 discos/puerta"*).
- **Pestaña secundaria `Receta de Costeo Estándar`:** Tabla editable por admin para ajustar manualmente cualquier consumible estándar por modelo.

---

## 8. Plan de Implementación y Criterios de Aceptación (Antigravity)

### Orden de ejecución recomendado
1. **Fase 1 (Sheets + Setup):** Crear `setupSDD018()` que agrega las 3 columnas a `Req_Metales`, crea `Receta_Costeo_Puerta` (con la semilla inicial) y `Agente_Preguntas_Aprendizaje`, y registra ambas en `SCHEMA`.
2. **Fase 2 (Backend Costeo + Extensión `reqmetal`):** Extender `handleReqMetalUpsert_` / `handleReqMetalSaveBatch_` con `capa` y construir `costeo.porPuerta`, `costeo.resumenFabricacion`, `costeo.receta.*`.
3. **Fase 3 (Backend Aprendizaje Diario IA):** Implementar `ejecutarCierreAprendizajeDiario_()`, `agente.aprendizaje.*` e `installDailyLearningTrigger()` (18:30 `America/El_Salvador`).
4. **Fase 4 (Frontend React):** Actualizar vista `Materiales y Costeo / Puerta` + agregar módulo `Aprendizaje IA (Preguntas del Día)` y tab de `Receta de Costeo`.

### Criterios de Aceptación Obligatorios (Checklist de QA)
- [ ] **CA-01 (Invariante de Stock):** Guardar 10 líneas (metales + herrajes) en `DEC-10-13` y consultar `costeo.porPuerta` produce **0 filas nuevas** en `MOVIMIENTOSInsumosOperativo` y mantiene `Catalogo!R` intacto.
- [ ] **CA-02 (Capa 2 Herrajes):** Se pueden asignar `HER-007`, `HER-009`, `HER-010`, `HER-016`, `HER-017` y `HER-004` a una puerta, verlos en `Individual` y en `Consolidado` para compra/picking.
- [ ] **CA-03 (Capa 3 Costeo Automático):** `costeo.porPuerta` incluye automáticamente `ABR-001`, `ABR-002`, `ABR-003`, `SEL-008` (solo si lleva platina) y pintura estándar sin requerir captura manual.
- [ ] **CA-04 (Aprendizaje Diario):** `agente.aprendizaje.ejecutarCierre` genera preguntas reales basadas en movimientos y puertas del día (máx. 5, idempotente por fecha) y funciona incluso si Groq falla (fallback determinístico).
- [ ] **CA-05 (Cierre de Ciclo):** Responder una pregunta `UPDATE_RECETA` actualiza `Receta_Costeo_Puerta` y recalcula inmediatamente el costo estimado de las puertas.
- [ ] **CA-06 (Cero `#ERROR!` por Locale):** Ninguna fórmula escrita por `setupSDD018()` o `Code.gs` produce `#ERROR!`, `#REF!` ni `#NAME?` en Google Sheets ni al exportar a `.xlsx`.
