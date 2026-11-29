# SDD-014 — Compras por Producción con Aprendizaje Cerrado (DICORMS v4.4 — FINAL)

| Campo | Valor |
|---|---|
| **Proyecto** | GRUPO DECORM — Sistema Maestro Unificado (React 19 + Vite + Tailwind v4 + Google Apps Script + Google Sheets) |
| **Versión / Fecha** | **2.0 (FINAL — Aprobado para Producción)** · 2026-11-29 |
| **Depende de** | SDD-010 (Forecast/Revisión Periódica), SDD-011 (Motor Transaccional `_TXN`), SDD-012 (PMP Perpetuo y DTE), SDD-013 (Control de Compras v4.3) |
| **Implementación Backend** | `dicorms_backend_unificado_v4.4.js` (sintaxis y pruebas unitarias verificadas) |
| **Persistencia** | Libro único `DECORM_GROUP_v4` (sin libro separado de Kardex) |
| **Estado** | **CERRADO / LISTO PARA PRODUCCIÓN** — Decisiones `D-1` a `D-6` resueltas (§13) |

---

## 1. Propósito y Alcance

Cerrar el ciclo completo de abastecimiento de **GRUPO DECORM**: **Programa de puertas → Solicitud semanal (`SOL-26-NNN`) → Recepción en bodega → Consumo ligado a puerta → Cierre semanal de error → Propuesta de ajuste con aprobación humana**, sin depender de IA externa ni romper el Libro Único de Inventario (`MOVIMIENTOSInsumosOperativo`).

**Dentro del alcance:**
- Generador automático de solicitud semanal (`solicitud.generar`) con soporte para **dos rondas de metales** (lunes 70 %, miércoles 30 % restante), rangos aceptables y bloqueos de calidad (`G-01` a `G-10`).
- Empaquetado de barras de 6 m (`empaquetarBarras_()`, *first-fit decreasing*) con aprovechamiento de retazos $\ge 0.30$ m.
- Regla `G-07` inteligente en salidas a taller (puerta obligatoria solo para `MET-*`, `HER-*`, `VID-*`, sin frenar consumibles generales).
- Recepción de solicitudes integrada directamente con `RecepcionesBodega` y el motor atómico `executeInventoryTx_`.
- Cierre semanal idempotente (`control.cerrarSemana`) que llena `Control_Error_Compras`, `Forecast_Feedback` y `BOM_Observaciones`, y genera propuestas de ajuste de receta (`aprenderBomPure_`) y tolerancia/colchón (`calcularToleranciaPure_`).

**Fuera del alcance:** contabilización automática en ERP externo, firma electrónica, consumo directo de API DTE del Ministerio de Hacienda y ruteo logístico.

---

## 2. Diagnóstico Base (As-Is) — Hallazgos a Depurar

| # | Hallazgo | Evidencia real en `DECORM_GROUP_v4` | Impacto operativo |
|---|---|---|---|
| H-01 | Sin historial de error medido | `Forecast_Feedback` vacía; 73/73 pronósticos en confianza `BAJA`; salidas solo de 6 días | Imposible calibrar tolerancia estadística |
| H-02 | Stock sistema $\neq$ conteo físico | 22/23 SKUs contados difieren (`ABR-001`: 538 sistema vs. 125 conteo; `SEL-001`: 58 vs. 7) | Sugerencias opuestas (no comprar vs. pedir ~200–350) |
| H-03 | Metales en stock 0 y agrupados en `GEN-001` | 13/13 `MET-*` en 0; \$1,001.82 de noviembre cargados a `GEN-001` | Sobrecompra por stock invisible |
| H-04 | Receta oficial vacía | `BOM_Puertas` sin datos; 8 líneas en `Validacion_BOM_Maestro` en `PENDIENTE` | El motor no calcula demanda por puerta |
| H-05 | Salidas sin puerta vinculada | `ref_tipo = TALLER` en todas las salidas | No se mide consumo real por puerta |
| H-06 | Parámetros contradictorios | `README.md` decía `L=7` vs. `Forecast_Params` `L=2` | Colchón inflado hasta 3.5× |
| H-07 | Compras sin DTE o precio | 51/67 líneas con DTE `Pendiente`; 30 sin precio | PMP y costos subestimados |
| H-08 | Catálogo incompleto | 109/132 SKUs con costo \$0; 82 sin proveedor; 59 sin mínimo | Costos estimados irreales |
| H-09 | SKUs pedidos inexistentes | Tubo 3×1", tubo 3/4", tubo 2", varilla 5/8", bisagra 3/4×5", pintura ciruela | Quedan fuera del sistema |
| H-10 | Inconsistencias en hojas v4.3 | `SEL-002` con colchón 2 pero texto "colchón 0"; `HER-007` vs. `HER-011` (WADFOW) | Compras con SKU equivocado |
| H-11 | Comparativo con fechas distantes | Lemus 10/08 vs. Didelco 27/11 (> 15 días de diferencia) | Ahorro engañoso si el acero cambió |
| H-12 | Cotizado $\neq$ comprado | Cotizaciones alternativas del mismo pedido; 41 tubos 4×2" fue solicitud, no compra | Error inflado si se confunden |
| H-13 | Puertas sin registrar | Fichas de Marissa Lobo (8/12) y Samuel Gómez (10/12) fuera de `AgendaDePuertas` | Demanda invisible |

---

## 3. Modelo de Datos Final (Sobre `DECORM_GROUP_v4`)

### 3.1 Hojas nuevas creadas automáticamente por `setupV4()` (v4.4)

1. **`Solicitudes_Cab`** (`pk: sol_id`, correlativo `SOL-26-NNN` en `_SEQ`):
   `sol_id`, `fecha`, `semana_iso`, `sede`, `estado` (`BORRADOR` / `APROBADA` / `ENVIADA` / `RECIBIDA PARCIAL` / `CERRADA` / `ANULADA`), `creada_por`, `aprobada_por`, `confianza` (`ALTA`/`MEDIA`/`BAJA`), `bloqueos`, `nota`, `uid`, `updated_at`.
2. **`Solicitudes_Det`** (`pk: uid`, `slotCols: ['sol_id', 'sku']`):
   `sol_id`, `linea`, `sku`, `descripcion`, `unidad`, `origen_demanda` (`FICHA` / `BOM` / `CONSUMO` / `MANUAL`), `cant_calculada`, `cant_solicitada`, `rango_min`, `rango_max`, `tolerancia_pct`, `puertas_ref`, `cubeta`, `stock_conciliado`, `en_transito`, `cant_recibida`, `estado_linea` (`PENDIENTE` / `PARCIAL` / `COMPLETA` / `NO LLEGO`), `uid`.
3. **`BOM_Observaciones`** (`pk: obs_id`, `slotCols: ['obs_id', 'sku']`):
   `obs_id`, `modelo`, `sku`, `puerta_sku`, `cantidad_real`, `m2`, `fecha`, `valida` (`SI`/`NO`), `motivo_descarte`.

> **Optimización arquitectónica:** No se crea una segunda tabla de recepciones. `recepcion.registrarSolicitud` escribe directo en `RecepcionesBodega` (usando `oc_id = sol_id`) y ejecuta el ingreso físico atómico en `MOVIMIENTOSInsumosOperativo` vía `executeInventoryTx_`.

### 3.2 Columnas complementarias en hojas existentes

- **`AgendaDePuertas`:** `ancho_m`, `alto_m`, `m2`, `lados_marco` (`3` o `4`), `cerradura_sku`, `haladera_sku`, `vidrio_sku`, `vidrio_m2`, `sede_fab` (catálogo cerrado `TALLERES_VALIDOS`).
- **`MOVIMIENTOSInsumosOperativo`:** `puerta_sku` / `ref_id` obligatorio cuando `tipo = 'Salida (Taller)'` y `sku` sea `MET-*`, `HER-*` o `VID-*`.
- **`BOM_Puertas`:** `base` (`PUERTA` / `M2` / `METROS`), `merma_pct`, `confianza`, `n_obs`, `sd`, `fecha_aprobacion`, `aprobado_por`.

### 3.3 Parámetros oficiales consolidados (`Forecast_Params` + `SDD014_DEFAULTS`)

| Clave | Valor oficial | Regla |
|---|---|---|
| `REVISION_DIAS` | **6** | Semana operativa lunes–sábado |
| `LEAD_TIME_DEFAULT` | **2** | Didelco, Lemus y Freund entregan en 1–2 días en Sonsonate |
| `SEGURIDAD_DIAS` | **2** | Base inicial para consumibles Cubeta B |
| `FACTOR_APRENDIZAJE` | **0.20** | Peso EMA para `Consumption_Learning` y `aprenderBomPure_()` |
| `TOL_PISO_FICHA` / `TOL_PISO_VIDRIO` | **0** / **0.05** | Herrajes sin margen; vidrio ±5 % corte |
| `TOL_PISO_METAL` / `TOL_INICIAL_METAL` | **0.25** / **0.50** | Metales bajan de ±50 % a ±25 % tras `MIN_SEMANAS_BANDA = 4` |
| `TOL_PISO_CONSUMIBLE` / `TOL_INICIAL_CONSUMIBLE` | **0.25** / **0.40** | Consumibles bajan de ±40 % a ±25 % |
| `MIN_OBS_APRENDER` | **3** | Mínimo de observaciones válidas para proponer cambio de BOM |
| `UMBRAL_APROBACION` | **0.15** | Cambio relativo $> 15\%$ exige aprobación `admin` en `BomAprobarModal` |
| `BLOQUEO_DIF_CONTEO` | **0.20** | Diferencia $> 20\%$ entre stock sistema y conteo activa `G-01` |
| `RONDA1_PCT` | **0.70** | Lunes se pide 70 % de metales; miércoles el 30 % restante recalculado |
| `DESPERDICIO_BARRA_PCT` / `LARGO_BARRA_DEFAULT_M` | **0.05** / **6.0** | Corte de barras y aprovechamiento de retazos $\ge 0.30$ m |

---

## 4. Reglas de Negocio y Algoritmos Implementados (`v4.4`)

1. **Puertas que compran (`R-01`):** solo `Programado` o `Por fabricar` con `medidas` completas y sede coincidente. `En confirmación`, `Entregada`, `Cancelada` y puertas en proceso quedan fuera.
2. **Resolución de receta (`R-02`):** fila específica del `modelo` anula la receta general `*` para ese SKU (poner `0` en la fila del modelo excluye el SKU).
3. **Empaquetado de barras (`empaquetarBarras_()`):** ordena las piezas de la semana de mayor a menor y las asigna a barras de 6.0 m reutilizando sobrantes $\ge 0.30$ m (`barras_pedir = ceil(barras_base × 1.05)`). Ejemplo verificado en pruebas unitarias: marco `1.99 × 1.20 m` con 3 lados = 5.18 m (**1 barra**, retazo 0.82 m); con 4 lados = 6.38 m (**2 barras**).
4. **Aprendizaje de receta (`aprenderBomPure_()`):**
   - Si `sku` inicia con `HER-`, omite aprendizaje (siempre manda la ficha).
   - Si `n < 3`, conserva la receta actual del maestro.
   - Si `n >= 3`, calcula `nueva = actual > 0 ? actual*(1-f) + media*f : media`.
   - Protegido contra división por cero (`media === 0` o `actual === 0`).
   - Si `|nueva/actual - 1| > 0.15`, marca `requiereAprobacion = true` (nunca modifica `BOM_Puertas` sin aprobación humana).
5. **Tolerancia y colchón adaptativo (`calcularToleranciaPure_()`):**
   - Con `< 4` semanas usa tolerancia inicial (`±50%` metales, `±40%` consumibles).
   - Con $\ge 4$ semanas usa `max(piso, 1.65 × sd(errores))`.
   - Solo en Cubeta B (`B_MIN_MAX`): si faltó en las últimas 2 semanas propone `+1 día` (máx. 7); si sobró $> 30\%$ tres semanas seguidas propone `-1 día` (mín. 0).
   - Si `|sesgo| > 15%` durante 3 semanas, emite `alerta_sesgo = true`.
6. **Cierre semanal idempotente (`control.cerrarSemana`):**
   - Consolida compras y salidas de los últimos 7 días por cada SKU en `Politica_SKU`.
   - Verifica llave `semana_iso|sku` para no duplicar registros si se reejecuta.
   - Dispara `fcRunWeeklyFeedback_()` para poblar `Forecast_Feedback` y devuelve `propuestas_tolerancia` pendientes de revisión.

---

## 5. Bloqueos de Calidad de Datos (`calidad.bloqueos`)

| Código | Severidad | Condición | Acción en UI |
|---|---|---|---|
| **G-01** | `BLOQUEO` | Diferencia stock sistema vs. conteo $> 20\%$ | Exige conteo físico y conciliación antes de aprobar |
| **G-02** | `ADVERTENCIA` | SKU `MET-*` sin conteo físico registrado | Pedir conteo rápido de barras en piso |
| **G-03** | `ADVERTENCIA` | Receta en `Validacion_BOM_Maestro` en `PENDIENTE` | Baja confianza a `BAJA` y mantiene banda inicial ±50 % |
| **G-04** | `BLOQUEO` | Puerta activa sin `medidas` o sin `cerradura` | Excluye puerta de la solicitud y la lista en panel |
| **G-05** | `BLOQUEO` | SKU de receta (`NUEVO-*`) no existe en `Catalogo` | Bloquea línea y muestra botón para crear SKU |
| **G-06** | `BLOQUEO` | SKU duplicado en método BOM y CONSUMO | Bloquea guardado de política |
| **G-07** | `BLOQUEO` | `Salida (Taller)` de `MET-*`/`HER-*`/`VID-*` sin `puerta_sku` | Rechaza guardado (`VALIDATION`) en `createMovimiento_()` |
| **G-09** | `ADVERTENCIA` | Precio unitario $\$0$ en `Politica_SKU` | Marca costo estimado incompleto |
| **G-10** | `ADVERTENCIA` | Comparativo Didelco vs. Lemus con fechas $> 15$ días | Muestra etiqueta `"No comparable"` |

**Confianza de la solicitud:** `BAJA` si hay bloqueos críticos (`> 0`), `MEDIA` si solo hay advertencias, `ALTA` si hay 0 bloqueos y 0 advertencias.

---

## 6. Contrato de API v4.4 y Matriz RBAC

| Acción (`action`) | `admin` | `compras` | `bodega` | `taller` | `lectura` | Descripción |
|---|:-:|:-:|:-:|:-:|:-:|---|
| `solicitud.generar` | ✔ | ✔ | — | — | — | Genera borrador `SOL-26-NNN` (`{ semana_iso, sede, ronda }`) |
| `solicitud.list` / `solicitud.get` | ✔ | ✔ | ✔ | — | ✔ | Lista o consulta cabecera + líneas |
| `solicitud.update` / `solicitud.enviar` | ✔ | ✔ | — | — | — | Edita borrador o envía (marca en tránsito) |
| `solicitud.aprobar` | ✔ | — | — | — | — | Aprueba solicitud semanal |
| `recepcion.registrarSolicitud` | ✔ | ✔ | ✔ | — | — | Recibe líneas contra `sol_id` → `RecepcionesBodega` + Kardex |
| `control.cerrarSemana` | ✔ | — | — | — | — | Ejecuta cierre semanal idempotente + propuestas |
| `tolerancia.get` | ✔ | ✔ | ✔ | — | ✔ | Devuelve banda, sesgo y colchón propuesto por SKU |
| `calidad.bloqueos` | ✔ | ✔ | — | — | ✔ | Lista bloqueos `G-01` a `G-09` |
| `bom.observaciones.list` | ✔ | ✔ | — | — | ✔ | Consulta observaciones reales por puerta |

---

## 7. Integración en `UI_REACT`

1. **`SolicitudesView.jsx` (nueva vista en Abastecer):** selector `semana_iso`, `sede` y `ronda (1/2)`; botón **`[Generar solicitud de la semana]`** usando `useIdempotentSubmit`; tabla con `cant_calculada`, `rango_min–rango_max`, `origen_demanda`, `puertas_ref` y badge de confianza; botones `[Aprobar]`, `[Enviar]` y `[Registrar recepción]`.
2. **`SolicitudBloqueosPanel.jsx`:** banner colapsable en la parte superior de `SolicitudesView` alimentado por `calidad.bloqueos` con enlaces directos a `ConciliacionView`, `CatalogoView`, `PuertasView` y `BomValidadorView`.
3. **Extensión de `ControlErrorView.jsx`:** agregar botón **`[Ejecutar cierre semanal]`** (`admin`, llama `control.cerrarSemana`) y mostrar panel de propuestas de ajuste de colchón devueltas por `tolerancia.get`.
4. **Extensión de `MovimientosView.jsx`:** mostrar selector obligatorio `Puerta (SKU)` automáticamente cuando `tipo === 'Salida (Taller)'` y el SKU seleccionado empiece con `MET-`, `HER-` o `VID-`.

---

## 8. Decisiones Cerradas (D-1 a D-6)

| ID | Decisión | Resolución oficial v4.4 |
|---|---|---|
| **D-1** | Parámetros oficiales | **`REVISION_DIAS = 6`**, **`LEAD_TIME_DEFAULT = 2`** (corregir `L=7` en `README.md`). |
| **D-2** | Unidad de metales | **Híbrido:** `PUERTA / M2` en arranque inmediato; `empaquetarBarras_()` (metros) en los 3 tubos caros (`MET-001`, `NUEVO-001`, `MET-009`). |
| **D-3** | Aprobación de receta | Maestro valida → `compras` aprueba cambios $\le 15\%$ → `admin` aprueba cambios $> 15\%$. |
| **D-4** | Pisos de tolerancia | Herrajes ±0 %, vidrio ±5 %, metales ±25 % (inicio ±50 %), consumibles ±25 % (inicio ±40 %). |
| **D-5** | Stock negativo | **`TRUE`** (bloqueado con `422 INSUFFICIENT_STOCK`; `offline_override` solo para emergencias en obra). |
| **D-6** | Sede de fabricación | Obligatoria con catálogo cerrado `TALLERES_VALIDOS` (`Sonsonate`, `Santa Ana`, `Taller Central`). |

---

## 9. Criterios de Aceptación y Metas a 8 Semanas

- **Pruebas unitarias verificadas en Node.js (`v4.4`):** empaquetado 3 lados (1 barra) vs. 4 lados (2 barras), bloqueo de auto-aprendizaje en `HER-*`, disparo de `requiereAprobacion` en cambios $> 15\%$, subida de colchón `+1` ante faltante y bajada `-1` ante 3 sobrantes $> 30\%$.
- **Metas operativas a 8 semanas:** faltantes `< 5%` de líneas · sobrantes `> 30%` en `< 20%` · sesgo oscilando alrededor de `0` · salidas `MET/HER/VID` con `puerta_sku` $\ge 95\%$ · diferencia stock vs. conteo $\le 10\%$.
