# SDD-014 — Compras por producción con aprendizaje (Programa de puertas → Solicitud semanal → Cierre de error)

| Campo | Valor |
|---|---|
| Proyecto | GRUPO DECORM – Sistema Maestro Unificado (React + Apps Script + Google Sheets) |
| Versión / fecha | 1.0 · 2026-11-29 |
| Depende de | SDD-010 (Forecast/Revisión periódica), SDD-013 (Control de compras v4.3), `DICORMS_GROUP_v4_1.xlsx` (libro unificado) |
| Estado | Propuesto — requiere decisiones D-1…D-6 (§14) |
| Objetivo | Que la UI calcule la solicitud semanal de materiales a partir de las puertas programadas, mida su propio error y **ajuste recetas, colchones y tolerancias con aprobación humana**, para reducir compras de menos (paros) y de más (capital inmovilizado). |

---

## 1. Propósito y alcance

Hoy las solicitudes de materiales se hacen en papel ("Solicitud de emergencia") con cantidades estimadas a ojo, y el sistema no puede decir si se compró de más o de menos. Este SDD cierra el ciclo **pedir → recibir → consumir por puerta → medir error → ajustar**.

**Dentro del alcance:** generador de solicitud semanal; receta (BOM) por modelo con base PUERTA / M² / METROS y despiece por barras; recepción de solicitudes; consumo ligado a puerta; cierre semanal automático (Control_Error + Forecast_Feedback); aprendizaje de receta, colchón y tolerancia con aprobación; bloqueos de calidad de datos; exportación de la solicitud en el formato físico vigente.
**Fuera del alcance:** contabilización automática, firma electrónica, importación de DTE vía API del MH, optimización de rutas de entrega.

---

## 2. Diagnóstico de partida (as-is) — evidencia del libro unificado

| # | Hallazgo | Evidencia | Impacto |
|---|---|---|---|
| H-01 | El motor no tiene error medido | `Forecast_Feedback` vacía; 73 de 73 pronósticos con confianza **BAJA**; salidas solo del 17 al 24/11 (6 días) | No se puede calcular tolerancia estadística |
| H-02 | Stock de sistema ≠ conteo físico | 22 de 23 SKUs contados difieren. ABR-001: sistema 538 vs conteo 125 (21/11); SEL-001: 58 vs 7. El Catálogo muestra 538 y el motor usa 125 | Resultados opuestos (no comprar vs comprar ≈350) |
| H-03 | Metales con stock 0 en sistema | 13 de 13 SKUs `MET-*` con stock 0; $1,001.82 de metales de noviembre registrados como `GEN-001` ($409.17, $415.39, $177.26) | Sobrecompra por stock "inexistente" |
| H-04 | Receta oficial vacía | `BOM_Puertas` solo encabezados; `Validacion_BOM_Maestro`: 8 líneas, todas PENDIENTE | El pronóstico no recibe demanda por puerta |
| H-05 | Ninguna salida ligada a puerta | `ref_tipo` = TALLER en todas; 97 de 115 salidas válidas van a "Sonsonate" | No se puede calcular consumo por puerta |
| H-06 | Parámetros contradictorios | README: R=6, L=7 · `Forecast_Params`: REVISION_DIAS=7, LEAD_TIME_DEFAULT=2 | Colchón hasta 3× distinto según la fuente |
| H-07 | Compras sin trazabilidad | 51 de 67 líneas con DTE "Pendiente"; 30 con FALTA PRECIO; 21 líneas `GEN-*` con proveedor "Por asignar" | Costos y precios de referencia incompletos |
| H-08 | Catálogo incompleto | 109 de 132 SKUs con costo 0; 82 sin proveedor; 59 sin mínimo; 13 equivalencias "POR CONFIRMAR" | Costos estimados subestimados |
| H-09 | SKUs que se piden y no existen | Tubo 3x1, tubo ¾, tubo 2″, varilla 5/8, hierro cuadrado 3/8, lámina 4x8, bisagra ¾×5, pintura ciruela | Fuera del pronóstico |
| H-10 | Inconsistencias en hojas nuevas | `Politica_SKU`: SEL-002 con colchón 2 pero texto "colchón 0"; HER-007 (LL-M) con confianza ALTA aunque las fichas piden WADFOW (HER-011); HER-010/MET-007/MET-008 con descripción distinta al Catálogo | Compras con SKU equivocado |
| H-11 | Comparativo de precios mezcla fechas | `Metales_Precios_Ref`: Lemus MET-001 del 10/08 vs Didelco del 27/11 (Didelco pasó de $16.00 a $21.53 entre el 7 y 27/11) | "Ahorro" no válido |
| H-12 | Cotizado ≠ comprado | Cotizaciones alternativas del mismo pedido (19 y 20/08); el ejemplo de 41 tubos 4x2 es lo **solicitado** el 21/11, mientras lo cotizado en noviembre fue 16 + 3 | Error inflado en el ejemplo |
| H-13 | Puertas sin registrar | Fichas de Lobo (8/12) y Gomez (10/12) no están en `AgendaDePuertas` | Demanda invisible |

---

## 3. Principios de diseño

1. **Aprender = ciclo cerrado**, no IA. Se reutiliza el EMA existente (`FACTOR_APRENDIZAJE`) y los umbrales `CONF_*`.
2. **Nada se aplica solo** en herrajes ni cuando el cambio supera el umbral de aprobación.
3. **Datos limpios o no hay cálculo**: si el dato falla un bloqueo (§9), la solicitud se genera como *borrador con advertencia*, nunca silenciosamente.
4. **Asimetría de costos:** quedarse corto cuesta un viaje y un retraso; sobrar cuesta capital. La política (cubeta A/B) y la tolerancia la reflejan.
5. **Trazabilidad:** cada línea de solicitud conserva *por qué* se pidió (ficha, receta, consumo) y de qué puertas viene.

---

## 4. Modelo de datos (cambios sobre el libro unificado)

### 4.1 Hojas nuevas
**`Solicitudes_Cab`**: `sol_id` (SOL-26-NNN, contador en `_SEQ`) · `fecha` · `semana_iso` · `sede` · `estado` (Borrador / Aprobada / Enviada / Recibida parcial / Cerrada / Anulada) · `creada_por` · `aprobada_por` · `confianza` (ALTA/MEDIA/BAJA) · `bloqueos` (texto) · `nota` · `uid` · `updated_at`

**`Solicitudes_Det`**: `sol_id` · `linea` · `sku` · `descripcion` · `unidad` · `origen_demanda` (FICHA / BOM / CONSUMO / MANUAL) · `cant_calculada` · `cant_solicitada` · `rango_min` · `rango_max` · `tolerancia_pct` · `puertas_ref` (lista de SKU puerta) · `cubeta` · `stock_conciliado` · `en_transito` · `cant_recibida` · `estado_linea` (Pendiente / Parcial / Completa / No llegó) · `uid`

**`BOM_Piezas`** (despiece): `modelo` · `tipo_puerta` · `sku` · `pieza` (marco-vertical, travesaño, hoja…) · `largo_m` · `cantidad` · `aplica_si` (p. ej. `lados_marco=4`) · `version`

**`BOM_Observaciones`**: `obs_id` · `modelo` · `sku` · `puerta_sku` · `cantidad_real` · `m2` · `fecha` · `valida` (SI/NO) · `motivo_descarte`

### 4.2 Columnas nuevas en hojas existentes
| Hoja | Columna | Regla |
|---|---|---|
| `BOM_Puertas` | `base` (PUERTA / M2 / METROS), `merma_pct`, `confianza`, `n_obs`, `sd`, `fecha_aprobacion`, `aprobado_por` | `modelo='*'` aplica a todos **salvo** modelos con fila propia del mismo SKU (la fila del modelo reemplaza a `*`; cantidad 0 anula) |
| `AgendaDePuertas` | `ancho_m`, `alto_m`, `m2` (calculado), `lados_marco` (3/4), `cerradura_sku`, `haladera_sku`, `vidrio_sku`, `vidrio_m2`, `sede_fab` | `m2` obligatorio para generar solicitud |
| `MOVIMIENTOSInsumosOperativo` | `puerta_sku` | **Obligatorio** si `ref_tipo='PUERTA'`; insumos de producción no pueden guardarse con `ref_tipo='TALLER'` genérico |
| `Compras` | `sol_id`, `linea_sol` | Une la compra con la solicitud |
| `Politica_SKU` | `min_unid`, `max_unid`, `tol_piso`, `banda_actual`, `sesgo`, `n_semanas` | Alimentadas por el cierre semanal |
| `Catalogo` | `unidad_compra`, `m_por_barra` (6.00 en tubos/varillas), `alias` | Para convertir metros a barras |

### 4.3 Parámetros nuevos (`Forecast_Params`)
| Clave | Valor inicial | Nota |
|---|---|---|
| `TOL_PISO_FICHA` | 0 | Herrajes y accesorios que salen de la ficha |
| `TOL_PISO_VIDRIO` | 0.05 | Merma de corte |
| `TOL_PISO_METAL` | 0.25 | Piso de la banda de metales (arranca en 0.50 hasta tener `MIN_SEMANAS_BANDA`) |
| `TOL_PISO_CONSUMIBLE` | 0.25 | Arranca en 0.40 |
| `TOL_INICIAL_METAL` / `TOL_INICIAL_CONSUMIBLE` | 0.50 / 0.40 | Mientras confianza = BAJA |
| `MIN_SEMANAS_BANDA` | 4 | Semanas cerradas para reducir banda |
| `MIN_OBS_APRENDER` | 3 | Observaciones válidas mínimas para ajustar receta |
| `UMBRAL_APROBACION` | 0.15 | Cambio relativo que exige aprobación |
| `BLOQUEO_DIF_CONTEO` | 0.20 | Diferencia stock sistema vs conteo que bloquea |
| `RONDA1_PCT` | 0.70 | Porción de metales que se pide el lunes |
| `COLCHON_MAX_DIAS` / `COLCHON_MIN_DIAS` | 7 / 0 | Límites del ajuste automático |
| `DESPERDICIO_BARRA_PCT` | 0.05 | Pérdida de corte en barras |

---

## 5. Reglas de negocio

| ID | Regla |
|---|---|
| R-01 | **Puertas que compran:** estado `Programado` o `Por fabricar`, con `sede_fab` y `m2` definidos. `En confirmación`, `Entregada`, `Cancelada` y puertas en proceso no generan compra (las "en proceso" ya retiraron material). |
| R-02 | **Resolución de receta:** para (modelo, sku) existe fila propia → usar solo esa; si no → usar `*`. Cantidad 0 en la fila del modelo anula el SKU para ese modelo. |
| R-03 | **Demanda por puertas:** `base=PUERTA`: `Σ puertas × cant × (1+merma)`; `base=M2`: `Σ m² × cant × (1+merma)`; `base=METROS`: ver R-05. Los herrajes (`origen=FICHA`) salen de `cerradura_sku` / `haladera_sku` / `vidrio_sku` de cada puerta, **sin merma**. |
| R-04 | **Un SKU usa un solo método** (BOM o CONSUMO); si aparece en ambos, el sistema bloquea guardar la política (G-06). |
| R-05 | **Despiece por barras:** para tubos y varillas se suman los metros de todas las piezas de las puertas de la semana y se empaquetan en barras de `m_por_barra` con *first-fit decreasing*, reutilizando retazos ≥ 0.30 m. `barras = barras_empaquetadas × (1 + DESPERDICIO_BARRA_PCT)` redondeado hacia arriba. No se calcula por puerta. |
| R-06 | **Consumo diario (consumibles):** tasa EMA existente en `Consumption_Learning`; horizonte `R + L` días operativos (lunes–sábado). |
| R-07 | **Stock de seguridad:** `SS = max(mín_catálogo si USAR_MINIMO_CATALOGO, Z_SERVICIO × σ_d × √(R+L), colchón_días × tasa)`. Cubeta A (≥ $15 o Clase A caro): colchón 0 salvo política explícita. |
| R-08 | **Necesidad neta:** `NN = demanda_puertas + tasa×(R+L) + SS − stock_conciliado − en_transito`. |
| R-09 | **Compra:** `0` si `NN ≤ 0`; si no `CEIL(NN / múltiplo) × múltiplo`. |
| R-10 | **Stock conciliado:** último conteo físico + movimientos posteriores. Si no hay conteo, el stock del sistema se marca *no conciliado* y la línea baja la confianza. |
| R-11 | **Rango aceptable:** `[cant × (1−tol), cant × (1+tol)]`, redondeado a la unidad de compra; en herrajes de ficha `rango = cantidad` (±0). |
| R-12 | **Dos rondas para metales:** lunes `RONDA1_PCT` de la cantidad; el miércoles se recalcula con el consumo real y se pide el resto. |
| R-13 | **Estado de línea:** Pendiente → Parcial (recibido < solicitado) → Completa → No llegó (cierre con 0). |
| R-14 | **Cotizado ≠ comprado:** un documento de proveedor solo cuenta como compra cuando se enlaza a `Compras` o tiene DTE. Las cotizaciones se guardan con `tipo='COTIZACION'` y no alimentan consumo ni error. |
| R-15 | **Precios:** siempre en neto sin IVA; el proveedor con IVA incluido (Lemus) se convierte con `÷ (1 + TASA_IVA)`. Toda comparación exige fechas de ambas cotizaciones con diferencia ≤ 15 días. |

### 5.1 Cubetas y tolerancias
| Tipo de artículo | Cubeta | Colchón | Tolerancia inicial → objetivo |
|---|---|---|---|
| Herrajes de ficha (cerradura, haladera, bisagras definidas) | A_POR_PUERTA | 0 | ±0 → ±0 |
| Vidrio a medida | A_POR_PUERTA | 0 | ±5 % → ±5 % |
| Metales (tubo, lámina, platina, varilla) | A_POR_PUERTA | 0 (1 barra si el proveedor no entrega el mismo día) | ±50 % → ±25 % |
| Consumibles con tasa (discos, lijas, wipe, sellador) | B_MIN_MAX | 3–5 días | ±40 % → ±25 % |
| Pocos datos (< 3 observaciones) | Por ficha | — | Sin banda; registrar 4 semanas |

---

## 6. Algoritmos

### 6.1 Generar solicitud (`solicitud.generar`)
```text
entrada: semana_iso, sede
1. puertas = Agenda donde estado ∈ {Programado, Por fabricar} y sede_fab = sede y fecha_entrega ≤ fin de semana + horizonte
2. por cada puerta:
     herrajes  ← cerradura_sku, haladera_sku, vidrio_sku (FICHA, ±0 / ±5 %)
     recetas   ← BOM_Puertas (R-02) → demanda por SKU (R-03)
     metros    ← BOM_Piezas (aplica_si evaluado con lados_marco) → lista de piezas
3. barras ← empaquetar(piezas) por SKU (R-05)
4. consumibles ← tasa × (R+L) + SS (R-06, R-07)
5. para cada SKU: NN (R-08) → compra (R-09) → rango (R-11)
6. bloqueos (§9) → confianza de la solicitud
7. guardar Solicitudes_Cab/Det en estado Borrador; devolver resumen + bloqueos
```

### 6.2 Empaquetado de barras (first-fit decreasing)
```js
function empaquetar(piezas, largoBarra, retazoMin){
  const ord = piezas.slice().sort((a,b)=>b.largo-a.largo);   // piezas en metros
  const barras = [];                                          // cada barra: {resto}
  for (const p of ord){
    let b = barras.find(x => x.resto >= p.largo - 1e-9);
    if (!b){ b = { resto: largoBarra }; barras.push(b); }
    b.resto -= p.largo;
  }
  const retazos = barras.map(b=>b.resto).filter(r=>r>=retazoMin);
  return { barras: barras.length, retazos };
}
// Ej.: marco 1.99×1.20 → 2×1.99 + 1.20 = 5.18 m → 1 barra (3 lados); con 4 lados 6.38 m → 2 barras
```

### 6.3 Aprendizaje de receta (cierre semanal)
```js
function aprenderBom(modelo, sku){
  const obs = BOM_Observaciones.filter(o => o.modelo===modelo && o.sku===sku && o.valida==='SI');
  const x = obs.map(o => base==='M2' ? o.cantidad_real/o.m2 : o.cantidad_real);
  const n = x.length, media = avg(x), sd = stdev(x);
  const actual = bomActual(modelo, sku), f = P('FACTOR_APRENDIZAJE');
  const nueva = n < P('MIN_OBS_APRENDER') ? actual : actual*(1-f) + media*f;
  const confianza = (n>=P('CONF_ALTA_OBS') && sd/media<=0.2) ? 'ALTA'
                  : (n>=P('CONF_MEDIA_OBS')) ? 'MEDIA' : 'BAJA';
  return { modelo, sku, actual, propuesta:nueva, n, sd, confianza,
           requiereAprobacion: Math.abs(nueva/actual-1) > P('UMBRAL_APROBACION') };
}
```
Una observación es **válida** si: la puerta está `Entregada`, todas las salidas del SKU tienen `puerta_sku`, no hay ajustes de conteo abiertos del SKU, y el valor no supera `ANOMALIA_FACTOR × media` (si lo supera: `valida='NO'`, motivo `ANOMALIA`).

### 6.4 Error semanal y tolerancia
```text
Compra ideal    = max(0, consumido + stock_min_objetivo − stock_inicial)
Error unidades  = comprado_real − compra_ideal            (+ compraste de más / − de menos)
Error %         = error / compra_ideal
Costo exceso    = max(0, error) × costo_unitario
Faltó material  = stock_final ≤ 0  o  días_sin_stock > 0
```
```js
function actualizarTolerancia(sku){
  const errs = ultimosErrores(sku, P('SEMANAS_ERROR')||8);     // error_pct por semana
  const n = errs.length, sd = stdev(errs), sesgo = avg(errs);
  const piso = PISO[cubetaDe(sku)];
  const banda = n < P('MIN_SEMANAS_BANDA') ? TOL_INICIAL[tipoDe(sku)]
              : Math.max(piso, P('Z_SERVICIO') * sd);
  let colchon = colchonActual(sku);
  if (faltoEnUltimas(sku, 2) >= 1) colchon = Math.min(colchon+1, P('COLCHON_MAX_DIAS'));
  else if (sobroMasDe30(sku, 3) === 3) colchon = Math.max(colchon-1, P('COLCHON_MIN_DIAS'));
  return { banda, sesgo, colchon, propuesta:true };           // se guarda como PROPUESTA
}
```
**Corrección de sesgo:** si `|sesgo| > 0.15` durante 3 semanas seguidas, se propone escalar la cantidad calculada por `1 − sesgo`.

### 6.5 Cierre semanal (trigger lunes, `DIA_FEEDBACK=1`)
1. Congelar semana anterior; verificar que cada salida de producción tenga `puerta_sku`.
2. Generar filas en `Control_Error_Compras` y `Forecast_Feedback` (consumo previsto vs real).
3. Generar `BOM_Observaciones` por puerta terminada.
4. Calcular propuestas (`aprenderBom`, `actualizarTolerancia`) → estado `PROPUESTA`.
5. Notificar en Dashboard: *N propuestas pendientes de aprobación*.

---

## 7. Contrato de API (se agregan a las acciones existentes)

| Acción | Roles | Descripción |
|---|---|---|
| `solicitud.generar {semana, sede}` | compras, admin | Crea borrador con líneas, rangos y bloqueos |
| `solicitud.list/get/update` | compras, admin | Consulta/edita cantidades (toda edición manual se marca `origen=MANUAL` y exige nota) |
| `solicitud.aprobar` / `solicitud.enviar` | admin / compras | Cambia estado; `enviar` marca líneas en tránsito |
| `solicitud.exportar {sol_id, formato}` | compras, bodega | `docx` / `pdf` en el formato físico "Solicitud de emergencia" (secciones 01–04) |
| `recepcion.registrar {sol_id, lineas[]}` | bodega | Cantidad recibida por línea; actualiza estado de línea y `Compras` |
| `movimientos.create` (extendido) | bodega | Rechaza insumo de producción sin `puerta_sku` |
| `bom.observaciones.list` | compras | Observaciones por modelo/SKU |
| `bom.proponer` / `bom.aprobar` (existe) | compras / admin | Propuestas de ajuste; `aprobar` sincroniza `BOM_Puertas` |
| `control.cerrarSemana {semana}` | admin | Ejecuta §6.5 (también por trigger) |
| `tolerancia.get {sku?}` | todos | Banda, sesgo y colchón vigentes |
| `calidad.bloqueos {sku?/sol_id?}` | compras, admin | Lista de bloqueos de datos (§9) |
| `compras.conciliarCotizacion` | compras | Enlaza una cotización a la compra real (R-14) |

Todas las escrituras llevan `requestId` (idempotencia, SDD-013 §5) y registran `_LOG`.

---

## 8. Interfaz (React)

| Vista / modal | Contenido |
|---|---|
| **`SolicitudesView`** (nueva) | Lista por semana/sede; botón **Generar solicitud de la semana**; tabla de líneas con cantidad, rango, tolerancia, origen y puertas; semáforo de confianza; botones Aprobar / Exportar / Registrar recepción |
| **`SolicitudBloqueosPanel`** | Lista accionable de bloqueos con enlace directo al registro a corregir |
| **`BomValidadorView`** (extender) | Pestaña *Despiece* (piezas en metros, lados de marco, previsualización de barras); pestaña *Observaciones* (consumo real por puerta); propuestas con diferencia % y botón Aprobar/Rechazar |
| **`ControlErrorView`** (extender) | Se llena automáticamente en el cierre; el usuario solo revisa y anota ajustes; **[Copiar resumen gerencia]** incluye bandas |
| **`PuertasView`** (extender) | Ficha obligatoria: medidas, `lados_marco`, cerradura/haladera/vidrio como SKU del catálogo; indicador *Ficha completa* |
| **`PoliticaSkuView`** (extender) | Muestra banda, sesgo y colchón propuestos vs vigentes; coherencia entre cubeta, días y texto |
| **`MetalesPreciosView`** (extender) | Columna de fecha por proveedor; advertencia si la diferencia de fechas > 15 días; distinción COTIZACIÓN / COMPRA |
| **Dashboard** | Tarjetas: *% líneas dentro de banda*, *faltantes*, *costo del exceso*, *propuestas pendientes*, *bloqueos abiertos* |

Hooks: reutilizar `useIdempotentSubmit`; `useCatalogo` incluye `alias` y `m_por_barra`.

---

## 9. Bloqueos de calidad de datos (la solicitud sale como borrador con advertencia)

| ID | Condición | Acción |
|---|---|---|
| G-01 | `|stock_sistema − conteo| / conteo > BLOQUEO_DIF_CONTEO` | Bloquea el SKU; exige conciliación |
| G-02 | SKU sin conteo y categoría `MET-*` o alto costo | Advertencia: contar físicamente |
| G-03 | Receta del modelo sin aprobar (`PENDIENTE`) | Línea con confianza BAJA y banda inicial |
| G-04 | Puerta sin `m2`, sin `lados_marco` o con cerradura/haladera/vidrio "por confirmar" | Excluye la puerta y la lista como *ficha incompleta* |
| G-05 | SKU de la receta no existe en `Catalogo` (`NUEVO-*`) | Bloquea; ofrece crear SKU |
| G-06 | SKU en BOM y en política de consumo a la vez | Bloquea guardar |
| G-07 | Salida de producción sin `puerta_sku` | Rechaza el movimiento |
| G-08 | Parámetros `R`, `L` distintos entre README/Params/Política | Muestra el valor vigente; admin debe confirmar |
| G-09 | Costo unitario 0 en el SKU | Advertencia: costo estimado incompleto |
| G-10 | Comparativo con fechas separadas > 15 días | Marca "no comparable" |

**Confianza de la solicitud:** ALTA si ningún bloqueo y ≥ 80 % de líneas con receta ALTA/MEDIA; MEDIA si hay advertencias; BAJA si hay bloqueos G-01/G-03 en líneas que suman > 30 % del costo.

---

## 10. Seguridad y roles

| Acción | admin | compras | bodega | taller | lectura |
|---|:-:|:-:|:-:|:-:|:-:|
| Generar / editar solicitud | ✔ | ✔ | — | — | — |
| Aprobar solicitud | ✔ | — | — | — | — |
| Registrar recepción | ✔ | ✔ | ✔ | — | — |
| Aprobar cambios de receta / política | ✔ | ✔ (≤ umbral) | — | Validar receta | — |
| Cierre semanal | ✔ | — | — | — | — |
| Ver bandas y errores | ✔ | ✔ | Consulta | — | ✔ |

---

## 11. Pruebas y criterios de aceptación

### 11.1 Casos golden (semana 30/11–05/12 con las fichas actuales)
| Prueba | Esperado |
|---|---|
| Puertas que compran | 7 (Itzel, Nyrix, EXT-26-001, Lobo×2, Gomez×2); `MLOBO-3` (baño) excluida por falta de ficha |
| m² totales | 15.22 |
| Cerradura WADFOW | 4 firmes + 2 sujetas a confirmación (Itzel/Nyrix); EXT-26-001 aporta la del cliente → 0 |
| Vidrio oscuro normal (Lobo principal) | 2 piezas 14.5×89.5 cm = 0.26 m², +5 % corte |
| Barras 4x2 de marco 1.99×1.20 | 1 barra con 3 lados; 2 con 4 lados |
| Fila de modelo anula `*` | MET-003 con fila `DALKOR` y `*`: la puerta Dalkor cuenta solo la fila propia |
| Disco velcro 80 | Con conteo 125 y mín 300: compra distinta a la calculada con 538 (G-01 activo) |

### 11.2 Pruebas funcionales
1. Guardar una salida de producción sin `puerta_sku` → `VALIDATION`.
2. Generar solicitud con receta PENDIENTE → borrador, confianza BAJA, tolerancia ±50 % en metales.
3. Aprobar una propuesta de receta con cambio > 15 % requiere aprobador `admin`.
4. Dos `solicitud.generar` con el mismo `requestId` → una sola solicitud.
5. Cierre semanal crea filas en `Control_Error_Compras` y `Forecast_Feedback` y no duplica al reejecutarse.
6. Exportar a `docx` reproduce las secciones 01–04 del formato físico y cabe en una página (hasta 17 líneas).
7. Cotización enlazada a compra pasa a COMPRA y entra al consumo; una cotización sola no.
8. Comparativo con fechas > 15 días muestra "no comparable".

### 11.3 Criterios de éxito (medibles en 8 semanas)
| Indicador | Meta |
|---|---|
| % líneas con faltante (`Faltó = SÍ`) | < 5 % |
| % líneas con sobrante > 30 % | < 20 % |
| Sesgo neto | Oscila alrededor de 0 (sin signo fijo 3 semanas seguidas) |
| Salidas con `puerta_sku` | ≥ 95 % |
| Recetas con confianza ≥ MEDIA (modelos activos) | ≥ 70 % |
| Diferencia stock vs conteo en SKUs críticos | ≤ 10 % |

---

## 12. Plan por fases

| Fase | Contenido | Resultado |
|---|---|---|
| **F0 · Depuración (1 sem.)** | Manual §Depuración: conciliar stock, crear SKUs `NUEVO-*`, desglosar `GEN-*`, unificar parámetros (D-1), aprobar receta del Dalkor, registrar puertas de Lobo/Gomez | Datos confiables |
| **F1 · Datos (2 sem.)** | `puerta_sku` obligatorio, `Solicitudes_*`, recepción, columnas de Agenda/BOM | Se puede medir |
| **F2 · Generador (2–3 sem.)** | `solicitud.generar`, despiece, bloqueos, exportación docx/PDF | Solicitud semanal automática |
| **F3 · Cierre y aprendizaje (2 sem.)** | Cierre semanal, `Control_Error`/`Feedback` automáticos, observaciones y propuestas | El sistema mide su error |
| **F4 · Tolerancia (1–2 sem.)** | Bandas, colchón adaptativo, dashboard, resumen gerencia | Bandas se reducen con datos |

---

## 13. Riesgos

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| El personal no registra la puerta en cada salida | Alta | Alto | Campo obligatorio, atajo en `InstaladoresView`/`MovimientosView`, lista de puertas activas en selector |
| Recetas por puerta muy variables (modelos personalizados) | Alta | Medio | Base M² y despiece; tolerancia amplia al inicio; aprendizaje por modelo, no global |
| Aprendizaje contaminado por datos sucios | Media | Alto | Observaciones válidas, anomalías, aprobación humana |
| Cambios de ficha a mitad de semana | Alta | Medio | Estados `En confirmación`; ronda 2 del miércoles |
| Precio del acero volátil | Media | Medio | Comparativo con fechas (G-10) y revisión semanal |
| Cuota/latencia de Apps Script en el cierre | Media | Medio | Procesamiento por lotes, caché, trigger nocturno |

---

## 14. Decisiones abiertas

| ID | Decisión | Opciones | Recomendación |
|---|---|---|---|
| D-1 | Parámetros oficiales | R=6/L=7 (README) vs R=7/L=2 (Params) | Confirmar con proveedores; hoy Didelco/Lemus Sonsonate cotizan el mismo día → L=2 |
| D-2 | Unidad de receta de metales | Barras por puerta vs metros con aprovechamiento | **Metros + despiece** (R-05) |
| D-3 | ¿Quién aprueba cambios de receta? | Maestro / compras / admin | Maestro valida, admin aprueba si > 15 % |
| D-4 | Pisos de tolerancia | Los de §5.1 | Revisar con gerencia tras 4 semanas |
| D-5 | Política de stock negativo (`BLOQUEAR_NEGATIVO`) | FALSE hoy | TRUE para insumos de producción |
| D-6 | Taller de fabricación de cada puerta (p. ej. Gomez, San Vicente) | Sonsonate / Santa Ana / otro | Campo `sede_fab` obligatorio en la ficha |

---

## Anexo A — Ejemplo de cálculo (semana 30/11)

**Receta del Dalkor principal (WhatsApp de compras 28/11):** 1 tubo 4x2, 2 tubos 2x1, 2 tubos de 1″, 2 láminas 2x1, 2 vidrios de 14.5×89.5 cm, tubo ¾ (cantidad pendiente).
**Extrapolación por m²** (2.39 m² → 15.22 m²): 2x1, 1″ y lámina ≈ 13 unidades cada uno (rango 9–19, ±50 %); tubo 4x2 ≈ 7 (rango 5–11) — estimación mientras la receta no se apruebe.
**Consumibles (Freund):** disco 80 ≈ 200 (150–250), lijas P80/P320 ≈ 30 (15–50); antes, conciliar stock (G-01).

## Anexo B — Asientos sugeridos (referencia contable)

> El libro no genera asientos; la tabla define el mapeo si se integra con el sistema contable. Cuentas `[Código]` por definir.

**B.1 Compra de metales con CCF** (neto $1,000.00; IVA 13 % = $130.00)

| Fecha / Código | Cuenta Contable | Debe ($) | Haber ($) |
| --- | --- | --- | --- |
| [Código] | Inventarios – Materia prima (metales) | 1,000.00 | - |
| [Código] | IVA Crédito Fiscal | 130.00 | - |
| [Código] | Cuentas por pagar – Proveedor | - | 1,130.00 |
| **CONCEPTO:** | *Compra de materia prima con DTE tipo CCF; costeo PMP; desglosada por SKU desde la solicitud SOL-26-NNN* | **Total 1,130.00** | **Total 1,130.00** |

**B.2 Salida a producción de una puerta** (consumo real valorado al PMP)

| Fecha / Código | Cuenta Contable | Debe ($) | Haber ($) |
| --- | --- | --- | --- |
| [Código] | Costo de producción – Puertas en proceso (SKU puerta) | X,XXX.XX | - |
| [Código] | Inventarios – Materia prima / insumos | - | X,XXX.XX |
| **CONCEPTO:** | *Salida ligada a `puerta_sku`; PMP; alimenta costo real por puerta* | **Total** | **Total** |

**B.3 Exceso de compra detectado en el cierre** — no genera asiento; se informa como *costo de capital inmovilizado* (Control_Error). Si el material se da de baja por daño o pérdida: Dr. Pérdida por mermas / Cr. Inventarios.
