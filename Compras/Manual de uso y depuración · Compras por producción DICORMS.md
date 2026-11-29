# Manual de uso y depuración · Compras por producción DICORMS

Este manual enseña a pedir materiales según las puertas que se van a fabricar, a medir el error cada semana y a limpiar los datos que hoy impiden que el sistema acierte. Marcas: **\[HOY\]** funciona con el libro unificado actual; **\[SDD-014\]** está especificado pero aún no programado.

## 1. La idea en cuatro líneas

1. **Puertas programadas × receta (BOM) = demanda de materiales.** No se compra "lo que parece", se compra lo que las fichas de las puertas piden.
2. **Demanda − stock real − material en camino = lo que falta.** Si el stock del sistema está mal, todo lo demás sale mal.
3. **Se pide con un rango, no con un número exacto.** Herrajes: sin margen. Vidrio: ±5 %. Metales: ±50 % al inicio, bajando a ±25 % con 4–8 semanas de datos. Consumibles: ±40 % bajando a ±25 %.
4. **Cada lunes se compara lo pedido con lo consumido.** Ese error es lo que enseña al sistema; con él se ajustan recetas, colchones y bandas.

## 2. Rutina semanal

| Día | Quién | Qué hacer | Estado |
| --- | --- | --- | --- |
| Lunes mañana | Compras | Revisar semáforos del Dashboard; cerrar la semana anterior en **Control de error** (comprado, consumido, ¿faltó?) | HOY (manual) · SDD-014 (automático) |
| Lunes | Compras | Confirmar fichas de las puertas de la semana: medidas, lados del marco, cerradura, haladera, vidrio | HOY |
| Lunes | Compras | Generar la solicitud: herrajes exactos + **70 % de metales** + consumibles bajo mínimo | HOY (plantilla Excel) · SDD-014 (botón) |
| Lunes–martes | Bodega | Recibir y registrar cada ingreso contra la solicitud; contar físicamente lo que tenga diferencia | HOY |
| Miércoles | Compras | Recalcular con el consumo real y pedir el 30 % restante de metales | HOY |
| Todos los días | Bodega / taller | Cada salida de material debe llevar **el código de la puerta** | HOY (opcional) · SDD-014 (obligatorio) |
| Viernes | Bodega | Conteo físico de lo crítico: discos, lijas, metales | HOY |

## 3. Cómo leer una solicitud

| Columna | Significado | Qué hacer |
| --- | --- | --- |
| Calculada | Lo que piden las puertas + consumo + colchón − stock − en camino | Es el punto de partida |
| Rango | Mínimo y máximo aceptable | Comprar dentro del rango; fuera del rango se explica por escrito |
| Origen | Ficha, receta o consumo | Ficha = no se negocia; consumo = se puede ajustar |
| Confianza | ALTA / MEDIA / BAJA | BAJA: pedir en dos rondas y contar antes |
| Bloqueo | Dato que impide confiar en la línea | Resolver antes de comprar (ver §6) |

**Regla de oro:** si la línea tiene bloqueo de stock, primero se cuenta físicamente y después se compra.

## 4. Ejemplo con la semana 30/11–05/12

Puertas que compran: 7 (Itzel, Nyrix, EXT-26-001, Lobo×2, Gomez×2), 15.22 m². Quedan fuera las que no tienen ficha completa.

| Material | Cálculo | Cantidad | Rango |
| --- | --- | --- | --- |
| Tubo 4x2 | 1 por puerta tipo Dalkor 2.39 m² → 15.22 / 2.39 ≈ 6.4 | 7 | 5–11 |
| Tubo 2x1 | 2 por 2.39 m² ≈ 12.7 | 13 | 9–19 |
| Tubo 1″ | 2 por 2.39 m² ≈ 12.7 | 13 | 9–19 |
| Lámina | 2 por 2.39 m² ≈ 12.7 | 13 | 9–19 |
| Vidrio oscuro 14.5×89.5 cm | 2 piezas por puerta, +5 % corte | por ficha | ±5 % |
| Cerradura WADFOW | 4 firmes + 2 por confirmar | 4–6 | ±0 |
| Disco velcro 80 | Consumo × (R+L) + mínimo − stock **contado (125)** | ≈ 200 | 150–250 |

Es una **estimación** mientras la receta del Dalkor no esté aprobada. El tubo ¾ y las puertas de Lobo/Gomez requieren que alguien confirme cantidades.

**Corte de barras:** una barra mide 6 m. Un marco de 1.99 × 1.20 m con 3 lados usa 5.18 m (1 barra); con 4 lados usa 6.38 m (2 barras). Por eso la ficha debe decir cuántos lados lleva el marco.
