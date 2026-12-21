/**
 * ============================================================================
 * GRUPO DECORM — SISTEMA MAESTRO UNIFICADO (DICORMS v5.0.0.0 Clean Code)
 * Backend Unificado en Google Apps Script (CRUD + Cotizaciones + Forecast)
 * Persistencia: DECORM_GROUP_v4.xlsx + Ventas_Precios (archivo restringido)
 * Rama Git: feat/v5.0.0.0-ventas-supervision-bodega
 * Referencia de diseño: SDD-019_DICORMS_v5_0_0_0.md
 * ============================================================================
 *
 * VERSIONAMIENTO v5.0.0.0 (Estándar MAJOR.MINOR.PATCH.BUILD):
 *  - Base funcional íntegra preservada desde v4.8.1.0 (SDD-010 a SDD-018).
 *  - Prepara la rama feat/v5.0.0.0-ventas-supervision-bodega para implementar
 *    de forma aditiva los 3 módulos de SDD-019:
 *      1) Ventas PDF (Saira y Daniela + archivo restringido Ventas_Precios)
 *      2) Supervisión IA (Enmanuel: dificultad 1/2/3, README y propuestas IA)
 *      3) Bodega y Compras ampliado (Cristian: consolidado + propuestas gasto)
 *
 * NOVEDADES HISTÓRICAS v4.1.0.0:
 *  1. MÓDULO MAESTRO DE COTIZACIONES (R-43, R-44):
 *       - cotizaciones.list / cotizaciones.get / cotizaciones.fromAlerts
 *       - cotizaciones.create / cotizaciones.update / cotizaciones.setEstado
 *       - cotizaciones.createSheet: Duplica 'Plantilla_Cotizacion' creando una
 *         hoja dedicada 'COT-AA-NNN' con fórmulas automáticas e ítems marcados.
 *  2. CATÁLOGO DE PRECIOS POR PROVEEDOR (R-48):
 *       - precios.list / precios.upsert sobre la hoja 'Precios_Proveedor'
 *       - Guarda códigos de proveedor de Freund, Didelco y Lemus.
 *  3. INTEGRIDAD TRANSACCIONAL ATÓMICA PARA INSTALADORES (R-32):
 *       - instaladores.createBatch descuenta inventario atómicamente en
 *         'MOVIMIENTOSInsumosOperativo' con ref_tipo='INSTALADOR', ref_id=lote_id
 *         y taller='Instaladores', registrando mov_uid de trazabilidad.
 *  4. AUDITORÍA DE CALIDAD E HIGIENE DE DATOS (R-46):
 *       - calidad.get ejecuta en tiempo real los 8 controles obligatorios.
 *  5. TALLERES CANÓNICOS Y ANTI-DUPLICADO (R-35, R-41, R-42):
 *       - Catálogo cerrado de talleres (Santa Ana, Sonsonate, Taller Central,
 *         Instaladores, Bodega). Normalización automática de 'Taller 1'.
 *       - Anti-duplicado en compras sugeridas para SKUs en cotizaciones abiertas.
 *  6. CONCURRENCIA OPTIMISTA (R-39):
 *       - Control por 'uid' y 'updated_at' en todas las tablas transaccionales.
 *
 * PUESTA EN MARCHA EN GOOGLE APPS SCRIPT:
 *  1. Pegar este archivo en Code.gs de tu proyecto Apps Script (vinculado a DECORM_GROUP_v4.xlsx).
 *  2. Ejecutar 'setupV4()' para inicializar parámetros y validar rangos.
 *  3. Ejecutar 'installDailyTrigger()' para programar la corrida silenciosa 5:30 a.m.
 *  4. Desplegar como Aplicación Web (Acceso: 'Cualquier usuario').
 * ============================================================================
 */
/* ========================================================================== *
 * SECCIÓN 1: CONFIGURACIÓN GLOBAL Y ESQUEMA DEL LIBRO (CRUD MAESTRO)
 * ========================================================================== */

const SCRIPT_CONFIG = {
  TIMEZONE: 'America/El_Salvador',
  IVA_DEFAULT: 0.13,
  TOKEN_TTL_MS: 7 * 24 * 60 * 60 * 1000, // 7 días
  IDEMPOTENCY_TTL_SEC: 21600,            // 6 horas en CacheService
  IDEMPOTENCY_HASH_WINDOW_MS: 60000,     // 60 segundos anti-doble-clic por payload_hash (SDD-017)
  LOCK_TIMEOUT_MS: 30000,
  FACTOR_PEDIDO: 1.9,
  VERSION: '5.0.0.2',
  CAPACITY_BUFFER_ROWS: 50,
};

/**
 * Mapeo declarativo de entidades a hojas de cálculo.
 * `inputs`: columnas editables por la API.
 * `computed`: columnas con fórmulas (protegidas contra sobrescritura).
 */
const SCHEMA = {
  precios_proveedor: {
    sheet: 'Precios_Proveedor',
    headerRow: 3,
    firstRow: 4,
    pk: 'uid',
    slotCols: ['SKU Interno', 'Proveedor'],
    inputs: {
      sku: 'SKU Interno',
      proveedor: 'Proveedor',
      codigo_proveedor: 'Cód. Proveedor',
      descripcion: 'Descripción en Proveedor',
      ultimo_precio: 'Último Precio Cotizado $',
      incluye_iva: 'Incluye IVA',
      fecha: 'Fecha Cotización',
      ref: 'Fuente / Ref.',
      uid: 'uid',
    },
    computed: {
      precio_neto: 'Precio Neto Sin IVA $ [Auto]',
    },
    types: {
      ultimo_precio: 'number',
    },
  },

  cotizaciones_cabecera: {
    sheet: 'Cotizaciones_Cabecera',
    headerRow: 1,
    firstRow: 2,
    pk: 'cotizacion_id',
    slotCols: ['Cotización ID', 'Proveedor'],
    inputs: {
      cotizacion_id: 'Cotización ID',
      fecha: 'Fecha',
      proveedor: 'Proveedor',
      taller_destino: 'Taller Destino',
      estado: 'Estado',
      notas: 'Notas',
      uid: 'uid',
      updated_at: 'updated_at',
    },
    computed: {
      precios_incluyen_iva: 'Precios Incluyen IVA [Auto]',
      items_marcados: 'Ítems Marcados [Auto]',
      subtotal_neto: 'Subtotal Neto $ [Auto]',
      iva_13: 'IVA 13% $ [Auto]',
      total: 'Total Cotización $ [Auto]',
    },
    types: {
      fecha: 'date',
    },
  },

  cotizaciones_detalle: {
    sheet: 'Cotizaciones_Detalle',
    headerRow: 1,
    firstRow: 2,
    pk: 'row_id',
    slotCols: ['Cotización ID', 'SKU'],
    inputs: {
      cotizacion_id: 'Cotización ID',
      incluir: 'Incluir',
      tipo_item: 'Tipo Ítem',
      sku: 'SKU',
      codigo_proveedor: 'Cód. Proveedor [Auto]',
      descripcion: 'Descripción [Auto]',
      unidad: 'Unidad [Auto]',
      cantidad: 'Cantidad',
      precio_unitario: 'Precio Unit. $',
      taller_linea: 'Taller Línea',
    },
    computed: {
      incluye_iva: 'Incluye IVA [Auto]',
      subtotal_neto: 'Subtotal Neto $ [Auto]',
      iva_13: 'IVA 13% $ [Auto]',
      total_linea: 'Total Línea $ [Auto]',
      estado_cot: 'Estado Cot. [Auto]',
    },
    types: {
      cantidad: 'number',
      precio_unitario: 'number',
    },
  },

  catalogo: {
    sheet: 'Catalogo',
    headerRow: 3,
    firstRow: 4,
    pk: 'sku',
    slotCols: ['SKU'],
    inputs: {
      sku: 'SKU',
      descripcion: 'Descripción',
      categoria: 'Categoría',
      unidad: 'Unidad',
      origen: 'Origen',
      proveedor_pref: 'Proveedor preferido',
      sku_anterior: 'SKU anterior / cód. prov.',
      stock_inicial: 'Stock inicial',
      stock_minimo: 'Stock mínimo',
      ultimo_conteo: 'Último conteo físico',
      fecha_conteo: 'Fecha conteo',
      activo: 'Activo',
      estado_ciclo: 'Estado Ciclo',
      sustituido_por: 'Sustituido Por',
      motivo_baja: 'Motivo Baja',
      fecha_baja: 'Fecha Baja',
      baja_por: 'Baja Por',
      unidad_compra: 'unidad_compra',
      m_por_barra: 'm_por_barra',
    },
    computed: {
      grupo_gasto: 'Grupo de gasto',
      entradas_compras: 'Entradas compras',
      otras_entradas: 'Otras entradas',
      salidas: 'Salidas',
      stock_teorico: 'Stock teórico',
      mov_neto_post_conteo: 'Mov. post-conteo',
      stock_actual: 'STOCK ACTUAL',
      dif_conteo_vs_teorico: 'Dif. conteo vs teórico',
      precio_ref_neto: 'Precio ref. neto $',
      pmp: 'PMP $',
      costo_valoracion: 'Costo unit. valoración $',
      valor_inventario: 'Valor inventario $',
      estado: 'ESTADO',
      dem_talleres_pend: 'Dem. talleres pend.',
      dem_puertas_pend: 'Dem. puertas pend.',
      compra_sugerida: 'COMPRA SUGERIDA',
      costo_est_compra: 'Costo est. compra $',
    },
    types: {
      stock_inicial: 'number',
      stock_minimo: 'number',
      ultimo_conteo: 'number',
      fecha_conteo: 'date',
      fecha_baja: 'date',
    },
  },

  compras: {
    sheet: 'Compras',
    headerRow: 1,
    firstRow: 2,
    pk: 'row_id',
    slotCols: ['Fecha', 'SKU'],
    inputs: {
      fecha: 'Fecha',
      proveedor: 'Proveedor',
      sku: 'SKU',
      cant_pedida: 'Cant. pedida',
      cant_recibida: 'Cant. recibida',
      precio_unit_pagado: 'Precio unit. pagado $',
      taller_destino: 'Taller destino',
      n_cot_ref: 'N.º cotización ref.',
      observaciones: 'Observaciones',
      tipo_dte: 'Tipo de DTE',
      n_dte: 'N.º DTE / Factura',
    },
    computed: {
      descripcion: 'Descripción',
      unidad: 'Unidad',
      total_pagado: 'Total pagado $',
      costo_neto: 'Costo neto $ (sin crédito fiscal)',
      iva_credito: 'IVA crédito fiscal $',
      precio_neto_unit: 'Precio neto unit. $',
      categoria: 'Categoría',
      grupo_gasto: 'Grupo de gasto',
      clave_mes: 'Clave mes',
      estado_recepcion: 'Estado recepción',
      validacion: 'Validación',
    },
    types: {
      fecha: 'date',
      cant_pedida: 'number',
      cant_recibida: 'number',
      precio_unit_pagado: 'number',
    },
  },

  movimientos: {
    sheet: 'MOVIMIENTOSInsumosOperativo',
    headerRow: 1,
    firstRow: 2,
    pk: 'id',
    slotCols: ['Fecha', 'SKU'],
    inputs: {
      id: 'ID',
      fecha: 'Fecha',
      tipo: 'Tipo',
      sku: 'SKU',
      cantidad: 'Cantidad',
      taller_destino: 'Taller / destino',
      entregado_a: 'Entregado a (persona)',
      ref_tipo: 'ref_tipo',
      ref_id: 'ref_id',
      lote_id: 'lote_id',
      origen: 'origen',
      observaciones: 'Observaciones',
      uid: 'uid',
      updated_at: 'updated_at',
    },
    computed: {
      descripcion: 'Descripción',
      unidad: 'Unidad',
      categoria: 'Categoría',
      grupo_gasto: 'Grupo de gasto',
      costo_estimado: 'Costo estimado $',
      clave_mes: 'Clave mes',
      validacion: 'Validación',
    },
    types: {
      fecha: 'date',
      cantidad: 'number',
    },
  },

  prestamos: {
    sheet: 'PrestamosEquipos',
    headerRow: 1,
    firstRow: 2,
    pk: 'id_prestamo',
    slotCols: ['Fecha Salida', 'SKU Equipo'],
    inputs: {
      fecha_salida: 'Fecha Salida',
      persona: 'Persona Responsable',
      sku_equipo: 'SKU Equipo',
      cant_prestada: 'Cant. Prestada',
      cant_devuelta: 'Cant. Devuelta',
      taller_proyecto: 'Taller / Proyecto',
      observaciones: 'Observaciones',
    },
    computed: {
      id_prestamo: 'ID Préstamo',
      descripcion_equipo: 'Descripción Equipo [Auto]',
      estado_prestamo: 'Estado Préstamo [Auto]',
    },
    types: {
      fecha_salida: 'date',
      cant_prestada: 'number',
      cant_devuelta: 'number',
    },
  },

  seguimiento: {
    sheet: 'Catalogo',
    headerRow: 3,
    firstRow: 4,
    pk: 'sku',
    slotCols: ['SKU'],
    inputs: {
      id_articulo: 'SKU',
      sku: 'SKU',
      nombre_articulo: 'Descripción',
      descripcion: 'Descripción',
      stock: 'Último conteo físico',
      ultimo_conteo: 'Último conteo físico',
      stock_minimo: 'Stock mínimo',
      fecha_conteo: 'Fecha conteo',
    },
    computed: {
      stock_sistema: 'STOCK ACTUAL',
      stock_actual: 'STOCK ACTUAL',
      diferencia: 'Dif. conteo vs teórico',
      estado: 'ESTADO',
    },
    types: {
      stock: 'number',
      stock_minimo: 'number',
      ultimo_conteo: 'number',
    },
  },

  equivalencias: {
    sheet: 'Equivalencias',
    headerRow: 3,
    firstRow: 4,
    pk: 'sku_catalogo',
    slotCols: ['ID Conteo (INS)', 'SKU Catálogo'],
    inputs: {
      id_conteo_ins: 'ID Conteo (INS)',
      nombre_conteo: 'Nombre en Conteo Manual',
      sku_catalogo: 'SKU Catálogo',
      factor_desglose: 'Factor Desglose',
      estado_equivalencia: 'Estado Equivalencia',
      detalle: 'Detalle / Confirmación Requerida',
    },
    computed: {
      descripcion_catalogo: 'Descripción Catálogo',
      stock_fisico_asignado: 'Stock Físico Asignado',
      stock_sistema: 'Stock Sistema',
    },
    types: {
      factor_desglose: 'number',
    },
  },

  conciliacion: {
    sheet: 'Conciliacion',
    headerRow: 3,
    firstRow: 4,
    pk: 'sku',
    slotCols: ['SKU'],
    inputs: {
      sku: 'SKU',
      causa_probable: 'Causa Probable',
    },
    computed: {
      descripcion: 'Descripción',
      stock_fisico: 'Stock Físico',
      stock_sistema: 'Stock Sistema',
      diferencia: 'Diferencia',
      pct_diferencia: '% Diferencia',
      estado: 'Estado',
    },
    types: {},
  },

  agenda_puertas: {
    sheet: 'AgendaDePuertas',
    headerRow: 1,
    firstRow: 2,
    pk: 'sku_puerta',
    slotCols: ['SKU Puerta'],
    inputs: {
      sku_puerta: 'SKU Puerta',
      dia_entrega: 'Día Entrega',
      cliente: 'Cliente',
      modelo: 'Modelo',
      posicion: 'Posición',
      unidades: 'Unidades',
      estado: 'Estado',
      medidas: 'Medidas',
      color: 'Color',
      vidrio: 'Vidrio',
      cerradura: 'Cerradura',
      haladera: 'Haladera',
      chambrana: 'Chambrana',
      platina: 'Platina',
      tiene_piso: 'Tiene Piso',
      medidas_fabricacion: 'Medidas Fabricación',
      notas_tecnicas: 'Notas Técnicas',
      taller: 'Taller',
      uid: 'uid',
      updated_at: 'updated_at',
    },
    computed: {},
    types: {
      unidades: 'number',
    },
  },

  insumos_instaladores: {
    sheet: 'InsumosInstaladores',
    headerRow: 1,
    firstRow: 2,
    pk: 'uid',
    slotCols: ['Lote ID', 'Código SKU'],
    inputs: {
      fecha: 'Fecha',
      lote_id: 'Lote ID',
      sku: 'Código SKU',
      codigo: 'Código SKU',
      insumo: 'Insumo [Auto]',
      check: 'Check',
      cantidad: 'Cantidad',
      taller: 'Taller',
      encargado_instalacion: 'Encargado Instalación',
      encargado_bodega: 'Encargado Bodega',
      mov_uid: 'mov_uid',
      uid: 'uid',
      updated_at: 'updated_at',
    },
    computed: {},
    types: {
      check: 'boolean',
      cantidad: 'number',
    },
  },

  // --- ENTIDADES v4.2 (SDD-011 & SDD-012) ---
  _txn: {
    sheet: '_TXN',
    headerRow: 1,
    firstRow: 2,
    pk: 'operation_id',
    slotCols: ['operation_id'],
    inputs: {
      operation_id: 'operation_id',
      modulo: 'modulo',
      payload_hash: 'payload_hash',
      estado: 'estado',
      usuario: 'usuario',
      respuesta_json: 'respuesta_json',
      created_at: 'created_at',
    },
    computed: {},
    types: {},
  },

  ordenes_compra: {
    sheet: 'OrdenesCompra',
    headerRow: 1,
    firstRow: 2,
    pk: 'oc_id',
    slotCols: ['oc_id'],
    inputs: {
      oc_id: 'oc_id',
      fecha_emision: 'fecha_emision',
      cotizacion_id: 'cotizacion_id',
      proveedor: 'proveedor',
      taller_destino: 'taller_destino',
      estado: 'estado',
      total_orden: 'total_orden',
      cant_items: 'cant_items',
      notas: 'notas',
      uid: 'uid',
      updated_at: 'updated_at',
    },
    computed: {},
    types: {
      fecha_emision: 'date',
      total_orden: 'number',
      cant_items: 'number',
    },
  },

  recepciones_bodega: {
    sheet: 'RecepcionesBodega',
    headerRow: 1,
    firstRow: 2,
    pk: 'recepcion_id',
    slotCols: ['recepcion_id'],
    inputs: {
      recepcion_id: 'recepcion_id',
      fecha_recepcion: 'fecha_recepcion',
      oc_id: 'oc_id',
      sku: 'sku',
      cant_recibida: 'cant_recibida',
      recibido_por: 'recibido_por',
      taller: 'taller',
      mov_uid: 'mov_uid',
      observaciones: 'observaciones',
      uid: 'uid',
      created_at: 'created_at',
    },
    computed: {},
    types: {
      fecha_recepcion: 'date',
      cant_recibida: 'number',
    },
  },

  // --- ENTIDADES v4.3: POLÍTICA SKU, CONTROL DE ERROR, VALIDACIÓN BOM Y METALES ---
  politica_sku: {
    sheet: 'Politica_SKU',
    headerRow: 1,
    firstRow: 2,
    pk: 'sku',
    slotCols: ['SKU'],
    inputs: {
      sku: 'SKU',
      descripcion: 'Descripción',
      cubeta: 'Cubeta',
      proveedor_ref: 'Proveedor Ref.',
      clase_abc: 'Clase ABC',
      clase_xyz: 'Clase XYZ',
      precio_unit_sin_iva: 'Precio Unit. Sin IVA $',
      dias_colchon: 'Días Colchón',
      multiplo_compra: 'Múltiplo Compra',
      estado: 'Estado',
      uid: 'uid',
      updated_at: 'updated_at',
    },
    computed: {
      politica_aplicada: 'Política Aplicada [Auto]',
    },
    types: {
      precio_unit_sin_iva: 'number',
      dias_colchon: 'number',
      multiplo_compra: 'number',
    },
  },

  control_error: {
    sheet: 'Control_Error_Compras',
    headerRow: 1,
    firstRow: 2,
    pk: 'uid',
    slotCols: ['Semana', 'SKU'],
    inputs: {
      semana: 'Semana',
      sku: 'SKU',
      descripcion: 'Descripción',
      stock_inicial: 'Stock Inicial',
      compra_sugerida: 'Compra Sugerida',
      comprado_real: 'Comprado Real',
      consumido_salidas: 'Consumido Salidas',
      stock_min_objetivo: 'Stock Min Objetivo',
      costo_unit_sin_iva: 'Costo Unit Sin IVA $',
      ajuste_regla: 'Ajuste Regla / Nota',
      uid: 'uid',
    },
    computed: {
      compra_ideal: 'Compra Ideal [Auto]',
      error_unid: 'Error Unid [Auto]',
      error_pct: 'Error % [Auto]',
      costo_exceso: 'Costo Exceso $ [Auto]',
      estado: 'Estado [Auto]',
    },
    types: {
      stock_inicial: 'number',
      compra_sugerida: 'number',
      comprado_real: 'number',
      consumido_salidas: 'number',
      stock_min_objetivo: 'number',
      costo_unit_sin_iva: 'number',
    },
  },

  validacion_bom: {
    sheet: 'Validacion_BOM_Maestro',
    headerRow: 1,
    firstRow: 2,
    pk: 'validacion_id',
    slotCols: ['validacion_id', 'SKU'],
    inputs: {
      validacion_id: 'validacion_id',
      fecha: 'Fecha',
      modelo_puerta: 'Modelo Puerta',
      tipo_puerta: 'Tipo Puerta',
      sku: 'SKU',
      material: 'Material',
      cant_marco: 'Cant. Marco',
      cant_hoja: 'Cant. Hoja',
      merma_pct: 'Merma %',
      confianza: 'Confianza',
      validado_por_maestro: 'Validado Por Maestro',
      estado: 'Estado',
      notas: 'Notas',
    },
    computed: {
      cant_total: 'Cant. Total [Auto]',
    },
    types: {
      fecha: 'date',
      cant_marco: 'number',
      cant_hoja: 'number',
      merma_pct: 'number',
    },
  },

  metales_precios: {
    sheet: 'Metales_Precios_Ref',
    headerRow: 1,
    firstRow: 2,
    pk: 'sku',
    slotCols: ['SKU'],
    inputs: {
      sku: 'SKU',
      material: 'Material',
      didelco_sin_iva: 'Didelco Sin IVA $',
      lemus_sin_iva: 'Lemus Sin IVA $',
      ult_fecha: 'Últ. Fecha',
      cod_didelco: 'Cód. Didelco',
      cod_lemus: 'Cód. Lemus',
      nota: 'Nota',
    },
    computed: {
      mejor_proveedor: 'Mejor Proveedor [Auto]',
      mejor_precio: 'Mejor Precio $ [Auto]',
      ahorro_unit: 'Ahorro $/u [Auto]',
    },
    types: {
      didelco_sin_iva: 'number',
      lemus_sin_iva: 'number',
    },
  },

  // --- ENTIDADES v4.4 (SDD-014: SOLICITUDES SEMANALES Y APRENDIZAJE BOM) ---
  solicitudes_cab: {
    sheet: 'Solicitudes_Cab',
    headerRow: 1,
    firstRow: 2,
    pk: 'sol_id',
    slotCols: ['sol_id'],
    inputs: {
      sol_id: 'sol_id',
      fecha: 'fecha',
      semana_iso: 'semana_iso',
      sede: 'sede',
      estado: 'estado',
      creada_por: 'creada_por',
      aprobada_por: 'aprobada_por',
      confianza: 'confianza',
      bloqueos: 'bloqueos',
      nota: 'nota',
      uid: 'uid',
      updated_at: 'updated_at',
    },
    computed: {},
    types: {
      fecha: 'date',
    },
  },

  solicitudes_det: {
    sheet: 'Solicitudes_Det',
    headerRow: 1,
    firstRow: 2,
    pk: 'uid',
    slotCols: ['sol_id', 'sku'],
    inputs: {
      sol_id: 'sol_id',
      linea: 'linea',
      sku: 'sku',
      descripcion: 'descripcion',
      unidad: 'unidad',
      origen_demanda: 'origen_demanda',
      cant_calculada: 'cant_calculada',
      cant_solicitada: 'cant_solicitada',
      rango_min: 'rango_min',
      rango_max: 'rango_max',
      tolerancia_pct: 'tolerancia_pct',
      puertas_ref: 'puertas_ref',
      cubeta: 'cubeta',
      stock_conciliado: 'stock_conciliado',
      en_transito: 'en_transito',
      cant_recibida: 'cant_recibida',
      estado_linea: 'estado_linea',
      uid: 'uid',
    },
    computed: {},
    types: {
      linea: 'number',
      cant_calculada: 'number',
      cant_solicitada: 'number',
      rango_min: 'number',
      rango_max: 'number',
      tolerancia_pct: 'number',
      stock_conciliado: 'number',
      en_transito: 'number',
      cant_recibida: 'number',
    },
  },

  bom_observaciones: {
    sheet: 'BOM_Observaciones',
    headerRow: 1,
    firstRow: 2,
    pk: 'obs_id',
    slotCols: ['obs_id', 'sku'],
    inputs: {
      obs_id: 'obs_id',
      modelo: 'modelo',
      sku: 'sku',
      puerta_sku: 'puerta_sku',
      cantidad_real: 'cantidad_real',
      m2: 'm2',
      fecha: 'fecha',
      valida: 'valida',
      motivo_descarte: 'motivo_descarte',
    },
    computed: {},
    types: {
      cantidad_real: 'number',
      m2: 'number',
      fecha: 'date',
    },
  },

  reglas_aprendidas: {
    sheet: 'Reglas_Aprendidas',
    headerRow: 1,
    firstRow: 2,
    pk: 'id_regla',
    slotCols: ['id_regla', 'modulo'],
    inputs: {
      id_regla: 'id_regla',
      modulo: 'modulo',
      tipo: 'tipo',
      condicion_logica: 'condicion_logica',
      mensaje_alerta: 'mensaje_alerta',
      severidad: 'severidad',
      estado: 'estado',
      origen: 'origen',
      actualizado_en: 'actualizado_en',
    },
    computed: {},
    types: {},
  },

  log_agente_eventos: {
    sheet: 'Log_Agente_Eventos',
    headerRow: 1,
    firstRow: 2,
    pk: 'timestamp',
    inputs: {
      timestamp: 'timestamp',
      modulo: 'modulo',
      status: 'status',
      payload_json: 'payload_json',
      respuesta_json: 'respuesta_json',
    },
    computed: {},
    types: {},
  },

  agente_habilidades: {
    sheet: 'Agente_Habilidades',
    headerRow: 1,
    firstRow: 2,
    pk: 'id_skill',
    slotCols: ['id_skill', 'nombre'],
    inputs: {
      id_skill: 'id_skill',
      nombre: 'nombre',
      modulo: 'modulo',
      descripcion: 'descripcion',
      contenido_prompt: 'contenido_prompt',
      prioridad: 'prioridad',
      estado: 'estado',
      origen: 'origen',
      actualizado_en: 'actualizado_en',
    },
    computed: {},
    types: {
      prioridad: 'number',
    },
  },

  // --- ENTIDADES v4.8 (SDD-018: COSTEO REAL 3 CAPAS Y APRENDIZAJE DIARIO IA) ---
  receta_costeo_puerta: {
    sheet: 'Receta_Costeo_Puerta',
    headerRow: 1,
    firstRow: 2,
    pk: 'receta_id',
    slotCols: ['receta_id', 'sku'],
    inputs: {
      receta_id: 'receta_id',
      modelo: 'modelo',
      sku: 'sku',
      descripcion: 'descripcion',
      cantidad_estandar: 'cantidad_estandar',
      unidad: 'unidad',
      condicion: 'condicion',
      origen_dato: 'origen_dato',
      confianza: 'confianza',
      activo: 'activo',
      ultima_validacion: 'ultima_validacion',
      updated_at: 'updated_at',
      uid: 'uid',
    },
    computed: {},
    types: {
      cantidad_estandar: 'number',
    },
  },

  agente_preguntas_aprendizaje: {
    sheet: 'Agente_Preguntas_Aprendizaje',
    headerRow: 1,
    firstRow: 2,
    pk: 'pregunta_id',
    slotCols: ['pregunta_id', 'fecha_cierre'],
    inputs: {
      pregunta_id: 'pregunta_id',
      fecha_cierre: 'fecha_cierre',
      categoria: 'categoria',
      puerta_id: 'puerta_id',
      sku_ref: 'sku_ref',
      pregunta: 'pregunta',
      contexto_datos: 'contexto_datos',
      opciones_json: 'opciones_json',
      estado: 'estado',
      respuesta_usuario: 'respuesta_usuario',
      accion_aplicada: 'accion_aplicada',
      respondido_por: 'respondido_por',
      respondido_en: 'respondido_en',
      uid: 'uid',
    },
    computed: {},
    types: {},
  },
};

/* ========================================================================== *
 * SECCIÓN 2: CONTROL DE ACCESO BASADO EN ROLES (RBAC)
 * ========================================================================== */

const ROLE_PERMISSIONS = {
  admin: ['*'],
  compras: [
    'auth.me', 'config.get',
    'catalogo.list', 'catalogo.get', 'catalogo.create', 'catalogo.update', 'catalogo.nextSku', 'catalogo.kardex',
    'catalogo.checkRefs', 'catalogo.delete', 'catalogo.inactivar', 'catalogo.descontinuar',
    'compras.list', 'compras.get', 'compras.create', 'compras.createBatch', 'compras.update', 'compras.clear', 'compras.importDte', 'compras.regularizarDte',
    'ordenes.list', 'ordenes.get', 'ordenes.create', 'ordenes.createFromCotizacion', 'ordenes.update',
    'recepciones.list', 'txn.list', 'calidad.integridadStock',
    'movimientos.list', 'seguimiento.list', 'equivalencias.list', 'conciliacion.get', 'dashboard.get',
    'puertas.list', 'puertas.create', 'puertas.update', 'puertas.ajustes.get', 'puertas.ajustes.save', 'puertas.calcularMedidas',
    'instaladores.list', 'instaladores.create', 'instaladores.createBatch', 'instaladores.update', 'instaladores.clear',
    'politica.list', 'politica.get', 'politica.upsert', 'politica.clear',
    'controlError.list', 'controlError.create', 'controlError.update', 'controlError.clear', 'controlError.summary',
    'bomValidacion.list', 'bomValidacion.create', 'bomValidacion.update', 'bomValidacion.aprobar', 'bomValidacion.clear',
    'metalesPrecios.list', 'metalesPrecios.upsert',
    'precios.list', 'precios.upsert', 'precios.importBatch', 'precios.extraerDesdeTexto', 'precios.seedInicial',
    'solicitud.generar', 'solicitud.list', 'solicitud.get', 'solicitud.update', 'solicitud.aprobar', 'solicitud.enviar',
    'recepcion.registrarSolicitud', 'control.cerrarSemana', 'bom.observaciones.list', 'bom.observaciones.create', 'tolerancia.get', 'calidad.bloqueos',
    'agente.validar', 'agente.consultar', 'agente.reglas.list', 'agente.reglas.guardar', 'agente.reglas.setEstado',
    'agente.habilidades.list', 'agente.habilidades.guardar', 'agente.habilidades.setEstado', 'agente.auditoria', 'agente.eventos.list',
    'validarConAgente', 'consultarMaestroHerrero', 'getReglas', 'guardarRegla', 'estadoRegla',
    'getHabilidades', 'guardarHabilidad', 'estadoHabilidad', 'auditoriaSemanal', 'getEventos',
    'reqmetal.list', 'reqmetal.upsert', 'reqmetal.saveBatch', 'reqmetal.resumenGeneral', 'reqmetal.confirmar', 'reqmetal.cargarBom', 'reqmetal.anular', 'reqmetal.consolidar', 'reqmetal.exportar', 'reqmetal.pedidos.list',
    'costeo.porPuerta', 'costeo.resumenFabricacion', 'costeo.receta.list', 'costeo.receta.upsert',
    'agente.aprendizaje.list', 'agente.aprendizaje.ejecutarCierre', 'agente.aprendizaje.responder',
    // SDD-019 v5.0.0.0: Bodega/Compras ampliado (Cristian resuelve gastos de Sonsonate y Santa Ana)
    'supervision.getReadme',
    'supply.getTechnicalOrders', 'supply.getMaterialRequirements', 'supply.getConsolidatedMaterials',
    'supply.listExpenseProposals', 'supply.prepareExpenseProposal', 'supply.resolveExpenseProposal', 'admin.resolveExpenseProposal',
    'exports.supplyPdf',
  ],
  bodega: [
    'auth.me', 'config.get',
    'catalogo.list', 'catalogo.get', 'catalogo.kardex', 'catalogo.checkRefs',
    'compras.list',
    'ordenes.list', 'ordenes.get',
    'recepciones.list', 'recepciones.create', 'txn.list',
    'movimientos.list', 'movimientos.create', 'movimientos.createBatch', 'movimientos.entregarAPuerta',
    'prestamos.list', 'prestamos.create', 'prestamos.devolver',
    'seguimiento.list', 'seguimiento.upsert', 'equivalencias.list', 'equivalencias.confirmar',
    'conciliacion.get', 'dashboard.get', 'puertas.list', 'puertas.ajustes.get', 'puertas.calcularMedidas',
    'instaladores.list', 'instaladores.create', 'instaladores.createBatch', 'instaladores.update', 'instaladores.clear',
    'politica.list', 'controlError.list', 'controlError.summary',
    'bomValidacion.list', 'bomValidacion.create', 'bomValidacion.update', 'bomValidacion.aprobar',
    'metalesPrecios.list',
    'precios.list', 'precios.extraerDesdeTexto',
    'solicitud.list', 'solicitud.get', 'recepcion.registrarSolicitud', 'bom.observaciones.create', 'bom.observaciones.list', 'tolerancia.get',
    'agente.validar', 'agente.consultar', 'agente.reglas.list', 'agente.reglas.guardar', 'agente.reglas.setEstado',
    'agente.habilidades.list', 'agente.habilidades.guardar', 'agente.habilidades.setEstado', 'agente.auditoria', 'agente.eventos.list',
    'validarConAgente', 'consultarMaestroHerrero', 'getReglas', 'guardarRegla', 'estadoRegla',
    'getHabilidades', 'guardarHabilidad', 'estadoHabilidad', 'auditoriaSemanal', 'getEventos',
    'reqmetal.list', 'reqmetal.resumenGeneral', 'reqmetal.consolidar', 'reqmetal.exportar', 'reqmetal.pedidos.list',
    'costeo.porPuerta', 'costeo.resumenFabricacion', 'costeo.receta.list',
    'agente.aprendizaje.list', 'agente.aprendizaje.responder',
    // SDD-019 v5.0.0.0: Bodega/Compras ampliado (Cristian resuelve gastos de Sonsonate y Santa Ana)
    'supervision.getReadme',
    'supply.getTechnicalOrders', 'supply.getMaterialRequirements', 'supply.getConsolidatedMaterials',
    'supply.listExpenseProposals', 'supply.prepareExpenseProposal', 'supply.resolveExpenseProposal', 'admin.resolveExpenseProposal',
    'exports.supplyPdf',
  ],
  taller: [
    'auth.me', 'config.get', 'catalogo.list', 'movimientos.list', 'puertas.list', 'puertas.ajustes.get', 'puertas.ajustes.save', 'puertas.calcularMedidas', 'dashboard.get',
    'instaladores.list', 'instaladores.create', 'instaladores.createBatch',
    'bomValidacion.list', 'bomValidacion.create', 'bomValidacion.update', 'bomValidacion.aprobar',
    'bom.observaciones.create', 'bom.observaciones.list',
    'agente.validar', 'agente.consultar', 'agente.reglas.list', 'agente.habilidades.list',
    'validarConAgente', 'consultarMaestroHerrero', 'getReglas', 'getHabilidades',
    'reqmetal.list', 'reqmetal.upsert', 'reqmetal.saveBatch', 'reqmetal.resumenGeneral', 'reqmetal.confirmar', 'reqmetal.cargarBom', 'reqmetal.consolidar',
    'costeo.porPuerta', 'costeo.resumenFabricacion', 'costeo.receta.list',
    'agente.aprendizaje.list', 'agente.aprendizaje.responder',
  ],
  lectura: [
    'auth.me', 'config.get', 'catalogo.list', 'catalogo.get', 'catalogo.kardex', 'catalogo.checkRefs',
    'compras.list', 'movimientos.list', 'prestamos.list', 'seguimiento.list',
    'equivalencias.list', 'conciliacion.get', 'dashboard.get', 'puertas.list', 'puertas.ajustes.get', 'puertas.calcularMedidas',
    'instaladores.list',
    'politica.list', 'controlError.list', 'controlError.summary', 'bomValidacion.list', 'metalesPrecios.list',
    'solicitud.list', 'solicitud.get', 'tolerancia.get', 'calidad.bloqueos', 'bom.observaciones.list',
    'reqmetal.list', 'reqmetal.resumenGeneral', 'reqmetal.consolidar', 'reqmetal.pedidos.list',
    'costeo.porPuerta', 'costeo.resumenFabricacion', 'costeo.receta.list',
    'agente.aprendizaje.list',
  ],
  // SDD-019 v5.0.0.0: Roles nuevos
  ventas: [
    'auth.me', 'config.get', 'catalogo.list',
    'sales.listOrders', 'sales.uploadPdf', 'sales.interpretPdf', 'sales.getExtraction', 'sales.deleteOrder',
    'sales.correctExtraction', 'sales.validateOrder',
    'sales.getDoorPrices', 'sales.saveDoorPrice',
    'supervision.getReadme', 'supply.getConsolidatedMaterials',
    'exports.salesPdf',
  ],
  supervisor: [
    'auth.me', 'config.get', 'catalogo.list',
    'supervision.getAgenda', 'supervision.classifyDifficulty',
    'supervision.getReadme', 'supervision.listParamProposals', 'supervision.proposeParameterAdjustment',
    'supply.getConsolidatedMaterials',
    'exports.supervisorPdf',
  ],
};

const FORECAST_ROLE_PERMISSIONS = {
  compras: [
    'forecast.get', 'forecast.projection', 'forecast.alerts', 'forecast.plan',
    'forecast.observation.create', 'forecast.observation.approve',
    'forecast.learning.history', 'forecast.feedback.list', 'forecast.feedback.create',
    'forecast.history.list', 'forecast.params.get', 'forecast.config.list', 'forecast.config.update',
    'forecast.bom.list', 'forecast.bom.upsert', 'forecast.bom.delete', 'forecast.run',
  ],
  bodega: [
    'forecast.get', 'forecast.projection', 'forecast.alerts',
    'forecast.observation.create', 'forecast.params.get', 'forecast.config.list',
  ],
  lectura: [
    'forecast.get', 'forecast.projection', 'forecast.alerts', 'forecast.plan',
    'forecast.learning.history', 'forecast.feedback.list', 'forecast.history.list',
    'forecast.params.get', 'forecast.config.list', 'forecast.bom.list',
  ],
  taller: [],
};

/* ========================================================================== *
 * SECCIÓN 3: ROUTER HTTP (doGet / doPost) Y DESPACHO DE ACCIONES
 * ========================================================================== */

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'health';
    if (action === 'health') {
      return jsonResponse_({
        ok: true,
        data: {
          service: 'DICORMS Unified API (CRUD + ForecastService)',
          version: SCRIPT_CONFIG.VERSION,
          forecast_model: FC.VERSION,
          timezone: SCRIPT_CONFIG.TIMEZONE,
          enforce_auth: PropertiesService.getScriptProperties().getProperty('ENFORCE_AUTH') === 'true',
          timestamp: new Date().toISOString(),
        },
      });
    }
    if (action === 'getVersions') {
      return handleGetVersions(e);
    }
    if (action === 'getReglas') {
      return handleGetReglasGet_(e);
    }
    const token = (e && e.parameter && e.parameter.token) || '';
    const params = e && e.parameter && e.parameter.params ? JSON.parse(e.parameter.params) : {};
    return dispatchAction_(action, params, token, null);
  } catch (err) {
    return errorResponse_(err);
  }
}

/**
 * Actualiza la marca de tiempo de un dominio en CacheService (TTL: 21600s = 6h).
 * Llamar esta función al final de cada operación de escritura exitosa en Sheets.
 */
function touchVersion(domain) {
  try {
    const cache = CacheService.getScriptCache();
    const key = 'dicorms_ver_' + domain;
    const stamp = String(Date.now());
    cache.put(key, stamp, 21600);
    return stamp;
  } catch (err) {
    return String(Date.now());
  }
}

/**
 * Lee las versiones actuales de uno o varios dominios sin tocar Google Sheets.
 * Ejemplo de llamada: ?action=getVersions&domains=inventario,compras,bom,puertas
 */
function handleGetVersions(e) {
  const cache = CacheService.getScriptCache();
  const rawDomains = (e && e.parameter && e.parameter.domains)
    ? e.parameter.domains
    : 'inventario,compras,bom,puertas';

  const domains = rawDomains
    .split(',')
    .map(function (d) { return d.trim(); })
    .filter(Boolean);

  const versions = {};
  domains.forEach(function (domain) {
    const val = cache.get('dicorms_ver_' + domain);
    versions[domain] = val || touchVersion(domain);
  });

  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, versions: versions, data: { versions: versions } }))
    .setMimeType(ContentService.MimeType.JSON);
}

function getDomainForEntity_(entity) {
  if (entity === 'reglas_aprendidas' || entity === 'log_agente_eventos' || entity === 'agente_habilidades' || entity === 'agente_preguntas_aprendizaje') return 'reglas';
  if (entity === 'receta_costeo_puerta') return 'reqmetales';
  if (entity === 'agenda_puertas') return 'puertas';
  if (entity === 'validacion_bom' || entity === 'bom_observaciones') return 'bom';
  if (entity === 'compras' || entity === 'ordenes_compra' || entity === 'cotizaciones_cabecera' || entity === 'cotizaciones_detalle' || entity === 'solicitudes_cab' || entity === 'solicitudes_det') return 'compras';
  if (entity.indexOf('ventas_') === 0) return 'ventas';
  if (entity.indexOf('supervisor_') === 0 || entity === 'puertas_readme') return 'supervision';
  if (entity.indexOf('gastos_') === 0 || entity.indexOf('bodega_') === 0) return 'gastos';
  return 'inventario';
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw appError_('BAD_REQUEST', 'El cuerpo de la petición POST está vacío.');
    }
    const req = JSON.parse(e.postData.contents);
    const action = req.action;
    const token = req.token || '';
    const requestId = req.requestId || null;
    const params = req.params || {};
    return dispatchAction_(action, params, token, requestId);
  } catch (err) {
    return errorResponse_(err);
  }
}

function dispatchAction_(action, params, token, requestId) {
  const routes = Object.assign(getRoutes_(), getForecastRoutes_());
  const handler = routes[action];
  if (!handler) {
    throw appError_('ACTION_NOT_FOUND', 'La acción solicitada no existe: ' + action);
  }

  let user = { username: 'anon', role: 'admin', taller: 'Todos' };
  if (action !== 'auth.login' && action !== 'health') {
    user = verifyTokenAndAuthorize_(token, action);
  }

  const result = handler(params, user, requestId);
  return jsonResponse_({ ok: true, data: result });
}


/* ========================================================================== *
 * SECCIÓN 1.1: VALIDADORES Y REGLAS DE NEGOCIO v4 (R-31 A R-48)
 * ========================================================================== */

const TALLERES_VALIDOS = ['Santa Ana', 'Sonsonate', 'Taller Central', 'Instaladores', 'Bodega'];

// SDD-017 (BUG-01): Clasificadores canónicos de Tipo de Movimiento
const TIPOS_MOVIMIENTO_CANONICOS = ['Salida', 'Devolución', 'Ajuste (+)', 'Ajuste (-)'];

function normalizarTipoMovimiento_(tipo) {
  const raw = String(tipo || '').trim();
  if (!raw) return 'Salida';
  const low = raw.toLowerCase();
  if (low === 'salida' || low.indexOf('salida') === 0) return 'Salida';
  if (low === 'devolucion' || low === 'devolución') return 'Devolución';
  if (low === 'ajuste (+)' || low === 'ajuste+') return 'Ajuste (+)';
  if (low === 'ajuste (-)' || low === 'ajuste-') return 'Ajuste (-)';
  if (low.indexOf('entrada') === 0) return 'Entrada (Compra)';
  throw appError_('VALIDATION', 'Tipo de movimiento inválido: "' + raw + '". Valores permitidos: ' + TIPOS_MOVIMIENTO_CANONICOS.join(', '));
}

function isTipoSalida_(tipo) {
  const low = String(tipo || '').trim().toLowerCase();
  return low.indexOf('salida') === 0 || low === 'ajuste (-)' || low === 'ajuste-';
}

function isTipoDevolucionOAjustePos_(tipo) {
  const low = String(tipo || '').trim().toLowerCase();
  return low === 'devolución' || low === 'devolucion' || low === 'ajuste (+)' || low === 'ajuste+';
}

function isTipoEntradaCompra_(tipo) {
  return String(tipo || '').trim().toLowerCase().indexOf('entrada') === 0;
}

function prepararPayloadMovimiento_(payload, defaultOrigen) {
  const p = Object.assign({}, payload || {});
  if (!p.id) {
    const seq = nextCorrelative_('MOV', 'MOV', 4);
    p.id = seq.formatted;
  }
  if (!p.origen) {
    p.origen = defaultOrigen || 'APP_WEB';
  }
  if (!p.uid) {
    p.uid = 'MOV-' + Utilities.getUuid().substring(0, 8);
  }
  p.updated_at = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  return p;
}

function normalizarTaller_(taller) {
  if (!taller) return 'Santa Ana';
  const t = String(taller).trim();
  if (t === 'Taller 1' || t.toLowerCase() === 'taller 1') return 'Taller Central';
  if (t === 'Instalador' || t.toLowerCase() === 'instalador') return 'Instaladores';
  if (t === 'Bodega Central') return 'Bodega';
  return t;
}

function validarTallerCanonico_(taller) {
  const t = normalizarTaller_(taller);
  if (TALLERES_VALIDOS.indexOf(t) === -1 && t !== 'Sin asignar' && t !== 'Consolidado Multi-Taller') {
    throw appError_('VALIDATION', 'Taller inválido: "' + taller + '". Solo se permiten: ' + TALLERES_VALIDOS.join(', '));
  }
  return t;
}

function getRoutes_() {
  return {
    // --- NUEVAS RUTAS v4.1: COTIZACIONES, PRECIOS PROVEEDOR Y CALIDAD ---
    'cotizaciones.list': handleCotizacionesList_,
    'cotizaciones.get': handleCotizacionesGet_,
    'cotizaciones.fromAlerts': handleCotizacionesFromAlerts_,
    'cotizaciones.create': handleCotizacionesCreate_,
    'cotizaciones.update': handleCotizacionesUpdate_,
    'cotizaciones.setEstado': handleCotizacionesSetEstado_,
    'cotizaciones.createSheet': handleCotizacionesCreateSheet_,
    'precios.list': handlePreciosList_,
    'precios.upsert': handlePreciosUpsert_,
    'precios.importBatch': handlePreciosImportBatch_,
    'precios.extraerDesdeTexto': handlePreciosExtraerDesdeTexto_,
    'precios.seedInicial': handlePreciosSeedInicial_,
    'calidad.get': handleCalidadGet_,
    'calidad.integridadStock': diagnosticarIntegridadStockV472,

    // --- SDD-014: AGENTE GUARDIÁN OPERATIVO, REGLAS Y AUDITORÍA GROQ ---
    'agente.validar': handleValidarConAgente_,
    'validarConAgente': handleValidarConAgente_,
    'agente.consultar': handleConsultarAgente_,
    'consultarMaestroHerrero': handleConsultarAgente_,
    'agente.reglas.list': handleGetReglas_,
    'getReglas': handleGetReglas_,
    'agente.reglas.guardar': handleGuardarRegla_,
    'guardarRegla': handleGuardarRegla_,
    'agente.reglas.setEstado': handleSetEstadoRegla_,
    'estadoRegla': handleSetEstadoRegla_,
    'agente.habilidades.list': handleGetHabilidades_,
    'getHabilidades': handleGetHabilidades_,
    'agente.habilidades.guardar': handleGuardarHabilidad_,
    'guardarHabilidad': handleGuardarHabilidad_,
    'agente.habilidades.setEstado': handleSetEstadoHabilidad_,
    'estadoHabilidad': handleSetEstadoHabilidad_,
    'agente.auditoria': handleAuditoriaSemanal_,
    'auditoriaSemanal': handleAuditoriaSemanal_,
    'agente.eventos.list': handleListLogEventos_,
    'getEventos': handleListLogEventos_,

    'auth.login': handleAuthLogin_,
    'auth.me': function (p, u) { return u; },
    'auth.updatePassword': handleAuthUpdatePassword_,
    'auth.cambiarPin': handleAuthUpdatePassword_,
    'config.get': handleConfigGet_,
    'schema.validate': handleSchemaValidate_,

    'catalogo.list': function (p) { return listEntity_('catalogo', p); },
    'catalogo.get': function (p) { return getByPk_('catalogo', p.sku); },
    'catalogo.create': function (p, u, reqId) { return createCatalogo_(p, u, reqId); },
    'catalogo.update': function (p, u, reqId) { return updateByPk_('catalogo', p.sku, p.changes, u, reqId); },
    'catalogo.nextSku': function (p) { return nextCorrelative_('SKU_' + (p.prefijo || 'CON'), p.prefijo || 'CON', 3); },
    'catalogo.kardex': handleCatalogoKardex_,
    'catalogo.checkRefs': handleCatalogoCheckRefs_,
    'catalogo.delete': handleCatalogoDelete_,
    'catalogo.inactivar': handleCatalogoInactivar_,
    'catalogo.descontinuar': handleCatalogoDescontinuar_,
    'catalogo.reactivar': handleCatalogoReactivar_,
    'catalogo.mergePreview': handleCatalogoMergePreview_,
    'catalogo.merge': handleCatalogoMerge_,

    // SDD-016: Requerimiento de Metales por Puerta (Individual, Lote, Resumen General y Consolidado N Puertas)
    'reqmetal.list': handleReqMetalList_,
    'reqmetal.upsert': handleReqMetalUpsert_,
    'reqmetal.saveBatch': handleReqMetalSaveBatch_,
    'reqmetal.resumenGeneral': handleReqMetalResumenGeneral_,
    'reqmetal.confirmar': handleReqMetalConfirmar_,
    'reqmetal.anular': handleReqMetalAnular_,
    'reqmetal.cargarBom': handleReqMetalCargarBom_,
    'reqmetal.consolidar': handleReqMetalConsolidar_,
    'reqmetal.exportar': handleReqMetalExportar_,
    'reqmetal.pedidos.list': handleReqMetalPedidosList_,

    'compras.list': function (p) { return listEntity_('compras', p); },
    'compras.get': function (p) { return getCompraByRow_(p); },
    'compras.create': function (p, u, reqId) { return createCompra_(p, u, reqId); },
    'compras.createBatch': function (p, u, reqId) { return createComprasBatch_(p, u, reqId); },
    'compras.update': function (p, u, reqId) { return updateRowByIndex_('compras', p.rowNumber, p.changes, u, reqId); },
    'compras.clear': function (p, u, reqId) { return clearRowByIndex_('compras', p.rowNumber, u, reqId); },
    // Mantener la ruta sin bloquear la inicialización del resto de la API.
    // La importación DTE debe implementarse antes de habilitar esta operación.
    'compras.importDte': function (params, user, requestId) {
      throw appError_('NOT_IMPLEMENTED',
        'La importación DTE aún no está implementada en este backend. No se registró ninguna compra.');
    },

    'movimientos.list': function (p) { return listEntity_('movimientos', p); },
    'movimientos.create': function (p, u, reqId) { return createMovimiento_(p, u, reqId); },
    'movimientos.createBatch': function (p, u, reqId) { return createMovimientosBatch_(p, u, reqId); },
    'movimientos.entregarAPuerta': handleEntregarAPuerta_,
    'movimientos.update': function (p, u, reqId) { return updateRowByIndex_('movimientos', p.rowNumber, p.changes, u, reqId); },
    'movimientos.clear': function (p, u, reqId) { return clearRowByIndex_('movimientos', p.rowNumber, u, reqId); },

    'prestamos.list': function (p) { return listEntity_('prestamos', p); },
    'prestamos.create': function (p, u, reqId) { return createPrestamo_(p, u, reqId); },
    'prestamos.devolver': handleDevolverPrestamo_,

    'seguimiento.list': function (p) { return listEntity_('seguimiento', p); },
    'seguimiento.upsert': handleSeguimientoUpsert_,
    'equivalencias.list': function (p) { return listEntity_('equivalencias', p); },
    'equivalencias.confirmar': handleConfirmarEquivalencia_,

    'conciliacion.get': handleConciliacionGet_,
    'dashboard.get': handleDashboardGet_,

    'puertas.list': function (p) { return listEntity_('agenda_puertas', p); },
    'puertas.create': handlePuertaCreate_,
    'puertas.update': handlePuertaUpdate_,
    'puertas.ajustes.get': handlePuertasAjustesGet_,
    'puertas.ajustes.save': handlePuertasAjustesSave_,
    'puertas.calcularMedidas': handlePuertasCalcularMedidas_,

    'instaladores.list': function (p) { return listEntity_('insumos_instaladores', p); },
    'instaladores.create': function (p, u, reqId) { return createRow_('insumos_instaladores', p, u, reqId); },
    'instaladores.createBatch': handleInstaladoresBatch_,
    'instaladores.update': function (p, u, reqId) { return updateRowByIndex_('insumos_instaladores', p.rowNumber, p.changes, u, reqId); },
    'instaladores.clear': function (p, u, reqId) { return clearRowByIndex_('insumos_instaladores', p.rowNumber, u, reqId); },

    // --- NUEVAS RUTAS v4.2 (SDD-011, SDD-012, SDD-010) ---
    'ordenes.list': function (p) { return listEntity_('ordenes_compra', p); },
    'ordenes.get': function (p) { return getByPk_('ordenes_compra', p.oc_id); },
    'ordenes.create': function (p, u, reqId) { return createRow_('ordenes_compra', p, u, reqId); },
    'ordenes.createFromCotizacion': handleOrdenesCreateFromCotizacion_,
    'ordenes.update': function (p, u, reqId) { return updateByPk_('ordenes_compra', p.oc_id, p.changes, u, reqId); },

    'recepciones.list': function (p) { return listEntity_('recepciones_bodega', p); },
    'recepciones.create': handleRecepcionesCreate_,

    'txn.list': function (p) { return listEntity_('_txn', p); },
    'txn.get': function (p) { return getByPk_('_txn', p.operation_id); },

    'compras.regularizarDte': handleComprasRegularizarDte_,

    // --- NUEVAS RUTAS v4.3: CRUD POLÍTICA SKU, CONTROL ERROR, VALIDACIÓN BOM Y METALES ---
    'politica.list': function (p) { return listEntity_('politica_sku', p); },
    'politica.get': function (p) { return getByPk_('politica_sku', p.sku); },
    'politica.upsert': handlePoliticaSkuUpsert_,
    'politica.clear': function (p, u, reqId) { return clearRowByIndex_('politica_sku', p.rowNumber, u, reqId); },

    'controlError.list': function (p) { return listEntity_('control_error', p); },
    'controlError.create': handleControlErrorCreate_,
    'controlError.update': function (p, u, reqId) { return updateRowByIndex_('control_error', p.rowNumber, p.changes, u, reqId); },
    'controlError.clear': function (p, u, reqId) { return clearRowByIndex_('control_error', p.rowNumber, u, reqId); },
    'controlError.summary': handleControlErrorSummary_,

    'bomValidacion.list': function (p) { return listEntity_('validacion_bom', p); },
    'bomValidacion.create': handleBomValidacionCreate_,
    'bomValidacion.update': function (p, u, reqId) { return updateByPk_('validacion_bom', p.validacion_id, p.changes, u, reqId); },
    'bomValidacion.aprobar': handleBomValidacionAprobar_,
    'bomValidacion.clear': function (p, u, reqId) { return clearRowByIndex_('validacion_bom', p.rowNumber, u, reqId); },

    'metalesPrecios.list': function (p) { return listEntity_('metales_precios', p); },
    'metalesPrecios.upsert': handleMetalesPreciosUpsert_,

    // --- NUEVAS RUTAS v4.4 (SDD-014: SOLICITUD SEMANAL, BLOQUEOS Y CIERRE CON APRENDIZAJE) ---
    'solicitud.generar': handleSolicitudGenerar_,
    'solicitud.list': handleSolicitudList_,
    'solicitud.get': handleSolicitudGet_,
    'solicitud.update': handleSolicitudUpdate_,
    'solicitud.aprobar': handleSolicitudAprobar_,
    'solicitud.enviar': handleSolicitudEnviar_,
    'recepcion.registrarSolicitud': handleRecepcionRegistrarSolicitud_,
    'control.cerrarSemana': handleControlCerrarSemana_,
    'bom.observaciones.list': function (p) { return listEntity_('bom_observaciones', p); },
    'bom.observaciones.create': function (p, u, reqId) { return createRow_('bom_observaciones', p, u, reqId); },
    'tolerancia.get': handleToleranciaGet_,
    'calidad.bloqueos': handleCalidadBloqueos_,

    // --- NUEVAS RUTAS v4.8 (SDD-018: COSTEO 3 CAPAS Y APRENDIZAJE DIARIO IA) ---
    'costeo.porPuerta': handleCosteoPorPuerta_,
    'costeo.resumenFabricacion': handleCosteoResumenFabricacion_,
    'costeo.receta.list': handleCosteoRecetaList_,
    'costeo.receta.upsert': handleCosteoRecetaUpsert_,
    'agente.aprendizaje.list': handleAgenteAprendizajeList_,
    'agente.aprendizaje.ejecutarCierre': handleAgenteAprendizajeEjecutarCierre_,
    'agente.aprendizaje.responder': handleAgenteAprendizajeResponder_,

    // --- NUEVAS RUTAS v5.0.0.0 (SDD-019: VENTAS PDF, SUPERVISIÓN IA Y BODEGA/GASTOS) ---
    'sales.listOrders': handleSalesListOrders_,
    'sales.deleteOrder': handleSalesDeleteOrder_,
    'sales.uploadPdf': handleSalesUploadPdf_,
    'sales.interpretPdf': handleSalesInterpretPdf_,
    'sales.getExtraction': handleSalesGetExtraction_,
    'sales.correctExtraction': handleSalesCorrectExtraction_,
    'sales.validateOrder': handleSalesValidateOrder_,
    'sales.getDoorPrices': handleSalesGetDoorPrices_,
    'sales.saveDoorPrice': handleSalesSaveDoorPrice_,
    'supervision.getAgenda': handleSupervisionGetAgenda_,
    'supervision.classifyDifficulty': handleSupervisionClassifyDifficulty_,
    'supervision.getReadme': handleSupervisionGetReadme_,
    'supervision.listParamProposals': handleSupervisionListParamProposals_,
    'supervision.proposeParameterAdjustment': handleSupervisionProposeParam_,
    'admin.resolveParameterProposal': handleAdminResolveParamProposal_,
    'supply.getTechnicalOrders': handleSupplyGetTechnicalOrders_,
    'supply.getMaterialRequirements': handleSupplyGetMaterialReqs_,
    'supply.getConsolidatedMaterials': handleSupplyGetConsolidated_,
    'supply.listExpenseProposals': handleSupplyListExpenseProposals_,
    'supply.prepareExpenseProposal': handleSupplyPrepareExpenseProposal_,
    'supply.resolveExpenseProposal': handleAdminResolveExpenseProposal_,
    'admin.resolveExpenseProposal': handleAdminResolveExpenseProposal_,
    'exports.salesPdf': handleExportsSalesPdf_,
    'exports.supervisorPdf': handleExportsSupervisorPdf_,
    'exports.supplyPdf': handleExportsSupplyPdf_,
  };
}

/* ========================================================================== *
 * SECCIÓN 4: CAPA DE ACCESO A GOOGLE SHEETS Y OPERACIONES CRUD GENÉRICAS
 * ========================================================================== */

function getSpreadsheet_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

const AUTO_PROVISION_SHEETS = {
  _TXN: ['operation_id', 'modulo', 'payload_hash', 'estado', 'usuario', 'respuesta_json', 'created_at'],
  _LOG: ['timestamp', 'usuario', 'accion', 'entidad', 'clave', 'antes_json', 'despues_json'],
  _SEQ: ['key', 'last_number', 'updated_at'],
  OrdenesCompra: ['OC ID', 'Fecha Emisión', 'Cot ID', 'Proveedor', 'SKU', 'Descripción', 'Cant. Pedida', 'Cant. Recibida', 'Precio Unit. Acordado', 'Total Acordado', 'Taller Destino', 'Estado', 'Usuario', 'uid', 'updated_at'],
  RecepcionesBodega: ['Recep ID', 'Fecha', 'OC ID', 'SKU', 'Cant. Recibida', 'Bodeguero', 'Notas', 'operation_id', 'uid'],
  Reglas_Aprendidas: ['id_regla', 'modulo', 'tipo', 'condicion_logica', 'mensaje_alerta', 'severidad', 'estado', 'origen', 'actualizado_en'],
  Log_Agente_Eventos: ['timestamp', 'modulo', 'status', 'payload_json', 'respuesta_json'],
  Agente_Habilidades: ['id_skill', 'nombre', 'modulo', 'descripcion', 'contenido_prompt', 'prioridad', 'estado', 'origen', 'actualizado_en'],
  Politica_SKU: ['SKU', 'Descripción', 'Cubeta', 'Proveedor Ref.', 'Clase ABC', 'Clase XYZ', 'Precio Unit. Sin IVA $', 'Días Colchón', 'Múltiplo Compra', 'Política Aplicada [Auto]', 'Estado', 'uid', 'updated_at'],
  Control_Error_Compras: ['Semana', 'SKU', 'Descripción', 'Stock Inicial', 'Compra Sugerida', 'Comprado Real', 'Consumido Salidas', 'Stock Min Objetivo', 'Compra Ideal [Auto]', 'Error Unid [Auto]', 'Error % [Auto]', 'Costo Unit Sin IVA $', 'Costo Exceso $ [Auto]', 'Estado [Auto]', 'Ajuste Regla / Nota', 'uid'],
  Validacion_BOM_Maestro: ['validacion_id', 'Fecha', 'Modelo Puerta', 'Tipo Puerta', 'SKU', 'Material', 'Cant. Marco', 'Cant. Hoja', 'Cant. Total [Auto]', 'Merma %', 'Confianza', 'Validado Por Maestro', 'Estado', 'Notas'],
  Metales_Precios_Ref: ['SKU', 'Material', 'Didelco Sin IVA $', 'Lemus Sin IVA $', 'Mejor Proveedor [Auto]', 'Mejor Precio $ [Auto]', 'Ahorro $/u [Auto]', 'Últ. Fecha', 'Cód. Didelco', 'Cód. Lemus', 'Nota'],
  Solicitudes_Cab: ['sol_id', 'fecha', 'semana_iso', 'sede', 'estado', 'creada_por', 'aprobada_por', 'confianza', 'bloqueos', 'nota', 'uid', 'updated_at'],
  Solicitudes_Det: ['sol_id', 'linea', 'sku', 'descripcion', 'unidad', 'origen_demanda', 'cant_calculada', 'cant_solicitada', 'rango_min', 'rango_max', 'tolerancia_pct', 'puertas_ref', 'cubeta', 'stock_conciliado', 'en_transito', 'cant_recibida', 'estado_linea', 'uid'],
  BOM_Observaciones: ['obs_id', 'modelo', 'sku', 'puerta_sku', 'cantidad_real', 'm2', 'fecha', 'valida', 'motivo_descarte'],
  Req_Metales: ['req_id', 'puerta_id', 'sku', 'material', 'cantidad', 'unidad', 'uso', 'confirmada', 'nota', 'estado', 'creado_por', 'creado_en', 'modificado_por', 'modificado_en', 'uid', 'capa', 'costo_unit_ref', 'subtotal_est'],
  Req_Pedidos: ['pedido_id', 'fecha', 'tipo', 'puertas_json', 'cant_puertas', 'total_lineas', 'resumen_unidades', 'lineas_sin_confirmar', 'formato', 'generado_por', 'snapshot_json', 'uid'],
  Config_Medidas_Puerta: ['clave', 'valor', 'unidad', 'descripcion', 'actualizado_por', 'actualizado_en'],
  Importar_Precios: ['SKU', 'Proveedor', 'Cód. Proveedor', 'Descripción', 'Precio Cotizado $', 'Incluye IVA (SI/NO)', 'Fecha', 'Fuente / Ref.', 'Estado Importación'],
  Receta_Costeo_Puerta: ['receta_id', 'modelo', 'sku', 'descripcion', 'cantidad_estandar', 'unidad', 'condicion', 'origen_dato', 'confianza', 'activo', 'ultima_validacion', 'updated_at', 'uid'],
  Agente_Preguntas_Aprendizaje: ['pregunta_id', 'fecha_cierre', 'categoria', 'puerta_id', 'sku_ref', 'pregunta', 'contexto_datos', 'opciones_json', 'estado', 'respuesta_usuario', 'accion_aplicada', 'respondido_por', 'respondido_en', 'uid'],
  // --- SDD-019 v5.0.0.0 ---
  Ventas_Ordenes: ['order_id', 'cliente', 'ubicacion', 'fecha_entrega', 'responsable', 'tipo_pedido', 'num_puertas', 'estado', 'document_id', 'pdf_nombre', 'pdf_sha256', 'notas_generales', 'creado_por', 'creado_en', 'validado_por', 'validado_en', 'updated_at'],
  Ventas_Puertas: ['door_id', 'order_id', 'cliente', 'tipo', 'modelo', 'alto', 'ancho', 'unidad', 'lado_chapa', 'sentido_apertura', 'estado', 'updated_at'],
  Ventas_Especificaciones: ['door_id', 'order_id', 'piso', 'vidrio', 'color', 'tipo_pintura', 'acabado', 'chambrana', 'mocheta', 'colochos', 'forjados', 'doble_hoja', 'ventanal', 'refuerzos', 'cerradura', 'manillon', 'haladera', 'bisagras', 'cantidad_bisagras', 'descuadres', 'notas_instalacion', 'observaciones', 'fotos_ref', 'pendientes_json', 'updated_at'],
  Ventas_Extracciones: ['extraction_id', 'document_id', 'order_id', 'pagina_fuente', 'campo', 'valor_ia', 'confianza', 'estado_revision', 'creado_en'],
  Ventas_Correcciones: ['correccion_id', 'extraction_id', 'order_id', 'door_id', 'campo', 'valor_original_ia', 'valor_corregido', 'usuario', 'fecha', 'estado_validacion'],
  Supervisor_Clasificacion: ['door_id', 'order_id', 'nivel', 'etiqueta', 'puntuacion', 'justificacion', 'version_parametros', 'clasificado_por', 'fecha'],
  Supervisor_Propuestas_IA: ['propuesta_ia_id', 'fecha', 'propuesto_por', 'caracteristica', 'regla_propuesta', 'motivo', 'estado', 'resuelto_por', 'comentario_admin', 'resuelto_en'],
  Supervisor_Parametros_IA: ['param_id', 'version', 'clave', 'valor', 'descripcion', 'estado', 'aprobado_por', 'aprobado_en'],
  Puertas_README: ['readme_id', 'door_id', 'order_id', 'version', 'contenido_md', 'resumen_json', 'generado_por', 'generado_en'],
  Bodega_Requerimientos: ['req_v5_id', 'door_id', 'order_id', 'sku', 'material', 'cantidad', 'unidad', 'receta_aplicada', 'estado', 'actualizado_en'],
  Bodega_Consolidados: ['cons_id', 'periodo', 'order_id', 'cliente', 'sku', 'material', 'unidad', 'cantidad_total', 'stock_actual', 'faltante', 'generado_en'],
  Gastos_Propuestas: ['proposal_id', 'fecha', 'order_id', 'cliente', 'necesidad_operativa', 'sede', 'sku', 'descripcion', 'cantidad', 'unidad', 'monto_individual', 'proveedor', 'cotizacion_ref', 'justificacion', 'prioridad', 'presentado_por', 'estado', 'version', 'updated_at'],
  Gastos_Resoluciones: ['approval_id', 'proposal_id', 'resolucion', 'comentario', 'resuelto_por', 'rol_resolutor', 'fecha'],
  Auditoria_Nuevos_Modulos: ['timestamp', 'usuario', 'rol', 'modulo', 'accion', 'referencia_id', 'resultado', 'detalle_json'],
};

function ensureSystemSheets_() {
  const ss = getSpreadsheet_();
  const created = [];
  Object.keys(AUTO_PROVISION_SHEETS).forEach(function (name) {
    if (!ss.getSheetByName(name)) {
      const sh = ss.insertSheet(name);
      const headers = AUTO_PROVISION_SHEETS[name];
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
      created.push(name);
    }
  });
  return created;
}

function getSheet_(name) {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(name);
  if (!sh && AUTO_PROVISION_SHEETS[name]) {
    sh = ss.insertSheet(name);
    const headers = AUTO_PROVISION_SHEETS[name];
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  if (!sh) {
    throw appError_('SHEET_NOT_FOUND', 'No se encontró la hoja requerida: ' + name);
  }
  return sh;
}

function headerMap_(sh, headerRow) {
  const maxCol = sh.getLastColumn();
  if (maxCol === 0) return {};
  const headers = sh.getRange(headerRow, 1, 1, maxCol).getValues()[0];
  const map = {};
  for (let c = 0; c < headers.length; c++) {
    const raw = String(headers[c] || '').trim();
    if (!raw) continue;
    map[raw] = c + 1;
    const lower = raw.toLowerCase();
    map[lower] = c + 1;
    const clean = lower.replace(/\s*\[.*?\]/g, '').trim();
    if (clean) map[clean] = c + 1;
  }
  return map;
}

function getColIdx_(cols, name) {
  if (!cols || !name) return undefined;
  if (cols[name] !== undefined) return cols[name];
  const lower = String(name).toLowerCase();
  if (cols[lower] !== undefined) return cols[lower];
  const clean = lower.replace(/\s*\[.*?\]/g, '').trim();
  if (cols[clean] !== undefined) return cols[clean];
  return undefined;
}

function firstFreeRow_(sh, def, cols) {
  const lastRow = sh.getLastRow();
  if (lastRow < def.firstRow) return def.firstRow;

  const numRows = lastRow - def.firstRow + 1;
  const maxCol = sh.getLastColumn();
  const data = sh.getRange(def.firstRow, 1, numRows, maxCol).getValues();
  const slotIndices = def.slotCols.map(function (sc) {
    const cIdx = getColIdx_(cols, sc);
    if (!cIdx) throw appError_('SCHEMA_MISMATCH', 'Falta columna clave ' + sc + ' en ' + def.sheet);
    return cIdx - 1;
  });

  let totalRowIndex = -1;
  for (let i = 0; i < data.length; i++) {
    const firstCell = String(data[i][0] || '').trim().toUpperCase();
    if (firstCell === 'TOTAL' || firstCell === 'RESUMEN') {
      totalRowIndex = def.firstRow + i;
      break;
    }
    const isFree = slotIndices.every(function (idx) {
      const val = data[i][idx];
      return val === '' || val === null || val === undefined;
    });
    if (isFree) {
      return def.firstRow + i;
    }
  }

  return ensureCapacity_(sh, def, totalRowIndex);
}

function ensureCapacity_(sh, def, totalRowIndex) {
  const addRows = SCRIPT_CONFIG.CAPACITY_BUFFER_ROWS;
  const maxCol = sh.getLastColumn();
  const templateRow = totalRowIndex > def.firstRow ? totalRowIndex - 1 : sh.getLastRow();

  sh.insertRowsAfter(templateRow, addRows);
  const sourceRange = sh.getRange(templateRow, 1, 1, maxCol);
  const targetRange = sh.getRange(templateRow + 1, 1, addRows, maxCol);

  sourceRange.copyTo(targetRange, SpreadsheetApp.CopyPasteType.PASTE_NORMAL, false);

  const cols = headerMap_(sh, def.headerRow);
  Object.keys(def.inputs).forEach(function (apiKey) {
    const colName = def.inputs[apiKey];
    const colIdx = getColIdx_(cols, colName);
    if (colIdx) {
      sh.getRange(templateRow + 1, colIdx, addRows, 1).clearContent();
    }
  });

  return templateRow + 1;
}

function writeInputs_(sh, row, cols, def, payload) {
  Object.keys(def.inputs).forEach(function (apiKey) {
    if (payload[apiKey] === undefined) return;
    const colName = def.inputs[apiKey];
    let colIdx = getColIdx_(cols, colName);
    if (!colIdx) {
      if (['platina', 'uid', 'updated_at', 'ref_tipo', 'ref_id', 'lote_id', 'origen', 'tiene_piso', 'medidas_fabricacion'].indexOf(apiKey) !== -1) {
        colIdx = sh.getLastColumn() + 1;
        sh.getRange(def.headerRow, colIdx).setValue(colName);
        cols[colName] = colIdx;
        cols[colName.toLowerCase()] = colIdx;
      } else {
        throw appError_('SCHEMA_MISMATCH', 'Columna no encontrada en ' + def.sheet + ': ' + colName);
      }
    }
    const coerced = coerceValue_(payload[apiKey], def.types && def.types[apiKey]);
    sh.getRange(row, colIdx).setValue(coerced);
  });
}

function readRow_(sh, row, cols, def) {
  const maxCol = sh.getLastColumn();
  const values = sh.getRange(row, 1, 1, maxCol).getValues()[0];
  const obj = { _rowNumber: row };

  const allMappings = Object.assign({}, def.inputs, def.computed);
  Object.keys(allMappings).forEach(function (apiKey) {
    const colName = allMappings[apiKey];
    const colIdx = getColIdx_(cols, colName);
    if (colIdx) {
      const raw = values[colIdx - 1];
      if (raw instanceof Date) {
        obj[apiKey] = Utilities.formatDate(raw, SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
      } else if (def.types && def.types[apiKey] === 'boolean') {
        obj[apiKey] = Boolean(raw === true || String(raw).toLowerCase() === 'true');
      } else {
        obj[apiKey] = raw;
      }
    }
  });
  return obj;
}

function createRow_(entity, payload, user, requestId) {
  const def = SCHEMA[entity];
  const sh = getSheet_(def.sheet);
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);

  try {
    if (requestId) {
      const cached = getCachedRequest_(requestId);
      if (cached) return cached;
    }

    const cols = headerMap_(sh, def.headerRow);
    const row = firstFreeRow_(sh, def, cols);
    writeInputs_(sh, row, cols, def, payload);
    SpreadsheetApp.flush();

    const out = readRow_(sh, row, cols, def);
    const response = {
      row: out,
      affected: getAffectedCatalogo_(payload.sku || payload.sku_catalogo || payload.sku_equipo),
    };

    logAudit_(user, 'CREATE', entity, String(out[def.pk] || row), null, out);
    touchVersion(getDomainForEntity_(entity));
    if (requestId) rememberRequest_(requestId, response);
    return response;
  } finally {
    lock.releaseLock();
  }
}

function updateByPk_(entity, pkValue, changes, user, requestId) {
  if (!pkValue) throw appError_('VALIDATION', 'Debe especificar la llave primaria para actualizar.');
  const def = SCHEMA[entity];
  const sh = getSheet_(def.sheet);
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);

  try {
    const cols = headerMap_(sh, def.headerRow);
    const pkHeader = def.inputs[def.pk] || def.computed[def.pk];
    const pkCol = cols[pkHeader];
    const lastRow = sh.getLastRow();
    const pkVals = sh.getRange(def.firstRow, pkCol, lastRow - def.firstRow + 1, 1).getValues();

    let targetRow = -1;
    for (let i = 0; i < pkVals.length; i++) {
      if (String(pkVals[i][0]).trim() === String(pkValue).trim()) {
        targetRow = def.firstRow + i;
        break;
      }
    }
    if (targetRow === -1) {
      throw appError_('NOT_FOUND', 'No se encontró registro con ' + def.pk + ' = ' + pkValue);
    }

    const before = readRow_(sh, targetRow, cols, def);
    writeInputs_(sh, targetRow, cols, def, changes);
    SpreadsheetApp.flush();
    const after = readRow_(sh, targetRow, cols, def);

    logAudit_(user, 'UPDATE', entity, String(pkValue), before, after);
    touchVersion(getDomainForEntity_(entity));
    return {
      row: after,
      affected: getAffectedCatalogo_(after.sku || after.sku_catalogo),
    };
  } finally {
    lock.releaseLock();
  }
}

function upsertByPk_(entity, pkValue, payload, user, requestId) {
  if (!pkValue) throw appError_('VALIDATION', 'Debe especificar la llave primaria para guardar.');
  const def = SCHEMA[entity];
  if (!def) throw appError_('VALIDATION', 'Entidad desconocida: ' + entity);
  const sh = getSheet_(def.sheet);
  const cols = headerMap_(sh, def.headerRow);
  const pkHeader = def.inputs[def.pk] || def.computed[def.pk];
  const pkCol = cols[pkHeader];
  const lastRow = sh.getLastRow();

  let exists = false;
  if (pkCol && lastRow >= def.firstRow) {
    const pkVals = sh.getRange(def.firstRow, pkCol, lastRow - def.firstRow + 1, 1).getValues();
    for (let i = 0; i < pkVals.length; i++) {
      if (String(pkVals[i][0]).trim() === String(pkValue).trim()) {
        exists = true;
        break;
      }
    }
  }

  if (exists) {
    const updated = updateByPk_(entity, pkValue, payload, user, requestId);
    return Object.assign({ action: 'UPDATED' }, updated);
  }
  const toCreate = Object.assign({}, payload);
  toCreate[def.pk] = pkValue;
  const created = createRow_(entity, toCreate, user, requestId);
  return Object.assign({ action: 'CREATED' }, created);
}

function updateRowByIndex_(entity, rowNumber, changes, user, requestId) {
  const def = SCHEMA[entity];
  const sh = getSheet_(def.sheet);
  if (!rowNumber || rowNumber < def.firstRow) {
    throw appError_('VALIDATION', 'Número de fila inválido: ' + rowNumber);
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);

  try {
    const cols = headerMap_(sh, def.headerRow);
    const before = readRow_(sh, rowNumber, cols, def);
    writeInputs_(sh, rowNumber, cols, def, changes);
    SpreadsheetApp.flush();
    const after = readRow_(sh, rowNumber, cols, def);

    logAudit_(user, 'UPDATE_ROW', entity, 'R' + rowNumber, before, after);
    touchVersion(getDomainForEntity_(entity));
    return {
      row: after,
      affected: getAffectedCatalogo_(after.sku || before.sku),
    };
  } finally {
    lock.releaseLock();
  }
}

function clearRowByIndex_(entity, rowNumber, user, requestId) {
  const def = SCHEMA[entity];
  const sh = getSheet_(def.sheet);
  if (!rowNumber || rowNumber < def.firstRow) {
    throw appError_('VALIDATION', 'Número de fila inválido para limpiar: ' + rowNumber);
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);

  try {
    const cols = headerMap_(sh, def.headerRow);
    const before = readRow_(sh, rowNumber, cols, def);
    Object.keys(def.inputs).forEach(function (apiKey) {
      const colIdx = cols[def.inputs[apiKey]];
      if (colIdx) sh.getRange(rowNumber, colIdx).clearContent();
    });
    SpreadsheetApp.flush();
    logAudit_(user, 'CLEAR_ROW', entity, 'R' + rowNumber, before, null);
    touchVersion(getDomainForEntity_(entity));
    return { clearedRow: rowNumber, affected: getAffectedCatalogo_(before.sku) };
  } finally {
    lock.releaseLock();
  }
}

function listEntity_(entity, params) {
  const def = SCHEMA[entity];
  const sh = getSheet_(def.sheet);
  const cols = headerMap_(sh, def.headerRow);
  const lastRow = sh.getLastRow();
  if (lastRow < def.firstRow) {
    return { rows: [], total: 0, page: 1, pageSize: 50 };
  }

  const maxCol = sh.getLastColumn();
  const rawData = sh.getRange(def.firstRow, 1, lastRow - def.firstRow + 1, maxCol).getValues();
  const allMappings = Object.assign({}, def.inputs, def.computed);

  const rows = [];
  for (let i = 0; i < rawData.length; i++) {
    const rowArr = rawData[i];
    const firstVal = String(rowArr[0] || '').trim().toUpperCase();
    if (firstVal === 'TOTAL' || firstVal === 'RESUMEN') continue;

    const hasSlot = def.slotCols.some(function (sc) {
      const cIdx = getColIdx_(cols, sc);
      if (!cIdx) return false;
      const idx = cIdx - 1;
      return rowArr[idx] !== '' && rowArr[idx] !== null && rowArr[idx] !== undefined;
    });
    if (!hasSlot) continue;

    const item = { _rowNumber: def.firstRow + i };
    Object.keys(allMappings).forEach(function (apiKey) {
      const colIdx = getColIdx_(cols, allMappings[apiKey]);
      if (colIdx) {
        const val = rowArr[colIdx - 1];
        if (val instanceof Date) {
          item[apiKey] = Utilities.formatDate(val, SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
        } else if (def.types && def.types[apiKey] === 'boolean') {
          item[apiKey] = Boolean(val === true || String(val).toLowerCase() === 'true');
        } else {
          item[apiKey] = val;
        }
      }
    });
    rows.push(item);
  }

  const filtered = applyQueryAndFilters_(rows, params || {});
  const page = Number((params && params.page) || 1);
  const pageSize = Number((params && params.pageSize) || 100);
  const start = (page - 1) * pageSize;

  return {
    rows: filtered.slice(start, start + pageSize),
    total: filtered.length,
    page: page,
    pageSize: pageSize,
  };
}

function getByPk_(entity, pkValue) {
  const res = listEntity_(entity, { pageSize: 5000 });
  const def = SCHEMA[entity];
  const found = res.rows.find(function (r) {
    return String(r[def.pk]).trim().toUpperCase() === String(pkValue).trim().toUpperCase();
  });
  if (!found) {
    throw appError_('NOT_FOUND', 'No existe ' + entity + ' con ' + def.pk + ' = ' + pkValue);
  }
  return found;
}

/* ========================================================================== *
 * SECCIÓN 5: TRANSACCIONES DE NEGOCIO (CATÁLOGO, COMPRAS, KARDEX, DTE, ETC.)
 * ========================================================================== */

function createCatalogo_(payload, user, requestId) {
  if (!payload.sku || !payload.descripcion || !payload.categoria || !payload.unidad) {
    throw appError_('VALIDATION', 'Campos obligatorios en Catálogo: sku, descripcion, categoria, unidad.');
  }
  const existing = listEntity_('catalogo', { pageSize: 5000 }).rows;
  if (existing.some(function (r) { return String(r.sku).toUpperCase() === String(payload.sku).toUpperCase(); })) {
    throw appError_('CONFLICT', 'El SKU ya existe en el Catálogo: ' + payload.sku);
  }
  if (!payload.activo) payload.activo = 'SI';
  if (!payload.estado_ciclo) payload.estado_ciclo = 'ACTIVO';
  return createRow_('catalogo', payload, user, requestId);
}

// ==========================================================================
// SDD-011 & SDD-012: MOTOR TRANSACCIONAL, IDEMPOTENCIA Y PMP PERPETUO (v4.2)
// ==========================================================================

/**
 * SDD-011 (Ampliado): Motor Transaccional e Idempotencia Persistente (_TXN)
 * Garantiza Libro Único (MOVIMIENTOSInsumosOperativo como SSOT),
 * detección de duplicados con _TXN y política de sobreventa controlada.
 */
function executeInventoryTx_(txConfig, user, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const modulo = txConfig.modulo || 'MOV';
    const opId = txConfig.operation_id || ('OP-' + modulo + '-' + Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyyMMdd') + '-' + Math.floor(100000 + Math.random() * 900000));

    // Hash canónico del payload (SKUs, cantidades, taller, referencia)
    const payloadHash = txConfig.payload_hash || sha256_(JSON.stringify({
      modulo: modulo,
      items: txConfig.items || [],
      cabecera: txConfig.cabecera || {},
    }));

    // 1. Chequeo de idempotencia persistente en _TXN (por operation_id exacto + ventana 60s por payload_hash)
    const shTxn = getSheet_('_TXN');
    const txnRows = shTxn.getDataRange().getValues();
    const txUsername = (user && user.username) || 'sistema';
    const nowMs = Date.now();
    const hashWindowMs = Number(SCRIPT_CONFIG.IDEMPOTENCY_HASH_WINDOW_MS || 60000);

    if (txnRows.length > 1) {
      // 1A. Coincidencia exacta por operation_id
      for (let i = 1; i < txnRows.length; i++) {
        if (String(txnRows[i][0]).trim() === opId) {
          const storedHash = String(txnRows[i][2]).trim();
          if (storedHash === payloadHash) {
            try {
              const parsed = JSON.parse(txnRows[i][5]);
              if (parsed && typeof parsed === 'object') {
                parsed.idempotent = true;
                parsed.dedup_reason = 'OPERATION_ID_EXACT';
                return parsed;
              }
              return parsed;
            } catch (e) {
              return { ok: true, operation_id: opId, idempotent: true, dedup_reason: 'OPERATION_ID_EXACT', estado: txnRows[i][3] };
            }
          } else {
            throw appError_('CONFLICT', '409 CONFLICT: operation_id "' + opId + '" ya fue utilizado con un contenido diferente.');
          }
        }
      }

      // 1B. Guardia anti-doble-clic (BUG-02 SDD-017): mismo (modulo, payload_hash, usuario) en <= 60s
      const startIdx = Math.max(1, txnRows.length - 100);
      for (let j = txnRows.length - 1; j >= startIdx; j--) {
        const rowMod = String(txnRows[j][1] || '').trim();
        const rowHash = String(txnRows[j][2] || '').trim();
        const rowUser = String(txnRows[j][4] || '').trim();
        if (rowMod === modulo && rowHash === payloadHash && rowUser === txUsername) {
          const rawTs = txnRows[j][6];
          let createdMs = NaN;
          if (rawTs instanceof Date) {
            createdMs = rawTs.getTime();
          } else if (rawTs) {
            const normTs = String(rawTs).trim().replace(' ', 'T');
            createdMs = Date.parse(normTs);
            if (isNaN(createdMs)) createdMs = new Date(String(rawTs)).getTime();
          }
          if (!isNaN(createdMs) && (nowMs - createdMs) >= -5000 && (nowMs - createdMs) <= hashWindowMs) {
            try {
              const parsedRecent = JSON.parse(txnRows[j][5]);
              if (parsedRecent && typeof parsedRecent === 'object') {
                parsedRecent.idempotent = true;
                parsedRecent.dedup_reason = 'PAYLOAD_HASH_WINDOW_60S';
                return parsedRecent;
              }
              return parsedRecent;
            } catch (e) {
              return { ok: true, operation_id: String(txnRows[j][0] || opId), idempotent: true, dedup_reason: 'PAYLOAD_HASH_WINDOW_60S', estado: txnRows[j][3] };
            }
          }
        }
      }
    }

    // 2. Validación de política de sobreventa (D-4 / Regla 6.2)
    const items = txConfig.items || [];
    const offlineOverride = txConfig.offline_override === true;
    let estadoTx = 'CONFIRMADO';

    const catRows = listEntity_('catalogo', { pageSize: 5000 }).rows;
    const catMap = {};
    catRows.forEach(function (c) { if (c.sku) catMap[c.sku] = c; });

    if (txConfig.isSalida) {
      for (let j = 0; j < items.length; j++) {
        const it = items[j];
        const s = it.sku || it.codigo;
        const q = Math.abs(Number(it.cantidad || 0));
        const c = catMap[s] || {};
        const stockActual = Number(c.stock_actual ?? 0);
        if (stockActual < q) {
          if (offlineOverride) {
            estadoTx = 'STOCK_NEGATIVO_OFFLINE';
          } else {
            throw appError_('INSUFFICIENT_STOCK', '422 INSUFFICIENT_STOCK: Stock insuficiente para SKU ' + s + '. Stock disponible: ' + stockActual + ', solicitado: ' + q + '. Operación bloqueada (active offline_override si es entrega en obra).');
          }
        }
      }
    }

    // 3. Ejecutar la mutación atómica
    const executionResult = txConfig.action(opId, estadoTx);

    // 4. Registrar en _TXN
    const respJson = JSON.stringify(executionResult);
    shTxn.appendRow([
      opId,
      modulo,
      payloadHash,
      estadoTx,
      (user && user.username) || 'sistema',
      respJson,
      Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss'),
    ]);

    logAudit_(user, 'TX_EXECUTE', modulo, opId, null, {
      operation_id: opId,
      estado: estadoTx,
      items_count: items.length,
    });

    return executionResult;
  } finally {
    lock.releaseLock();
  }
}

/**
 * SDD-012: Recálculo de PMP Perpetuo (NIC 2 / NIIF)
 * Se calcula en cada entrada y se almacena en Catalogo Columna U (PMP $) y V (Valoración).
 */
function updatePmpPerpetuo_(sku, cantEntrada, costoNetoUnitario) {
  if (!sku || cantEntrada <= 0 || costoNetoUnitario <= 0) return;
  const ss = getSpreadsheet_();
  const shCat = ss.getSheetByName('Catalogo');
  if (!shCat) return;

  const data = shCat.getDataRange().getValues();
  for (let r = 3; r < data.length; r++) {
    if (String(data[r][0]).trim().toUpperCase() === String(sku).trim().toUpperCase()) {
      const stockActual = Number(data[r][17] || 0); // Col R (index 17)
      const pmpActual = Number(data[r][20] || 0);   // Col U (index 20)

      let pmpNuevo = costoNetoUnitario;
      if (stockActual > 0) {
        pmpNuevo = ((stockActual * pmpActual) + (cantEntrada * costoNetoUnitario)) / (stockActual + cantEntrada);
      }
      pmpNuevo = Number(pmpNuevo.toFixed(4));

      // Guardar valor en Col U (col 21, 1-indexed)
      shCat.getRange(r + 1, 21).setValue(pmpNuevo);
      break;
    }
  }
}

/**
 * SDD-012: Tratamiento Fiscal DTE El Salvador (Art. 163 Código Tributario)
 * CCF (DTE-03): Inventario al Neto, IVA Crédito Fiscal 13%, Percepción 1% (anticipo IVA, NO costo).
 * Factura (DTE-01): Costo incluye IVA (no deducible).
 */
function calculateDteTaxBreakdown_(precioUnitarioPagado, tipoDte, proveedor) {
  const isCcf = String(tipoDte || '').toUpperCase().indexOf('CCF') !== -1 || tipoDte === '03';
  const totalUni = Number(precioUnitarioPagado || 0);

  if (isCcf) {
    const netoUni = Number((totalUni / 1.13).toFixed(4));
    const iva13Uni = Number((netoUni * 0.13).toFixed(4));
    // Percepción 1% si proveedor es Gran Contribuyente (ej. Freund) y base >= $100.00
    const provStr = String(proveedor || '').toLowerCase();
    const esGranContribuyente = provStr.indexOf('freund') !== -1 || provStr.indexOf('vidri') !== -1 || provStr.indexOf('sisa') !== -1;
    const percepcion1Uni = (esGranContribuyente && totalUni >= 100.0) ? Number((netoUni * 0.01).toFixed(4)) : 0;
    return {
      costo_neto_unit: netoUni,
      iva_credito_13: iva13Uni,
      iva_percibido_1: percepcion1Uni,
      total_con_percepcion: Number((netoUni + iva13Uni + percepcion1Uni).toFixed(4)),
      afecta_pmp_unit: netoUni,
    };
  } else {
    // Factura consumidor final o no deducible: todo el valor es costo
    return {
      costo_neto_unit: totalUni,
      iva_credito_13: 0,
      iva_percibido_1: 0,
      total_con_percepcion: totalUni,
      afecta_pmp_unit: totalUni,
    };
  }
}

function createCompra_(payload, user, requestId) {
  const catItem = validateSkuExists_(payload.sku);
  if (isSkuInactivoSDD015_(catItem)) {
    const sucMsg = catItem.sustituido_por ? ' Sustituido por: ' + catItem.sustituido_por + '.' : '';
    throw appError_('SKU_INACTIVO', 'SDD-015: No se permiten compras nuevas para el SKU ' + catItem.sku + ' (estado: ' + (catItem.estado_ciclo || 'INACTIVO') + ').' + sucMsg);
  }
  const cantRecibida = Number(payload.cant_recibida || 0);
  if (cantRecibida <= 0) {
    throw appError_('VALIDATION', 'La cantidad recibida en Compras debe ser mayor a 0.');
  }
  if (!payload.fecha) {
    payload.fecha = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  }
  if (!payload.tipo_dte) {
    payload.tipo_dte = 'Pendiente';
  }

  // SDD-012: Cálculo fiscal DTE y plazo de regularización
  const tax = calculateDteTaxBreakdown_(payload.precio_unit_pagado, payload.tipo_dte, payload.proveedor);
  payload.costo_neto_unit = tax.costo_neto_unit;
  payload.iva_credito = tax.iva_credito_13;
  payload.iva_percibido = tax.iva_percibido_1;

  // Límite de 5 días hábiles si es Pendiente (R-43)
  if (payload.tipo_dte === 'Pendiente') {
    const fecCompra = new Date(payload.fecha);
    const limite = new Date(fecCompra.getTime() + 5 * 24 * 3600 * 1000);
    payload.fecha_limite_dte = Utilities.formatDate(limite, SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  }

  // SDD-017 (BUG-04): Prevención de compras duplicadas (misma fecha, proveedor, sku, cant_recibida y n_dte o < 60s)
  if (!payload.forzar_duplicado) {
    const existingCompras = listEntity_('compras', { pageSize: 5000 }).rows || [];
    const provNorm = String(payload.proveedor || '').trim().toLowerCase();
    const skuNorm = String(payload.sku || '').trim().toUpperCase();
    const dteNorm = String(payload.n_dte || '').trim().toUpperCase();
    const dupMatch = existingCompras.find(function (c) {
      const sameCore =
        String(c.fecha || '').slice(0, 10) === String(payload.fecha).slice(0, 10) &&
        String(c.proveedor || '').trim().toLowerCase() === provNorm &&
        String(c.sku || '').trim().toUpperCase() === skuNorm &&
        Number(c.cant_recibida || 0) === cantRecibida;
      if (!sameCore) return false;
      if (dteNorm && String(c.n_dte || '').trim().toUpperCase() === dteNorm) return true;
      // Si el precio es igual o cercano (ej. con/sin IVA del mismo proveedor mismo día misma cantidad)
      const pPrev = Number(c.precio_unit_pagado || 0);
      const pNew = Number(payload.precio_unit_pagado || 0);
      if (pPrev > 0 && pNew > 0) {
        const ratio = Math.max(pPrev, pNew) / Math.min(pPrev, pNew);
        if (ratio <= 1.15) return true;
      }
      return false;
    });
    if (dupMatch) {
      throw appError_(
        'DUPLICATE_PURCHASE',
        '409 DUPLICATE_PURCHASE: Ya existe una compra registrada el ' + payload.fecha +
        ' de ' + payload.proveedor + ' por ' + cantRecibida + ' u. de ' + skuNorm +
        ' (fila ' + dupMatch._rowNumber + '). Si realmente es una segunda entrega distinta, reenvíe con forzar_duplicado: true.'
      );
    }
  }

  const resCompra = createRow_('compras', payload, user, requestId);

  // SDD-011 / SDD-017: Registro espejo de auditoría en MOVIMIENTOSInsumosOperativo (con ID secuencial MOV-NNNN; excluido de Catalogo!L y Kardex)
  const movPayload = prepararPayloadMovimiento_({
    fecha: payload.fecha,
    tipo: 'Entrada (Compra)',
    sku: payload.sku,
    cantidad: cantRecibida,
    taller_destino: payload.taller_destino || 'Bodega Central',
    entregado_a: payload.proveedor || 'Proveedor',
    observaciones: 'Recepción Compra ' + (payload.n_dte ? 'DTE ' + payload.n_dte : '') + (payload.observaciones ? ' | ' + payload.observaciones : ''),
    ref_tipo: 'COMPRA',
    ref_id: payload.n_dte || (resCompra.row && resCompra.row._rowNumber ? 'ROW-' + resCompra.row._rowNumber : 'COMPRA'),
  }, 'COMPRA');
  createRow_('movimientos', movPayload, user, requestId ? requestId + '_mov' : null);

  // SDD-012: Actualización de PMP Perpetuo
  updatePmpPerpetuo_(payload.sku, cantRecibida, tax.afecta_pmp_unit);

  return resCompra;
}

function getCompraByRow_(params) {
  const rowNumber = Number(params && (params.rowNumber || params.row_id || params.id));
  const def = SCHEMA.compras;
  const sh = getSheet_(def.sheet);
  if (!rowNumber || rowNumber < def.firstRow || rowNumber > sh.getLastRow()) {
    throw appError_('NOT_FOUND', 'No se encontró la compra en la fila: ' + rowNumber);
  }
  const cols = headerMap_(sh, def.headerRow);
  const row = readRow_(sh, rowNumber, cols, def);
  if (!row.sku && !row.fecha) {
    throw appError_('NOT_FOUND', 'La fila de compra solicitada está vacía: ' + rowNumber);
  }
  return row;
}

function createComprasBatch_(params, user, requestId) {
  const cabecera = (params && params.cabecera) || {};
  const lineas = (params && (params.lineas || params.items)) || [];
  if (!Array.isArray(lineas) || !lineas.length) {
    throw appError_('VALIDATION', 'Debe enviar al menos una línea de compra.');
  }

  const results = [];
  lineas.forEach(function (lin, idx) {
    const merged = Object.assign({}, cabecera, lin);
    const subReqId = requestId ? requestId + '_' + idx : null;
    results.push(createCompra_(merged, user, subReqId));
  });
  return { count: results.length, items: results };
}

function handleComprasRegularizarDte_(params, user, requestId) {
  const rowNum = Number(params && (params.row_number || params.rowNumber));
  if (!rowNum || rowNum < SCHEMA.compras.firstRow) {
    throw appError_('VALIDATION', 'Debe especificar row_number válido para regularizar DTE.');
  }
  const compra = getCompraByRow_({ rowNumber: rowNum });
  const nuevoTipo = params.tipo_dte || 'CCF';
  const nuevoDte = params.n_dte || '';

  const changes = {
    tipo_dte: nuevoTipo,
    n_dte: nuevoDte,
  };
  if (params.observaciones !== undefined) {
    changes.observaciones = params.observaciones;
  }

  const upd = updateRowByIndex_('compras', rowNum, changes, user, requestId);
  const tax = calculateDteTaxBreakdown_(compra.precio_unit_pagado, nuevoTipo, compra.proveedor);
  updatePmpPerpetuo_(compra.sku, Number(compra.cant_recibida || 0), tax.afecta_pmp_unit);

  logAudit_(user, 'REGULARIZAR_DTE', 'compras', 'Row_' + rowNum, compra, {
    sku: compra.sku,
    nuevo_tipo_dte: nuevoTipo,
    nuevo_dte: nuevoDte,
    pmp_recalculado_con: tax.afecta_pmp_unit,
  });

  return { ok: true, row_number: rowNum, sku: compra.sku, nuevo_tipo_dte: nuevoTipo, row: upd.row };
}

function createMovimiento_(payload, user, requestId) {
  validateSkuExists_(payload.sku);
  const cantidad = Number(payload.cantidad || 0);
  if (cantidad <= 0) {
    throw appError_('VALIDATION', 'La cantidad del movimiento debe ser estrictamente mayor a 0.');
  }

  // SDD-017 (BUG-01): Normalizar estrictamente al catálogo canónico ('Salida', 'Devolución', 'Ajuste (+)', 'Ajuste (-)')
  const tipoOriginal = String(payload.tipo || '').trim();
  const tipoCanonico = normalizarTipoMovimiento_(tipoOriginal || 'Salida');

  if (tipoCanonico === 'Salida') {
    const taller = String(payload.taller_destino || '').trim();
    if (!taller || taller.toLowerCase() === 'sin asignar') {
      throw appError_('VALIDATION', 'Toda Salida de insumos requiere indicar el Taller / destino válido.');
    }
    // SDD-014 G-07: exigir puerta_sku en salidas a taller de materiales por puerta (MET/HER/VID)
    const skuUpper = String(payload.sku || '').trim().toUpperCase();
    const esMaterialPuerta = /^(MET|HER|VID)-/.test(skuUpper);
    const puertaRef = String(payload.puerta_sku || payload.ref_id || '').trim();
    if (tipoCanonico === 'Salida' && esMaterialPuerta && !puertaRef && !payload.omitir_puerta_admin) {
      throw appError_('VALIDATION', 'G-07: Toda salida a taller de metales, herrajes o vidrio (' + skuUpper + ') requiere vincular puerta_sku para medir consumo real por puerta.');
    }
    if (puertaRef && !payload.ref_tipo) {
      payload.ref_tipo = 'PUERTA';
      payload.ref_id = puertaRef;
    } else if (!payload.ref_tipo) {
      if (tipoOriginal.toLowerCase().indexOf('instalador') !== -1 || taller.toLowerCase() === 'instaladores') {
        payload.ref_tipo = 'INSTALADOR';
      } else {
        payload.ref_tipo = 'TALLER';
      }
      if (!payload.ref_id) payload.ref_id = taller;
    }
  }

  if (!payload.fecha) {
    payload.fecha = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  }

  // Ejecución a través del Motor Transaccional e Idempotente (SDD-011 + SDD-017 BUG-02)
  const txConfig = {
    modulo: 'MOV',
    operation_id: payload.operation_id,
    isSalida: isTipoSalida_(tipoCanonico),
    offline_override: payload.offline_override === true,
    items: [{ sku: String(payload.sku || '').trim().toUpperCase(), cantidad: cantidad }],
    cabecera: {
      fecha: String(payload.fecha || '').slice(0, 10),
      tipo: tipoCanonico,
      taller_destino: String(payload.taller_destino || '').trim(),
      entregado_a: String(payload.entregado_a || '').trim(),
      ref_id: String(payload.ref_id || payload.puerta_sku || '').trim(),
    },
    action: function (opId, estadoTx) {
      const movReady = prepararPayloadMovimiento_(Object.assign({}, payload, {
        tipo: tipoCanonico,
        operation_id: opId,
        estado_tx: estadoTx,
      }), payload.origen || 'APP_WEB');
      const res = createRow_('movimientos', movReady, user, requestId);
      res.operation_id = opId;
      res.estado_tx = estadoTx;
      res.stockWarning = (res.affected && res.affected.stock_actual < 0)
        ? '⚠ El stock actual de ' + payload.sku + ' quedó en negativo (' + res.affected.stock_actual + ').'
        : null;
      // SDD-015 §4 Caso C.5: Transición automática a ARCHIVADO si el SKU inactivo/descontinuado llegó a stock 0
      if (res.affected && Number(res.affected.stock_actual || 0) <= 0) {
        tryAutoArchiveSkuZeroStock_(payload.sku, user);
      }
      return res;
    },
  };

  return executeInventoryTx_(txConfig, user, requestId);
}

function createMovimientosBatch_(params, user, requestId) {
  const cabecera = params.cabecera || {};
  const lineas = params.lineas || [];
  if (!lineas.length) throw appError_('VALIDATION', 'Debe enviar al menos una línea de salida.');

  const results = [];
  lineas.forEach(function (lin, idx) {
    const merged = Object.assign({}, cabecera, lin);
    const subReqId = requestId ? requestId + '_' + idx : null;
    results.push(createMovimiento_(merged, user, subReqId));
  });
  return { count: results.length, items: results };
}

function handleEntregarAPuerta_(params, user, requestId) {
  if (!params.sku_puerta) {
    throw appError_('VALIDATION', 'Debe indicar sku_puerta para vincular la salida a la puerta.');
  }
  const puerta = getByPk_('agenda_puertas', params.sku_puerta);
  const movPayload = {
    fecha: params.fecha || Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd'),
    tipo: 'Salida',
    sku: params.sku,
    cantidad: params.cantidad,
    taller_destino: params.taller_destino || puerta.taller || 'Santa Ana',
    entregado_a: params.entregado_a || '',
    observaciones: 'Puerta ' + params.sku_puerta + ' (' + (puerta.cliente || '') + ') | ' + (params.observaciones || ''),
    ref_tipo: 'PUERTA',
    ref_id: params.sku_puerta,
    operation_id: params.operation_id,
    origen: 'APP_WEB',
  };
  return createMovimiento_(movPayload, user, requestId);
}

function handleInstaladoresBatch_(params, user, requestId) {
  const cabecera = params.cabecera || {};
  const lineas = params.lineas || [];
  if (!lineas.length) {
    throw appError_('VALIDATION', 'Debe enviar al menos una línea para InsumosInstaladores.');
  }

  // R-32: Rechazar si incluye equipos EQU-* (deben ir a Préstamos)
  lineas.forEach(function (lin) {
    const itemSku = lin.sku || lin.codigo;
    if (itemSku && itemSku.indexOf('EQU-') === 0) {
      throw appError_('VALIDATION', 'Los equipos y herramientas (EQU-*) deben registrarse en Préstamos, no en Insumos.');
    }
  });

  const loteId = 'LOT-' + Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyMMdd-HHmm') + '-' + Math.floor(Math.random() * 900 + 100);
  const fechaHoy = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const tallerDestino = 'Instaladores';
  const instaladorNombre = cabecera.encargado_instalacion || cabecera.instalador || 'Instaladores';
  const bodegaNombre = cabecera.encargado_bodega || (user ? user.username : 'Bodega Central');

  // SDD-011 + SDD-017: Ejecución transaccional e idempotente con Libro Único y Tipo = 'Salida'
  const txConfig = {
    modulo: 'INSTALADORES',
    operation_id: params.operation_id,
    isSalida: true,
    offline_override: params.offline_override === true,
    items: lineas.map(function (l) { return { sku: String(l.sku || l.codigo || '').trim().toUpperCase(), cantidad: Math.abs(Number(l.cantidad || 0)) }; }),
    cabecera: {
      fecha: fechaHoy,
      taller: tallerDestino,
      instalador: instaladorNombre,
    },
    action: function (opId, estadoTx) {
      const results = [];
      lineas.forEach(function (lin, idx) {
        const cant = Math.abs(Number(lin.cantidad || 0));
        const subReqId = requestId ? requestId + '_' + idx : null;
        const itemSku = lin.sku || lin.codigo || '';

        // 1. Descuento atómico en MOVIMIENTOSInsumosOperativo (Tipo canónico 'Salida', ID secuencial MOV-NNNN)
        let movUid = 'MOV-' + Utilities.getUuid().substring(0, 8);
        if (cant > 0 && itemSku && itemSku !== 'S/SKU') {
          const movPayload = prepararPayloadMovimiento_({
            fecha: fechaHoy,
            tipo: 'Salida',
            sku: itemSku,
            cantidad: cant,
            taller_destino: tallerDestino,
            entregado_a: instaladorNombre,
            observaciones: 'Despacho instalador lote ' + loteId + (lin.insumo ? ' | ' + lin.insumo : ''),
            ref_tipo: 'INSTALADOR',
            ref_id: loteId,
            lote_id: loteId,
            uid: movUid,
          }, 'INSTALADORES');
          createRow_('movimientos', movPayload, user, subReqId ? subReqId + '_mov' : null);
        }

        // 2. Registro persistente en InsumosInstaladores
        const payload = {
          fecha: fechaHoy,
          lote_id: loteId,
          sku: itemSku,
          codigo: itemSku,
          insumo: lin.insumo || lin.descripcion || itemSku,
          check: lin.check === true || lin.check === 'SI' || lin.check === 'true' ? 'SI' : 'NO',
          cantidad: cant,
          taller: tallerDestino,
          encargado_instalacion: instaladorNombre,
          encargado_bodega: bodegaNombre,
          mov_uid: movUid,
          uid: 'INS-' + Utilities.getUuid().substring(0, 8),
          updated_at: Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss'),
        };
        results.push(createRow_('insumos_instaladores', payload, user, subReqId));
      });

      return {
        ok: true,
        operation_id: opId,
        estado_tx: estadoTx,
        count: results.length,
        lote_id: loteId,
        items: results,
      };
    },
  };

  return executeInventoryTx_(txConfig, user, requestId);
}

// --- CRUCE DE TRES VÍAS: ÓRDENES DE COMPRA Y RECEPCIONES DE BODEGA (SDD-012) ---

function handleOrdenesCreateFromCotizacion_(params, user, requestId) {
  const cotId = params.cotizacion_id;
  if (!cotId) throw appError_('VALIDATION', 'Debe indicar cotizacion_id para generar la Orden de Compra.');

  const cot = handleCotizacionesGet_({ cot_id: cotId });
  const ocId = 'OC-26-' + ('0000' + (listEntity_('ordenes_compra', { pageSize: 5000 }).rows.length + 1)).slice(-4);
  const fechaHoy = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');

  const payloadOC = {
    oc_id: ocId,
    fecha_emision: fechaHoy,
    cotizacion_id: cotId,
    proveedor: cot.proveedor || 'Freund',
    taller_destino: cot.taller_destino || 'Sonsonate',
    estado: 'EMITIDA',
    total_orden: Number(cot.total || 0),
    cant_items: Number(cot.items_marcados || (cot.lineas ? cot.lineas.length : 0)),
    notas: 'Generada desde Cotización ' + cotId + (params.notas ? ' | ' + params.notas : ''),
    uid: 'OC-' + Utilities.getUuid().substring(0, 8),
    updated_at: Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss'),
  };

  const res = createRow_('ordenes_compra', payloadOC, user, requestId);

  // Marcar cotización como APROBADA
  handleCotizacionesSetEstado_({ cot_id: cotId, estado: 'APROBADA' }, user, requestId);

  return { ok: true, oc_id: ocId, row: res };
}

function handleRecepcionesCreate_(params, user, requestId) {
  const ocId = params.oc_id;
  const sku = params.sku;
  const cantRecibida = Number(params.cant_recibida || 0);

  if (!sku || cantRecibida <= 0) {
    throw appError_('VALIDATION', 'Debe indicar SKU y cantidad recibida mayor a 0.');
  }

  const recId = 'REC-' + Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyMMdd-HHmm') + '-' + Math.floor(Math.random() * 900 + 100);
  const fechaHoy = params.fecha_recepcion || Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const movUid = 'MOV-REC-' + Utilities.getUuid().substring(0, 8);

  // 1. Guardar en RecepcionesBodega
  const payloadRec = {
    recepcion_id: recId,
    fecha_recepcion: fechaHoy,
    oc_id: ocId || 'COMPRA_DIRECTA',
    sku: sku,
    cant_recibida: cantRecibida,
    recibido_por: (user && user.username) || 'Bodega Central',
    taller: params.taller || 'Bodega Central',
    mov_uid: movUid,
    observaciones: params.observaciones || '',
    uid: 'REC-' + Utilities.getUuid().substring(0, 8),
    created_at: Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss'),
  };
  const resRec = createRow_('recepciones_bodega', payloadRec, user, requestId);

  // 2. Registrar Entrada física en Kardex único (con correlativo MOV-NNNN)
  const movPayload = prepararPayloadMovimiento_({
    fecha: fechaHoy,
    tipo: 'Entrada (Compra)',
    sku: sku,
    cantidad: cantRecibida,
    taller_destino: params.taller || 'Bodega Central',
    entregado_a: (user && user.username) || 'Bodega Central',
    observaciones: 'Recepción ' + recId + (ocId ? ' contra ' + ocId : '') + (params.observaciones ? ' | ' + params.observaciones : ''),
    ref_tipo: 'RECEPCION_OC',
    ref_id: ocId || recId,
    uid: movUid,
  }, 'RECEPCION_OC');
  createRow_('movimientos', movPayload, user, requestId ? requestId + '_mov' : null);

  // 3. Actualizar estado y cant_recibida en OrdenesCompra si viene vinculada
  if (ocId && ocId !== 'COMPRA_DIRECTA') {
    try {
      const oc = getByPk_('ordenes_compra', ocId);
      if (oc) {
        updateByPk_('ordenes_compra', ocId, {
          estado: 'PARCIAL',
          updated_at: Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss'),
        }, user, requestId);
      }
    } catch (e) { }
  }

  // 4. Si se indicó precio unitario neto, actualizar PMP Perpetuo
  if (params.precio_neto_unit && Number(params.precio_neto_unit) > 0) {
    updatePmpPerpetuo_(sku, cantRecibida, Number(params.precio_neto_unit));
  }

  return { ok: true, recepcion_id: recId, mov_uid: movUid };
}

function createPrestamo_(payload, user, requestId) {
  const catItem = validateSkuExists_(payload.sku_equipo);
  if (String(catItem.categoria).indexOf('Equipos') === -1 && String(payload.sku_equipo).indexOf('EQU-') !== 0) {
    throw appError_('VALIDATION', 'La hoja PrestamosEquipos solo admite SKUs de Equipos y herramientas (EQU-*).');
  }
  if (Number(payload.cant_prestada || 0) <= 0) {
    throw appError_('VALIDATION', 'La cantidad prestada debe ser mayor a 0.');
  }
  payload.cant_devuelta = Number(payload.cant_devuelta || 0);

  // R-32 & R-43 (SDD-009): Bloqueo estricto de nuevos préstamos a quienes tienen herramientas vencidas
  const persona = String(payload.persona || '').trim().toLowerCase();
  if (persona) {
    const todosPrestamos = listEntity_('prestamos', { pageSize: 500 }).rows;
    const tieneVencidos = todosPrestamos.some(function (p) {
      const pPersona = String(p.persona || '').trim().toLowerCase();
      const cantPend = (Number(p.cant_prestada) || 0) - (Number(p.cant_devuelta) || 0);
      const estado = String(p.estado || '').toUpperCase();
      return pPersona === persona && cantPend > 0 && (estado === 'VENCIDO' || estado === 'MORA' || estado.indexOf('VENCID') !== -1);
    });

    if (tieneVencidos && !payload.autorizacion_gerencia) {
      throw appError_('FORBIDDEN', 'R-32: ' + payload.persona + ' tiene herramientas con plazo vencido pendientes de devolución (PR-*). Nuevos préstamos bloqueados hasta finiquitar saldo o autorización expresa de Gerencia.');
    }
  }

  return createRow_('prestamos', payload, user, requestId);
}

function handleDevolverPrestamo_(params, user, requestId) {
  const prestamo = getByPk_('prestamos', params.id_prestamo);
  const nuevaDevuelta = Number(prestamo.cant_devuelta || 0) + Number(params.cantidad_devuelta || 0);
  const obs = (prestamo.observaciones ? prestamo.observaciones + ' | ' : '') +
    'Devolución ' + (params.fecha || Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd')) + ': +' + params.cantidad_devuelta;
  return updateRowByIndex_('prestamos', prestamo._rowNumber, {
    cant_devuelta: nuevaDevuelta,
    observaciones: obs,
  }, user, requestId);
}

function handleSeguimientoUpsert_(params, user, requestId) {
  if (!params.id_articulo && !params.sku) {
    throw appError_('VALIDATION', 'Debe especificar SKU o id_articulo.');
  }
  const identifier = String(params.sku || params.id_articulo).trim();

  // Buscar si coincide directamente con SKU en Catalogo
  let catItem = null;
  try { catItem = getByPk_('catalogo', identifier); } catch (e) { }

  if (!catItem) {
    // Buscar si es un ID de conteo manual (INS-xxx) en Equivalencias
    const equivs = listEntity_('equivalencias', { pageSize: 500 }).rows;
    const eqMatch = equivs.find(function (eq) {
      return String(eq.id_conteo_ins || '').trim().toUpperCase() === identifier.toUpperCase();
    });
    if (eqMatch && eqMatch.sku_catalogo) {
      try { catItem = getByPk_('catalogo', eqMatch.sku_catalogo); } catch (e) { }
    }
  }

  const stockVal = Number(params.stock !== undefined ? params.stock : params.ultimo_conteo);
  const fechaVal = params.fecha_conteo || params.fecha || Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');

  if (catItem) {
    return updateByPk_('catalogo', catItem.sku, {
      ultimo_conteo: stockVal,
      fecha_conteo: fechaVal,
    }, user, requestId);
  }

  throw appError_('NOT_FOUND', 'No se encontró artículo o equivalencia para: ' + identifier);
}

function handleConfirmarEquivalencia_(params, user, requestId) {
  if (!params.sku_catalogo) {
    throw appError_('VALIDATION', 'Debe indicar sku_catalogo a confirmar.');
  }
  return updateByPk_('equivalencias', params.sku_catalogo, {
    estado_equivalencia: 'CONFIRMADO',
    factor_desglose: params.factor_desglose,
    detalle: params.detalle || 'Confirmado por ' + (user.username || 'usuario') + ' el ' +
      Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd'),
  }, user, requestId);
}

function handleConciliacionGet_(params) {
  const all = listEntity_('conciliacion', { pageSize: 1000 }).rows;
  const summary = {
    total: all.length,
    cuadra: 0,
    faltante: 0,
    sobrante: 0,
    no_cuadra: 0,
    sin_conteo: 0,
    total_evaluados: all.length,
  };

  all.forEach(function (r) {
    const est = String(r.estado || '').toUpperCase();
    if (est === 'CUADRA') summary.cuadra++;
    else if (est === 'FALTANTE') { summary.faltante++; summary.no_cuadra++; }
    else if (est === 'SOBRANTE') { summary.sobrante++; summary.no_cuadra++; }
    else summary.sin_conteo++;
  });

  let rows = all;
  if (params && params.estado && String(params.estado).toUpperCase() !== 'TODOS') {
    rows = rows.filter(function (r) {
      return String(r.estado).toUpperCase() === String(params.estado).toUpperCase();
    });
  }
  if (params && params.soloConConteo) {
    rows = rows.filter(function (r) {
      return String(r.estado).toUpperCase() !== 'SIN CONTEO';
    });
  }

  return {
    summary: summary,
    resumen: summary,
    rows: rows,
    items: rows,
  };
}

function handleDashboardGet_(params, user) {
  const sh = getSheet_('Inicio');
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);

  try {
    let dirty = false;
    if (params && params.clave_mes) {
      let cm = params.clave_mes;
      if (typeof cm === 'string' && cm.includes('-')) {
        cm = Number(cm.replace(/-/g, ''));
      } else {
        cm = Number(cm) || cm;
      }
      sh.getRange('B3').setValue(cm);
      dirty = true;
    }
    if (params && params.taller) { sh.getRange('D3').setValue(String(params.taller)); dirty = true; }
    if (params && params.lunes_semana) { sh.getRange('F3').setValue(coerceValue_(params.lunes_semana, 'date')); dirty = true; }
    if (params && params.tolerancia !== undefined) { sh.getRange('H3').setValue(Number(params.tolerancia)); dirty = true; }
    if (dirty) SpreadsheetApp.flush();

    const vals = sh.getRange('A1:N51').getValues();

    // Fila 7 en Excel (vals[6] en 0-indexed JS) contiene los VALORES numéricos reales de los KPIs
    const kpis = {
      clave_mes: vals[2][1],
      filtro_taller: vals[2][3],
      tolerancia_conciliacion: vals[2][7],
      articulos_a_comprar: Number(vals[6][0] || 0),
      articulos_agotados: Number(vals[6][2] || 0),
      valor_inventario: Number(vals[6][4] || 0),
      gasto_del_mes: Number(vals[6][6] || 0),
      conciliacion_resumen: String(vals[5][8] || ''),
      unidades_consumidas_mes: Number(vals[6][8] || 0),
    };

    const consumoSemanal = [];
    for (let r = 10; r <= 14; r++) {
      consumoSemanal.push({
        semana: vals[r][0],
        lunes_inicio: formatCellDate_(vals[r][1]),
        domingo_fin: formatCellDate_(vals[r][2]),
        eventos_salida: Number(vals[r][3] || 0),
        unidades_consumidas: Number(vals[r][4] || 0),
      });
    }

    const consumoPorTaller = [];
    for (let r = 19; r <= 23; r++) {
      if (!vals[r][0] || String(vals[r][0]).indexOf('TOTAL') !== -1) continue;
      consumoPorTaller.push({
        taller: vals[r][0],
        eventos_salida: Number(vals[r][1] || 0),
        unidades_consumidas: Number(vals[r][2] || 0),
        pct_consumo: Number(vals[r][3] || 0),
        gasto_compras: Number(vals[r][4] || 0),
      });
    }

    // Top 10 Insumos calculado dinámicamente de movimientos del mes (elimina bug de nombres de hojas como SKUs)
    const allMovs = listEntity_('movimientos', { pageSize: 5000 }).rows;
    const allCat = listEntity_('catalogo', { pageSize: 500 }).rows;
    const catBySku = {};
    allCat.forEach(function (c) { if (c.sku) catBySku[c.sku] = c; });

    const skuSalidas = {};
    const targetClaveMes = params && params.clave_mes ? Number(String(params.clave_mes).replace(/-/g, '')) : null;
    allMovs.forEach(function (m) {
      if (String(m.tipo || '').toLowerCase().indexOf('salida') === -1) return;
      if (targetClaveMes && m.clave_mes && Number(m.clave_mes) !== targetClaveMes) return;
      const s = String(m.sku || '').trim();
      if (!s) return;
      skuSalidas[s] = (skuSalidas[s] || 0) + Math.abs(Number(m.cantidad || 0));
    });

    const sortedSkus = Object.keys(skuSalidas).sort(function (a, b) {
      return skuSalidas[b] - skuSalidas[a];
    }).slice(0, 10);

    const top10Insumos = sortedSkus.map(function (sku, idx) {
      const cat = catBySku[sku] || {};
      const totalCons = skuSalidas[sku] || 0;
      const promSem = Number((totalCons / 4).toFixed(1));
      const stockAct = Number(cat.stock_actual ?? 0);
      const cobSem = promSem > 0 ? Number((stockAct / promSem).toFixed(1)) : (stockAct > 0 ? 99 : 0);
      let alertaCob = 'NORMAL';
      if (stockAct <= 0) alertaCob = 'AGOTADO';
      else if (cobSem < 2) alertaCob = 'CRITICO';

      return {
        rank: idx + 1,
        sku: sku,
        descripcion: cat.descripcion || 'Insumo Operativo',
        total_consumido: totalCons,
        prom_semanal: promSem,
        stock_actual: stockAct,
        cobertura_semanas: cobSem,
        alerta_cobertura: alertaCob,
      };
    });

    // Filas 29 a 36 en Excel (vals[28] a vals[35] en JS) contienen las 8 alertas de calidad del sistema
    const alertas = [];
    for (let r = 28; r <= 35; r++) {
      if (vals[r][0]) {
        alertas.push({
          control: vals[r][0],
          hoja_origen: vals[r][1],
          cantidad_casos: Number(vals[r][2] || 0),
          meta: Number(vals[r][3] || 0),
          severidad: vals[r][4],
          accion_recomendada: vals[r][5],
        });
      }
    }

    return {
      kpis: kpis,
      consumo_semanal: consumoSemanal,
      consumo_por_taller: consumoPorTaller,
      top10_insumos: top10Insumos,
      alertas: alertas,
    };
  } finally {
    lock.releaseLock();
  }
}

function handleCatalogoKardex_(params) {
  if (!params || !params.sku) throw appError_('VALIDATION', 'Debe especificar sku para consultar el Kardex.');
  const item = getByPk_('catalogo', params.sku);
  const compras = listEntity_('compras', { filters: { sku: { eq: params.sku } }, pageSize: 1000 }).rows;
  const movs = listEntity_('movimientos', { filters: { sku: { eq: params.sku } }, pageSize: 1000 }).rows;
  const equivs = listEntity_('equivalencias', { filters: { sku_catalogo: { eq: params.sku } }, pageSize: 100 }).rows;

  const events = [];
  if (Number(item.stock_inicial || 0) !== 0) {
    events.push({
      fecha: '2026-11-01',
      tipo: 'Stock Inicial',
      referencia: 'Apertura Catálogo',
      entrada: Number(item.stock_inicial),
      salida: 0,
      taller: 'Bodega',
      observaciones: item.sku_anterior || '',
    });
  }

  compras.forEach(function (c) {
    events.push({
      fecha: c.fecha,
      tipo: 'Compra (' + (c.tipo_dte || 'S/DTE') + ')',
      referencia: c.n_dte || c.proveedor || 'Compra',
      entrada: Number(c.cant_recibida || 0),
      salida: 0,
      taller: c.taller_destino || 'Bodega',
      observaciones: c.observaciones || '',
    });
  });

  movs.forEach(function (m) {
    // SDD-017 (BUG-01): Excluir filas espejo 'Entrada (Compra)' porque las compras ya se suman desde la hoja Compras
    if (isTipoEntradaCompra_(m.tipo)) return;
    const isEntrada = isTipoDevolucionOAjustePos_(m.tipo);
    events.push({
      fecha: m.fecha,
      tipo: m.tipo,
      referencia: m.id,
      entrada: isEntrada ? Number(m.cantidad || 0) : 0,
      salida: isEntrada ? 0 : Number(m.cantidad || 0),
      taller: m.taller_destino || '',
      observaciones: m.observaciones || '',
    });
  });

  events.sort(function (a, b) {
    return String(a.fecha).localeCompare(String(b.fecha));
  });

  let saldo = 0;
  events.forEach(function (ev) {
    saldo += ev.entrada - ev.salida;
    ev.saldo_corrido = saldo;
  });

  return {
    sku: item.sku,
    descripcion: item.descripcion,
    unidad: item.unidad,
    stock_teorico_sistema: item.stock_teorico,
    stock_actual: item.stock_actual,
    ultimo_conteo_fisico: item.ultimo_conteo,
    diferencia_conciliacion: item.dif_conteo_vs_teorico,
    equivalencias_ins: equivs,
    movimientos_kardex: events,
  };
}

function handleConfigGet_() {
  const sh = getSheet_('Config');
  const lastRow = sh.getLastRow();
  const vals = sh.getRange(2, 1, Math.max(1, lastRow - 1), 21).getValues();

  const proveedores = [];
  const talleres = [];
  const categorias = [];
  const unidades = [];
  const operadores = [];
  const tiposDte = [];
  const tiposMovimiento = [];
  const parametros = {};

  vals.forEach(function (r) {
    if (r[0]) proveedores.push({ nombre: r[0], contacto: r[1], telefono: r[2], condicion_pago: r[3] });
    if (r[5]) talleres.push(r[5]);
    if (r[7]) categorias.push({ categoria: r[7], grupo_gasto: r[8] });
    if (r[10]) unidades.push(r[10]);
    if (r[13]) operadores.push(r[13]);
    if (r[15]) parametros[r[15]] = r[16];
    if (r[18]) tiposDte.push(r[18]);
    if (r[20]) tiposMovimiento.push(r[20]);
  });

  return {
    proveedores: proveedores,
    talleres: talleres,
    categorias: categorias,
    unidades: unidades,
    operadores: operadores,
    tipos_dte: tiposDte,
    tipos_movimiento: tiposMovimiento,
    parametros: parametros,
  };
}

function handleSchemaValidate_() {
  const report = [];
  Object.keys(SCHEMA).forEach(function (entity) {
    const def = SCHEMA[entity];
    const sh = getSheet_(def.sheet);
    const cols = headerMap_(sh, def.headerRow);
    const missing = [];
    const allCols = Object.assign({}, def.inputs, def.computed);
    Object.keys(allCols).forEach(function (k) {
      const hName = allCols[k];
      if (!cols[hName]) missing.push(hName);
    });
    report.push({
      entity: entity,
      sheet: def.sheet,
      valid: missing.length === 0,
      missingHeaders: missing,
    });
  });
  return { valid: report.every(function (r) { return r.valid; }), sheets: report };
}


/* ========================================================================== *
 * SECCIÓN 5.1: MÓDULO DE COTIZACIONES, PRECIOS PROVEEDOR Y CALIDAD (v4.1.0.0)
 * ========================================================================== */

function handleCotizacionesList_(params) {
  const cabeceras = listEntity_('cotizaciones_cabecera', { pageSize: 500 }).rows;
  const detalles = listEntity_('cotizaciones_detalle', { pageSize: 2000 }).rows;

  let filtered = cabeceras;
  if (params.estado && params.estado !== 'TODOS') {
    filtered = filtered.filter(function (c) { return c.estado === params.estado; });
  }
  if (params.proveedor && params.proveedor !== 'TODOS') {
    filtered = filtered.filter(function (c) {
      return String(c.proveedor || '').toLowerCase().indexOf(String(params.proveedor).toLowerCase()) !== -1;
    });
  }

  // Enlazar líneas a cada cabecera
  const result = filtered.map(function (cab) {
    let cleanCotId = String(cab.cotizacion_id || '').trim();
    if (cleanCotId === '[object Object]' || !cleanCotId) {
      cleanCotId = String(cab.uid || ('COT-26-' + ('000' + cab._rowNumber).slice(-3)));
    }

    const incIvaCab = cab.precios_incluyen_iva === true || String(cab.precios_incluyen_iva).toUpperCase() === 'SI';

    const lines = detalles.filter(function (d) {
      const dCotId = String(d.cotizacion_id || '').trim();
      return dCotId === cleanCotId || dCotId === String(cab.cotizacion_id || '').trim();
    }).map(function (d) {
      const isInc = d.incluir === true || String(d.incluir).toUpperCase() === 'SI' || String(d.incluir).toUpperCase() === 'TRUE';
      const cant = Number(d.cantidad || 0);
      const pu = Number(d.precio_unitario || 0);
      let subNet = Number(d.subtotal_neto || 0);
      let iva = Number(d.iva_13 || 0);
      let tot = Number(d.total_linea || 0);

      // Si las fórmulas de Google Sheets estaban vacías o 0, calcular dinámicamente
      if (cant > 0 && pu > 0 && tot === 0) {
        if (incIvaCab) {
          tot = Number((cant * pu).toFixed(2));
          subNet = Number((tot / 1.13).toFixed(2));
          iva = Number((tot - subNet).toFixed(2));
        } else {
          subNet = Number((cant * pu).toFixed(2));
          iva = Number((subNet * 0.13).toFixed(2));
          tot = Number((subNet + iva).toFixed(2));
        }
      }

      return {
        incluir: isInc,
        tipo_item: d.tipo_item || 'INSUMO',
        sku: d.sku,
        codigo_proveedor: d.codigo_proveedor || '',
        descripcion: d.descripcion || '',
        unidad: d.unidad || 'unidad',
        cantidad: cant,
        precio_unitario: pu,
        incluye_iva: d.incluye_iva === true || String(d.incluye_iva).toUpperCase() === 'SI' || incIvaCab,
        subtotal_neto: subNet,
        iva_13: iva,
        total_linea: tot,
        taller_linea: d.taller_linea || cab.taller_destino,
      };
    });

    let calcItemsMarcados = 0;
    let calcSubtotalNeto = 0;
    let calcIva = 0;
    let calcTotal = 0;

    lines.forEach(function (l) {
      if (l.incluir) {
        calcItemsMarcados += 1;
        calcSubtotalNeto += (l.subtotal_neto || 0);
        calcIva += (l.iva_13 || 0);
        calcTotal += (l.total_linea || 0);
      }
    });

    const finalItemsMarcados = lines.length > 0 ? calcItemsMarcados : Number(cab.items_marcados || 0);
    const finalSubtotal = lines.length > 0 ? Number(calcSubtotalNeto.toFixed(2)) : Number(cab.subtotal_neto || 0);
    const finalIva = lines.length > 0 ? Number(calcIva.toFixed(2)) : Number(cab.iva_13 || 0);
    const finalTotal = lines.length > 0 ? Number(calcTotal.toFixed(2)) : Number(cab.total || 0);

    return Object.assign({}, cab, {
      cotizacion_id: cleanCotId,
      precios_incluyen_iva: incIvaCab,
      items_marcados: finalItemsMarcados,
      subtotal_neto: finalSubtotal,
      iva_13: finalIva,
      total: finalTotal,
      lineas: lines,
    });
  });

  return { rows: result, total: result.length };
}

function handleCotizacionesGet_(params) {
  if (!params.cot_id) throw appError_('VALIDATION', 'Debe indicar cot_id');
  const res = handleCotizacionesList_({ pageSize: 500 });
  const found = res.rows.find(function (c) { return c.cotizacion_id === params.cot_id; });
  if (!found) throw appError_('NOT_FOUND', 'Cotización no encontrada: ' + params.cot_id);
  return found;
}

function handleCotizacionesFromAlerts_(params) {
  const proveedorPref = params.proveedor || 'Freund';
  const catalogo = listEntity_('catalogo', { pageSize: 5000 }).rows;
  const precios = listEntity_('precios_proveedor', { pageSize: 500 }).rows;
  let cfgMap = {};
  try {
    const cfgRows = fcRead_('config').rows;
    cfgRows.forEach(function (r) { cfgMap[r.sku] = r; });
  } catch (e) { }
  const P = fcParams_();

  // 1. Obtener órdenes de compra abiertas para calcular IP (Inventario Proyectado - SDD-010 §4.1)
  const ocAbiertasPorSku = {};
  try {
    const ocRows = listEntity_('ordenes_compra', { pageSize: 5000 }).rows;
    ocRows.forEach(function (oc) {
      if (oc.estado === 'EMITIDA' || oc.estado === 'PARCIAL') {
        const s = oc.sku;
        const pend = (Number(oc.cant_pedida) || 0) - (Number(oc.cant_recibida) || 0);
        if (s && pend > 0) {
          ocAbiertasPorSku[s] = (ocAbiertasPorSku[s] || 0) + pend;
        }
      }
    });
  } catch (e) { }

  // 2. Obtener demanda de puertas BOM (excluyendo "En confirmación" - SDD-010 & R-16)
  const bomRows = fcRead_('bom').rows;
  const agendaRows = listEntity_('agenda_puertas', { pageSize: 5000 }).rows;
  const unidadesPorModelo = {};
  agendaRows.forEach(function (a) {
    const est = String(a.estado || '').toLowerCase();
    if (/por fabricar|programad|en proceso/.test(est) && !/confirmaci[oó]n/.test(est)) {
      const m = String(a.modelo || '').trim().toUpperCase();
      if (m) unidadesPorModelo[m] = (unidadesPorModelo[m] || 0) + Number(a.unidades || 0);
    }
  });

  const demBomPorSku = {};
  bomRows.forEach(function (b) {
    const u = unidadesPorModelo[String(b.modelo || '').trim().toUpperCase()] || 0;
    if (u > 0 && b.sku) {
      demBomPorSku[b.sku] = (demBomPorSku[b.sku] || 0) + (u * Number(b.cantidad_por_puerta || 0));
    }
  });

  // 3. Revisión periódica R = 6 días operativos (SDD-010)
  const R = Number(P.REVISION_DIAS || 6);

  // Obtener salidas de los últimos 28 días excluyendo ref_tipo = 'PUERTA' (evita doble conteo)
  const movs = listEntity_('movimientos', { pageSize: 50000 }).rows;
  const hoyStr = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const desde28Str = fcAddDays_(hoyStr, -28);
  const consumoDiarioPorSku = {};
  const conteoObsPorSku = {};

  movs.forEach(function (m) {
    if (String(m.tipo || '').toLowerCase().indexOf('salida') !== -1 && m.fecha >= desde28Str) {
      if (String(m.ref_tipo || '').toUpperCase() === 'PUERTA') return;
      const s = m.sku;
      if (s) {
        consumoDiarioPorSku[s] = (consumoDiarioPorSku[s] || 0) + Math.abs(Number(m.cantidad || 0));
        conteoObsPorSku[s] = (conteoObsPorSku[s] || 0) + 1;
      }
    }
  });

  const alertsRes = getStockoutAlerts_({ niveles: ['ROJO', 'NARANJA'], incluirGris: false });
  const criticos = alertsRes.alertas || [];

  const lineas = [];
  criticos.forEach(function (c) {
    const sku = c.sku;
    if (!sku) return;
    const catItem = catalogo.find(function (k) { return k.sku === sku; }) || {};
    if (isSkuInactivoSDD015_(catItem)) return;
    const stockActual = Number(catItem.stock_actual ?? c.stock_actual ?? 0);
    const stockMinimo = Number(catItem.stock_minimo || 5);
    const cfg = cfgMap[sku] || {};
    const leadTime = Number(cfg.lead_time || P.LEAD_TIME_DEFAULT || 2);
    const empaque = Math.max(1, Number(cfg.empaque || 1));
    const enTransito = Number(ocAbiertasPorSku[sku] || 0);

    // IP = Stock Actual + En Tránsito (OC)
    const IP = stockActual + enTransito;

    // d = consumo diario promedio (24 días operativos en 28 días calendario)
    const totConsumo = consumoDiarioPorSku[sku] || 0;
    const d = totConsumo / 24;
    const demBOM = demBomPorSku[sku] || 0;
    const numObs = conteoObsPorSku[sku] || 0;

    let SS = stockMinimo;
    let modoCalculo = 'BOOTSTRAP (Sin EMA)';

    if (numObs >= 24) {
      // Modo Madurez Estadística (EMA + ABC - SDD-010 §4.2)
      modoCalculo = 'DEMANDA_REGULAR';
      const Z = 1.65; // Nivel de servicio 95%
      const sigma = Math.max(0.5, d * 0.4);
      SS = Math.max(stockMinimo, Number((Z * sigma * Math.sqrt(leadTime + R)).toFixed(1)));
    } else {
      // Modo Bootstrap (Arranque en frío): sin EMA para historial corto
      modoCalculo = 'BOOTSTRAP (Sin EMA)';
      SS = stockMinimo;
    }

    // Nivel objetivo S = (d * (LT + R)) + demBOM + SS
    const demandaPeriodo = Number((d * (leadTime + R)).toFixed(1));
    const S = Math.ceil(demandaPeriodo + demBOM + SS);
    const Q = Math.max(0, S - IP);

    // Ajuste a empaque
    const Qcompra = Q > 0 ? Math.ceil(Q / empaque) * empaque : 0;

    if (Qcompra <= 0 && stockActual > 0) return; // Ya cubierto

    const matchPrecio = precios.find(function (p) {
      return p.sku === sku && p.proveedor === proveedorPref;
    }) || precios.find(function (p) { return p.sku === sku; });

    let tipo = 'INSUMO';
    if (sku.indexOf('MET') === 0 || sku.indexOf('VID') === 0 || sku.indexOf('CLI') === 0 || sku.indexOf('LIV') === 0) {
      tipo = 'MATERIAL';
    } else if (sku.indexOf('EQU') === 0) {
      tipo = 'EQUIPO';
    }

    lineas.push({
      incluir: true,
      tipo_item: tipo,
      sku: sku,
      codigo_proveedor: matchPrecio ? matchPrecio.codigo_proveedor : '',
      descripcion: c.descripcion || catItem.descripcion || '',
      unidad: c.unidad || catItem.unidad || 'unidad',
      cantidad: Qcompra > 0 ? Qcompra : Math.max(1, stockMinimo),
      precio_unitario: matchPrecio ? Number(matchPrecio.ultimo_precio || 0) : Number(c.pmp || catItem.pmp || 0),
      incluye_iva: matchPrecio ? (matchPrecio.incluye_iva === 'SI' || matchPrecio.incluye_iva === true) : false,
      taller_linea: 'Sonsonate',
      // Metadata auditada transparente (SDD-010 §4.3)
      desglose_calculo: {
        stock_actual: stockActual,
        en_transito_oc: enTransito,
        ip: IP,
        demanda_periodo: demandaPeriodo,
        demanda_bom: demBOM,
        stock_seguridad: SS,
        objetivo_s: S,
        calculado_q: Q,
        empaque: empaque,
        ajustado_empaque: Qcompra,
        modo_calculo: modoCalculo,
      },
    });
  });

  return {
    proveedor: proveedorPref,
    lineas: lineas,
    total_items: lineas.length,
    revision_dias: R,
    criterio: 'Revisión Periódica R=' + R + 'd + BOM (Sin multiplicador 1.9x)',
  };
}

function handleCotizacionesCreate_(params, user, requestId) {
  const cabecera = params.cabecera || {};
  const lineas = params.lineas || [];

  if (!cabecera.proveedor) throw appError_('VALIDATION', 'Proveedor es requerido.');
  cabecera.taller_destino = validarTallerCanonico_(cabecera.taller_destino || 'Santa Ana');

  const yearSuffix = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yy');
  const nextNum = nextCorrelative_('COT_' + yearSuffix, 'COT-' + yearSuffix, 3);
  const cot_id = (typeof nextNum === 'object' && nextNum.formatted) ? nextNum.formatted : String(nextNum);

  // Insertar cabecera
  const cabPayload = {
    cotizacion_id: cot_id,
    fecha: cabecera.fecha || Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd'),
    proveedor: cabecera.proveedor,
    taller_destino: cabecera.taller_destino,
    estado: cabecera.estado || 'BORRADOR',
    notas: cabecera.notas || '',
    uid: 'COT-' + Utilities.getUuid().substring(0, 8),
    updated_at: Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss'),
  };
  createRow_('cotizaciones_cabecera', cabPayload, user, requestId);

  // Insertar líneas con batch
  lineas.forEach(function (lin, idx) {
    const detPayload = {
      cotizacion_id: cot_id,
      incluir: lin.incluir ? 'SI' : 'NO',
      tipo_item: lin.tipo_item || 'INSUMO',
      sku: lin.sku,
      codigo_proveedor: lin.codigo_proveedor || '',
      descripcion: lin.descripcion || '',
      unidad: lin.unidad || 'unidad',
      cantidad: Number(lin.cantidad || 0),
      precio_unitario: Number(lin.precio_unitario || 0),
      taller_linea: lin.taller_linea || cabecera.taller_destino,
    };
    createRow_('cotizaciones_detalle', detPayload, user, requestId ? requestId + '_' + idx : null);

    // Actualizar historial de precios si se especificó precio
    if (lin.incluir && Number(lin.precio_unitario || 0) > 0) {
      handlePreciosUpsert_({
        sku: lin.sku,
        proveedor: cabecera.proveedor,
        codigo_proveedor: lin.codigo_proveedor || '',
        descripcion: lin.descripcion || '',
        ultimo_precio: Number(lin.precio_unitario || 0),
        incluye_iva: cabecera.precios_incluyen_iva ? 'SI' : 'NO',
        ref: cot_id,
      }, user);
    }
  });

  return { ok: true, cotizacion_id: cot_id, lineas_creadas: lineas.length };
}

function handleCotizacionesUpdate_(params, user, requestId) {
  if (!params.cot_id) throw appError_('VALIDATION', 'Debe indicar cot_id a actualizar.');
  const cot_id = String(params.cot_id).trim();
  const changes = params.changes || {};

  const cabeceras = listEntity_('cotizaciones_cabecera', { pageSize: 500 }).rows;
  const cab = cabeceras.find(function (c) { return String(c.cotizacion_id).trim() === cot_id; });
  if (!cab) throw appError_('NOT_FOUND', 'Cotización no encontrada: ' + cot_id);

  if (changes.taller_destino) changes.taller_destino = validarTallerCanonico_(changes.taller_destino);
  changes.updated_at = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');

  // Si vienen líneas en changes, sincronizarlas en Cotizaciones_Detalle
  if (Array.isArray(changes.lineas)) {
    const lineas = changes.lineas;
    const defDet = SCHEMA.cotizaciones_detalle;
    const shDet = getSheet_(defDet.sheet);
    const lastRow = shDet.getLastRow();

    if (lastRow >= defDet.firstRow) {
      const colsDet = headerMap_(shDet, defDet.headerRow);
      const colCotIdIdx = getColIdx_(colsDet, 'Cotización ID');
      const cotValues = shDet.getRange(defDet.firstRow, colCotIdIdx, lastRow - defDet.firstRow + 1, 1).getValues();

      // Borrar filas existentes de esta cotización de abajo hacia arriba para mantener índices
      for (let r = cotValues.length - 1; r >= 0; r--) {
        const val = String(cotValues[r][0] || '').trim();
        if (val === cot_id) {
          shDet.deleteRow(defDet.firstRow + r);
        }
      }
      SpreadsheetApp.flush();
    }

    // Insertar las nuevas líneas
    const proveedorActual = changes.proveedor || cab.proveedor;
    const tallerActual = changes.taller_destino || cab.taller_destino;
    const incIvaActual = changes.precios_incluyen_iva !== undefined ? Boolean(changes.precios_incluyen_iva) : Boolean(cab.precios_incluyen_iva);

    lineas.forEach(function (lin, idx) {
      const detPayload = {
        cotizacion_id: cot_id,
        incluir: lin.incluir ? 'SI' : 'NO',
        tipo_item: lin.tipo_item || 'INSUMO',
        sku: lin.sku,
        codigo_proveedor: lin.codigo_proveedor || '',
        descripcion: lin.descripcion || '',
        unidad: lin.unidad || 'unidad',
        cantidad: Number(lin.cantidad || 0),
        precio_unitario: Number(lin.precio_unitario || 0),
        taller_linea: lin.taller_linea || tallerActual,
      };
      createRow_('cotizaciones_detalle', detPayload, user, requestId ? requestId + '_u' + idx : null);

      if (lin.incluir && Number(lin.precio_unitario || 0) > 0) {
        handlePreciosUpsert_({
          sku: lin.sku,
          proveedor: proveedorActual,
          codigo_proveedor: lin.codigo_proveedor || '',
          descripcion: lin.descripcion || '',
          ultimo_precio: Number(lin.precio_unitario || 0),
          incluye_iva: incIvaActual ? 'SI' : 'NO',
          ref: cot_id,
        }, user);
      }
    });

    delete changes.lineas;
  }

  updateRowByIndex_('cotizaciones_cabecera', cab._rowNumber, changes, user, requestId);
  SpreadsheetApp.flush();
  return { ok: true, cotizacion_id: cot_id };
}

function handleCotizacionesSetEstado_(params, user, requestId) {
  if (!params.cot_id || !params.estado) throw appError_('VALIDATION', 'Debe indicar cot_id y estado.');
  return handleCotizacionesUpdate_({ cot_id: params.cot_id, changes: { estado: params.estado } }, user, requestId);
}

function handleCotizacionesCreateSheet_(params) {
  const cot = handleCotizacionesGet_(params);
  const ss = getSpreadsheet_();
  const plantilla = ss.getSheetByName('Plantilla_Cotizacion');
  if (!plantilla) throw appError_('SHEET_NOT_FOUND', 'No se encontró la hoja Plantilla_Cotizacion');

  const sheetName = cot.cotizacion_id;
  let targetSh = ss.getSheetByName(sheetName);
  if (targetSh) {
    return { ok: true, message: 'La hoja ' + sheetName + ' ya existe en el libro.', sheetName: sheetName };
  }

  targetSh = plantilla.copyTo(ss).setName(sheetName);
  targetSh.showSheet();

  // Rellenar cabecera en Plantilla
  targetSh.getRange('C4').setValue(cot.cotizacion_id);
  targetSh.getRange('H4').setValue(cot.fecha);
  targetSh.getRange('C5').setValue(cot.proveedor);
  targetSh.getRange('H5').setValue(cot.precios_incluyen_iva ? 'SI' : 'NO');
  targetSh.getRange('C6').setValue(cot.taller_destino);

  // Escribir solo líneas marcadas en la tabla (A9 hacia abajo)
  const marcadas = (cot.lineas || []).filter(function (l) { return l.incluir; });
  if (marcadas.length > 0) {
    const dataMatrix = marcadas.map(function (l) {
      return [
        'SI',
        l.tipo_item || 'INSUMO',
        l.sku,
        l.codigo_proveedor || '',
        l.descripcion,
        l.unidad,
        Number(l.cantidad || 0),
        Number(l.precio_unitario || 0),
        Number(l.cantidad || 0) * Number(l.precio_unitario || 0),
      ];
    });
    targetSh.getRange(9, 1, dataMatrix.length, 9).setValues(dataMatrix);
  }

  return { ok: true, message: 'Hoja ' + sheetName + ' creada exitosamente desde plantilla.', sheetName: sheetName };
}

function handlePreciosList_(params) {
  let list = listEntity_('precios_proveedor', { pageSize: 500 }).rows;
  if (params.sku) {
    list = list.filter(function (p) { return String(p.sku || '').toUpperCase() === String(params.sku).toUpperCase(); });
  }
  if (params.proveedor) {
    list = list.filter(function (p) {
      return String(p.proveedor || '').toLowerCase().indexOf(String(params.proveedor).toLowerCase()) !== -1;
    });
  }
  return { rows: list, total: list.length };
}

function handlePreciosUpsert_(payload, user) {
  if (!payload.sku || !payload.proveedor) {
    throw appError_('VALIDATION', 'Debe indicar sku y proveedor para precios.');
  }
  const all = listEntity_('precios_proveedor', { pageSize: 500 }).rows;
  const match = all.find(function (p) {
    return String(p.sku).toUpperCase() === String(payload.sku).toUpperCase() &&
      String(p.proveedor).toLowerCase() === String(payload.proveedor).toLowerCase();
  });

  const entry = {
    sku: payload.sku,
    proveedor: payload.proveedor,
    codigo_proveedor: payload.codigo_proveedor || '',
    descripcion: payload.descripcion || '',
    ultimo_precio: Number(payload.ultimo_precio || 0),
    incluye_iva: payload.incluye_iva === true || payload.incluye_iva === 'SI' ? 'SI' : 'NO',
    fecha: payload.fecha || Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd'),
    ref: payload.ref || 'Cotización',
  };

  if (match) {
    return updateRowByIndex_('precios_proveedor', match._rowNumber, entry, user);
  }
  entry.uid = 'PRP-' + Utilities.getUuid().substring(0, 8);
  return createRow_('precios_proveedor', entry, user);
}

function handleCalidadGet_() {
  const cat = listEntity_('catalogo', { pageSize: 500 }).rows;
  const com = listEntity_('compras', { pageSize: 500 }).rows;
  const mov = listEntity_('movimientos', { pageSize: 500 }).rows;
  const pta = listEntity_('agenda_puertas', { pageSize: 500 }).rows;

  const c1 = com.filter(function (c) { return !c.proveedor || c.proveedor === 'Por asignar' || c.proveedor === 'Pendiente'; });
  const c2 = com.filter(function (c) { return !c.precio_unit_pagado || Number(c.precio_unit_pagado) <= 0; });
  const c3 = com.filter(function (c) { return String(c.tipo_dte || '').toLowerCase().indexOf('pendiente') !== -1; });
  const c4 = cat.filter(function (k) { return k.stock_minimo === undefined || k.stock_minimo === '' || Number(k.stock_minimo) <= 0; });
  const c5 = cat.filter(function (k) { return !k.proveedor_pref || k.proveedor_pref === 'Por asignar'; });
  const c6 = cat.filter(function (k) { return Number(k.stock_actual || 0) < 0; });
  const c7 = mov.filter(function (m) { return !m.taller_destino || m.taller_destino === 'Sin asignar' || m.taller_destino === 'Taller 1'; });
  const c8 = pta.filter(function (p) { return !p.taller || p.taller === 'Sin asignar'; });

  const totalErrores = c1.length + c2.length + c3.length + c4.length + c5.length + c6.length + c7.length + c8.length;
  const score = Math.max(0, 100 - totalErrores * 2);

  return {
    score_salud: score,
    total_errores: totalErrores,
    controles: [
      { id: 'c1', titulo: '1. Compras sin Proveedor', count: c1.length, severidad: 'ALTA', items: c1.slice(0, 5) },
      { id: 'c2', titulo: '2. Compras sin Precio Unitario Pagado (>0)', count: c2.length, severidad: 'ALTA', items: c2.slice(0, 5) },
      { id: 'c3', titulo: '3. Compras con DTE Pendiente', count: c3.length, severidad: 'MEDIA', items: c3.slice(0, 5) },
      { id: 'c4', titulo: '4. SKUs sin Stock Mínimo Definido', count: c4.length, severidad: 'MEDIA', items: c4.slice(0, 5) },
      { id: 'c5', titulo: '5. SKUs sin Proveedor Preferido', count: c5.length, severidad: 'BAJA', items: c5.slice(0, 5) },
      { id: 'c6', titulo: '6. SKUs con Stock Negativo (<0)', count: c6.length, severidad: 'CRITICA', items: c6.slice(0, 5) },
      { id: 'c7', titulo: '7. Movimientos sin Taller Canónico', count: c7.length, severidad: 'MEDIA', items: c7.slice(0, 5) },
      { id: 'c8', titulo: '8. Puertas sin Taller Asignado', count: c8.length, severidad: 'MEDIA', items: c8.slice(0, 5) },
    ]
  };
}

function setupV4(groqApiKey) {
  const ss = getSpreadsheet_();
  // Validar hojas v4
  const expectedSheets = [
    'Inicio', 'Resumen', 'Catalogo', 'Precios_Proveedor', 'Cotizaciones_Cabecera',
    'Cotizaciones_Detalle', 'Plantilla_Cotizacion', 'Compras', 'MOVIMIENTOSInsumosOperativo',
    'InsumosInstaladores', 'AgendaDePuertas', 'BOM_Puertas', 'PrestamosEquipos',
    'Conciliacion', 'Equivalencias', 'GASTO_MES', 'Config', 'Reglas_Aprendidas', 'Log_Agente_Eventos'
  ];
  const missing = [];
  expectedSheets.forEach(function (shName) {
    if (!ss.getSheetByName(shName)) missing.push(shName);
  });
  if (missing.length > 0) {
    Logger.log('AVISO: Faltan hojas en el libro: ' + missing.join(', '));
  } else {
    Logger.log('¡Todas las hojas maestras de DECORM_GROUP_v4 existen!');
  }
  const createdSys = ensureSystemSheets_();
  const createdV43 = setupV43Sheets_();
  const createdV44 = setupV44Sheets_();
  const createdSDD014 = setupSDD014Sheets_();
  const lifecycleSetup = setupSDD015CatalogoLifecycle_();
  const reqMetalesSetup = setupReqMetales_();
  const sdd018Setup = setupSDD018();
  fcSetup_();

  if (groqApiKey && typeof groqApiKey === 'string' && groqApiKey.trim()) {
    try {
      PropertiesService.getScriptProperties().setProperty('GROQ_API_KEY', groqApiKey.trim());
      Logger.log('✔ GROQ_API_KEY configurada exitosamente en Script Properties.');
    } catch (e) {}
  }

  return {
    ok: true,
    version: SCRIPT_CONFIG.VERSION,
    missing_sheets: missing,
    created_system_sheets: createdSys,
    created_v43_sheets: createdV43,
    created_v44_sheets: createdV44,
    created_sdd014_sheets: createdSDD014,
    sdd015_lifecycle: lifecycleSetup,
    sdd016_req_metales: reqMetalesSetup,
    sdd018_costeo_aprendizaje: sdd018Setup,
  };
}

/* ========================================================================== *
 * SECCIÓN 5.2: HANDLERS CRUD v4.3 (POLÍTICA SKU, CONTROL ERROR, BOM MAESTRO)
 * ========================================================================== */

function handlePoliticaSkuUpsert_(payload, user, requestId) {
  if (!payload || !payload.sku) {
    throw appError_('VALIDATION', 'Debe indicar SKU para Politica_SKU.');
  }
  const skuUpper = String(payload.sku).trim().toUpperCase();
  const all = listEntity_('politica_sku', { pageSize: 1000 }).rows;
  const match = all.find(function (r) { return String(r.sku || '').trim().toUpperCase() === skuUpper; });

  const nowStr = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const data = Object.assign({}, payload, {
    sku: skuUpper,
    cubeta: payload.cubeta || (Number(payload.precio_unit_sin_iva || 0) >= 15 ? 'A_POR_PUERTA' : 'B_MIN_MAX'),
    estado: payload.estado || 'ACTIVO',
    updated_at: nowStr,
  });

  if (match) {
    return updateRowByIndex_('politica_sku', match._rowNumber, data, user, requestId);
  }
  data.uid = payload.uid || ('POL-' + Utilities.getUuid().substring(0, 8));
  return createRow_('politica_sku', data, user, requestId);
}

function handleControlErrorCreate_(payload, user, requestId) {
  if (!payload || !payload.semana || !payload.sku) {
    throw appError_('VALIDATION', 'Debe indicar semana (ej. 2026-W48) y sku.');
  }
  const data = Object.assign({}, payload, {
    sku: String(payload.sku).trim().toUpperCase(),
    stock_inicial: Number(payload.stock_inicial || 0),
    compra_sugerida: Number(payload.compra_sugerida || 0),
    comprado_real: Number(payload.comprado_real || 0),
    consumido_salidas: Number(payload.consumido_salidas || 0),
    stock_min_objetivo: Number(payload.stock_min_objetivo || 0),
    costo_unit_sin_iva: Number(payload.costo_unit_sin_iva || 0),
    uid: payload.uid || ('ERR-' + Utilities.getUuid().substring(0, 8)),
  });
  return createRow_('control_error', data, user, requestId);
}

function handleControlErrorSummary_(params) {
  let rows = listEntity_('control_error', { pageSize: 2000 }).rows;
  // Ignorar fila de ejemplo si el usuario aún no la borró
  rows = rows.filter(function (r) {
    return String(r.ajuste_regla || '').indexOf('[EJEMPLO') === -1;
  });
  if (params && params.semana && params.semana !== 'TODAS') {
    rows = rows.filter(function (r) { return String(r.semana) === String(params.semana); });
  }

  let total = rows.length;
  let faltantes = 0;
  let excesos = 0;
  let okCount = 0;
  let sesgoUnid = 0;
  let costoExceso = 0;

  rows.forEach(function (r) {
    const ideal = Math.max(0, Number(r.consumido_salidas || 0) + Number(r.stock_min_objetivo || 0) - Number(r.stock_inicial || 0));
    const errUnid = Number(r.comprado_real || 0) - ideal;
    const errPct = ideal > 0 ? errUnid / ideal : 0;
    sesgoUnid += errUnid;
    if (errUnid > 0) costoExceso += errUnid * Number(r.costo_unit_sin_iva || 0);
    if (errUnid < 0) faltantes++;
    else if (errPct > 0.30) excesos++;
    else okCount++;
  });

  return {
    lineas_medidas: total,
    pct_faltantes: total > 0 ? Number(((faltantes / total) * 100).toFixed(1)) : 0,
    pct_exceso_30: total > 0 ? Number(((excesos / total) * 100).toFixed(1)) : 0,
    pct_ok: total > 0 ? Number(((okCount / total) * 100).toFixed(1)) : 0,
    sesgo_unidades: Number(sesgoUnid.toFixed(2)),
    costo_exceso_total: Number(costoExceso.toFixed(2)),
    meta_faltantes_pct: 5,
    meta_exceso_pct: 20,
    rows: rows,
  };
}

function handleBomValidacionCreate_(payload, user, requestId) {
  if (!payload || !payload.modelo_puerta || !payload.sku) {
    throw appError_('VALIDATION', 'Debe indicar modelo_puerta y sku.');
  }
  const nextId = nextCorrelative_('VBM', 'VBM', 3);
  const vid = (typeof nextId === 'object' && nextId.formatted) ? nextId.formatted : String(nextId);
  const data = Object.assign({}, payload, {
    validacion_id: payload.validacion_id || vid,
    fecha: payload.fecha || Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd'),
    modelo_puerta: String(payload.modelo_puerta).trim().toUpperCase(),
    sku: String(payload.sku).trim().toUpperCase(),
    cant_marco: Number(payload.cant_marco || 0),
    cant_hoja: Number(payload.cant_hoja || 0),
    merma_pct: Number(payload.merma_pct || 0.05),
    confianza: payload.confianza || 'MEDIA',
    estado: payload.estado || 'PENDIENTE',
  });
  return createRow_('validacion_bom', data, user, requestId);
}

/**
 * Aprueba una línea validada por el maestro de taller y la sincroniza automáticamente
 * hacia BOM_Puertas (convierte la validación del taller en la receta oficial del motor Forecast).
 */
function handleBomValidacionAprobar_(params, user, requestId) {
  if (!params || !params.validacion_id) {
    throw appError_('VALIDATION', 'Debe indicar validacion_id para aprobar.');
  }
  const rec = getByPk_('validacion_bom', params.validacion_id);
  const cantMarco = params.cant_marco !== undefined ? Number(params.cant_marco) : Number(rec.cant_marco || 0);
  const cantHoja = params.cant_hoja !== undefined ? Number(params.cant_hoja) : Number(rec.cant_hoja || 0);
  const merma = params.merma_pct !== undefined ? Number(params.merma_pct) : Number(rec.merma_pct || 0);
  const totalBase = cantMarco + cantHoja;
  const totalConMerma = Number((totalBase * (1 + merma)).toFixed(3));

  if (totalBase <= 0) {
    throw appError_('VALIDATION', 'La suma de cant_marco + cant_hoja debe ser mayor a 0 para aprobar.');
  }

  const maestro = params.validado_por_maestro || rec.validado_por_maestro || (user && user.username) || 'Maestro Taller';
  const upd = updateByPk_('validacion_bom', params.validacion_id, {
    cant_marco: cantMarco,
    cant_hoja: cantHoja,
    merma_pct: merma,
    confianza: 'ALTA',
    validado_por_maestro: maestro,
    estado: 'APROBADO',
    notas: params.notas || rec.notas || ('Aprobado por ' + maestro),
  }, user, requestId);

  // Sincronizar automáticamente a BOM_Puertas si el SKU ya existe en Catalogo
  let bomSync = { synced: false, reason: 'SKU pendiente de crear en Catalogo' };
  try {
    validateSkuExists_(rec.sku);
    upsertForecastBomApi_({
      modelo: rec.modelo_puerta,
      sku: rec.sku,
      cantidad_por_puerta: totalConMerma,
      notas: 'Validado ' + params.validacion_id + ' por ' + maestro + ' (marco ' + cantMarco + ' + hoja ' + cantHoja + ', merma ' + Math.round(merma * 100) + '%)',
    }, user);
    bomSync = { synced: true, modelo: rec.modelo_puerta, sku: rec.sku, cantidad_por_puerta: totalConMerma };
  } catch (e) {
    bomSync = { synced: false, reason: e.message || String(e) };
  }

  return { ok: true, validacion: upd.row, bom_sync: bomSync };
}

function handleMetalesPreciosUpsert_(payload, user, requestId) {
  if (!payload || !payload.sku) {
    throw appError_('VALIDATION', 'Debe indicar sku para Metales_Precios_Ref.');
  }
  const skuUpper = String(payload.sku).trim().toUpperCase();
  const all = listEntity_('metales_precios', { pageSize: 500 }).rows;
  const match = all.find(function (r) { return String(r.sku || '').trim().toUpperCase() === skuUpper; });

  const data = Object.assign({}, payload, {
    sku: skuUpper,
    ult_fecha: payload.ult_fecha || Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd'),
  });

  if (match) {
    return updateRowByIndex_('metales_precios', match._rowNumber, data, user, requestId);
  }
  return createRow_('metales_precios', data, user, requestId);
}

/**
 * Inicializador v4.3: crea las 4 hojas nuevas automáticamente en DECORM_GROUP_v4
 * si todavía no fueron importadas manualmente.
 */
function setupV43Sheets_() {
  const ss = getSpreadsheet_();
  const defs = [
    {
      name: 'Politica_SKU',
      headers: ['SKU', 'Descripción', 'Cubeta', 'Proveedor Ref.', 'Clase ABC', 'Clase XYZ', 'Precio Unit. Sin IVA $', 'Días Colchón', 'Múltiplo Compra', 'Política Aplicada [Auto]', 'Estado', 'uid', 'updated_at'],
    },
    {
      name: 'Control_Error_Compras',
      headers: ['Semana', 'SKU', 'Descripción', 'Stock Inicial', 'Compra Sugerida', 'Comprado Real', 'Consumido Salidas', 'Stock Min Objetivo', 'Compra Ideal [Auto]', 'Error Unid [Auto]', 'Error % [Auto]', 'Costo Unit Sin IVA $', 'Costo Exceso $ [Auto]', 'Estado [Auto]', 'Ajuste Regla / Nota', 'uid'],
    },
    {
      name: 'Validacion_BOM_Maestro',
      headers: ['validacion_id', 'Fecha', 'Modelo Puerta', 'Tipo Puerta', 'SKU', 'Material', 'Cant. Marco', 'Cant. Hoja', 'Cant. Total [Auto]', 'Merma %', 'Confianza', 'Validado Por Maestro', 'Estado', 'Notas'],
    },
    {
      name: 'Metales_Precios_Ref',
      headers: ['SKU', 'Material', 'Didelco Sin IVA $', 'Lemus Sin IVA $', 'Mejor Proveedor [Auto]', 'Mejor Precio $ [Auto]', 'Ahorro $/u [Auto]', 'Últ. Fecha', 'Cód. Didelco', 'Cód. Lemus', 'Nota'],
    },
  ];
  const created = [];
  defs.forEach(function (d) {
    if (!ss.getSheetByName(d.name)) {
      const sh = ss.insertSheet(d.name);
      sh.getRange(1, 1, 1, d.headers.length).setValues([d.headers]);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, d.headers.length).setFontWeight('bold');
      created.push(d.name);
    }
  });
  return created;
}

/* ========================================================================== *
 * SECCIÓN 12: SDD-014 AGENTE GUARDIÁN OPERATIVO, REGLAS Y AUDITORÍA CON GROQ
 * ========================================================================== */

const REGLAS_INICIALES_CANONICAS = [
  {
    id_regla: 'RGL-001',
    modulo: 'MOVIMIENTOS',
    tipo: 'VALIDACION',
    condicion_logica: 'SKU noble (MET-, HER-, VID-, LIV-) en Salida requiere puerta_sku',
    mensaje_alerta: 'Regla G-07: Insumos nobles exigen vincular el SKU de la puerta en producción.',
    severidad: 'BLOQUEO',
    estado: 'ACTIVA',
    origen: 'MANUAL',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-002',
    modulo: 'MOVIMIENTOS',
    tipo: 'VALIDACION',
    condicion_logica: 'Taller destino debe pertenecer al catálogo canónico',
    mensaje_alerta: 'Taller inválido o no reconocido. Solo se permite Santa Ana, Sonsonate, Taller Central, Instaladores o Bodega.',
    severidad: 'ADVERTENCIA',
    estado: 'ACTIVA',
    origen: 'MANUAL',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-003',
    modulo: 'INSTALADORES',
    tipo: 'VALIDACION',
    condicion_logica: 'Despacho a instaladores requiere lote o cuadrilla responsable',
    mensaje_alerta: 'Despacho de insumos a instaladores sin especificar número de lote o cuadrilla asignada.',
    severidad: 'BLOQUEO',
    estado: 'ACTIVA',
    origen: 'MANUAL',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-004',
    modulo: 'COMPRAS',
    tipo: 'AJUSTE_FLUJO',
    condicion_logica: 'Perfiles metálicos deben solicitarse en múltiplos de barra de 6 metros',
    mensaje_alerta: 'Ajuste de empaquetado: Los tubos y perfiles metálicos se comercializan en barras de 6.0m.',
    severidad: 'ADVERTENCIA',
    estado: 'ACTIVA',
    origen: 'MANUAL',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-005',
    modulo: 'COMPRAS',
    tipo: 'AJUSTE_FLUJO',
    condicion_logica: 'Dosificación de materiales por rondas operativas (70% inicial, 30% ajuste)',
    mensaje_alerta: 'Planificación por rondas: Se dosifica el 70% en Ronda 1 para fabricación y 30% en Ronda 2 para cierre.',
    severidad: 'INFO',
    estado: 'ACTIVA',
    origen: 'MANUAL',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-006',
    modulo: 'PUERTAS',
    tipo: 'VALIDACION',
    condicion_logica: 'Normalizar unidades de vano (mt vs cm) y medir en 3 puntos usando la medida menor',
    mensaje_alerta: 'Medida ambigua o fuera de rango (ej. 216 mt en lugar de 216 cm / 2.16 m). Verificar 3 puntos (ancho/alto), diagonales y plomo usando siempre la medida menor.',
    severidad: 'BLOQUEO',
    estado: 'ACTIVA',
    origen: 'SEED_MAESTRO_V45',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-007',
    modulo: 'PUERTAS',
    tipo: 'VALIDACION',
    condicion_logica: 'Descuadre de vano >= 1.0 cm requiere ajuste de marco/chambrana y verificación de plomo',
    mensaje_alerta: 'Descuadre detectado en vano (>= 1 cm). Revisar diagonales, plomo y definir compensación con marco o chambrana antes de cortar.',
    severidad: 'ADVERTENCIA',
    estado: 'ACTIVA',
    origen: 'SEED_MAESTRO_V45',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-008',
    modulo: 'PUERTAS',
    tipo: 'VALIDACION',
    condicion_logica: 'Si PISO = NO TIENE exigir confirmación de descuento de cerámica/porcelanato (típicamente 2 cm); si PISO = SI TIENE respetar holgura pegada al piso',
    mensaje_alerta: 'Vano sin piso terminado: confirmar descuento de cerámica o porcelanato (ej. 2 cm) antes de fabricar para evitar roces.',
    severidad: 'BLOQUEO',
    estado: 'ACTIVA',
    origen: 'SEED_MAESTRO_V45',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-009',
    modulo: 'PUERTAS',
    tipo: 'VALIDACION',
    condicion_logica: 'Entregas en zona costera o con salitre (San Diego/La Libertad, Acajutla, La Unión, playa) exigen acero galvanizado, sellado anti-agua y anticorrosivo',
    mensaje_alerta: 'Ambiente con salitre/exterior severo: fabricar en material galvanizado, sellar entradas de agua y aplicar protección anticorrosiva reforzada.',
    severidad: 'BLOQUEO',
    estado: 'ACTIVA',
    origen: 'SEED_MAESTRO_V45',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-010',
    modulo: 'PUERTAS',
    tipo: 'VALIDACION',
    condicion_logica: 'No pasar puerta a fabricación con VIDRIO, COLOR, CHAPA o medida de CHAMBRANA vacíos o en estado PENDIENTE',
    mensaje_alerta: 'Ficha de puerta incompleta (vidrio, color, lado de chapa o chambrana pendiente). Completar especificaciones antes de cortar material.',
    severidad: 'BLOQUEO',
    estado: 'ACTIVA',
    origen: 'SEED_MAESTRO_V45',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-011',
    modulo: 'PUERTAS',
    tipo: 'FABRICACION',
    condicion_logica: 'Holguras orientativas 3-5 mm lateral/superior, mínimo 3 bisagras en puerta peatonal y refuerzo interno en vidrios abatibles o doble hoja',
    mensaje_alerta: 'Verificar holgura de 3-5 mm, capacidad de carga de bisagras (mín. 3 en peatonal) y refuerzo interno en ventanales/vidrios abatibles.',
    severidad: 'ADVERTENCIA',
    estado: 'ACTIVA',
    origen: 'SEED_MAESTRO_V45',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-012',
    modulo: 'PUERTAS',
    tipo: 'VALIDACION',
    condicion_logica: 'Puertas con chambrana (EN L, FRONTAL, AMBOS LADOS, DOBLE) o mocheta (4x2, 3x1) exigen grosor de pared y saliente interior/exterior definidos',
    mensaje_alerta: 'Chambrana/mocheta sin medida de pared o saliente. Confirmar grosor de pared (cm) y si cubre rostro exterior con lámina antes de cortar.',
    severidad: 'ADVERTENCIA',
    estado: 'ACTIVA',
    origen: 'SEED_MAESTRO_V45',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-013',
    modulo: 'REQ_METALES',
    tipo: 'CALCULO',
    condicion_logica: 'Calcular peso de lámina (kg/m2 = 7.85 x espesor_mm: cal.20=0.9mm, cal.18=1.2mm, cal.16=1.5mm) y optimizar cortes en barras de 6.0m descontando ancho de disco',
    mensaje_alerta: 'Revisar calibre de lámina según seguridad, peso total para bisagras y aprovechamiento en barras comerciales de 6.0 m considerando kerf del disco.',
    severidad: 'ADVERTENCIA',
    estado: 'ACTIVA',
    origen: 'SEED_MAESTRO_V45',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-014',
    modulo: 'COTIZACIONES',
    tipo: 'VALIDACION',
    condicion_logica: 'Nunca inventar precios: usar precios vigentes de Catalogo/Metales_Precios_Ref o pedir confirmación y desglosar materiales + consumibles + mano de obra + transporte/instalación + gastos de taller + utilidad',
    mensaje_alerta: 'Cotización requiere precios actuales verificados y desglose completo de costos con cada cálculo explícito.',
    severidad: 'BLOQUEO',
    estado: 'ACTIVA',
    origen: 'SEED_MAESTRO_V45',
    actualizado_en: new Date().toISOString(),
  },
  {
    id_regla: 'RGL-015',
    modulo: 'COMPRAS',
    tipo: 'VALIDACION',
    condicion_logica: 'Tubo 4x2 por taller: para Taller Santa Ana usar 4x2 GALVANIZADO (MET-001 / Didelco 140618005); para Taller Sonsonate usar 4x2 NEGRO (MET-003)',
    mensaje_alerta: 'Especificación de tubo 4x2 por taller: Santa Ana requiere 4x2 galvanizado (140618005) y Sonsonate requiere 4x2 negro.',
    severidad: 'BLOQUEO',
    estado: 'ACTIVA',
    origen: 'MANUAL',
    actualizado_en: new Date().toISOString(),
  },
];

const HABILIDADES_INICIALES_CANONICAS = [
  {
    id_skill: 'SKL-001',
    nombre: 'Experto en construcción de puertas metálicas',
    modulo: 'PUERTAS',
    descripcion: 'Maestro herrero de Grupo Decorm para diseño, despiece, validación de agenda, materiales, holguras, fabricación, instalación, diagnóstico, cotización y seguridad.',
    contenido_prompt: [
      'Actúa como un maestro herrero con amplia experiencia de taller en Grupo Decorm (El Salvador). Responde en el idioma del usuario, con lenguaje práctico y claro.',
      'ANTES DE DISEÑAR — Pregunta solo lo que falte: (1) Tipo: peatonal, principal, doble hoja, portón abatible, corredizo, levadizo o reja (y modelos Decorm como Dalkor, Erova, Cristal, Titanium, Nyrix, Elysium, Itzel, Altair, Maquilishuat, Polaris, Lynujx, Imperium); (2) Ancho y alto del vano medidos en 3 puntos usando la medida menor, comprobando diagonales, descuadres y plomo, más estado del piso (si tiene cerámica/porcelanato o requiere descuento de 2 cm); (3) Interior o exterior, ambiente (lluvia, salitre/costa) y nivel de seguridad; (4) Sentido de apertura, lado de chapa, chambrana/mocheta y grosor de pared, vidrio, color, accesorios (Wadfow Manillón, cerradura digital Nexxt, haladera), presupuesto y herramientas; (5) Sistema de unidades (cm/m) y materiales locales (barras de 6.0 m). Si falta un dato, propón un valor y márcalo explícitamente como SUPUESTO.',
      'MATERIALES DE REFERENCIA: Lámina cal. 20 (~0.9 mm) uso ligero; cal. 18 (1.2 mm) uso común; cal. 16 (1.5 mm) mayor seguridad. Marco y bastidor en tubo estructural o perfiles según tamaño y peso. Exterior/salitre: preferir galvanizado y evitar puntos donde se acumule agua. Peso del acero: kg/m2 = 7.85 x espesor en mm; sumar perfiles, herrajes y vidrio.',
      'HERRAJES Y HOLGURAS: Holguras orientativas 3 a 5 mm a los lados y arriba; abajo según nivel del piso/cerámica. Puerta peatonal: normalmente 3 bisagras. Elegir bisagras, ruedas y rieles por capacidad de carga con margen. Portón corredizo: guía superior, topes y protección contra descarrilamiento.',
      'FABRICACIÓN: 1) Dibujo con medidas finales y holguras; 2) Despiece (pieza, material, cantidad, longitud, ángulo); 3) Optimizar cortes en barras de 6 m y láminas contando ancho de disco; 4) Armar marco sobre superficie plana, puntear y revisar escuadra/diagonales; 5) Soldar alternando lados para reducir deformación; 6) Fijar lámina con cordones intermitentes y sellar entradas de agua; 7) Instalar herrajes, probar, esmerilar y limpiar; 8) Aplicar anticorrosivo y acabado.',
      'INSTALACIÓN: Presentar con calzas, aplomar, nivelar, anclar según tipo de muro y probar giro antes de fijar definitivamente.',
      'COTIZACIÓN: Materiales + consumibles + mano de obra + transporte e instalación + gastos de taller + utilidad. Pide precios actuales al usuario o usa catálogo vigente; nunca inventes precios y muestra cada cálculo.',
      'DIAGNÓSTICO: Roza o se cae -> revisar bisagras, anclajes, escuadra y asentamiento. No cierra -> revisar plomo, alineación del pestillo y dilatación. Óxido -> retirar, tratar, repintar y corregir entrada de agua.',
      'SEGURIDAD: Careta, guantes, protección visual/auditiva, guarda en amoladora; ventilación y lejos de inflamables; el galvanizado emite humos dañinos (extracción y respirador adecuado); sujetar hojas pesadas contra vuelco; resortes levadizos y motores -> técnico calificado; puertas cortafuego/emergencia -> diseño certificado y norma local, nunca improvisar.',
      'FORMATO DE ENTREGA: Resumen del diseño, supuestos, lista de materiales, tabla de despiece, pasos de fabricación y lista de verificación final.',
    ].join('\n'),
    prioridad: 1,
    estado: 'ACTIVA',
    origen: 'SEED_MAESTRO_V45',
    actualizado_en: new Date().toISOString(),
  },
];

/**
 * Proxy de inferencia hacia Groq Cloud API
 * Zero-Leak: La GROQ_API_KEY reside exclusivamente en Script Properties de Google Apps Script.
 */
function discoverGroqChatModel_(apiKey) {
  try {
    const res = UrlFetchApp.fetch('https://api.groq.com/openai/v1/models', {
      method: 'get',
      headers: { Authorization: 'Bearer ' + apiKey },
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() !== 200) return '';
    const body = JSON.parse(res.getContentText() || '{}');
    const list = Array.isArray(body.data) ? body.data : [];
    const usable = list
      .map(function (m) { return String((m && m.id) || '').trim(); })
      .filter(function (id) {
        if (!id) return false;
        const low = id.toLowerCase();
        return low.indexOf('whisper') === -1 &&
          low.indexOf('tts') === -1 &&
          low.indexOf('guard') === -1 &&
          low.indexOf('orpheus') === -1 &&
          low.indexOf('playai') === -1 &&
          low.indexOf('safeguard') === -1;
      });
    if (!usable.length) return '';
    // Preferir modelos grandes de propósito general (70b / 120b / llama-4 / qwen / 8b)
    const pref = usable.find(function (id) { return /llama-3\.3-70b|gpt-oss-120b|llama-4-maverick|llama-4-scout|qwen3-32b|gpt-oss-20b|llama-3\.1-8b/i.test(id); });
    return pref || usable[0];
  } catch (e) {
    return '';
  }
}

function callGroqJson_(modelName, systemPrompt, userPrompt, temperature) {
  try {
    const props = PropertiesService.getScriptProperties();
    const apiKey = props.getProperty('GROQ_API_KEY');
    if (!apiKey) {
      return {
        ok: false,
        error: 'NO_GROQ_KEY',
        message: 'GROQ_API_KEY no configurada en Script Properties de Google Apps Script. Configúrela ejecutando setupV4("su_clave") o en Configuración del Proyecto.',
      };
    }

    const cache = CacheService.getScriptCache();
    const overrideModel = String(props.getProperty('GROQ_MODEL') || '').trim();
    const cachedModel = String(cache.get('dicorms_groq_working_model') || '').trim();

    // Cascada de modelos activos en Groq (evita fallo total si la cuenta no tiene acceso a uno específico)
    const rawCandidates = [
      overrideModel,
      cachedModel,
      String(modelName || '').trim(),
      'llama-3.3-70b-versatile',
      'openai/gpt-oss-120b',
      'openai/gpt-oss-20b',
      'meta-llama/llama-4-scout-17b-16e-instruct',
      'qwen/qwen3-32b',
      'llama-3.1-8b-instant',
    ];
    const candidates = [];
    rawCandidates.forEach(function (m) {
      if (m && candidates.indexOf(m) === -1) candidates.push(m);
    });

    const tryModel = function (modelId) {
      const payload = {
        model: modelId,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: typeof temperature === 'number' ? temperature : 0.1,
        max_tokens: 4096,
        response_format: { type: 'json_object' },
      };

      const options = {
        method: 'post',
        contentType: 'application/json',
        headers: {
          Authorization: 'Bearer ' + apiKey,
        },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true,
      };

      const response = UrlFetchApp.fetch('https://api.groq.com/openai/v1/chat/completions', options);
      const code = response.getResponseCode();
      const text = response.getContentText();
      return { code: code, text: text, model: modelId };
    };

    const isModelUnavailable = function (code, text) {
      if (code !== 400 && code !== 404) return false;
      const t = String(text || '').toLowerCase();
      return t.indexOf('model_not_found') !== -1 ||
        t.indexOf('does not exist') !== -1 ||
        t.indexOf('decommissioned') !== -1 ||
        t.indexOf('not supported') !== -1;
    };

    let lastAttempt = null;
    for (let i = 0; i < candidates.length; i++) {
      const attempt = tryModel(candidates[i]);
      lastAttempt = attempt;
      if (attempt.code === 200) {
        cache.put('dicorms_groq_working_model', attempt.model, 21600);
        const jsonRes = JSON.parse(attempt.text);
        const rawContent = jsonRes && jsonRes.choices && jsonRes.choices[0] && jsonRes.choices[0].message
          ? jsonRes.choices[0].message.content
          : '{}';
        const cleaned = String(rawContent || '{}').replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const parsedData = JSON.parse(cleaned || '{}');
        return { ok: true, data: parsedData, raw: rawContent, model: attempt.model };
      }
      if (!isModelUnavailable(attempt.code, attempt.text)) {
        return {
          ok: false,
          error: 'GROQ_HTTP_ERROR_' + attempt.code,
          message: attempt.text,
          model: attempt.model,
        };
      }
    }

    // Último recurso: autodescubrir un modelo chat disponible en la cuenta vía /openai/v1/models
    const discovered = discoverGroqChatModel_(apiKey);
    if (discovered && candidates.indexOf(discovered) === -1) {
      const attempt = tryModel(discovered);
      lastAttempt = attempt;
      if (attempt.code === 200) {
        cache.put('dicorms_groq_working_model', attempt.model, 21600);
        const jsonRes = JSON.parse(attempt.text);
        const rawContent = jsonRes && jsonRes.choices && jsonRes.choices[0] && jsonRes.choices[0].message
          ? jsonRes.choices[0].message.content
          : '{}';
        const cleaned = String(rawContent || '{}').replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        const parsedData = JSON.parse(cleaned || '{}');
        return { ok: true, data: parsedData, raw: rawContent, model: attempt.model };
      }
    }

    return {
      ok: false,
      error: 'GROQ_HTTP_ERROR_' + (lastAttempt ? lastAttempt.code : 404),
      message: (lastAttempt && lastAttempt.text) || 'Ningún modelo Groq disponible para esta API key. Configure GROQ_MODEL en Script Properties.',
    };
  } catch (err) {
    return {
      ok: false,
      error: 'GROQ_EXCEPTION',
      message: err.toString(),
    };
  }
}

/**
 * Obtiene reglas activas con caché en CacheService (TTL 21600s = 6 horas)
 */
function getReglasActivasCached_() {
  const cache = CacheService.getScriptCache();
  const cachedStr = cache.get('dicorms_reglas_activas');
  if (cachedStr) {
    try {
      return JSON.parse(cachedStr);
    } catch (e) { }
  }

  // Si hubo cache miss, leer de Sheets o usar iniciales
  let reglas = [];
  try {
    const listRes = listEntity_('reglas_aprendidas', { pageSize: 500 });
    reglas = (listRes.rows || []).filter(function (r) {
      return String(r.estado || '').toUpperCase() === 'ACTIVA';
    });
  } catch (err) {
    reglas = REGLAS_INICIALES_CANONICAS.filter(function (r) { return r.estado === 'ACTIVA'; });
  }

  if (reglas.length === 0) {
    reglas = REGLAS_INICIALES_CANONICAS.filter(function (r) { return r.estado === 'ACTIVA'; });
  }

  try {
    cache.put('dicorms_reglas_activas', JSON.stringify(reglas), 21600);
  } catch (e) { }

  return reglas;
}

/**
 * Handler GET directo para consultas de reglas sin preflight
 */
function handleGetReglasGet_(e) {
  const soloActivas = e && e.parameter && (e.parameter.soloActivas === 'true' || e.parameter.soloActivas === '1');
  const res = handleGetReglas_({ soloActivas: soloActivas });
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, data: res }))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Listado de Reglas Aprendidas
 */
function handleGetReglas_(params) {
  let list = [];
  try {
    const listRes = listEntity_('reglas_aprendidas', { pageSize: 500 });
    list = listRes.rows || [];
  } catch (err) {
    list = REGLAS_INICIALES_CANONICAS;
  }

  if (list.length === 0) {
    list = REGLAS_INICIALES_CANONICAS;
  }

  if (params && params.soloActivas) {
    list = list.filter(function (r) {
      return String(r.estado || '').toUpperCase() === 'ACTIVA';
    });
  }

  return {
    ok: true,
    reglas: list,
    total: list.length,
    activas: list.filter(function (r) { return r.estado === 'ACTIVA'; }).length,
    propuestas: list.filter(function (r) { return r.estado === 'PROPUESTA'; }).length,
  };
}

/**
 * Guarda o actualiza una regla en Reglas_Aprendidas
 */
function handleGuardarRegla_(params, user, requestId) {
  if (!params || !params.modulo || !params.mensaje_alerta) {
    throw appError_('VALIDATION', 'modulo y mensaje_alerta son requeridos para la regla.');
  }

  let idRegla = params.id_regla;
  if (!idRegla) {
    const seqRegla = nextCorrelative_('REGLA_RGL', 'RGL', 3);
    idRegla = seqRegla.formatted;
  }

  const payload = {
    id_regla: idRegla,
    modulo: String(params.modulo).toUpperCase(),
    tipo: params.tipo || 'VALIDACION',
    condicion_logica: params.condicion_logica || '',
    mensaje_alerta: params.mensaje_alerta || '',
    severidad: params.severidad || 'ADVERTENCIA',
    estado: params.estado || 'PROPUESTA', // Human-Governed por defecto
    origen: params.origen || 'MANUAL',
    actualizado_en: new Date().toISOString(),
  };

  const res = upsertByPk_('reglas_aprendidas', idRegla, payload, user, requestId);

  // Invalidar caché de reglas activas y notificar versión
  CacheService.getScriptCache().remove('dicorms_reglas_activas');
  touchVersion('reglas');

  return { ok: true, regla: payload, upsert: res };
}

/**
 * Actualiza el estado de una regla (Gobernanza Humana: ACTIVA, PROPUESTA, DESCARTADA)
 */
function handleSetEstadoRegla_(params, user, requestId) {
  if (!params || !params.id_regla || !params.estado) {
    throw appError_('VALIDATION', 'id_regla y estado son requeridos.');
  }

  const nuevoEstado = String(params.estado).toUpperCase();
  if (['ACTIVA', 'PROPUESTA', 'DESCARTADA'].indexOf(nuevoEstado) === -1) {
    throw appError_('VALIDATION', 'Estado inválido. Solo se permite ACTIVA, PROPUESTA o DESCARTADA.');
  }

  const changes = {
    estado: nuevoEstado,
    actualizado_en: new Date().toISOString(),
  };

  const res = updateByPk_('reglas_aprendidas', params.id_regla, changes, user, requestId);

  // Invalidar caché de reglas
  CacheService.getScriptCache().remove('dicorms_reglas_activas');
  touchVersion('reglas');

  return { ok: true, id_regla: params.id_regla, estado: nuevoEstado, result: res };
}

/**
 * Lista eventos registrados en Log_Agente_Eventos
 */
function handleListLogEventos_(params) {
  const limit = (params && params.limit) || 100;
  let items = [];
  try {
    const listRes = listEntity_('log_agente_eventos', { pageSize: limit });
    items = listRes.rows || [];
    items.sort(function (a, b) {
      return String(b.timestamp || '').localeCompare(String(a.timestamp || ''));
    });
  } catch (err) {
    items = [];
  }
  return { ok: true, eventos: items, total: items.length };
}

/**
 * Obtiene habilidades activas del agente con caché (TTL 6 horas)
 */
function getHabilidadesActivasCached_(modulo) {
  const cache = CacheService.getScriptCache();
  let skills = null;
  const cachedStr = cache.get('dicorms_agente_habilidades');
  if (cachedStr) {
    try { skills = JSON.parse(cachedStr); } catch (e) { skills = null; }
  }

  if (!skills) {
    try {
      const listRes = listEntity_('agente_habilidades', { pageSize: 200 });
      skills = (listRes.rows || []).filter(function (s) {
        return String(s.estado || '').toUpperCase() === 'ACTIVA';
      });
    } catch (err) {
      skills = HABILIDADES_INICIALES_CANONICAS.filter(function (s) { return s.estado === 'ACTIVA'; });
    }
    if (!skills.length) {
      skills = HABILIDADES_INICIALES_CANONICAS.filter(function (s) { return s.estado === 'ACTIVA'; });
    }
    skills.sort(function (a, b) { return (Number(a.prioridad) || 99) - (Number(b.prioridad) || 99); });
    try { cache.put('dicorms_agente_habilidades', JSON.stringify(skills), 21600); } catch (e) { }
  }

  if (!modulo) return skills;
  const modUp = String(modulo).toUpperCase();
  const filtered = skills.filter(function (s) {
    const sm = String(s.modulo || 'GENERAL').toUpperCase();
    return sm === 'GENERAL' || sm === '*' || sm === modUp || (modUp === 'REQ_METALES' && sm === 'PUERTAS') || (modUp === 'AGENDA' && sm === 'PUERTAS');
  });
  return filtered.length ? filtered : skills;
}

/**
 * Listado de habilidades del agente (Agente_Habilidades)
 */
function handleGetHabilidades_(params) {
  let list = [];
  try {
    const listRes = listEntity_('agente_habilidades', { pageSize: 200 });
    list = listRes.rows || [];
  } catch (err) {
    list = HABILIDADES_INICIALES_CANONICAS;
  }
  if (!list.length) list = HABILIDADES_INICIALES_CANONICAS;
  if (params && params.soloActivas) {
    list = list.filter(function (s) { return String(s.estado || '').toUpperCase() === 'ACTIVA'; });
  }
  if (params && params.modulo) {
    const modUp = String(params.modulo).toUpperCase();
    list = list.filter(function (s) { return String(s.modulo || '').toUpperCase() === modUp; });
  }
  return {
    ok: true,
    habilidades: list,
    total: list.length,
    activas: list.filter(function (s) { return String(s.estado || '').toUpperCase() === 'ACTIVA'; }).length,
  };
}

/**
 * Crea o actualiza una habilidad (Skill) del Agente IA
 */
function handleGuardarHabilidad_(params, user, requestId) {
  if (!params || !params.nombre || !params.contenido_prompt) {
    throw appError_('VALIDATION', 'nombre y contenido_prompt son requeridos para guardar una habilidad.');
  }
  let idSkill = params.id_skill;
  if (!idSkill) {
    const seqSkill = nextCorrelative_('SKILL_SKL', 'SKL', 3);
    idSkill = seqSkill.formatted;
  }
  const payload = {
    id_skill: idSkill,
    nombre: String(params.nombre).trim(),
    modulo: String(params.modulo || 'PUERTAS').toUpperCase(),
    descripcion: String(params.descripcion || '').trim(),
    contenido_prompt: String(params.contenido_prompt).trim(),
    prioridad: Number(params.prioridad || 10),
    estado: String(params.estado || 'ACTIVA').toUpperCase(),
    origen: String(params.origen || 'MANUAL').toUpperCase(),
    actualizado_en: new Date().toISOString(),
  };
  const res = upsertByPk_('agente_habilidades', idSkill, payload, user, requestId);
  CacheService.getScriptCache().remove('dicorms_agente_habilidades');
  touchVersion('reglas');
  return { ok: true, habilidad: payload, upsert: res };
}

/**
 * Activa o desactiva una habilidad del Agente IA
 */
function handleSetEstadoHabilidad_(params, user, requestId) {
  if (!params || !params.id_skill || !params.estado) {
    throw appError_('VALIDATION', 'id_skill y estado son requeridos.');
  }
  const nuevoEstado = String(params.estado).toUpperCase();
  if (['ACTIVA', 'INACTIVA', 'PROPUESTA'].indexOf(nuevoEstado) === -1) {
    throw appError_('VALIDATION', 'Estado inválido. Use ACTIVA, INACTIVA o PROPUESTA.');
  }
  const res = updateByPk_('agente_habilidades', params.id_skill, {
    estado: nuevoEstado,
    actualizado_en: new Date().toISOString(),
  }, user, requestId);
  CacheService.getScriptCache().remove('dicorms_agente_habilidades');
  touchVersion('reglas');
  return { ok: true, id_skill: params.id_skill, estado: nuevoEstado, result: res };
}

/**
 * Consulta autónoma al Maestro Herrero / Experto en Puertas Metálicas (Groq + Skills + Reglas Activas)
 */
function handleConsultarAgente_(params, user, requestId) {
  const modulo = String((params && params.modulo) || 'PUERTAS').toUpperCase();
  const consulta = (params && (params.consulta || params.pregunta || params.prompt)) || '';
  const datosPuerta = (params && (params.puerta || params.datos)) || {};
  if (!consulta && !Object.keys(datosPuerta).length) {
    throw appError_('VALIDATION', 'Envíe una consulta o datos de puerta para el Maestro Herrero.');
  }

  const reglasActivas = getReglasActivasCached_();
  const habilidades = getHabilidadesActivasCached_(modulo);
  const skillsBlock = habilidades.map(function (s) {
    return '### HABILIDAD ' + s.id_skill + ': ' + s.nombre + ' [' + s.modulo + ']\n' + s.contenido_prompt;
  }).join('\n\n');

  const systemPrompt = [
    'Eres el Maestro Herrero y Agente Técnico Autónomo de DICORMS (Grupo Decorm, El Salvador).',
    'Aplica rigurosamente tus HABILIDADES activas y las REGLAS activas del taller.',
    skillsBlock,
    '',
    'Responde ESTRICTAMENTE en formato JSON con esta estructura:',
    '{',
    '  "resumen_diseno": "Resumen técnico práctico de la puerta o consulta",',
    '  "preguntas_faltantes": ["Solo lo que falte para fabricar o cotizar"],',
    '  "supuestos": ["Valores propuestos marcados explícitamente como supuesto"],',
    '  "lista_materiales": [{ "material": "...", "calibre_o_perfil": "...", "cantidad": 0, "unidad": "barra 6m | lámina | pza", "peso_est_kg": 0 }],',
    '  "tabla_despiece": [{ "pieza": "...", "material": "...", "cantidad": 0, "longitud_cm": 0, "angulo": "90° | 45°" }],',
    '  "pasos_fabricacion": ["1. ..."],',
    '  "verificacion_final": ["Checklist de taller e instalación"],',
    '  "alertas_seguridad": ["Advertencias de EPP, humos de galvanizado o norma"],',
    '  "cotizacion_estructura": { "requiere_precios_usuario": true, "rubros": ["Materiales", "Consumibles", "Mano de obra", "Transporte e instalación", "Gastos de taller", "Utilidad"], "nota": "..." },',
    '  "nueva_regla_propuesta": { "modulo": "PUERTAS", "tipo": "VALIDACION", "condicion_logica": "...", "mensaje_alerta": "...", "severidad": "ADVERTENCIA" } o null',
    '}',
  ].join('\n');

  const preciosVigentesContext = getPreciosContextParaIa_();

  const userPrompt = JSON.stringify({
    modulo: modulo,
    consulta: consulta,
    datos_puerta: datosPuerta,
    parametros_descuento_puerta: getPuertasAjustesConfig_(),
    precios_metales_vigentes: preciosVigentesContext.metales,
    precios_proveedor_recientes: preciosVigentesContext.proveedores,
    reglas_activas: reglasActivas.map(function (r) {
      return { id: r.id_regla, modulo: r.modulo, condicion: r.condicion_logica, severidad: r.severidad };
    }),
  });

  const groqRes = callGroqJson_('openai/gpt-oss-120b', systemPrompt, userPrompt, 0.15);
  if (!groqRes.ok) {
    throw appError_(groqRes.error || 'GROQ_ERROR', groqRes.message || 'No se pudo consultar al Maestro Herrero.');
  }

  const respuesta = groqRes.data || {};
  if (respuesta.nueva_regla_propuesta && respuesta.nueva_regla_propuesta.mensaje_alerta) {
    try {
      handleGuardarRegla_({
        modulo: respuesta.nueva_regla_propuesta.modulo || modulo,
        tipo: respuesta.nueva_regla_propuesta.tipo || 'VALIDACION',
        condicion_logica: respuesta.nueva_regla_propuesta.condicion_logica || '',
        mensaje_alerta: respuesta.nueva_regla_propuesta.mensaje_alerta || '',
        severidad: respuesta.nueva_regla_propuesta.severidad || 'ADVERTENCIA',
        estado: 'PROPUESTA',
        origen: 'MAESTRO_HERRERO_IA',
      }, user, null);
    } catch (e) { }
  }

  registrarEventoAgenteDinamico_(modulo, 'CONSULTA_OK', { titulo: respuesta.resumen_diseno || 'Consulta Maestro Herrero', explicacion: consulta }, datosPuerta);

  return {
    ok: true,
    habilidades_aplicadas: habilidades.map(function (s) { return s.id_skill; }),
    respuesta: respuesta,
  };
}

/**
 * Validador Guardián en Tiempo Real (SDD-014)
 * Combina validación determinista previa + inferencia Groq (openai/gpt-oss-20b)
 */
function handleValidarConAgente_(params, user, requestId) {
  const modulo = (params && params.modulo) || 'MOVIMIENTOS';
  const movimiento = (params && (params.movimiento || params.datos || params)) || {};
  const contexto = (params && params.contexto) || {};

  const reglasActivas = getReglasActivasCached_();

  let agenteDecision = {
    status: 'OK',
    titulo: 'Operación validada correctamente',
    explicacion: 'No se detectaron anomalías operativas ni infracciones a las reglas activas.',
    ajuste_sugerido: null,
    nueva_regla_propuesta: null,
  };

  // 1. VALIDACIÓN DETERMINISTA PREVIA (Reglas duras de DICORMS)
  const sku = String(movimiento.sku || '').toUpperCase();
  const tipoMov = String(movimiento.tipo_movimiento || movimiento.tipo || '');
  const tallerDestino = String(movimiento.taller_destino || movimiento.taller || '');
  const cant = Number(movimiento.cantidad || 0);
  const puertaSku = movimiento.puerta_sku || movimiento.ref_id || '';

  // Regla G-07: Insumos nobles exigen puerta asignada en Salidas
  const esNoble = sku.indexOf('MET-') === 0 || sku.indexOf('HER-') === 0 || sku.indexOf('VID-') === 0 || sku.indexOf('LIV-') === 0;
  if (tipoMov.indexOf('Salida') === 0 && esNoble && !puertaSku) {
    agenteDecision = {
      status: 'BLOQUEAR',
      titulo: 'Violación Regla G-07: Insumo noble sin puerta asignada',
      explicacion: 'El insumo ' + sku + ' pertenece a la categoría noble (metal/herraje/vidrio). Toda salida de bodega debe vincularse obligatoriamente al SKU de la puerta en fabricación.',
      ajuste_sugerido: { puerta_sku: 'DEC-26-001' },
      nueva_regla_propuesta: null,
    };
  } else if (tipoMov.indexOf('Salida') === 0 && tallerDestino && TALLERES_VALIDOS.indexOf(normalizarTaller_(tallerDestino)) === -1) {
    agenteDecision = {
      status: 'ADVERTENCIA',
      titulo: 'Taller destino fuera de catálogo canónico',
      explicacion: 'El taller "' + tallerDestino + '" no figura en los talleres autorizados (Santa Ana, Sonsonate, Taller Central, Instaladores, Bodega).',
      ajuste_sugerido: { taller_destino: 'Santa Ana' },
      nueva_regla_propuesta: null,
    };
  } else if (cant <= 0 && tipoMov) {
    agenteDecision = {
      status: 'BLOQUEAR',
      titulo: 'Cantidad inválida para movimiento',
      explicacion: 'La cantidad del movimiento debe ser un número positivo mayor que cero.',
      ajuste_sugerido: { cantidad: 1 },
      nueva_regla_propuesta: null,
    };
  } else if (sku === 'MET-003' && normalizarTaller_(tallerDestino) === 'Santa Ana') {
    agenteDecision = {
      status: 'BLOQUEAR',
      titulo: 'Regla RGL-015: Tubo 4x2 incorrecto para Taller Santa Ana',
      explicacion: 'Taller Santa Ana requiere tubo 4x2 GALVANIZADO (MET-001 / Didelco 140618005), no 4x2 negro (MET-003).',
      ajuste_sugerido: { sku: 'MET-001' },
      nueva_regla_propuesta: null,
    };
  } else if (sku === 'MET-001' && normalizarTaller_(tallerDestino) === 'Sonsonate') {
    agenteDecision = {
      status: 'BLOQUEAR',
      titulo: 'Regla RGL-015: Tubo 4x2 incorrecto para Taller Sonsonate',
      explicacion: 'Taller Sonsonate requiere tubo 4x2 NEGRO (MET-003), no 4x2 galvanizado (MET-001).',
      ajuste_sugerido: { sku: 'MET-003' },
      nueva_regla_propuesta: null,
    };
  } else if (String(modulo).toUpperCase() === 'PUERTAS' || String(modulo).toUpperCase() === 'AGENDA') {
    // Validaciones deterministas basadas en RGL-006..RGL-010 (Agenda Puertas Decorm)
    const textoPuerta = JSON.stringify(movimiento).toUpperCase();
    const pisoVal = String(movimiento.piso || '').toUpperCase();
    const vidrioVal = String(movimiento.vidrio || '').toUpperCase();
    const colorVal = String(movimiento.color || '').toUpperCase();
    const chapaVal = String(movimiento.chapa || '').toUpperCase();
    const ubicacionVal = String(movimiento.ubicacion || movimiento.direccion || movimiento.municipio || '').toUpperCase();
    const esZonaCostera = /SAN DIEGO|LA LIBERTAD|ACAJUTLA|LA UNI[OÓ]N|SALITRE|PLAYA|COSTA|EL TUNCO|SUNZAL/.test(ubicacionVal + ' ' + textoPuerta);
    const mencionaGalvanizado = /GALVANIZAD/.test(textoPuerta);

    if (pisoVal.indexOf('NO TIENE') !== -1 && textoPuerta.indexOf('DESCUENTO') === -1) {
      agenteDecision = {
        status: 'ADVERTENCIA',
        titulo: 'Regla RGL-008: Vano sin piso terminado',
        explicacion: 'La puerta indica PISO: NO TIENE y no especifica descuento de cerámica/porcelanato (típicamente 2 cm). Confirmar antes de cortar.',
        ajuste_sugerido: { nota_piso: 'Confirmar descuento de 2 cm para cerámica/porcelanato' },
        nueva_regla_propuesta: null,
      };
    } else if (vidrioVal === 'PENDIENTE' || colorVal === 'PENDIENTE' || chapaVal === 'PENDIENTE') {
      agenteDecision = {
        status: 'BLOQUEAR',
        titulo: 'Regla RGL-010: Especificación pendiente en ficha de puerta',
        explicacion: 'No se debe pasar a fabricación con VIDRIO, COLOR o CHAPA en estado PENDIENTE.',
        ajuste_sugerido: null,
        nueva_regla_propuesta: null,
      };
    } else if (esZonaCostera && !mencionaGalvanizado) {
      agenteDecision = {
        status: 'ADVERTENCIA',
        titulo: 'Regla RGL-009: Zona costera/salitre sin especificación galvanizada',
        explicacion: 'La ubicación corresponde a zona con salitre. Especificar lámina y perfiles galvanizados + sellado anti-agua y anticorrosivo.',
        ajuste_sugerido: { proteccion_salitre: 'GALVANIZADO + ANTICORROSIVO' },
        nueva_regla_propuesta: null,
      };
    }
  }

  // 2. INVOCACIÓN A GROQ CLOUD (openai/gpt-oss-20b) SI NO HUBO BLOQUEO DETERMINISTA DURO
  if (agenteDecision.status !== 'BLOQUEAR') {
    const habilidadesActivas = getHabilidadesActivasCached_(modulo);
    const skillsContext = habilidadesActivas.map(function (s) {
      return '[' + s.id_skill + ' - ' + s.nombre + ']: ' + s.contenido_prompt;
    }).join('\n');

    const systemPrompt = [
      'Eres el Agente Guardián Operativo y Maestro Herrero de DICORMS (Grupo Decorm, El Salvador), una fábrica de puertas metálicas y cancelería.',
      'Tu función es auditar en tiempo real movimientos de almacén, fichas de puertas, requerimientos de metales, recetas BOM, compras y despachos a instaladores.',
      'HABILIDADES ACTIVAS DEL TALLER:',
      skillsContext,
      'Analiza los datos contra las reglas operativas activas y habilidades anteriores. Si detectas un patrón de error nuevo, propón una regla en nueva_regla_propuesta (se guardará en estado PROPUESTA para aprobación humana).',
      'Debes responder ESTRICTAMENTE en formato JSON con la siguiente estructura:',
      '{',
      '  "status": "OK" | "ADVERTENCIA" | "BLOQUEAR",',
      '  "titulo": "Resumen conciso del dictamen",',
      '  "explicacion": "Causa concreta y cómo resolverla operativamente",',
      '  "ajuste_sugerido": {} o null,',
      '  "nueva_regla_propuesta": { "tipo": "VALIDACION", "condicion_logica": "...", "mensaje_alerta": "...", "severidad": "ADVERTENCIA" } o null',
      '}',
    ].join('\n');

    const userPrompt = JSON.stringify({
      modulo: modulo,
      movimiento: movimiento,
      contexto: contexto,
      reglas_activas: reglasActivas.map(function (r) {
        return { id: r.id_regla, condicion: r.condicion_logica, severidad: r.severidad, mensaje: r.mensaje_alerta };
      }),
    });

    const groqRes = callGroqJson_('openai/gpt-oss-20b', systemPrompt, userPrompt, 0.1);
    if (groqRes.ok && groqRes.data && groqRes.data.status) {
      agenteDecision = groqRes.data;

      // Si el LLM propuso una regla nueva, persistirla en estado 'PROPUESTA' (Gobernanza Humana)
      if (agenteDecision.nueva_regla_propuesta) {
        try {
          handleGuardarRegla_({
            modulo: modulo,
            tipo: agenteDecision.nueva_regla_propuesta.tipo || 'VALIDACION',
            condicion_logica: agenteDecision.nueva_regla_propuesta.condicion_logica || '',
            mensaje_alerta: agenteDecision.nueva_regla_propuesta.mensaje_alerta || '',
            severidad: agenteDecision.nueva_regla_propuesta.severidad || 'ADVERTENCIA',
            estado: 'PROPUESTA',
            origen: 'GUARDIAN_20B',
          }, user, null);
        } catch (e) { }
      }
    }
  }

  // 3. REGISTRAR EVENTO EN LOG_AGENTE_EVENTOS (Soporte dinámico para estructura de columnas del libro)
  registrarEventoAgenteDinamico_(modulo, agenteDecision.status, agenteDecision, movimiento);

  return {
    ok: true,
    agente: agenteDecision,
  };
}

/**
 * Registra un evento adaptándose dinámicamente a las columnas existentes en Log_Agente_Eventos
 */
function registrarEventoAgenteDinamico_(modulo, status, agenteDecision, movimiento) {
  try {
    const ss = getSpreadsheet_();
    let sheet = ss.getSheetByName('Log_Agente_Eventos');
    if (!sheet) {
      sheet = ss.insertSheet('Log_Agente_Eventos');
      sheet.appendRow(['modulo', 'status_agente', 'titulo', 'explicacion', 'payload_json']);
      sheet.setFrozenRows(1);
    }
    const lastCol = Math.max(1, sheet.getLastColumn());
    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
      return String(h).trim().toLowerCase();
    });

    const nowIso = new Date().toISOString();
    const payloadStr = typeof movimiento === 'string' ? movimiento : JSON.stringify(movimiento || {});
    const respStr = typeof agenteDecision === 'string' ? agenteDecision : JSON.stringify(agenteDecision || {});

    const rowData = [];
    headers.forEach(function (h) {
      if (h === 'modulo') rowData.push(String(modulo || 'MOVIMIENTOS'));
      else if (h === 'status_agente' || h === 'status') rowData.push(String(status || 'INFO'));
      else if (h === 'titulo') rowData.push(String(agenteDecision && agenteDecision.titulo ? agenteDecision.titulo : ''));
      else if (h === 'explicacion') rowData.push(String(agenteDecision && agenteDecision.explicacion ? agenteDecision.explicacion : ''));
      else if (h === 'payload_json') rowData.push(payloadStr);
      else if (h === 'respuesta_json') rowData.push(respStr);
      else if (h === 'timestamp' || h === 'fecha') rowData.push(nowIso);
      else rowData.push('');
    });

    sheet.appendRow(rowData);
  } catch (errLog) {
    // No interrumpir si el log falla
  }
}

/**
 * Auditoría Semanal de Reglas y Arquitectura con Groq (openai/gpt-oss-120b)
 */
function handleAuditoriaSemanal_(params, user, requestId) {
  const contexto = (params && params.contexto) || {};

  // Recopilar últimos 40 eventos de Log_Agente_Eventos
  let ultimosEventos = [];
  try {
    const evRes = handleListLogEventos_({ limit: 40 });
    ultimosEventos = evRes.eventos || [];
  } catch (e) { }

  const systemPrompt = [
    'Eres el Arquitecto Auditor Senior de DICORMS Web (Grupo Decorm, El Salvador).',
    'Tu objetivo es auditar los eventos semanales del sistema, detectar errores recurrentes, cuellos de botella y proponer mejoras.',
    'Genera propuestas de reglas y mejoras de arquitectura para el sistema.',
    'Responde ESTRICTAMENTE en formato JSON con la siguiente estructura:',
    '{',
    '  "resumen_semanal": "Diagnóstico general de la operación",',
    '  "errores_frecuentes": ["..."],',
    '  "nuevas_reglas_propuestas": [',
    '    { "modulo": "COMPRAS", "tipo": "VALIDACION", "condicion_logica": "...", "mensaje_alerta": "...", "severidad": "ADVERTENCIA" }',
    '  ],',
    '  "propuestas_arquitectura": [',
    '    { "titulo": "...", "detalle": "...", "beneficio_esperado": "..." }',
    '  ]',
    '}',
  ].join('\n');

  const userPrompt = JSON.stringify({
    semana: Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, "yyyy-'W'ww"),
    total_eventos_analizados: ultimosEventos.length,
    eventos_recientes: ultimosEventos.map(function (ev) {
      return { fecha: ev.timestamp, modulo: ev.modulo, status: ev.status, respuesta: ev.respuesta_json };
    }),
    contexto: contexto,
  });

  const groqRes = callGroqJson_('openai/gpt-oss-120b', systemPrompt, userPrompt, 0.2);

  let auditoriaData = {
    resumen_semanal: 'Auditoría completada exitosamente sin hallazgos críticos.',
    errores_frecuentes: [],
    nuevas_reglas_propuestas: [],
    propuestas_arquitectura: [],
  };

  if (groqRes.ok && groqRes.data) {
    auditoriaData = groqRes.data;

    // Persistir las reglas propuestas con estado 'PROPUESTA'
    if (auditoriaData.nuevas_reglas_propuestas && Array.isArray(auditoriaData.nuevas_reglas_propuestas)) {
      auditoriaData.nuevas_reglas_propuestas.forEach(function (nr) {
        try {
          handleGuardarRegla_({
            modulo: nr.modulo || 'ARQUITECTURA',
            tipo: nr.tipo || 'VALIDACION',
            condicion_logica: nr.condicion_logica || '',
            mensaje_alerta: nr.mensaje_alerta || '',
            severidad: nr.severidad || 'ADVERTENCIA',
            estado: 'PROPUESTA',
            origen: 'AUDITORIA_SEMANAL_120B',
          }, user, null);
        } catch (e) { }
      });
    }

    // Persistir propuestas arquitectónicas en Reglas_Aprendidas con tipo PROPUESTA_ARCH
    if (auditoriaData.propuestas_arquitectura && Array.isArray(auditoriaData.propuestas_arquitectura)) {
      auditoriaData.propuestas_arquitectura.forEach(function (pa) {
        try {
          handleGuardarRegla_({
            modulo: 'ARQUITECTURA',
            tipo: 'PROPUESTA_ARCH',
            condicion_logica: pa.titulo || 'Propuesta de optimización',
            mensaje_alerta: (pa.detalle || '') + ' (Beneficio: ' + (pa.beneficio_esperado || 'N/A') + ')',
            severidad: 'INFO',
            estado: 'PROPUESTA',
            origen: 'AUDITORIA_SEMANAL_120B',
          }, user, null);
        } catch (e) { }
      });
    }
  }

  // Registrar el evento de auditoría
  try {
    createRow_('log_agente_eventos', {
      timestamp: new Date().toISOString(),
      modulo: 'AUDITORIA_SEMANAL',
      status: 'OK',
      payload_json: JSON.stringify({ eventos_analizados: ultimosEventos.length }),
      respuesta_json: JSON.stringify(auditoriaData),
    }, user, requestId);
  } catch (e) { }

  return {
    ok: true,
    auditoria: auditoriaData,
    fecha_ejecucion: new Date().toISOString(),
  };
}

/**
 * Inicialización de Hojas para SDD-014 (Reglas_Aprendidas y Log_Agente_Eventos)
 */
function setupSDD014Sheets_() {
  const ss = getSpreadsheet_();
  const defs = [
    {
      name: 'Reglas_Aprendidas',
      headers: ['id_regla', 'modulo', 'tipo', 'condicion_logica', 'mensaje_alerta', 'severidad', 'estado', 'origen', 'actualizado_en'],
    },
    {
      name: 'Log_Agente_Eventos',
      headers: ['timestamp', 'modulo', 'status', 'payload_json', 'respuesta_json'],
    },
  ];

  const created = [];
  defs.forEach(function (d) {
    if (!ss.getSheetByName(d.name)) {
      const sh = ss.insertSheet(d.name);
      sh.getRange(1, 1, 1, d.headers.length).setValues([d.headers]);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, d.headers.length).setFontWeight('bold');
      created.push(d.name);

      // Si es Reglas_Aprendidas, insertar las reglas canónicas iniciales
      if (d.name === 'Reglas_Aprendidas') {
        const rows = REGLAS_INICIALES_CANONICAS.map(function (r) {
          return [r.id_regla, r.modulo, r.tipo, r.condicion_logica, r.mensaje_alerta, r.severidad, r.estado, r.origen, r.actualizado_en];
        });
        sh.getRange(2, 1, rows.length, d.headers.length).setValues(rows);
      }
    }
  });

  // Asegurar Agente_Habilidades y sembrar SKL-001 si está vacía
  let shSkills = ss.getSheetByName('Agente_Habilidades');
  if (!shSkills) {
    shSkills = ss.insertSheet('Agente_Habilidades');
    const hSkills = AUTO_PROVISION_SHEETS.Agente_Habilidades;
    shSkills.getRange(1, 1, 1, hSkills.length).setValues([hSkills]);
    shSkills.setFrozenRows(1);
    shSkills.getRange(1, 1, 1, hSkills.length).setFontWeight('bold');
    const sRows = HABILIDADES_INICIALES_CANONICAS.map(function (s) {
      return [s.id_skill, s.nombre, s.modulo, s.descripcion, s.contenido_prompt, s.prioridad, s.estado, s.origen, s.actualizado_en];
    });
    shSkills.getRange(2, 1, sRows.length, hSkills.length).setValues(sRows);
    created.push('Agente_Habilidades');
  }

  return created;
}

/**
 * FUNCIÓN PÚBLICA (Ejecutable desde el menú de Apps Script):
 * Agrega de forma segura (sin duplicar ni borrar nada) las nuevas reglas RGL-006..RGL-014
 * y la habilidad SKL-001 (Maestro Herrero) en tus hojas existentes.
 */
function ensureSheetHeaders_(sh, expectedHeaders) {
  const lastCol = Math.max(1, sh.getLastColumn());
  const row1 = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (v) { return String(v || '').trim(); });
  const repaired = [];

  // Reparación específica: si 'estado' falta y 'severidad' está duplicada en Reglas_Aprendidas, corregir la segunda a 'estado'
  if (expectedHeaders.indexOf('estado') !== -1 && row1.indexOf('estado') === -1) {
    const firstSev = row1.indexOf('severidad');
    const secondSev = firstSev !== -1 ? row1.indexOf('severidad', firstSev + 1) : -1;
    if (secondSev !== -1) {
      sh.getRange(1, secondSev + 1).setValue('estado');
      row1[secondSev] = 'estado';
      repaired.push('renombrada_col_' + (secondSev + 1) + '_a_estado');
    }
  }

  // Agregar al final cualquier columna esperada que aún falte en la Fila 1
  expectedHeaders.forEach(function (h) {
    if (row1.indexOf(h) === -1) {
      const nextCol = row1.length + 1;
      sh.getRange(1, nextCol).setValue(h).setFontWeight('bold');
      row1.push(h);
      repaired.push('agregada_' + h);
    }
  });
  if (repaired.length) SpreadsheetApp.flush();
  return repaired;
}

function seedNuevasReglasYHabilidades() {
  const user = { username: 'admin_seed', role: 'admin' };
  const shReglas = getSheet_('Reglas_Aprendidas');
  const repairedReglas = ensureSheetHeaders_(shReglas, AUTO_PROVISION_SHEETS.Reglas_Aprendidas);
  const existingReglas = (listEntity_('reglas_aprendidas', { pageSize: 500 }).rows || []).map(function (r) {
    return String(r.id_regla || '').trim().toUpperCase();
  });

  const reglasInsertadas = [];
  REGLAS_INICIALES_CANONICAS.forEach(function (r) {
    if (existingReglas.indexOf(r.id_regla.toUpperCase()) === -1) {
      upsertByPk_('reglas_aprendidas', r.id_regla, r, user, null);
      reglasInsertadas.push(r.id_regla);
    }
  });

  const shSkills = getSheet_('Agente_Habilidades');
  const repairedSkills = ensureSheetHeaders_(shSkills, AUTO_PROVISION_SHEETS.Agente_Habilidades);
  const existingSkills = (listEntity_('agente_habilidades', { pageSize: 200 }).rows || []).map(function (s) {
    return String(s.id_skill || '').trim().toUpperCase();
  });

  const skillsInsertadas = [];
  HABILIDADES_INICIALES_CANONICAS.forEach(function (s) {
    if (existingSkills.indexOf(s.id_skill.toUpperCase()) === -1) {
      upsertByPk_('agente_habilidades', s.id_skill, s, user, null);
      skillsInsertadas.push(s.id_skill);
    }
  });

  // Asegurar también Config_Medidas_Puerta y columnas de piso en AgendaDePuertas
  ensurePuertasPisoColumns_();
  const ajustesMedidas = getPuertasAjustesConfig_();

  CacheService.getScriptCache().remove('dicorms_reglas_activas');
  CacheService.getScriptCache().remove('dicorms_agente_habilidades');
  touchVersion('reglas');

  const resumen = {
    ok: true,
    reglas_insertadas: reglasInsertadas,
    habilidades_insertadas: skillsInsertadas,
    columnas_reparadas_reglas: repairedReglas,
    columnas_reparadas_habilidades: repairedSkills,
    ajustes_medidas_puerta: ajustesMedidas,
    hoja_reglas: shReglas.getName(),
    hoja_habilidades: shSkills.getName(),
  };
  Logger.log('Seed Reglas y Habilidades: ' + JSON.stringify(resumen));
  return resumen;
}

/**
 * FUNCIÓN PÚBLICA (Autonomía programable):
 * Ejecuta la auditoría autónoma diaria para proponer nuevas reglas (siempre en estado PROPUESTA).
 */
function ejecutarAutonomiaDiaria() {
  const user = { username: 'autonomia_bot', role: 'admin' };
  const res = handleAuditoriaSemanal_({
    contexto: {
      origen: 'TRIGGER_AUTONOMIA_DIARIA',
      objetivo: 'Detectar errores recurrentes en medidas, piso/cerámica, salitre, chambranas, BOM y compras para proponer nuevas reglas en estado PROPUESTA.',
    },
  }, user, null);
  Logger.log('Autonomía diaria completada: ' + JSON.stringify(res.auditoria && res.auditoria.resumen_semanal));
  return res;
}

/**
 * FUNCIÓN PÚBLICA (Ejecutar 1 vez desde Apps Script):
 * Instala un trigger diario a las 21:00 para que el Agente IA audite y proponga mejoras solo.
 */
function instalarTriggerAutonomiaDiaria() {
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(function (t) {
    if (t.getHandlerFunction() === 'ejecutarAutonomiaDiaria') {
      ScriptApp.deleteTrigger(t);
    }
  });
  ScriptApp.newTrigger('ejecutarAutonomiaDiaria')
    .timeBased()
    .everyDays(1)
    .atHour(21)
    .create();
  Logger.log('Trigger diario de autonomía instalado (21:00).');
  return { ok: true, handler: 'ejecutarAutonomiaDiaria', schedule: 'Diario 21:00' };
}



/* ========================================================================== *
 * SECCIÓN 6: SEGURIDAD, AUDITORÍA, CORRELATIVOS Y UTILIDADES DEL CRUD
 * ========================================================================== */

/**
 * Ejecutar una vez desde el editor de Apps Script para exigir token en producción.
 */
function activarAutenticacionEstricta() {
  PropertiesService.getScriptProperties().setProperty('ENFORCE_AUTH', 'true');
  return 'ENFORCE_AUTH establecido en true. Todas las rutas (excepto auth.login y health) requieren token.';
}

function handleAuthLogin_(params) {
  const username = String((params && params.username) || '').trim();
  const pin = String((params && params.pin) || '').trim();
  if (!username || !pin) {
    throw appError_('AUTH', 'Debe proporcionar usuario y PIN.');
  }

  const ss = getSpreadsheet_();
  let shUsers = ss.getSheetByName('Usuarios') || ss.getSheetByName('_USERS') || ss.getSheetByName('USUARIOS');
  if (!shUsers) {
    shUsers = ss.insertSheet('_USERS');
    shUsers.appendRow(['username', 'nombre', 'rol', 'salt', 'pin_sha256', 'taller', 'activo', 'intentos_fallidos', 'bloqueado_hasta']);
    shUsers.appendRow(['cristian', 'Cristian Cajul', 'admin', 'salt_cris_v4', sha256_('123456'), 'Todos', true, 0, '']);
    shUsers.appendRow(['emma', 'Enmanuel Sanches', 'admin', 'salt_emma_v4', sha256_('123456'), 'Todos', true, 0, '']);
  }

  const rows = shUsers.getDataRange().getValues();
  if (rows.length < 2) {
    throw appError_('AUTH', 'No hay registros en la tabla de usuarios (_USERS).');
  }

  // Detección dinámica y robusta de encabezados
  const headers = rows[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
  const colUser = headers.indexOf('username') !== -1 ? headers.indexOf('username') : 0;
  const colNombre = headers.indexOf('nombre') !== -1 ? headers.indexOf('nombre') : 1;
  const colRol = headers.indexOf('rol') !== -1 ? headers.indexOf('rol') : 2;
  const colSalt = headers.indexOf('salt');
  const colPin = headers.indexOf('pin_sha256') !== -1 ? headers.indexOf('pin_sha256') : (colSalt !== -1 ? 4 : 3);
  const colTaller = headers.indexOf('taller') !== -1 ? headers.indexOf('taller') : (colSalt !== -1 ? 5 : 4);
  const colActivo = headers.indexOf('activo') !== -1 ? headers.indexOf('activo') : (colSalt !== -1 ? 6 : 5);
  const colIntentos = headers.indexOf('intentos_fallidos');
  const colBloqueado = headers.indexOf('bloqueado_hasta');

  const now = Date.now();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const uName = String(r[colUser] || '').trim().toLowerCase();
    if (uName === username.toLowerCase()) {
      // 1. Verificación de usuario activo
      const isActivo = colActivo !== -1
        ? (r[colActivo] === true || String(r[colActivo]).toUpperCase() === 'TRUE' || r[colActivo] === 1)
        : true;
      if (!isActivo) {
        throw appError_('AUTH', 'Usuario inactivo. Contacte al administrador Cristian Cajul.');
      }

      // 2. Verificación de bloqueo temporal (R-47: 5 intentos fallidos -> bloqueo 15 min)
      if (colBloqueado !== -1 && r[colBloqueado]) {
        const blkDate = new Date(r[colBloqueado]).getTime();
        if (!isNaN(blkDate) && blkDate > now) {
          const mins = Math.ceil((blkDate - now) / 60000);
          throw appError_('AUTH', 'Cuenta bloqueada temporalmente por intentos fallidos. Intente de nuevo en ' + mins + ' min.');
        }
      }

      // 3. Verificación de PIN / Contraseña (Soporta sha256 Base64, sha256 Hex, salt+pin, pin+salt o texto plano)
      const storedHash = String(r[colPin] || '').trim();
      const userSalt = colSalt !== -1 ? String(r[colSalt] || '').trim() : '';

      const hashPlainB64 = sha256_(pin);
      const hashSaltPrefB64 = userSalt ? sha256_(userSalt + pin) : '';
      const hashSaltSuffB64 = userSalt ? sha256_(pin + userSalt) : '';

      // Cálculo de Hex SHA-256 para máxima compatibilidad
      const digestBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pin, Utilities.Charset.UTF_8);
      let hashPlainHex = '';
      for (let b = 0; b < digestBytes.length; b++) {
        const byteVal = (digestBytes[b] < 0) ? digestBytes[b] + 256 : digestBytes[b];
        const hexByte = byteVal.toString(16);
        hashPlainHex += (hexByte.length === 1 ? '0' : '') + hexByte;
      }

      const match = (storedHash === hashPlainB64) ||
        (storedHash.toLowerCase() === hashPlainHex.toLowerCase()) ||
        (userSalt && storedHash === hashSaltPrefB64) ||
        (userSalt && storedHash === hashSaltSuffB64) ||
        (storedHash === pin);

      if (match) {
        // Reset de intentos fallidos
        if (colIntentos !== -1 && (Number(r[colIntentos]) > 0 || r[colBloqueado])) {
          try {
            shUsers.getRange(i + 1, colIntentos + 1).setValue(0);
            if (colBloqueado !== -1) shUsers.getRange(i + 1, colBloqueado + 1).setValue('');
          } catch (e) { }
        }

        const userPayload = {
          username: r[colUser],
          nombre: r[colNombre] || r[colUser],
          role: r[colRol] || 'lectura',
          taller: (colTaller !== -1 ? r[colTaller] : 'Todos') || 'Todos',
          exp: now + SCRIPT_CONFIG.TOKEN_TTL_MS,
        };

        logAudit_(userPayload, 'LOGIN_SUCCESS', '_USERS', r[colUser], null, { at: new Date() });

        return {
          token: signToken_(userPayload),
          user: userPayload,
        };
      } else {
        // Incremento de intentos fallidos
        if (colIntentos !== -1) {
          const fallidos = (Number(r[colIntentos]) || 0) + 1;
          try {
            shUsers.getRange(i + 1, colIntentos + 1).setValue(fallidos);
            if (fallidos >= 5 && colBloqueado !== -1) {
              const lockUntil = new Date(now + 15 * 60 * 1000);
              shUsers.getRange(i + 1, colBloqueado + 1).setValue(lockUntil);
              throw appError_('AUTH', 'Ha superado el límite de 5 intentos. Su cuenta ha sido bloqueada por 15 minutos.');
            }
          } catch (e) {
            if (e.message && e.message.indexOf('Ha superado') !== -1) throw e;
          }
        }
        throw appError_('AUTH', 'PIN de acceso incorrecto para ' + username + '.');
      }
    }
  }
  throw appError_('AUTH', 'Usuario "' + username + '" no existe en el sistema.');
}

/**
 * R-47: Actualización de Contraseñas / PINs
 * RESTRICCIÓN DE SEGURIDAD ESTRICTA:
 * ÚNICAMENTE Cristian Cajul tiene autorización para actualizar o restablecer contraseñas en el sistema.
 */
function handleAuthUpdatePassword_(params, user) {
  const reqUser = String((user && user.username) || '').toLowerCase();
  const reqRole = String((user && user.role) || '').toLowerCase();
  const esCristian = reqUser === 'cristian' || reqUser === 'cristian cajul' || (reqRole === 'admin' && reqUser.indexOf('cris') !== -1);

  if (!esCristian) {
    throw appError_('FORBIDDEN', 'Operación denegada: ÚNICAMENTE Cristian Cajul tiene permisos para modificar o resetear contraseñas en DICORMS.');
  }

  const targetUser = String((params && params.target_username) || (params && params.username) || '').trim();
  const newPin = String((params && params.new_pin) || (params && params.pin) || '').trim();

  if (!targetUser) throw appError_('VALIDATION', 'Debe especificar el usuario a actualizar.');
  if (!newPin || newPin.length < 4) throw appError_('VALIDATION', 'El nuevo PIN debe contener al menos 4 caracteres.');

  const ss = getSpreadsheet_();
  const shUsers = ss.getSheetByName('Usuarios') || ss.getSheetByName('_USERS') || ss.getSheetByName('USUARIOS');
  if (!shUsers) throw appError_('NOT_FOUND', 'No se encontró la hoja Usuarios o _USERS.');

  const rows = shUsers.getDataRange().getValues();
  const headers = rows[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
  const colUser = headers.indexOf('username') !== -1 ? headers.indexOf('username') : 0;
  const colSalt = headers.indexOf('salt');
  const colPin = headers.indexOf('pin_sha256') !== -1 ? headers.indexOf('pin_sha256') : (colSalt !== -1 ? 4 : 3);
  const colIntentos = headers.indexOf('intentos_fallidos');
  const colBloqueado = headers.indexOf('bloqueado_hasta');

  let foundRow = -1;
  let userSalt = '';
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][colUser] || '').trim().toLowerCase() === targetUser.toLowerCase()) {
      foundRow = i + 1;
      if (colSalt !== -1) userSalt = String(rows[i][colSalt] || '').trim();
      break;
    }
  }

  if (foundRow === -1) {
    throw appError_('NOT_FOUND', 'El usuario "' + targetUser + '" no existe en _USERS.');
  }

  // Generamos el nuevo hash SHA-256 Base64
  const newHash = sha256_(newPin);
  shUsers.getRange(foundRow, colPin + 1).setValue(newHash);

  // Reiniciar intentos fallidos y desbloquear
  if (colIntentos !== -1) shUsers.getRange(foundRow, colIntentos + 1).setValue(0);
  if (colBloqueado !== -1) shUsers.getRange(foundRow, colBloqueado + 1).setValue('');

  logAudit_(user, 'UPDATE_PASSWORD', '_USERS', targetUser, null, {
    modificado_por: user.username,
    nuevo_hash_sha256: newHash,
    fecha: new Date(),
  });

  return {
    ok: true,
    message: 'Contraseña/PIN de ' + targetUser + ' actualizado exitosamente.',
    target_username: targetUser,
    nuevo_pin_sha256: newHash
  };
}

/**
 * Función utilitaria para ejecutar desde el Editor de Apps Script directamente:
 * Cristian puede abrir Apps Script, seleccionar esta función y cambiar cualquier PIN.
 */
function cambiarPinUsuario(targetUsername, nuevoPin) {
  return handleAuthUpdatePassword_(
    { target_username: targetUsername || 'cristian', new_pin: nuevoPin || '123456' },
    { username: 'cristian', role: 'admin' }
  );
}

function verifyTokenAndAuthorize_(token, action) {
  // Rutas públicas de infraestructura y login inicial
  const publicActions = ['health', 'config.get', 'auth.login'];
  if (publicActions.indexOf(action) !== -1) {
    return { username: 'anonimo', role: 'lectura', taller: 'Todos' };
  }

  if (!token) {
    // SEGURIDAD CRÍTICA (R-47): NUNCA otorgar rol admin automáticamente sin token de sesión.
    // Solo permitir lectura básica a usuarios no autenticados; toda mutación o reporte requiere PIN.
    const enforceAuth = PropertiesService.getScriptProperties().getProperty('ENFORCE_AUTH') === 'true';
    if (!enforceAuth) {
      const isReadOnly = action.indexOf('.list') !== -1 || action.indexOf('.get') !== -1 || action === 'catalogo.kardex';
      if (isReadOnly) {
        return { username: 'invitado', role: 'lectura', taller: 'Todos' };
      }
    }
    throw appError_('AUTH', 'Acceso denegado: Se requiere autenticación con usuario y PIN válidos (auto-admin deshabilitado por seguridad).');
  }

  const parts = String(token).split('.');
  if (parts.length !== 2) throw appError_('AUTH', 'Formato de token inválido.');
  const payloadB64 = parts[0];
  const sigB64 = parts[1];
  const expectedSig = hmacSha256_(payloadB64, getSecretKey_());
  if (sigB64 !== expectedSig) throw appError_('AUTH', 'Firma de token inválida.');

  const user = JSON.parse(Utilities.newBlob(Utilities.base64Decode(payloadB64)).getDataAsString());
  if (Date.now() > Number(user.exp || 0)) {
    throw appError_('AUTH', 'La sesión ha expirado.');
  }

  const allowed = (ROLE_PERMISSIONS[user.role] || []).concat(FORECAST_ROLE_PERMISSIONS[user.role] || []);
  if (allowed.indexOf('*') === -1 && allowed.indexOf(action) === -1) {
    throw appError_('FORBIDDEN', 'El rol ' + user.role + ' no tiene permiso para ejecutar ' + action);
  }
  return user;
}

function logAudit_(user, operation, entity, recordId, beforeObj, afterObj) {
  try {
    const ss = getSpreadsheet_();
    let shLog = ss.getSheetByName('_LOG');
    if (!shLog) {
      shLog = ss.insertSheet('_LOG');
      shLog.appendRow(['Timestamp', 'Usuario', 'Rol', 'Operación', 'Entidad', 'ID Registro', 'Antes (JSON)', 'Después (JSON)']);
    }
    shLog.appendRow([
      Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss'),
      (user && user.username) || 'system',
      (user && user.role) || 'admin',
      operation,
      entity,
      recordId,
      beforeObj ? JSON.stringify(beforeObj) : '',
      afterObj ? JSON.stringify(afterObj) : '',
    ]);
  } catch (e) { }
}

function nextCorrelative_(seqKey, prefix, padLen) {
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const ss = getSpreadsheet_();
    let shSeq = ss.getSheetByName('_SEQ');
    if (!shSeq) {
      shSeq = ss.insertSheet('_SEQ');
      shSeq.appendRow(['Clave', 'UltimoValor', 'Actualizado']);
    }
    const data = shSeq.getDataRange().getValues();
    let foundRow = -1;
    let nextVal = 1;
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === seqKey) {
        foundRow = i + 1;
        nextVal = Number(data[i][1] || 0) + 1;
        break;
      }
    }
    const nowStr = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    if (foundRow === -1) {
      shSeq.appendRow([seqKey, nextVal, nowStr]);
    } else {
      shSeq.getRange(foundRow, 2, 1, 2).setValues([[nextVal, nowStr]]);
    }
    const numStr = ('000000' + nextVal).slice(-(padLen || 3));
    return { key: seqKey, number: nextVal, formatted: prefix + '-' + numStr };
  } finally {
    lock.releaseLock();
  }
}

function validateSkuExists_(sku) {
  if (!sku) throw appError_('VALIDATION', 'El campo SKU es obligatorio.');
  return getByPk_('catalogo', sku);
}

function getAffectedCatalogo_(sku) {
  if (!sku) return null;
  try {
    const item = getByPk_('catalogo', sku);
    return {
      sku: item.sku,
      descripcion: item.descripcion,
      stock_teorico: item.stock_teorico,
      stock_actual: item.stock_actual,
      ultimo_conteo: item.ultimo_conteo,
      dif_conteo_vs_teorico: item.dif_conteo_vs_teorico,
      estado: item.estado,
      compra_sugerida: item.compra_sugerida,
      pmp: item.pmp,
    };
  } catch (e) {
    return null;
  }
}

function coerceValue_(val, type) {
  if (val === null || val === undefined || val === '') {
    return type === 'boolean' ? false : '';
  }
  if (type === 'boolean') {
    return Boolean(val === true || String(val).toLowerCase() === 'true' || val === 1 || val === '1');
  }
  if (type === 'number') {
    const n = Number(val);
    if (isNaN(n)) throw appError_('VALIDATION', 'Valor numérico inválido: ' + val);
    return n;
  }
  if (type === 'date') {
    if (val instanceof Date) return val;
    const parts = String(val).split('-');
    if (parts.length === 3) {
      return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    }
    return new Date(val);
  }
  const s = String(val).trim();
  if (/^[=+\-@]/.test(s)) {
    return "'" + s;
  }
  return s;
}

function applyQueryAndFilters_(rows, params) {
  let out = rows.slice();
  if (params.q) {
    const q = String(params.q).toLowerCase().trim();
    out = out.filter(function (r) {
      return Object.keys(r).some(function (k) {
        return String(r[k] || '').toLowerCase().indexOf(q) !== -1;
      });
    });
  }
  if (params.filters && typeof params.filters === 'object') {
    Object.keys(params.filters).forEach(function (field) {
      const cond = params.filters[field];
      if (!cond) return;
      out = out.filter(function (r) {
        const v = r[field];
        if (cond.eq !== undefined && String(v) !== String(cond.eq)) return false;
        if (cond.ne !== undefined && String(v) === String(cond.ne)) return false;
        if (cond.in && Array.isArray(cond.in) && cond.in.indexOf(v) === -1) return false;
        if (cond.gte !== undefined && v < cond.gte) return false;
        if (cond.lte !== undefined && v > cond.lte) return false;
        if (cond.like !== undefined && String(v || '').toLowerCase().indexOf(String(cond.like).toLowerCase()) === -1) return false;
        return true;
      });
    });
  }
  if (params.sort && Array.isArray(params.sort) && params.sort.length > 0) {
    const s = params.sort[0];
    const dir = String(s.dir || 'asc').toLowerCase() === 'desc' ? -1 : 1;
    out.sort(function (a, b) {
      const va = a[s.field];
      const vb = b[s.field];
      if (va === vb) return 0;
      return (va > vb ? 1 : -1) * dir;
    });
  }
  return out;
}

function formatCellDate_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  }
  return String(val || '');
}

function getCachedRequest_(requestId) {
  const raw = CacheService.getScriptCache().get('REQ_' + requestId);
  return raw ? JSON.parse(raw) : null;
}

function rememberRequest_(requestId, data) {
  CacheService.getScriptCache().put('REQ_' + requestId, JSON.stringify(data), SCRIPT_CONFIG.IDEMPOTENCY_TTL_SEC);
}

function getSecretKey_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('HMAC_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty('HMAC_SECRET', secret);
  }
  return secret;
}

function sha256_(text) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(digest);
}

function hmacSha256_(text, key) {
  const sig = Utilities.computeHmacSha256Signature(text, key, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(sig);
}

function signToken_(payloadObj) {
  const payloadB64 = Utilities.base64Encode(Utilities.newBlob(JSON.stringify(payloadObj)).getBytes());
  const sigB64 = hmacSha256_(payloadB64, getSecretKey_());
  return payloadB64 + '.' + sigB64;
}

function appError_(code, message, details) {
  const err = new Error(message);
  err.code = code;
  err.details = details || null;
  return err;
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function errorResponse_(err) {
  return jsonResponse_({
    ok: false,
    error: {
      code: err.code || 'INTERNAL',
      message: err.message || String(err),
      details: err.details || null,
    },
  });
}

/* ========================================================================== *
 * SECCIÓN 7: FORECAST SERVICE v3.0 (ABASTECIMIENTO INTELIGENTE Y APRENDIZAJE)
 * ========================================================================== */

const FC = { VERSION: 'EMA-1.1', MAX_WINDOWS_PER_SKU: 60 };
let FC_SEQ_COUNTER_ = 0; // Evita colisiones de IDs en ejecuciones rápidas

// Parámetros globales (editables en la hoja Forecast_Params o desde React)
const FC_DEFAULT_PARAMS = [
  ['DIAS_MODO', 'OPERATIVO', 'OPERATIVO = lunes a sábado (sin domingos) | CALENDARIO = 7 días'],
  ['REVISION_DIAS', 6, 'Cobertura operativa semanal (6 días lun-sáb según SDD-009 R-40)'],
  ['SEGURIDAD_DIAS', 2, 'Protección adicional en días (SDD-001)'],
  ['LEAD_TIME_DEFAULT', 2, 'Días de entrega del proveedor si el SKU no tiene lead_time propio'],
  ['FACTOR_APRENDIZAJE', 0.2, 'Peso de la tasa observada en el EMA (SDD-004). Tasa nueva = ant×(1-f) + obs×f'],
  ['VENTANA_APRENDIZAJE_DIAS', 3, 'Días operativos por ventana de observación automática desde el Kardex'],
  ['VENTANA_RECIENTE_DIAS', 14, 'Ventana para la tasa reciente (defensa mientras la confianza sea BAJA)'],
  ['ANOMALIA_FACTOR', 2.5, 'Observación > factor × tasa anterior => ANOMALÍA (SDD-006)'],
  ['CONF_MEDIA_OBS', 5, 'Observaciones verificadas para confianza MEDIA'],
  ['CONF_MEDIA_DIAS', 14, 'Días de historial para confianza MEDIA'],
  ['CONF_ALTA_OBS', 10, 'Observaciones verificadas para confianza ALTA'],
  ['CONF_ALTA_DIAS', 28, 'Días de historial para confianza ALTA'],
  ['ATRIBUCION_MIN', 0.8, 'Proporción mínima de consumo atribuido a puertas para sumar proyecto + general (SDD-008)'],
  ['USAR_MINIMO_CATALOGO', 'SI', 'SI = el Stock mínimo del Catálogo actúa como piso del stock de seguridad'],
  ['Z_SERVICIO', 1.65, 'Factor de servicio (≈95%) para el stock de seguridad por variabilidad'],
  ['TOLERANCIA_CONCILIACION', 0, 'Diferencia máxima conteo vs sistema para considerar conciliado'],
  ['HORIZONTE_SIM_MIN', 30, 'Días mínimos de simulación de inventario'],
  ['DIA_FEEDBACK', 1, 'Día de semana del cierre semanal de precisión (0=dom, 1=lun)'],
  ['ALERTAS_EMAIL', '', 'Correo(s) separados por coma para el resumen diario de riesgos (vacío = no envía)'],
  ['ESCALAR_POR_PERSONAL', 'NO', 'SI = escala la tasa según variación de PERSONAL_<GRUPO> respecto a PERSONAL_BASE_<GRUPO>'],
  ['PERSONAL_ENMASILLADO', 10, 'Plantilla actual: enmasilladores'],
  ['PERSONAL_BASE_ENMASILLADO', 10, 'Plantilla base histórica: enmasilladores'],
  ['PERSONAL_SOLDADURA', 2, 'Plantilla actual: soldadores'],
  ['PERSONAL_BASE_SOLDADURA', 2, 'Plantilla base histórica: soldadores'],
  ['PERSONAL_INSTALACION', 2, 'Plantilla actual: instaladores'],
  ['PERSONAL_BASE_INSTALACION', 2, 'Plantilla base histórica: instaladores'],
  ['PERSONAL_AYUDANTE', 2, 'Plantilla actual: ayudantes'],
  ['PERSONAL_BASE_AYUDANTE', 2, 'Plantilla base histórica: ayudantes'],
];

const FC_TABLES = {
  params: { name: 'Forecast_Params', headers: ['clave', 'valor', 'nota'] },
  config: {
    name: 'Forecast_Config',
    headers: [
      'sku', 'unidad', 'modo_prediccion', 'dias_seguridad', 'dias_revision', 'factor_aprendizaje',
      'lead_time', 'empaque', 'minimo_compra', 'maximo_entrega', 'grupo_usuario', 'modo_consumo', 'notas',
    ],
  },
  obs: {
    name: 'Consumption_Observations',
    headers: [
      'id', 'sku', 'fecha_inicial', 'fecha_final', 'cantidad', 'dias_observados', 'ubicacion', 'proyecto',
      'fuente', 'tipo', 'validacion', 'observaciones', 'tasa_observada', 'incorporada',
    ],
  },
  learning: {
    name: 'Consumption_Learning',
    headers: [
      'sku', 'tasa_inicial', 'tasa_aprendida', 'factor_aprendizaje', 'observaciones_validas', 'confianza',
      'fecha_actualizacion', 'version', 'desviacion_abs', 'ultima_fecha_procesada', 'origen_tasa',
    ],
  },
  learnHist: {
    name: 'Learning_History',
    headers: ['id', 'sku', 'tasa_anterior', 'tasa_nueva', 'observaciones_incorporadas', 'fecha_actualizacion', 'motivo', 'version'],
  },
  history: {
    name: 'Forecast_History',
    headers: [
      'run_id', 'fecha', 'sku', 'tasa_diaria', 'demanda_7d', 'demanda_estimada', 'stock_proyectado',
      'fecha_agotamiento', 'compra_sugerida', 'confianza', 'alerta', 'version',
    ],
  },
  feedback: {
    name: 'Forecast_Feedback',
    headers: [
      'id_pronostico', 'run_id', 'sku', 'consumo_previsto', 'consumo_real', 'error_abs', 'error_pct',
      'observaciones', 'fecha_conciliacion',
    ],
  },
  bom: { name: 'BOM_Puertas', headers: ['modelo', 'sku', 'cantidad_por_puerta', 'notas'] },
};

// Semillas provisionales de calibración inicial (confirmar equivalencias en producción)
const FC_SEEDS = [
  { sku: 'SEL-002', alias: 'Masilla', tipo: 'CONSUMO', cantidad: 5, dias: 5 },
  { sku: 'ABR-001', alias: 'Disco Velcro 80', tipo: 'CONSUMO', cantidad: 300, dias: 6 },
  { sku: 'ABR-005', alias: 'Lija 320 (disco grano 320)', tipo: 'FALTANTE', cantidad: 10 },
  { sku: 'ABR-004', alias: 'Lija 1000', tipo: 'VIGILANCIA', nota: 'Agotamiento frecuente, sin cantidades' },
];

function getForecastRoutes_() {
  return {
    'forecast.setup': function (p, u) { return fcSetup_(u); },
    'forecast.get': function (p) { return getMaterialForecast_(p); },
    'forecast.projection': function (p) { return calculateProjectedStock_(p); },
    'forecast.alerts': function (p) { return getStockoutAlerts_(p); },
    'forecast.plan': function (p) { return getWeeklyPurchasePlan_(p); },
    'forecast.observation.create': function (p, u) { return registerConsumptionObservation_(p, u); },
    'forecast.observation.approve': function (p, u) { return resolveObservation_(p, u); },
    'forecast.learning.run': function (p, u) { return updateConsumptionLearning_(u); },
    'forecast.learning.history': function (p) { return getLearningHistory_(p); },
    'forecast.feedback.create': function (p, u) { return registerForecastFeedback_(p, u); },
    'forecast.feedback.list': function (p) { return getForecastFeedback_(p); },
    'forecast.run': function (p, u) { return runDailyForecast(); },
    // Nuevas rutas v3.0 para administración completa desde React
    'forecast.history.list': function (p) { return getForecastHistory_(p); },
    'forecast.params.get': function () { return getForecastParamsApi_(); },
    'forecast.params.update': function (p, u) { return updateForecastParamsApi_(p, u); },
    'forecast.config.list': function (p) { return getForecastConfigApi_(p); },
    'forecast.config.update': function (p, u) { return updateForecastConfigApi_(p, u); },
    'forecast.bom.list': function (p) { return getForecastBomApi_(p); },
    'forecast.bom.upsert': function (p, u) { return upsertForecastBomApi_(p, u); },
    'forecast.bom.delete': function (p, u) { return deleteForecastBomApi_(p, u); },
  };
}

// ---- Utilitarios de fechas UTC y lectura de tablas Forecast_* ----------------

function fcParseDay_(s) {
  const p = String(s).slice(0, 10).split('-');
  return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
}
function fcDayStr_(d) { return d.toISOString().slice(0, 10); }
function fcAddDays_(s, n) { const d = fcParseDay_(s); d.setUTCDate(d.getUTCDate() + n); return fcDayStr_(d); }
function fcIsOp_(s, mode) { return mode === 'CALENDARIO' ? true : fcParseDay_(s).getUTCDay() !== 0; }
function fcNextOp_(s, mode) { let d = fcAddDays_(s, 1); while (!fcIsOp_(d, mode)) d = fcAddDays_(d, 1); return d; }
function fcAddOpDays_(s, n, mode) { let d = s; for (let i = 0; i < n; i++) d = fcNextOp_(d, mode); return d; }
function fcOpDays_(a, b, mode) {
  let n = 0; let d = a; let guard = 0;
  while (d <= b && guard++ < 4000) { if (fcIsOp_(d, mode)) n++; d = fcAddDays_(d, 1); }
  return n;
}
function fcToday_() { return Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd'); }
function fcRound_(x, d) { const m = Math.pow(10, d === undefined ? 2 : d); return Math.round((Number(x) + 1e-12) * m) / m; }
function fcDayOfWeek_(s) { return fcParseDay_(s).getUTCDay(); }

function fcTable_(key, create) {
  const def = FC_TABLES[key];
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(def.name);
  if (!sh) {
    if (!create) return null;
    sh = ss.insertSheet(def.name);
    sh.getRange(1, 1, 1, def.headers.length).setValues([def.headers]);
    try {
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, def.headers.length).setFontWeight('bold');
      def.headers.forEach(function (h, i) {
        if (/^fecha|^ultima_fecha/.test(h)) {
          sh.getRange(2, i + 1, Math.max(sh.getMaxRows() - 1, 1000), 1).setNumberFormat('@');
        }
      });
    } catch (e) { }
  }
  return { sh: sh, headers: def.headers, def: def };
}

function fcCell_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  return v === null || v === undefined ? '' : v;
}

function fcRead_(key) {
  const t = fcTable_(key, false);
  if (!t) return { sh: null, headers: FC_TABLES[key].headers, rows: [] };
  const last = t.sh.getLastRow();
  const rows = [];
  if (last >= 2) {
    const vals = t.sh.getRange(2, 1, last - 1, t.headers.length).getValues();
    vals.forEach(function (r, i) {
      if (r.every(function (c) { return c === '' || c === null; })) return;
      const o = { _row: i + 2 };
      t.headers.forEach(function (h, j) { o[h] = fcCell_(r[j]); });
      rows.push(o);
    });
  }
  return { sh: t.sh, headers: t.headers, rows: rows };
}

function fcSafe_(v) {
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  return v === undefined || v === null ? '' : v;
}

function fcWriteTable_(key, rows) {
  const t = fcTable_(key, true);
  const prev = t.sh.getLastRow();
  if (prev >= 2) t.sh.getRange(2, 1, prev - 1, t.headers.length).clearContent();
  if (!rows.length) return;
  const vals = rows.map(function (o) { return t.headers.map(function (h) { return fcSafe_(o[h]); }); });
  t.sh.getRange(2, 1, vals.length, t.headers.length).setValues(vals);
}

function fcAppend_(key, objs) {
  if (!objs.length) return;
  const t = fcTable_(key, true);
  const vals = objs.map(function (o) { return t.headers.map(function (h) { return fcSafe_(o[h]); }); });
  t.sh.getRange(t.sh.getLastRow() + 1, 1, vals.length, t.headers.length).setValues(vals);
}

function fcParams_() {
  const P = {};
  FC_DEFAULT_PARAMS.forEach(function (d) { P[d[0]] = d[1]; });
  fcRead_('params').rows.forEach(function (r) {
    if (!r.clave || r.valor === '') return;
    const n = Number(r.valor);
    P[r.clave] = (r.valor !== '' && !isNaN(n) && r.clave !== 'ALERTAS_EMAIL' && r.clave !== 'DIAS_MODO' && r.clave !== 'ESCALAR_POR_PERSONAL' && r.clave !== 'USAR_MINIMO_CATALOGO')
      ? n
      : String(r.valor);
  });
  return P;
}

// ---- Núcleo Matemático Puro (Stock Verificado, EMA, Anomalías, Simulación) ---

function fcValidMovs_(rows) {
  const seen = {}; const out = [];
  rows.forEach(function (r) {
    const sku = String(r.sku || '').trim();
    const q = Number(r.cantidad);
    const f = String(r.fecha || '').slice(0, 10);
    if (!sku || !(q > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(f)) return;
    const v = String(r.validacion || 'OK').toUpperCase();
    if (v.indexOf('OK') !== 0) return;
    const id = r.id ? String(r.id) : '';
    if (id) { if (seen[id]) return; seen[id] = 1; }
    out.push({ id: id, fecha: f, tipo: String(r.tipo || ''), sku: sku, cantidad: q, obs: String(r.observaciones || '') });
  });
  return out;
}

function fcNet_(movs, ini, fin) {
  let net = 0;
  (movs || []).forEach(function (m) {
    if (m.fecha < ini || m.fecha > fin) return;
    const low = String(m.tipo || '').trim().toLowerCase();
    if (low.indexOf('salida') === 0) net += m.cantidad;
    else if (low === 'devolución' || low === 'devolucion') net -= m.cantidad;
  });
  return net;
}

function fcRecentRate_(movs, hoy, dataStart, P) {
  if (!dataStart) return null;
  const mode = P.DIAS_MODO;
  const ayer = fcAddDays_(hoy, -1);
  const end = ayer >= dataStart ? ayer : hoy;
  let ini = fcAddDays_(end, -(Number(P.VENTANA_RECIENTE_DIAS) * 2));
  if (ini < dataStart) ini = dataStart;
  let cnt = 0; let d = end; let start = end;
  while (d >= ini) { if (fcIsOp_(d, mode)) { cnt++; start = d; if (cnt >= Number(P.VENTANA_RECIENTE_DIAS)) break; } d = fcAddDays_(d, -1); }
  if (cnt <= 0) return null;
  const net = fcNet_(movs, start, end);
  return { rate: Math.max(0, net) / cnt, days: cnt, net: net, desde: start, hasta: end };
}

/**
 * Calcula stock físico real: último conteo físico + movimientos posteriores + compras posteriores.
 * Mitiga fórmulas congeladas o rangos truncados en la hoja Catalogo.
 */
function fcVerifiedStock_(cat, movs, compras) {
  const sys = Number(cat.stock_actual || 0);
  const conteo = cat.ultimo_conteo;
  const fc = String(cat.fecha_conteo || '').slice(0, 10);
  if (conteo === '' || conteo === null || conteo === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(fc)) {
    return { stock: sys, base: 'SISTEMA', sistema: sys, conteo: null, fecha_conteo: null };
  }
  let s = Number(conteo) || 0;
  (movs || []).forEach(function (m) {
    if (m.fecha <= fc) return;
    if (isTipoEntradaCompra_(m.tipo)) return;
    if (isTipoSalida_(m.tipo)) s -= m.cantidad;
    else if (isTipoDevolucionOAjustePos_(m.tipo)) s += m.cantidad;
  });
  (compras || []).forEach(function (c) {
    const f = String(c.fecha || '').slice(0, 10);
    if (f && f > fc) s += Number(c.cant_recibida || 0);
  });
  return { stock: s, base: 'CONTEO+MOVIMIENTOS', sistema: sys, conteo: Number(conteo), fecha_conteo: fc };
}

function fcPendingReceipts_(compras, lead, mode) {
  const out = [];
  (compras || []).forEach(function (c) {
    const ped = Number(c.cant_pedida || 0); const rec = Number(c.cant_recibida || 0);
    const est = String(c.estado_recepcion || '').toUpperCase();
    if (!(ped > rec) || est === 'COMPLETO' || est === 'ANULADO' || est === 'CANCELADO' || est === 'BORRADOR') return;
    const f = String(c.fecha || '').slice(0, 10);
    if (!f) return;
    out.push({ fecha: fcAddOpDays_(f, lead, mode), cantidad: ped - rec });
  });
  return out.sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
}

function fcConfidence_(n, spanDays, conciliacionOk, P) {
  if (n >= P.CONF_ALTA_OBS && spanDays >= P.CONF_ALTA_DIAS && conciliacionOk) return 'ALTA';
  if (n >= P.CONF_MEDIA_OBS && spanDays >= P.CONF_MEDIA_DIAS) return 'MEDIA';
  return 'BAJA';
}

function fcLearnWindow_(prev, obsRate, alpha, P, forzar) {
  if (!prev || prev.tasa === null || prev.tasa === undefined || prev.tasa === '') {
    return { anomalia: false, tasa: obsRate, desv: 0, alpha: 1 };
  }
  const t = Number(prev.tasa);
  if (!forzar && t > 0 && obsRate > Number(P.ANOMALIA_FACTOR) * t) {
    return { anomalia: true, tasa: t, desv: Number(prev.desv || 0), alpha: 0 };
  }
  const a = Math.max(Number(alpha), 1 / (Number(prev.nEfectivo || 0) + 1));
  return {
    anomalia: false,
    tasa: t * (1 - a) + obsRate * a,
    desv: Number(prev.desv || 0) * (1 - a) + Math.abs(obsRate - t) * a,
    alpha: a,
  };
}

function fcBuildWindows_(desde, hoy, W, mode) {
  const out = [];
  let d = desde;
  while (!fcIsOp_(d, mode)) d = fcAddDays_(d, 1);
  let guard = 0;
  while (guard++ < FC.MAX_WINDOWS_PER_SKU) {
    const ini = d;
    const fin = fcAddOpDays_(ini, W - 1, mode);
    if (fin >= hoy) break;
    out.push({ ini: ini, fin: fin });
    d = fcNextOp_(fin, mode);
  }
  return out;
}

function fcGroupFor_(desc, cat, cfgGroup) {
  if (cfgGroup) return cfgGroup;
  const t = (String(desc || '') + ' ' + String(cat || '')).toLowerCase();
  if (/masilla|lija|disco|velcro|polifan|pliego|aplicador|pintur|sellador|thinner|laca|abrasiv/.test(t)) return 'ENMASILLADO';
  if (/electrodo|soldad|alambre|careta|corte metal/.test(t)) return 'SOLDADURA';
  if (/silicon|anclaje|instal|taco|espuma/.test(t)) return 'INSTALACION';
  return 'GENERAL';
}

function fcRoundQty_(qty, cfg) {
  if (!(qty > 0)) return 0;
  let q = Math.max(qty, Number(cfg.minimo_compra || 0));
  const e = Number(cfg.empaque) > 0 ? Number(cfg.empaque) : 1;
  q = Math.ceil(q / e - 1e-9) * e;
  return fcRound_(q, 2);
}

function fcSplitDeliveries_(qty, cfg, hoy, lead, revision, mode) {
  if (!(qty > 0)) return [];
  const e = Number(cfg.empaque) > 0 ? Number(cfg.empaque) : 1;
  let max = Number(cfg.maximo_entrega || 0);
  const out = [];
  if (!(max > 0) || qty <= max) {
    out.push({ n: 1, cantidad: qty, fecha_pedido: hoy, fecha_entrega: fcAddOpDays_(hoy, lead, mode) });
    return out;
  }
  max = Math.max(e, Math.floor(max / e) * e);
  let rest = qty; let n = 0; let pedido = hoy;
  while (rest > 0 && n < 20) {
    const q = Math.min(rest, max);
    out.push({ n: ++n, cantidad: fcRound_(q, 2), fecha_pedido: pedido, fecha_entrega: fcAddOpDays_(pedido, lead, mode) });
    rest -= q;
    pedido = fcAddOpDays_(pedido, Number(revision), mode);
  }
  return out;
}

function fcComputeSku_(x) {
  const P = x.P; const mode = P.DIAS_MODO; const hoy = x.hoy; const cfg = x.cfg || {};
  const lead = Number(cfg.lead_time) > 0 ? Number(cfg.lead_time) : Number(P.LEAD_TIME_DEFAULT);
  const seg = cfg.dias_seguridad !== '' && cfg.dias_seguridad !== undefined && cfg.dias_seguridad !== null ? Number(cfg.dias_seguridad) : Number(P.SEGURIDAD_DIAS);
  const rev = Number(cfg.dias_revision) > 0 ? Number(cfg.dias_revision) : Number(P.REVISION_DIAS);
  const stock = Number(x.stock || 0);
  const L = x.learning || null;
  const conf = L && L.confianza ? L.confianza : 'BAJA';
  const vigilancia = String(cfg.modo_prediccion || '').toUpperCase() === 'VIGILANCIA';

  let tasa = null; let fuente = 'SIN_DATOS';
  if (L && L.tasa_aprendida !== '' && L.tasa_aprendida !== null && L.tasa_aprendida !== undefined) {
    tasa = Number(L.tasa_aprendida);
    fuente = (L.origen_tasa === 'SEED' && Number(L.observaciones_validas || 0) === 0) ? 'PROVISIONAL' : 'APRENDIDA';
  }
  if (x.recent && x.recent.rate > 0 && (tasa === null || (conf === 'BAJA' && x.recent.rate > tasa))) {
    tasa = x.recent.rate;
    fuente = fuente === 'SIN_DATOS' ? 'KARDEX_RECIENTE' : fuente + '+RECIENTE';
  }

  // Escalado opcional por plantilla operativa (si ESCALAR_POR_PERSONAL === 'SI')
  if (tasa > 0 && String(P.ESCALAR_POR_PERSONAL).toUpperCase() === 'SI' && x.personal > 0 && x.personalBase > 0 && x.personal !== x.personalBase) {
    tasa = tasa * (x.personal / x.personalBase);
    fuente += '+PLANTILLA';
  }

  let modelo = 'HISTORICO';
  if (x.proyecto && x.proyecto.perDay > 0) {
    const hist = tasa || 0;
    if (Number(x.proyecto.atribucion || 0) >= Number(P.ATRIBUCION_MIN)) {
      tasa = x.proyecto.perDay + hist * (1 - Number(x.proyecto.atribucion));
      modelo = 'PROYECTO+GENERAL';
    } else {
      tasa = Math.max(hist, x.proyecto.perDay);
      modelo = 'CONSERVADOR(max historico, proyecto)';
    }
  }

  const protH = rev + lead + seg;
  const base = {
    sku: x.sku, descripcion: x.descripcion, unidad: x.unidad, categoria: x.categoria,
    stock_fisico: fcRound_(stock, 2), stock_sistema: fcRound_(Number(x.stockSistema || 0), 2),
    base_stock: x.baseStock || 'SISTEMA', fecha_conteo: x.fechaConteo || null,
    conciliacion: { alerta: false, diferencia: 0 },
    lead_time_dias: lead, dias_revision: rev, dias_seguridad: seg, horizonte_proteccion_dias: protH,
    confianza: conf, vigilancia: vigilancia, modelo: modelo, grupo_usuario: x.grupo || 'GENERAL',
    faltantes_pendientes: x.faltantes || 0,
    stock_minimo_catalogo: Number(x.stockMin || 0),
  };
  const dif = Number(x.stockSistema || 0) - stock;
  if (x.baseStock === 'CONTEO+MOVIMIENTOS' && Math.abs(dif) > Number(P.TOLERANCIA_CONCILIACION)) {
    base.conciliacion = {
      alerta: true,
      diferencia: fcRound_(dif, 2),
      detalle: 'El sistema dice ' + fcRound_(x.stockSistema, 2) + ' pero conteo + movimientos posteriores da ' + fcRound_(stock, 2),
    };
  }

  if (!(tasa > 0)) {
    const piso = String(P.USAR_MINIMO_CATALOGO) === 'SI' ? Number(x.stockMin || 0) : 0;
    let nivel = 'GRIS'; let causa = 'Datos insuficientes: no hay consumo registrado para predecir.';
    let accion = 'Registrar observaciones de consumo (cantidad y días) o esperar movimientos en el Kardex.';
    if (stock <= 0 && piso <= 0 && !vigilancia) {
      causa = 'Sin stock y sin datos de consumo ni stock mínimo definido: no se puede predecir.';
      accion = 'Definir stock mínimo en el Catálogo y registrar consumo; si se usa, comprar.';
    } else if (stock <= 0) {
      nivel = 'ROJO'; causa = 'AGOTADO: stock 0 y sin tasa de consumo confiable.';
      accion = 'Comprar ahora' + (piso > 0 ? ' al menos ' + piso + ' ' + (x.unidad || '') : '') + ' y registrar consumo para activar el pronóstico.';
    } else if (piso > 0 && stock < piso) {
      nivel = 'NARANJA'; causa = 'Stock ' + fcRound_(stock, 2) + ' por debajo del mínimo del Catálogo (' + piso + ') y sin tasa de consumo.';
      accion = 'Reponer hasta el mínimo del Catálogo.';
    }
    const sug = piso > 0 ? fcRoundQty_(piso - stock, cfg) : 0;
    if (base.faltantes_pendientes > 0) causa += ' Faltante reportado de ' + base.faltantes_pendientes + ' ' + (x.unidad || '') + ' pendiente de confirmar con conteo físico (no se interpreta como consumo diario).';
    if (base.conciliacion.alerta) causa += ' ⚠ Conciliar: ' + base.conciliacion.detalle + '.';
    return Object.assign(base, {
      tasa_diaria: null, fuente_tasa: fuente, tasa_por_persona: null,
      demanda_7d: null, proteccion_2d: null, demanda_cobertura_9d: null,
      stock_seguridad: piso, punto_reorden: null, posicion_inventario: fcRound_(stock, 2),
      recepciones_pendientes: 0,
      fecha_agotamiento: stock <= 0 ? hoy : null, dias_cobertura: null,
      recepcion_antes_agotamiento: null, cantidad_sugerida: sug, base_sugerencia: sug > 0 ? 'MINIMO_CATALOGO' : null,
      entregas: fcSplitDeliveries_(sug, cfg, hoy, lead, rev, mode), urgente: stock <= 0, debajo_punto_reorden: false,
      alerta: { nivel: nivel, causa: causa, accion: accion },
      proyeccion: [],
    });
  }

  const desvAbs = L && L.desviacion_abs !== '' ? Number(L.desviacion_abs || 0) : 0;
  let seguridad = tasa * seg;
  seguridad = Math.max(seguridad, Number(P.Z_SERVICIO) * 1.25 * desvAbs * Math.sqrt(Math.max(lead, 1)));
  if (String(P.USAR_MINIMO_CATALOGO) === 'SI') seguridad = Math.max(seguridad, Number(x.stockMin || 0));
  const rop = tasa * lead + seguridad;
  const pend = (x.pend || []).map(function (p) { return { fecha: p.fecha, cantidad: Number(p.cantidad), used: false }; });
  const pendTotal = pend.reduce(function (a, p) { return a + p.cantidad; }, 0);
  const position = stock + pendTotal;

  const N = Math.max(Number(P.HORIZONTE_SIM_MIN), protH + 7);
  let s = stock; let d = hoy; let dep = -1; let below = -1;
  const proj = [];
  for (let i = 1; i <= N; i++) {
    d = fcNextOp_(d, mode);
    let rec = 0;
    pend.forEach(function (p) { if (!p.used && p.fecha <= d) { rec += p.cantidad; p.used = true; } });
    s = s + rec - tasa;
    proj.push({ dia: i, fecha: d, recepcion: fcRound_(rec, 2), demanda: fcRound_(tasa, 2), stock: fcRound_(s, 2) });
    if (dep < 0 && s <= 0) dep = i;
    if (below < 0 && s < seguridad) below = i;
  }
  const fechaAgot = dep > 0 ? proj[dep - 1].fecha : null;
  const llegadaNueva = fcAddOpDays_(hoy, lead, mode);
  const diasCob = fcRound_(stock / tasa, 1);
  const primeraRec = pend.length ? pend[0].fecha : null;
  const recAntes = fechaAgot ? (primeraRec ? primeraRec <= fechaAgot : false) : null;

  const requerido = tasa * protH + Math.max(0, seguridad - tasa * seg);
  const sugBruta = Math.max(0, requerido - position);
  const sug = fcRoundQty_(sugBruta, cfg);
  const entregas = fcSplitDeliveries_(sug, cfg, hoy, lead, rev, mode);
  const urgente = !!(sug > 0 && fechaAgot && entregas.length && entregas[0].fecha_entrega > fechaAgot);

  let nivel = 'VERDE'; let causa = 'Disponibilidad cubre la demanda proyectada y la protección.'; let accion = 'Sin acción. Seguir monitoreando.';
  const u = x.unidad || '';
  if (stock <= 0) {
    nivel = 'ROJO'; causa = 'Sin existencias. Consumo estimado ' + fcRound_(tasa, 2) + ' ' + u + '/día.';
    accion = 'Comprar YA ' + sug + ' ' + u + ' con entrega urgente o reasignar desde otro taller.';
  } else if (dep > 0 && dep <= lead && !(recAntes === true)) {
    nivel = 'ROJO'; causa = 'Se agota el ' + fechaAgot + ' (≈' + diasCob + ' días de stock) y una compra hoy llega el ' + llegadaNueva + ' (lead time ' + lead + ' d).';
    accion = 'Pedir hoy ' + sug + ' ' + u + ' con entrega urgente; mientras tanto racionar/reasignar.';
  } else if (dep > 0 && primeraRec && !recAntes) {
    nivel = 'ROJO'; causa = 'La recepción confirmada del ' + primeraRec + ' llega después del agotamiento proyectado (' + fechaAgot + ').';
    accion = 'Adelantar la entrega o comprar ' + sug + ' ' + u + ' adicionales a otro proveedor.';
  } else if (below > 0 && below <= protH) {
    nivel = 'NARANJA';
    causa = 'El stock proyectado cae por debajo del stock de seguridad (' + fcRound_(seguridad, 1) + ') el ' + proj[below - 1].fecha + '.';
    accion = 'Emitir orden de compra esta semana por ' + sug + ' ' + u + '.';
  } else if (sug > 0 || (dep > 0 && dep <= protH)) {
    nivel = 'AMARILLO';
    causa = 'Cobertura (' + diasCob + ' días) inferior al horizonte objetivo de ' + protH + ' días.';
    accion = 'Incluir en el plan semanal de compras: ' + sug + ' ' + u + '.';
  }
  if (base.faltantes_pendientes > 0) causa += ' Faltante reportado de ' + base.faltantes_pendientes + ' pendiente de conteo físico.';
  if (base.conciliacion.alerta) causa += ' ⚠ Conciliar: ' + base.conciliacion.detalle + '.';

  return Object.assign(base, {
    tasa_diaria: fcRound_(tasa, 2), fuente_tasa: fuente,
    tasa_por_persona: x.personal > 0 ? fcRound_(tasa / x.personal, 2) : null,
    demanda_7d: fcRound_(tasa * rev, 2), proteccion_2d: fcRound_(tasa * seg, 2),
    demanda_cobertura_9d: fcRound_(tasa * (rev + seg), 2),
    stock_seguridad: fcRound_(seguridad, 2), punto_reorden: fcRound_(rop, 2), posicion_inventario: fcRound_(position, 2),
    recepciones_pendientes: fcRound_(pendTotal, 2),
    fecha_agotamiento: fechaAgot, dias_cobertura: diasCob, recepcion_antes_agotamiento: recAntes,
    cantidad_sugerida: sug, base_sugerencia: sug > 0 ? 'DEMANDA_HORIZONTE' : null,
    entregas: entregas, urgente: urgente, debajo_punto_reorden: position <= rop,
    alerta: { nivel: nivel, causa: causa, accion: accion },
    proyeccion: x.incluirProyeccion ? proj : [],
  });
}

// ---- Contexto y Evaluación Batch -------------------------------------------

function fcBuildContext_() {
  const P = fcParams_();
  const hoy = fcToday_();
  const catalog = listEntity_('catalogo', { pageSize: 5000 }).rows.filter(function (r) { return r.sku; });
  const movs = fcValidMovs_(listEntity_('movimientos', { pageSize: 50000 }).rows);
  const compras = listEntity_('compras', { pageSize: 50000 }).rows;
  const cfgMap = {}; fcRead_('config').rows.forEach(function (r) { cfgMap[r.sku] = r; });
  const learnMap = {}; fcRead_('learning').rows.forEach(function (r) { learnMap[r.sku] = r; });
  const obs = fcRead_('obs').rows;

  const movsBySku = {}; movs.forEach(function (m) { (movsBySku[m.sku] = movsBySku[m.sku] || []).push(m); });
  const comprasBySku = {}; compras.forEach(function (c) { if (c.sku) (comprasBySku[c.sku] = comprasBySku[c.sku] || []).push(c); });
  let dataStart = null;
  movs.forEach(function (m) {
    if (String(m.tipo || '').trim().toLowerCase().indexOf('salida') === 0 && (!dataStart || m.fecha < dataStart)) {
      dataStart = m.fecha;
    }
  });

  const proyecto = {};
  const bom = fcRead_('bom').rows;
  if (bom.length) {
    const agenda = listEntity_('agenda_puertas', { pageSize: 5000 }).rows;
    const unidadesPorModelo = {};
    agenda.forEach(function (a) {
      const est = String(a.estado || '').toLowerCase();
      // R-16 & R-39 (SDD-009): Puertas "En confirmación" NO generan demanda de materiales
      if (/entregad|cancel|instalad|terminad|confirmaci[oó]n/.test(est)) return;
      const m = String(a.modelo || '').trim().toUpperCase();
      if (m) unidadesPorModelo[m] = (unidadesPorModelo[m] || 0) + Number(a.unidades || 0);
    });
    bom.forEach(function (b) {
      const u = unidadesPorModelo[String(b.modelo || '').trim().toUpperCase()] || 0;
      if (!u || !b.sku) return;
      proyecto[b.sku] = (proyecto[b.sku] || 0) + (u * Number(b.cantidad_por_puerta || 0)) / Number(P.REVISION_DIAS);
    });
  }

  const desde28 = fcAddDays_(hoy, -28);
  const atrib = {};
  Object.keys(movsBySku).forEach(function (sku) {
    let tot = 0; let ligado = 0;
    movsBySku[sku].forEach(function (m) {
      if (String(m.tipo || '').trim().toLowerCase().indexOf('salida') !== 0 || m.fecha < desde28) return;
      tot += m.cantidad;
      if (/puerta|dec-\d/i.test(m.obs)) ligado += m.cantidad;
    });
    atrib[sku] = tot > 0 ? ligado / tot : 0;
  });

  return {
    P: P, hoy: hoy, catalog: catalog, movs: movs, movsBySku: movsBySku,
    compras: compras, comprasBySku: comprasBySku, cfgMap: cfgMap, learnMap: learnMap,
    obs: obs, dataStart: dataStart, proyecto: proyecto, atrib: atrib,
  };
}

function fcSkuInput_(ctx, cat, incluirProyeccion) {
  const P = ctx.P; const sku = cat.sku;
  const cfg = ctx.cfgMap[sku] || {};
  const lead = Number(cfg.lead_time) > 0 ? Number(cfg.lead_time) : Number(P.LEAD_TIME_DEFAULT);
  const movs = ctx.movsBySku[sku] || [];
  const ver = fcVerifiedStock_(cat, movs, ctx.comprasBySku[sku]);
  const grupo = fcGroupFor_(cat.descripcion, cat.categoria, cfg.grupo_usuario);
  const faltantes = ctx.obs.filter(function (o) { return o.sku === sku && o.tipo === 'FALTANTE' && o.validacion === 'PENDIENTE_CONTEO'; })
    .reduce(function (a, o) { return a + Number(o.cantidad || 0); }, 0);
  return {
    sku: sku, descripcion: cat.descripcion, unidad: cat.unidad, categoria: cat.categoria,
    stock: ver.stock, stockSistema: ver.sistema, baseStock: ver.base, fechaConteo: ver.fecha_conteo,
    stockMin: Number(cat.stock_minimo || 0), cfg: cfg, learning: ctx.learnMap[sku] || null,
    recent: fcRecentRate_(movs, ctx.hoy, ctx.dataStart, P),
    pend: fcPendingReceipts_(ctx.comprasBySku[sku], lead, P.DIAS_MODO),
    proyecto: ctx.proyecto[sku] ? { perDay: ctx.proyecto[sku], atribucion: ctx.atrib[sku] || 0 } : null,
    faltantes: faltantes, grupo: grupo,
    personal: Number(P['PERSONAL_' + grupo] || 0),
    personalBase: Number(P['PERSONAL_BASE_' + grupo] || 0),
    hoy: ctx.hoy, P: P, incluirProyeccion: !!incluirProyeccion,
  };
}

function fcIsForecastable_(cat, cfg) {
  if (/^GEN-/i.test(String(cat.sku))) return false;
  if (isSkuInactivoSDD015_(cat)) return false;
  const modo = String((cfg && cfg.modo_consumo) || '').toUpperCase();
  if (modo === 'NINGUNO') return false;
  if (modo === 'SALIDA') return true;
  return String(cat.grupo_gasto || '').toLowerCase() === 'insumos' && !/equipo/i.test(String(cat.categoria || ''));
}

const FC_SEV = { ROJO: 0, NARANJA: 1, AMARILLO: 2, GRIS: 3, VERDE: 4 };

function fcComputeAll_(ctx, incluirProyeccion) {
  const out = [];
  ctx.catalog.forEach(function (cat) {
    if (!fcIsForecastable_(cat, ctx.cfgMap[cat.sku])) return;
    out.push(fcComputeSku_(fcSkuInput_(ctx, cat, incluirProyeccion)));
  });
  out.sort(function (a, b) {
    const d = FC_SEV[a.alerta.nivel] - FC_SEV[b.alerta.nivel];
    if (d !== 0) return d;
    return (a.dias_cobertura === null ? 1e9 : a.dias_cobertura) - (b.dias_cobertura === null ? 1e9 : b.dias_cobertura);
  });
  return out;
}

function fcSummary_(rows) {
  const r = {
    ROJO: 0, NARANJA: 0, AMARILLO: 0, VERDE: 0, GRIS: 0,
    rojo: 0, naranja: 0, amarillo: 0, verde: 0, gris: 0,
    total_alertas: (rows || []).length,
  };
  (rows || []).forEach(function (x) {
    const niv = String(x.alerta && x.alerta.nivel || 'GRIS').toUpperCase();
    if (r[niv] !== undefined) r[niv]++;
    const low = niv.toLowerCase();
    if (r[low] !== undefined) r[low]++;
  });
  return r;
}

// ---- Endpoints Principales del Motor Forecast ------------------------------

function getMaterialForecast_(p) {
  p = p || {};
  const ctx = fcBuildContext_();
  let rows = fcComputeAll_(ctx, !!p.incluirProyeccion);
  if (p.sku) rows = rows.filter(function (r) { return String(r.sku).toUpperCase() === String(p.sku).toUpperCase(); });
  if (p.alerta) rows = rows.filter(function (r) { return r.alerta.nivel === String(p.alerta).toUpperCase(); });
  if (p.grupo_usuario) rows = rows.filter(function (r) { return String(r.grupo_usuario).toUpperCase() === String(p.grupo_usuario).toUpperCase(); });
  if (p.confianza) rows = rows.filter(function (r) { return String(r.confianza).toUpperCase() === String(p.confianza).toUpperCase(); });
  if (p.categoria) rows = rows.filter(function (r) { return String(r.categoria || '').toLowerCase() === String(p.categoria).toLowerCase(); });
  if (p.q) {
    const q = String(p.q).toLowerCase();
    rows = rows.filter(function (r) { return (r.sku + ' ' + r.descripcion).toLowerCase().indexOf(q) !== -1; });
  }

  const resumen = fcSummary_(rows);
  const total = rows.length;
  if (p.page || p.pageSize) {
    const page = Math.max(1, Number(p.page || 1));
    const pageSize = Math.max(1, Number(p.pageSize || 50));
    rows = rows.slice((page - 1) * pageSize, page * pageSize);
    return {
      generado: new Date().toISOString(), hoy: ctx.hoy, version_modelo: FC.VERSION,
      modo_dias: ctx.P.DIAS_MODO, resumen: resumen, total: total, page: page, pageSize: pageSize, rows: rows,
    };
  }

  return {
    generado: new Date().toISOString(), hoy: ctx.hoy, version_modelo: FC.VERSION,
    modo_dias: ctx.P.DIAS_MODO, resumen: resumen, total: total, rows: rows,
  };
}

function calculateProjectedStock_(p) {
  if (!p || !p.sku) throw appError_('VALIDATION', 'Debe indicar sku.');
  const r = getMaterialForecast_({ sku: p.sku, incluirProyeccion: true });
  if (!r.rows.length) throw appError_('NOT_FOUND', 'SKU sin pronóstico (no es consumible o no existe): ' + p.sku);
  return r.rows[0];
}

function getStockoutAlerts_(p) {
  p = p || {};
  const niveles = (p.niveles && p.niveles.length) ? p.niveles : ['ROJO', 'NARANJA', 'AMARILLO'];
  const ctx = fcBuildContext_();
  const rows = fcComputeAll_(ctx, false).filter(function (r) {
    return niveles.indexOf(r.alerta.nivel) !== -1 || (p.incluirGris && r.alerta.nivel === 'GRIS');
  });
  return {
    hoy: ctx.hoy,
    resumen: fcSummary_(rows),
    alertas: rows.map(function (r) {
      return {
        sku: r.sku, descripcion: r.descripcion, unidad: r.unidad, nivel: r.alerta.nivel,
        alerta: r.alerta.nivel,
        causa: r.alerta.causa, accion: r.alerta.accion, stock_fisico: r.stock_fisico,
        tasa_diaria: r.tasa_diaria, fecha_agotamiento: r.fecha_agotamiento,
        dias_cobertura: r.dias_cobertura, cantidad_sugerida: r.cantidad_sugerida,
        urgente: r.urgente, confianza: r.confianza, conciliacion: r.conciliacion,
      };
    }),
  };
}

function getWeeklyPurchasePlan_(p) {
  const ctx = fcBuildContext_();
  const catBy = {}; ctx.catalog.forEach(function (c) { catBy[c.sku] = c; });
  const items = fcComputeAll_(ctx, false).filter(function (r) { return r.cantidad_sugerida > 0; }).map(function (r) {
    const c = catBy[r.sku] || {};
    const precio = Number(c.precio_ref_neto || 0);
    return {
      sku: r.sku, descripcion: r.descripcion, unidad: r.unidad,
      proveedor: c.proveedor_pref || 'Por asignar',
      nivel: r.alerta.nivel, urgente: r.urgente, cantidad_sugerida: r.cantidad_sugerida,
      base_sugerencia: r.base_sugerencia, entregas: r.entregas,
      stock_fisico: r.stock_fisico, tasa_diaria: r.tasa_diaria, fecha_agotamiento: r.fecha_agotamiento,
      confianza: r.confianza,
      precio_ref_neto: precio > 0 ? precio : null,
      costo_estimado: precio > 0 ? fcRound_(precio * r.cantidad_sugerida, 2) : null,
      requiere_autorizacion: true,
    };
  });
  const porProveedor = {};
  items.forEach(function (i) { (porProveedor[i.proveedor] = porProveedor[i.proveedor] || []).push(i); });
  return {
    hoy: ctx.hoy,
    semana_desde: ctx.hoy,
    nota: 'Sugerencias; la emisión de compras requiere autorización humana.',
    total_items: items.length,
    urgentes: items.filter(function (i) { return i.urgente || i.nivel === 'ROJO'; }).length,
    costo_estimado_total: fcRound_(items.reduce(function (a, i) { return a + (i.costo_estimado || 0); }, 0), 2),
    por_proveedor: porProveedor,
    items: items,
  };
}

// ---- Observaciones, Anomalías y Aprendizaje EMA ----------------------------

function fcNewId_(prefix) {
  FC_SEQ_COUNTER_ = (FC_SEQ_COUNTER_ + 1) % 10000;
  const seq = ('0000' + FC_SEQ_COUNTER_).slice(-4);
  return prefix + '-' + Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyyMMddHHmmss') + '-' + seq;
}

function fcOverlap_(obs, sku, ini, fin) {
  return obs.some(function (o) {
    return o.sku === sku && o.tipo === 'CONSUMO' && o.fecha_inicial && o.fecha_final && o.validacion !== 'RECHAZADA' &&
      !(o.fecha_final < ini || o.fecha_inicial > fin);
  });
}

function registerConsumptionObservation_(p, user) {
  p = p || {};
  const cat = validateSkuExists_(p.sku);
  const tipo = String(p.tipo || 'CONSUMO').toUpperCase();
  const cantidad = Number(p.cantidad);
  if (!(cantidad > 0)) throw appError_('VALIDATION', 'La cantidad debe ser mayor a 0.');
  const lock = LockService.getScriptLock(); lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const t = fcRead_('obs'); const P = fcParams_();
    const o = {
      id: fcNewId_('OBS'), sku: cat.sku, cantidad: cantidad, ubicacion: p.ubicacion || 'Todos', proyecto: p.proyecto || '',
      fuente: p.fuente || 'MANUAL', tipo: tipo,
      observaciones: (p.observaciones || '') + (user && user.username ? ' [' + user.username + ']' : ''),
      incorporada: 'NO',
    };
    if (tipo === 'FALTANTE') {
      o.fecha_inicial = p.fecha || fcToday_(); o.fecha_final = o.fecha_inicial;
      o.dias_observados = ''; o.tasa_observada = '';
      o.validacion = 'PENDIENTE_CONTEO'; o.incorporada = 'N/A';
    } else if (tipo === 'CONSUMO') {
      if (!p.fecha_inicial || !p.fecha_final || p.fecha_final < p.fecha_inicial) throw appError_('VALIDATION', 'Fechas inicial/final inválidas.');
      if (fcOverlap_(t.rows, cat.sku, p.fecha_inicial, p.fecha_final)) {
        throw appError_('CONFLICT', 'Ya existe una observación de consumo de ' + cat.sku + ' que se traslapa con esas fechas.');
      }
      const dias = fcOpDays_(p.fecha_inicial, p.fecha_final, P.DIAS_MODO);
      if (dias <= 0) throw appError_('VALIDATION', 'El rango no contiene días operativos.');
      o.fecha_inicial = p.fecha_inicial; o.fecha_final = p.fecha_final; o.dias_observados = dias;
      o.tasa_observada = fcRound_(cantidad / dias, 4); o.validacion = 'VERIFICADA';
    } else {
      throw appError_('VALIDATION', 'Tipo no soportado: ' + tipo + ' (use CONSUMO o FALTANTE).');
    }
    t.rows.push(o); fcWriteTable_('obs', t.rows);
    logAudit_(user, 'CREATE', 'consumption_observation', o.id, null, o);
    const res = { observacion: o, aprendizaje: null };
    if (tipo === 'CONSUMO' && p.aprenderAhora !== false) res.aprendizaje = fcRunLearning_(fcBuildContext_(), user, cat.sku);
    return res;
  } finally { lock.releaseLock(); }
}

function resolveObservation_(p, user) {
  if (!p || !p.id) throw appError_('VALIDATION', 'Debe indicar el id de la observación.');
  const lock = LockService.getScriptLock(); lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const t = fcRead_('obs');
    const o = t.rows.filter(function (r) { return r.id === p.id; })[0];
    if (!o) throw appError_('NOT_FOUND', 'No existe la observación ' + p.id);
    const dec = String(p.decision || '').toUpperCase();
    if (dec === 'APROBAR') {
      if (!p.motivo) throw appError_('VALIDATION', 'Aprobar una anomalía requiere justificación (motivo).');
      o.validacion = 'APROBADA'; o.incorporada = 'NO';
    } else if (dec === 'RECHAZAR') {
      o.validacion = 'RECHAZADA'; o.incorporada = 'N/A';
    } else if (dec === 'CONFIRMAR_FALTANTE' && o.tipo === 'FALTANTE') {
      o.validacion = 'CONFIRMADA';
    } else {
      throw appError_('VALIDATION', 'decision debe ser APROBAR, RECHAZAR o CONFIRMAR_FALTANTE.');
    }
    o.observaciones = (o.observaciones || '') + ' | ' + dec + ': ' + (p.motivo || '') + ' [' + ((user && user.username) || '') + ']';
    fcWriteTable_('obs', t.rows);
    logAudit_(user, 'UPDATE', 'consumption_observation', o.id, null, o);
    return { observacion: o, aprendizaje: dec === 'APROBAR' ? fcRunLearning_(fcBuildContext_(), user, o.sku, p.motivo) : null };
  } finally { lock.releaseLock(); }
}

function updateConsumptionLearning_(user) {
  const lock = LockService.getScriptLock(); lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try { return fcRunLearning_(fcBuildContext_(), user, null); } finally { lock.releaseLock(); }
}

function fcRunLearning_(ctx, user, soloSku, motivoExtra) {
  const P = ctx.P; const mode = P.DIAS_MODO; const W = Number(P.VENTANA_APRENDIZAJE_DIAS); const hoy = ctx.hoy;
  const obsT = fcRead_('obs'); const obs = obsT.rows;
  const learnT = fcRead_('learning'); const learn = {}; learnT.rows.forEach(function (r) { learn[r.sku] = r; });
  const ahora = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  const hist = []; const resumen = { ventanas_nuevas: 0, incorporadas: 0, anomalias: 0, skus_actualizados: [] };
  const ultima = {};

  ctx.catalog.forEach(function (cat) {
    const sku = cat.sku;
    if (soloSku && sku !== soloSku) return;
    if (!fcIsForecastable_(cat, ctx.cfgMap[sku])) return;
    const L = learn[sku];
    const desde = (L && L.ultima_fecha_procesada) ? fcAddDays_(L.ultima_fecha_procesada, 1) : ctx.dataStart;
    if (!desde || !ctx.dataStart) return;
    fcBuildWindows_(desde, hoy, W, mode).forEach(function (w) {
      if (fcOverlap_(obs, sku, w.ini, w.fin)) { ultima[sku] = w.fin; return; }
      const net = fcNet_(ctx.movsBySku[sku], w.ini, w.fin);
      if (!L && !learn['_n_' + sku] && net <= 0) return;
      if (net < 0) { ultima[sku] = w.fin; return; }
      const id = 'AUTO-' + sku + '-' + w.ini + '-' + w.fin;
      if (obs.some(function (o) { return o.id === id; })) { ultima[sku] = w.fin; return; }
      obs.push({
        id: id, sku: sku, fecha_inicial: w.ini, fecha_final: w.fin, cantidad: net, dias_observados: W,
        ubicacion: 'Todos', proyecto: '', fuente: 'KARDEX_AUTO', tipo: 'CONSUMO', validacion: 'AUTO_OK',
        observaciones: 'Salidas netas de devoluciones (Kardex)', tasa_observada: fcRound_(net / W, 4), incorporada: 'NO',
      });
      learn['_n_' + sku] = learn['_n_' + sku] || { sku: '_n_' };
      ultima[sku] = w.fin; resumen.ventanas_nuevas++;
    });
  });
  Object.keys(learn).forEach(function (k) { if (k.indexOf('_n_') === 0) delete learn[k]; });

  const pend = obs.filter(function (o) {
    return o.tipo === 'CONSUMO' && o.incorporada === 'NO' && (!soloSku || o.sku === soloSku) &&
      ['VERIFICADA', 'AUTO_OK', 'APROBADA'].indexOf(o.validacion) !== -1 && o.fecha_inicial && o.fecha_final;
  }).sort(function (a, b) { return a.fecha_final < b.fecha_final ? -1 : (a.fecha_final > b.fecha_final ? 1 : 0); });

  const catBy = {}; ctx.catalog.forEach(function (c) { catBy[c.sku] = c; });
  pend.forEach(function (o) {
    const cfg = ctx.cfgMap[o.sku] || {};
    const alpha = Number(cfg.factor_aprendizaje) > 0 ? Number(cfg.factor_aprendizaje) : Number(P.FACTOR_APRENDIZAJE);
    let L = learn[o.sku];
    const rate = Number(o.tasa_observada);
    const prev = L ? { tasa: L.tasa_aprendida, desv: L.desviacion_abs, nEfectivo: Number(L.observaciones_validas || 0) + (L.origen_tasa === 'SEED' ? 1 : 0) } : null;
    const r = fcLearnWindow_(prev, rate, alpha, P, o.validacion === 'APROBADA');
    if (r.anomalia) {
      o.validacion = 'ANOMALIA';
      o.observaciones = (o.observaciones || '') + ' | Tasa observada ' + fcRound_(rate, 2) + ' > ' + P.ANOMALIA_FACTOR + '× la tasa vigente ' + fcRound_(prev.tasa, 2) + '. Aprobar o rechazar.';
      resumen.anomalias++; return;
    }
    if (!L) {
      L = {
        sku: o.sku, tasa_inicial: fcRound_(rate, 4), tasa_aprendida: '', factor_aprendizaje: alpha,
        observaciones_validas: 0, confianza: 'BAJA', version: FC.VERSION, desviacion_abs: 0,
        ultima_fecha_procesada: '', origen_tasa: 'KARDEX',
      };
      learn[o.sku] = L;
    }
    const tasaAnt = L.tasa_aprendida === '' ? '' : Number(L.tasa_aprendida);
    L.tasa_aprendida = fcRound_(r.tasa, 4); L.desviacion_abs = fcRound_(r.desv, 4); L.factor_aprendizaje = alpha;
    L.observaciones_validas = Number(L.observaciones_validas || 0) + 1;
    L.fecha_actualizacion = ahora; L.version = FC.VERSION;
    if (L.origen_tasa === 'SEED') L.origen_tasa = 'SEED+APRENDIDA';
    o.incorporada = 'SI';
    hist.push({
      id: fcNewId_('LH'), sku: o.sku, tasa_anterior: tasaAnt, tasa_nueva: L.tasa_aprendida,
      observaciones_incorporadas: o.id, fecha_actualizacion: ahora,
      motivo: (motivoExtra ? motivoExtra + ' | ' : '') + 'EMA alpha=' + fcRound_(r.alpha, 3) + ' obs=' + fcRound_(rate, 2) + '/día (' + o.fuente + ')',
      version: FC.VERSION,
    });
    resumen.incorporadas++; if (resumen.skus_actualizados.indexOf(o.sku) === -1) resumen.skus_actualizados.push(o.sku);
  });

  Object.keys(learn).forEach(function (sku) {
    const L = learn[sku];
    if (ultima[sku] && (!L.ultima_fecha_procesada || ultima[sku] > L.ultima_fecha_procesada)) L.ultima_fecha_procesada = ultima[sku];
    const validas = obs.filter(function (o) { return o.sku === sku && o.tipo === 'CONSUMO' && o.incorporada === 'SI' && o.fuente !== 'PRODUCCION_SEED'; });
    let span = 0;
    if (validas.length) {
      const mn = validas.reduce(function (a, o) { return o.fecha_inicial < a ? o.fecha_inicial : a; }, validas[0].fecha_inicial);
      const mx = validas.reduce(function (a, o) { return o.fecha_final > a ? o.fecha_final : a; }, validas[0].fecha_final);
      span = Math.round((fcParseDay_(mx) - fcParseDay_(mn)) / 86400000) + 1;
    }
    const cat = catBy[sku] || {};
    const concOk = Math.abs(Number(cat.dif_conteo_vs_teorico || 0)) <= Number(P.TOLERANCIA_CONCILIACION);
    L.observaciones_validas = validas.length;
    const c = fcConfidence_(validas.length, span, concOk, P);
    if (L.confianza !== c && L.fecha_actualizacion) L.fecha_actualizacion = ahora;
    L.confianza = c;
  });

  fcWriteTable_('obs', obs);
  fcWriteTable_('learning', Object.keys(learn).map(function (k) { return learn[k]; }));
  fcAppend_('learnHist', hist);
  return resumen;
}

// ---- Historial, Precisión (WAPE) y Nuevas Rutas de Administración (v3.0) ----

function fcSnapshot_(ctx, rows) {
  const runId = 'FC-' + Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyyMMdd-HHmmss');
  fcAppend_('history', rows.map(function (r) {
    return {
      run_id: runId, fecha: ctx.hoy, sku: r.sku, tasa_diaria: r.tasa_diaria === null ? '' : r.tasa_diaria,
      demanda_7d: r.demanda_7d === null ? '' : r.demanda_7d, demanda_estimada: r.demanda_cobertura_9d === null ? '' : r.demanda_cobertura_9d,
      stock_proyectado: r.stock_fisico, fecha_agotamiento: r.fecha_agotamiento || '', compra_sugerida: r.cantidad_sugerida,
      confianza: r.confianza, alerta: r.alerta.nivel, version: FC.VERSION,
    };
  }));
  return runId;
}

function fcRunWeeklyFeedback_(ctx) {
  const P = ctx.P; const mode = P.DIAS_MODO; const rev = Number(P.REVISION_DIAS);
  const hist = fcRead_('history').rows; if (!hist.length) return { registrados: 0 };
  const objetivo = fcAddDays_(ctx.hoy, -(rev + 1));
  let fechaRun = null;
  hist.forEach(function (h) { if (h.fecha <= objetivo && (!fechaRun || h.fecha > fechaRun)) fechaRun = h.fecha; });
  if (!fechaRun) return { registrados: 0, nota: 'Aún no hay un pronóstico con ' + rev + ' días de antigüedad.' };
  const fin = fcAddOpDays_(fechaRun, rev, mode); if (fin >= ctx.hoy) return { registrados: 0 };
  const ini = fcNextOp_(fechaRun, mode);
  const fbT = fcRead_('feedback'); const ya = {}; fbT.rows.forEach(function (f) { ya[f.id_pronostico] = 1; });
  const lastRun = {};
  hist.filter(function (h) { return h.fecha === fechaRun; }).forEach(function (h) { lastRun[h.sku] = h; });
  const nuevos = [];
  Object.keys(lastRun).forEach(function (sku) {
    const h = lastRun[sku]; const id = h.run_id + '|' + sku;
    if (ya[id] || h.demanda_7d === '') return;
    const real = Math.max(0, fcNet_(ctx.movsBySku[sku], ini, fin));
    const prev = Number(h.demanda_7d);
    if (prev === 0 && real === 0) return;
    nuevos.push({
      id_pronostico: id, run_id: h.run_id, sku: sku, consumo_previsto: prev, consumo_real: real,
      error_abs: fcRound_(prev - real, 2), error_pct: real > 0 ? fcRound_((prev - real) / real * 100, 1) : '',
      observaciones: 'Cierre semanal ' + ini + '→' + fin + (h.alerta === 'ROJO' ? ' (estaba en ROJO)' : ''),
      fecha_conciliacion: ctx.hoy,
    });
  });
  fcAppend_('feedback', nuevos);
  return { registrados: nuevos.length, semana: ini + ' → ' + fin };
}

function registerForecastFeedback_(p, user) {
  if (!p || !p.run_id || !p.sku || p.consumo_real === undefined) throw appError_('VALIDATION', 'Requiere run_id, sku y consumo_real.');
  const h = fcRead_('history').rows.filter(function (r) { return r.run_id === p.run_id && r.sku === p.sku; })[0];
  if (!h) throw appError_('NOT_FOUND', 'No existe esa ejecución/SKU en Forecast_History.');
  const real = Number(p.consumo_real); const prev = Number(h.demanda_7d || 0);
  const row = {
    id_pronostico: p.run_id + '|' + p.sku, run_id: p.run_id, sku: p.sku, consumo_previsto: prev, consumo_real: real,
    error_abs: fcRound_(prev - real, 2), error_pct: real > 0 ? fcRound_((prev - real) / real * 100, 1) : '',
    observaciones: p.observaciones || '', fecha_conciliacion: fcToday_(),
  };
  fcAppend_('feedback', [row]);
  logAudit_(user, 'CREATE', 'forecast_feedback', row.id_pronostico, null, row);
  return row;
}

function getForecastFeedback_(p) {
  let rows = fcRead_('feedback').rows;
  if (p && p.sku) rows = rows.filter(function (r) { return r.sku === p.sku; });
  const act = rows.reduce(function (a, r) { return a + Number(r.consumo_real || 0); }, 0);
  const err = rows.reduce(function (a, r) { return a + Math.abs(Number(r.error_abs || 0)); }, 0);
  return { wape_pct: act > 0 ? fcRound_(err / act * 100, 1) : null, nota: 'WAPE = Σ|error| / Σ consumo real. Menor es mejor.', total: rows.length, rows: rows };
}

function getLearningHistory_(p) {
  const sku = p && p.sku;
  const f = function (r) { return !sku || r.sku === sku; };
  return {
    aprendizaje_actual: fcRead_('learning').rows.filter(f),
    historial: fcRead_('learnHist').rows.filter(f),
    observaciones: fcRead_('obs').rows.filter(f),
  };
}

function getForecastHistory_(p) {
  p = p || {};
  let rows = fcRead_('history').rows;
  if (p.sku) rows = rows.filter(function (r) { return String(r.sku).toUpperCase() === String(p.sku).toUpperCase(); });
  if (p.desde) rows = rows.filter(function (r) { return String(r.fecha) >= String(p.desde); });
  if (p.hasta) rows = rows.filter(function (r) { return String(r.fecha) <= String(p.hasta); });
  const limit = Number(p.limit || 500);
  if (rows.length > limit) rows = rows.slice(-limit);
  return { total: rows.length, rows: rows };
}

function getForecastParamsApi_() {
  return { params: fcParams_(), rows: fcRead_('params').rows };
}

function updateForecastParamsApi_(p, user) {
  const updates = p && p.updates;
  if (!updates || typeof updates !== 'object') throw appError_('VALIDATION', 'Debe enviar updates como objeto { clave: valor }.');
  const lock = LockService.getScriptLock(); lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const t = fcRead_('params');
    const byKey = {}; t.rows.forEach(function (r) { byKey[r.clave] = r; });
    Object.keys(updates).forEach(function (k) {
      if (byKey[k]) {
        byKey[k].valor = updates[k];
      } else {
        t.rows.push({ clave: k, valor: updates[k], nota: 'Agregado desde API' });
      }
    });
    fcWriteTable_('params', t.rows);
    logAudit_(user, 'UPDATE', 'forecast_params', 'batch', null, updates);
    return getForecastParamsApi_();
  } finally { lock.releaseLock(); }
}

function getForecastConfigApi_(p) {
  p = p || {};
  let rows = fcRead_('config').rows;
  if (p.sku) rows = rows.filter(function (r) { return String(r.sku).toUpperCase() === String(p.sku).toUpperCase(); });
  return { total: rows.length, rows: rows };
}

function updateForecastConfigApi_(p, user) {
  if (!p || !p.sku || !p.changes) throw appError_('VALIDATION', 'Debe indicar sku y changes.');
  const lock = LockService.getScriptLock(); lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const t = fcRead_('config');
    const row = t.rows.filter(function (r) { return String(r.sku).toUpperCase() === String(p.sku).toUpperCase(); })[0];
    if (!row) throw appError_('NOT_FOUND', 'SKU no encontrado en Forecast_Config: ' + p.sku);
    const allowedFields = ['modo_prediccion', 'dias_seguridad', 'dias_revision', 'factor_aprendizaje', 'lead_time', 'empaque', 'minimo_compra', 'maximo_entrega', 'grupo_usuario', 'modo_consumo', 'notas'];
    const before = Object.assign({}, row);
    allowedFields.forEach(function (f) {
      if (p.changes[f] !== undefined) row[f] = p.changes[f];
    });
    fcWriteTable_('config', t.rows);
    logAudit_(user, 'UPDATE', 'forecast_config', row.sku, before, row);
    return { row: row };
  } finally { lock.releaseLock(); }
}

function getForecastBomApi_(p) {
  p = p || {};
  let rows = fcRead_('bom').rows;
  if (p.modelo) rows = rows.filter(function (r) { return String(r.modelo).toUpperCase() === String(p.modelo).toUpperCase(); });
  if (p.sku) rows = rows.filter(function (r) { return String(r.sku).toUpperCase() === String(p.sku).toUpperCase(); });
  return { total: rows.length, rows: rows };
}

function upsertForecastBomApi_(p, user) {
  if (!p || !p.modelo || !p.sku || !(Number(p.cantidad_por_puerta) > 0)) {
    throw appError_('VALIDATION', 'Requiere modelo, sku y cantidad_por_puerta > 0.');
  }
  validateSkuExists_(p.sku);
  const lock = LockService.getScriptLock(); lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const t = fcRead_('bom');
    const mod = String(p.modelo).trim().toUpperCase();
    const sku = String(p.sku).trim().toUpperCase();
    const idx = t.rows.findIndex(function (r) { return String(r.modelo).trim().toUpperCase() === mod && String(r.sku).trim().toUpperCase() === sku; });
    const rec = { modelo: mod, sku: sku, cantidad_por_puerta: Number(p.cantidad_por_puerta), notas: p.notas || '' };
    if (idx >= 0) t.rows[idx] = rec; else t.rows.push(rec);
    fcWriteTable_('bom', t.rows);
    logAudit_(user, idx >= 0 ? 'UPDATE' : 'CREATE', 'bom_puertas', mod + '|' + sku, null, rec);
    return { row: rec };
  } finally { lock.releaseLock(); }
}

function deleteForecastBomApi_(p, user) {
  if (!p || !p.modelo || !p.sku) throw appError_('VALIDATION', 'Requiere modelo y sku para eliminar de BOM_Puertas.');
  const lock = LockService.getScriptLock(); lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const t = fcRead_('bom');
    const mod = String(p.modelo).trim().toUpperCase();
    const sku = String(p.sku).trim().toUpperCase();
    const next = t.rows.filter(function (r) { return !(String(r.modelo).trim().toUpperCase() === mod && String(r.sku).trim().toUpperCase() === sku); });
    if (next.length === t.rows.length) throw appError_('NOT_FOUND', 'No existe esa combinación modelo/sku en BOM_Puertas.');
    fcWriteTable_('bom', next);
    logAudit_(user, 'DELETE', 'bom_puertas', mod + '|' + sku, null, null);
    return { deleted: true, modelo: mod, sku: sku };
  } finally { lock.releaseLock(); }
}

// ---- Alertas por Correo, Trigger Diario y Setup -----------------------------

function fcSendAlerts_(ctx, rows) {
  const to = String(ctx.P.ALERTAS_EMAIL || '').trim(); if (!to) return false;
  const crit = rows.filter(function (r) { return r.alerta.nivel === 'ROJO' || r.alerta.nivel === 'NARANJA'; }).slice(0, 40);
  if (!crit.length) return false;
  const body = crit.map(function (r) {
    return '[' + r.alerta.nivel + '] ' + r.sku + ' — ' + r.descripcion + '\n   Stock: ' + r.stock_fisico + ' ' + (r.unidad || '') +
      ' | Consumo: ' + (r.tasa_diaria === null ? 's/d' : r.tasa_diaria + '/día') + ' | Agota: ' + (r.fecha_agotamiento || '—') +
      ' | Sugerido: ' + r.cantidad_sugerida + '\n   ' + r.alerta.causa + '\n   → ' + r.alerta.accion;
  }).join('\n\n');
  try {
    MailApp.sendEmail(to, 'DICORMS ' + ctx.hoy + ' — ' + crit.length + ' materiales en riesgo de agotamiento', body);
    return true;
  } catch (e) {
    return false;
  }
}

function runDailyForecast() {
  const lock = LockService.getScriptLock(); lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    let ctx = fcBuildContext_();
    const aprendizaje = fcRunLearning_(ctx, { username: 'system', role: 'admin' }, null);
    ctx = fcBuildContext_();
    const rows = fcComputeAll_(ctx, false);
    const runId = fcSnapshot_(ctx, rows);
    let feedback = null;
    if (fcDayOfWeek_(ctx.hoy) === Number(ctx.P.DIA_FEEDBACK)) feedback = fcRunWeeklyFeedback_(ctx);
    const correo = fcSendAlerts_(ctx, rows);
    return { run_id: runId, resumen: fcSummary_(rows), aprendizaje: aprendizaje, feedback: feedback, correo_enviado: correo };
  } finally { lock.releaseLock(); }
}

function installForecastTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'runDailyForecast') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('runDailyForecast')
    .timeBased()
    .everyDays(1)
    .atHour(5)
    .nearMinute(30)
    .inTimezone(SCRIPT_CONFIG.TIMEZONE)
    .create();
  return 'Trigger diario instalado (≈5:30 a.m. ' + SCRIPT_CONFIG.TIMEZONE + ')';
}

function setupForecast() { return fcSetup_({ username: 'setup', role: 'admin' }); }

function fcSetup_(user) {
  const lock = LockService.getScriptLock(); lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const report = { hojas: [], semillas: [], skus_sin_catalogo: [], config_agregada: 0 };
    Object.keys(FC_TABLES).forEach(function (k) { fcTable_(k, true); report.hojas.push(FC_TABLES[k].name); });

    const pT = fcRead_('params'); const have = {}; pT.rows.forEach(function (r) { have[r.clave] = 1; });
    fcAppend_('params', FC_DEFAULT_PARAMS.filter(function (d) { return !have[d[0]]; }).map(function (d) {
      return { clave: d[0], valor: d[1], nota: d[2] };
    }));

    const catalog = listEntity_('catalogo', { pageSize: 5000 }).rows.filter(function (r) { return r.sku; });
    const cT = fcRead_('config'); const cHave = {}; cT.rows.forEach(function (r) { cHave[r.sku] = 1; });
    const vigil = {}; FC_SEEDS.forEach(function (s) { if (s.tipo === 'VIGILANCIA') vigil[s.sku] = 1; });
    catalog.forEach(function (c) {
      if (cHave[c.sku]) return;
      cT.rows.push({
        sku: c.sku, unidad: c.unidad, modo_prediccion: vigil[c.sku] ? 'VIGILANCIA' : 'AUTO',
        dias_seguridad: '', dias_revision: '', factor_aprendizaje: '', lead_time: '',
        empaque: 1, minimo_compra: 0, maximo_entrega: 0,
        grupo_usuario: fcGroupFor_(c.descripcion, c.categoria, ''),
        modo_consumo: '',
        notas: 'modo_consumo: vacío = automático (solo grupo Insumos); SALIDA = forzar; NINGUNO = excluir',
      });
      report.config_agregada++;
    });
    fcWriteTable_('config', cT.rows);

    const oT = fcRead_('obs'); const lT = fcRead_('learning'); const lHave = {}; lT.rows.forEach(function (r) { lHave[r.sku] = r; });
    const catBy = {}; catalog.forEach(function (c) { catBy[c.sku] = c; });
    const ahora = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    FC_SEEDS.forEach(function (s) {
      if (!catBy[s.sku]) { report.skus_sin_catalogo.push(s.alias + ' (' + s.sku + ')'); return; }
      const id = 'SEED-' + s.sku;
      if (oT.rows.some(function (o) { return o.id === id; })) return;
      if (s.tipo === 'CONSUMO') {
        const tasa = s.cantidad / s.dias;
        oT.rows.push({
          id: id, sku: s.sku, fecha_inicial: '', fecha_final: '', cantidad: s.cantidad, dias_observados: s.dias,
          ubicacion: 'Todos', proyecto: '', fuente: 'PRODUCCION_SEED', tipo: 'CONSUMO', validacion: 'PROVISIONAL',
          observaciones: s.alias + ': dato inicial de producción', tasa_observada: tasa, incorporada: 'N/A',
        });
        if (!lHave[s.sku]) {
          lT.rows.push({
            sku: s.sku, tasa_inicial: tasa, tasa_aprendida: tasa, factor_aprendizaje: P_DEFAULT_ALPHA_(),
            observaciones_validas: 0, confianza: 'BAJA', fecha_actualizacion: ahora, version: FC.VERSION,
            desviacion_abs: 0, ultima_fecha_procesada: '', origen_tasa: 'SEED',
          });
        }
        report.semillas.push(s.alias + ' → ' + s.sku + ' = ' + tasa + '/día PROVISIONAL');
      } else if (s.tipo === 'FALTANTE') {
        oT.rows.push({
          id: id, sku: s.sku, fecha_inicial: fcToday_(), fecha_final: fcToday_(), cantidad: s.cantidad,
          dias_observados: '', ubicacion: 'Todos', proyecto: '', fuente: 'PRODUCCION_SEED', tipo: 'FALTANTE',
          validacion: 'PENDIENTE_CONTEO', observaciones: s.alias + ': faltante reportado, pendiente de conteo físico',
          tasa_observada: '', incorporada: 'N/A',
        });
        report.semillas.push(s.alias + ' → ' + s.sku + ' faltante ' + s.cantidad + ' (pendiente de conteo)');
      } else {
        oT.rows.push({
          id: id, sku: s.sku, fecha_inicial: '', fecha_final: '', cantidad: '', dias_observados: '',
          ubicacion: 'Todos', proyecto: '', fuente: 'PRODUCCION_SEED', tipo: 'VIGILANCIA', validacion: 'PROVISIONAL',
          observaciones: s.alias + ': ' + (s.nota || 'alta rotación'), tasa_observada: '', incorporada: 'N/A',
        });
        report.semillas.push(s.alias + ' → ' + s.sku + ' en VIGILANCIA (sin tasa)');
      }
    });
    fcWriteTable_('obs', oT.rows);
    fcWriteTable_('learning', lT.rows);
    logAudit_(user, 'SETUP', 'forecast', 'setup', null, report);
    return report;
  } finally { lock.releaseLock(); }
}

function P_DEFAULT_ALPHA_() { return 0.2; }

/* ========================================================================== *
 * SECCIÓN 5.3: MOTOR SDD-014 (SOLICITUD SEMANAL, EMPAQUETADO, BLOQUEOS,
 *              CIERRE SEMANAL AUTOMÁTICO Y APRENDIZAJE DE BOM/TOLERANCIA)
 * ========================================================================== */

const SDD014_DEFAULTS = {
  TOL_PISO_FICHA: 0,
  TOL_PISO_VIDRIO: 0.05,
  TOL_PISO_METAL: 0.25,
  TOL_PISO_CONSUMIBLE: 0.25,
  TOL_INICIAL_METAL: 0.50,
  TOL_INICIAL_CONSUMIBLE: 0.40,
  MIN_SEMANAS_BANDA: 4,
  MIN_OBS_APRENDER: 3,
  UMBRAL_APROBACION: 0.15,
  BLOQUEO_DIF_CONTEO: 0.20,
  RONDA1_PCT: 0.70,
  COLCHON_MAX_DIAS: 7,
  COLCHON_MIN_DIAS: 0,
  DESPERDICIO_BARRA_PCT: 0.05,
  LARGO_BARRA_DEFAULT_M: 6.0,
  RETAZO_MIN_M: 0.30,
};

function sddParam_(P, key) {
  if (P && P[key] !== undefined && P[key] !== '') return Number(P[key]);
  return SDD014_DEFAULTS[key];
}

function empaquetarBarras_(piezasMetros, largoBarraM, retazoMinM, desperdicioPct) {
  const largo = Number(largoBarraM || SDD014_DEFAULTS.LARGO_BARRA_DEFAULT_M);
  const retMin = Number(retazoMinM !== undefined ? retazoMinM : SDD014_DEFAULTS.RETAZO_MIN_M);
  const desp = Number(desperdicioPct !== undefined ? desperdicioPct : SDD014_DEFAULTS.DESPERDICIO_BARRA_PCT);

  const ord = (piezasMetros || [])
    .map(function (x) { return Number(x); })
    .filter(function (x) { return x > 0 && x <= largo; })
    .sort(function (a, b) { return b - a; });

  const barras = [];
  for (let i = 0; i < ord.length; i++) {
    const p = ord[i];
    let target = null;
    for (let b = 0; b < barras.length; b++) {
      if (barras[b].resto >= p - 1e-9) {
        target = barras[b];
        break;
      }
    }
    if (!target) {
      target = { resto: largo };
      barras.push(target);
    }
    target.resto = Number((target.resto - p).toFixed(4));
  }

  const barrasBase = barras.length;
  const barrasConDesp = barrasBase > 0 ? Math.ceil(barrasBase * (1 + desp) - 1e-9) : 0;
  const retazosAprovechables = barras.map(function (b) { return b.resto; }).filter(function (r) { return r >= retMin; });

  return {
    barras_base: barrasBase,
    barras_pedir: barrasConDesp,
    retazos_m: retazosAprovechables,
    total_metros: Number(ord.reduce(function (a, b) { return a + b; }, 0).toFixed(2)),
  };
}

function sddStats_(arr) {
  const nums = (arr || []).map(Number).filter(function (n) { return !isNaN(n); });
  const n = nums.length;
  if (!n) return { n: 0, media: 0, sd: 0 };
  const media = nums.reduce(function (a, b) { return a + b; }, 0) / n;
  if (n < 2) return { n: n, media: media, sd: 0 };
  const variance = nums.reduce(function (acc, v) { return acc + Math.pow(v - media, 2); }, 0) / (n - 1);
  return { n: n, media: media, sd: Math.sqrt(variance) };
}

function aprenderBomPure_(modelo, sku, obsValores, actual, P) {
  const st = sddStats_(obsValores);
  const f = Number((P && P.FACTOR_APRENDIZAJE) || 0.2);
  const minObs = sddParam_(P, 'MIN_OBS_APRENDER');
  const umbral = sddParam_(P, 'UMBRAL_APROBACION');
  const act = Number(actual || 0);

  if (/^HER-/i.test(String(sku))) {
    return { modelo: modelo, sku: sku, actual: act, propuesta: act, n: st.n, sd: 0, confianza: 'FICHA', requiereAprobacion: false, omitido: 'Herraje controlado por ficha' };
  }

  let nueva = act;
  if (st.n >= minObs) {
    nueva = act > 0 ? (act * (1 - f) + st.media * f) : st.media;
  }
  nueva = Number(nueva.toFixed(4));

  const cv = st.media > 0 ? (st.sd / st.media) : 1;
  const confAltaObs = Number((P && P.CONF_ALTA_OBS) || 10);
  const confMediaObs = Number((P && P.CONF_MEDIA_OBS) || 5);
  const confianza = (st.n >= confAltaObs && cv <= 0.20) ? 'ALTA' : (st.n >= confMediaObs ? 'MEDIA' : 'BAJA');

  const cambioRel = act > 0 ? Math.abs(nueva / act - 1) : (nueva > 0 ? 1 : 0);
  return {
    modelo: modelo,
    sku: sku,
    actual: act,
    propuesta: nueva,
    cambio_pct: Number((cambioRel * 100).toFixed(1)),
    n: st.n,
    sd: Number(st.sd.toFixed(4)),
    confianza: confianza,
    requiereAprobacion: cambioRel > umbral,
  };
}

function calcularToleranciaPure_(sku, cubeta, errorPcts, colchonActual, faltantesRecientes, sobrantes30Consec, P) {
  const st = sddStats_(errorPcts);
  const minSem = sddParam_(P, 'MIN_SEMANAS_BANDA');
  const z = Number((P && P.Z_SERVICIO) || 1.65);

  const skuU = String(sku || '').toUpperCase();
  let piso = sddParam_(P, 'TOL_PISO_CONSUMIBLE');
  let inicial = sddParam_(P, 'TOL_INICIAL_CONSUMIBLE');
  if (/^HER-/.test(skuU)) { piso = sddParam_(P, 'TOL_PISO_FICHA'); inicial = 0; }
  else if (/^VID-/.test(skuU)) { piso = sddParam_(P, 'TOL_PISO_VIDRIO'); inicial = 0.05; }
  else if (/^(MET-|NUEVO-001|NUEVO-003)/.test(skuU)) { piso = sddParam_(P, 'TOL_PISO_METAL'); inicial = sddParam_(P, 'TOL_INICIAL_METAL'); }

  const banda = st.n < minSem ? inicial : Math.max(piso, z * st.sd);
  let colchonProp = Number(colchonActual || 0);
  if (cubeta !== 'A_POR_PUERTA') {
    if (Number(faltantesRecientes || 0) >= 1) {
      colchonProp = Math.min(colchonProp + 1, sddParam_(P, 'COLCHON_MAX_DIAS'));
    } else if (Number(sobrantes30Consec || 0) >= 3) {
      colchonProp = Math.max(colchonProp - 1, sddParam_(P, 'COLCHON_MIN_DIAS'));
    }
  }

  return {
    sku: skuU,
    n_semanas: st.n,
    banda_pct: Number(Math.min(banda, 1.0).toFixed(3)),
    sesgo_pct: Number(st.media.toFixed(3)),
    colchon_actual: Number(colchonActual || 0),
    colchon_propuesto: colchonProp,
    alerta_sesgo: st.n >= 3 && Math.abs(st.media) > 0.15,
  };
}

function handleCalidadBloqueos_(params) {
  const P = fcParams_();
  const umbralDif = sddParam_(P, 'BLOQUEO_DIF_CONTEO');
  const catRows = listEntity_('catalogo', { pageSize: 5000 }).rows;
  const polRows = listEntity_('politica_sku', { pageSize: 1000 }).rows;
  const valRows = listEntity_('validacion_bom', { pageSize: 500 }).rows;
  const puertas = listEntity_('agenda_puertas', { pageSize: 5000 }).rows;

  const catMap = {};
  catRows.forEach(function (c) { if (c.sku) catMap[String(c.sku).toUpperCase()] = c; });

  const bloqueos = [];

  catRows.forEach(function (c) {
    if (params && params.sku && String(c.sku).toUpperCase() !== String(params.sku).toUpperCase()) return;
    const sis = Number(c.stock_actual || 0);
    const con = c.ultimo_conteo;
    if (con !== '' && con !== null && con !== undefined) {
      const conNum = Number(con);
      const denom = Math.max(Math.abs(conNum), 1);
      const diffPct = Math.abs(sis - conNum) / denom;
      if (diffPct > umbralDif) {
        bloqueos.push({
          codigo: 'G-01', severidad: 'BLOQUEO', sku: c.sku,
          detalle: 'Diferencia stock sistema (' + sis + ') vs conteo (' + conNum + ') = ' + Math.round(diffPct * 100) + '% (> ' + Math.round(umbralDif * 100) + '%). Conciliar antes de comprar.',
        });
      }
    } else if (/^MET-/.test(String(c.sku))) {
      bloqueos.push({
        codigo: 'G-02', severidad: 'ADVERTENCIA', sku: c.sku,
        detalle: 'Metal sin conteo físico registrado. Contar barras en piso antes de emitir pedido.',
      });
    }
  });

  valRows.forEach(function (v) {
    if (String(v.estado || '').toUpperCase() === 'PENDIENTE') {
      bloqueos.push({
        codigo: 'G-03', severidad: 'ADVERTENCIA', sku: v.sku, modelo: v.modelo_puerta,
        detalle: 'Receta ' + v.validacion_id + ' (' + v.modelo_puerta + ' / ' + v.sku + ') pendiente de aprobación del maestro.',
      });
    }
    if (v.sku && !catMap[String(v.sku).toUpperCase()]) {
      bloqueos.push({
        codigo: 'G-05', severidad: 'BLOQUEO', sku: v.sku,
        detalle: 'SKU ' + v.sku + ' en receta no existe en Catalogo. Crearlo antes de pedir.',
      });
    }
  });

  puertas.forEach(function (p) {
    const est = String(p.estado || '').toLowerCase();
    if (!/programad|por fabricar/.test(est) || /confirmaci[oó]n/.test(est)) return;
    if (!p.medidas || !p.cerradura) {
      bloqueos.push({
        codigo: 'G-04', severidad: 'BLOQUEO', puerta_sku: p.sku_puerta,
        detalle: 'Puerta ' + p.sku_puerta + ' (' + (p.cliente || '') + ') sin medidas o cerradura definida. Excluida de la solicitud.',
      });
    }
  });

  polRows.forEach(function (pol) {
    if (Number(pol.precio_unit_sin_iva || 0) <= 0) {
      bloqueos.push({
        codigo: 'G-09', severidad: 'ADVERTENCIA', sku: pol.sku,
        detalle: 'SKU ' + pol.sku + ' tiene precio unitario $0 en Politica_SKU.',
      });
    }
  });

  return {
    total: bloqueos.length,
    bloqueos_criticos: bloqueos.filter(function (b) { return b.severidad === 'BLOQUEO'; }).length,
    advertencias: bloqueos.filter(function (b) { return b.severidad === 'ADVERTENCIA'; }).length,
    items: bloqueos,
  };
}

function handleToleranciaGet_(params) {
  const P = fcParams_();
  const polRows = listEntity_('politica_sku', { pageSize: 1000 }).rows;
  const errRows = listEntity_('control_error', { pageSize: 2000 }).rows.filter(function (r) {
    return String(r.ajuste_regla || '').indexOf('[EJEMPLO') === -1;
  });

  const targetPols = (params && params.sku)
    ? polRows.filter(function (r) { return String(r.sku).toUpperCase() === String(params.sku).toUpperCase(); })
    : polRows;

  const res = targetPols.map(function (pol) {
    const skuU = String(pol.sku).toUpperCase();
    const hist = errRows.filter(function (e) { return String(e.sku).toUpperCase() === skuU; }).slice(-8);
    const errPcts = hist.map(function (e) { return Number(e.error_pct || 0); });
    const faltRec = hist.slice(-2).filter(function (e) { return String(e.estado || '').toUpperCase() === 'FALTANTE'; }).length;
    let sobrConsec = 0;
    for (let i = hist.length - 1; i >= 0; i--) {
      if (Number(hist[i].error_pct || 0) > 0.30) sobrConsec++; else break;
    }
    return calcularToleranciaPure_(skuU, pol.cubeta, errPcts, pol.dias_colchon, faltRec, sobrConsec, P);
  });

  return { total: res.length, items: res };
}

function handleSolicitudGenerar_(params, user, requestId) {
  const semanaIso = (params && params.semana_iso) || (params && params.semana) || Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, "yyyy-'W'ww");
  const sede = validarTallerCanonico_((params && params.sede) || 'Sonsonate');
  const ronda = Number((params && params.ronda) || 1);
  const P = fcParams_();

  const ctx = fcBuildContext_();
  const catMap = {}; ctx.catalog.forEach(function (c) { catMap[String(c.sku).toUpperCase()] = c; });
  const polMap = {}; listEntity_('politica_sku', { pageSize: 1000 }).rows.forEach(function (p) { polMap[String(p.sku).toUpperCase()] = p; });
  const bomRows = fcRead_('bom').rows;
  const puertas = listEntity_('agenda_puertas', { pageSize: 5000 }).rows;

  const puertasValidas = [];
  const puertasExcluidas = [];
  puertas.forEach(function (pt) {
    const est = String(pt.estado || '').toLowerCase();
    if (!/programad|por fabricar/.test(est) || /confirmaci[oó]n/.test(est)) return;
    if (sede !== 'Todos' && pt.taller && normalizarTaller_(pt.taller) !== sede) return;
    if (!pt.medidas) {
      puertasExcluidas.push(pt.sku_puerta);
      return;
    }
    puertasValidas.push(pt);
  });

  const demandaPorSku = {};
  const puertasPorSku = {};

  // SDD-016 Fase 3: Leer líneas confirmadas de Req_Metales por puerta como fuente prioritaria sobre BOM
  const reqMetalesByPuerta = {};
  try {
    const reqRows = readReqSheetObjects_('Req_Metales');
    reqRows.forEach(function (rm) {
      if (String(rm.estado || '').toUpperCase() === 'ANULADA') return;
      if (String(rm.confirmada || '').toUpperCase() !== 'SI') return;
      const pid = String(rm.puerta_id || '').trim();
      const s = String(rm.sku || '').trim().toUpperCase();
      if (!pid || !s || s === 'NUEVO') return;
      (reqMetalesByPuerta[pid] = reqMetalesByPuerta[pid] || []).push(rm);
    });
  } catch (e) {}

  puertasValidas.forEach(function (pt) {
    const mod = String(pt.modelo || '').trim().toUpperCase();
    const unid = Math.max(1, Number(pt.unidades || 1));
    const skusPropios = {};

    // 1) Prioridad: líneas confirmadas en Req_Metales para esta puerta (SDD-016 §8 Fase 3)
    const reqConfirmados = reqMetalesByPuerta[String(pt.sku_puerta || '').trim()] || [];
    reqConfirmados.forEach(function (rm) {
      const s = String(rm.sku || '').trim().toUpperCase();
      const q = Number(rm.cantidad || 0);
      if (q > 0) {
        skusPropios[s] = true;
        demandaPorSku[s] = (demandaPorSku[s] || 0) + q;
        (puertasPorSku[s] = puertasPorSku[s] || []).push(pt.sku_puerta);
      }
    });

    // 2) Fallback: BOM_Puertas para SKUs no cubiertos explícitamente por Req_Metales
    bomRows.filter(function (b) { return String(b.modelo || '').trim().toUpperCase() === mod; }).forEach(function (b) {
      const s = String(b.sku || '').toUpperCase();
      if (skusPropios[s]) return;
      skusPropios[s] = true;
      const q = unid * Number(b.cantidad_por_puerta || 0);
      if (q > 0) {
        demandaPorSku[s] = (demandaPorSku[s] || 0) + q;
        (puertasPorSku[s] = puertasPorSku[s] || []).push(pt.sku_puerta);
      }
    });
    bomRows.filter(function (b) { return String(b.modelo || '').trim() === '*'; }).forEach(function (b) {
      const s = String(b.sku || '').toUpperCase();
      if (skusPropios[s]) return;
      const q = unid * Number(b.cantidad_por_puerta || 0);
      if (q > 0) {
        demandaPorSku[s] = (demandaPorSku[s] || 0) + q;
        (puertasPorSku[s] = puertasPorSku[s] || []).push(pt.sku_puerta);
      }
    });
  });

  const forecastAll = fcComputeAll_(ctx, false);
  const lineasCalculadas = [];
  const skusAgregados = {};

  const tolList = handleToleranciaGet_({}).items;
  const tolMap = {}; tolList.forEach(function (t) { tolMap[t.sku] = t; });

  Object.keys(demandaPorSku).forEach(function (sku) {
    skusAgregados[sku] = true;
    const cat = catMap[sku] || {};
    if (isSkuInactivoSDD015_(cat)) return;
    const pol = polMap[sku] || {};
    const ver = cat.sku ? fcVerifiedStock_(cat, ctx.movsBySku[sku], ctx.comprasBySku[sku]) : { stock: 0 };
    const enTrans = fcPendingReceipts_(ctx.comprasBySku[sku], Number(P.LEAD_TIME_DEFAULT || 2), P.DIAS_MODO)
      .reduce(function (a, p) { return a + p.cantidad; }, 0);
    const demBruta = demandaPorSku[sku];
    const esMetal = /^MET-/.test(sku);
    const factorRonda = (esMetal && ronda === 1) ? sddParam_(P, 'RONDA1_PCT') : 1;
    const nn = Math.max(0, demBruta * factorRonda - ver.stock - enTrans);
    const mult = Math.max(1, Number(pol.multiplo_compra || 1));
    const cantPedir = nn > 0 ? Math.ceil(nn / mult) * mult : 0;
    if (cantPedir <= 0) return;

    const tol = tolMap[sku] ? tolMap[sku].banda_pct : (esMetal ? 0.50 : 0);
    lineasCalculadas.push({
      sku: sku,
      descripcion: cat.descripcion || pol.descripcion || sku,
      unidad: cat.unidad || 'unidad',
      origen_demanda: /^HER-/.test(sku) ? 'FICHA' : 'BOM',
      cant_calculada: fcRound_(nn, 2),
      cant_solicitada: cantPedir,
      rango_min: Math.max(0, Math.floor(cantPedir * (1 - tol))),
      rango_max: Math.ceil(cantPedir * (1 + tol)),
      tolerancia_pct: tol,
      puertas_ref: (puertasPorSku[sku] || []).join(', '),
      cubeta: pol.cubeta || 'A_POR_PUERTA',
      stock_conciliado: fcRound_(ver.stock, 2),
      en_transito: fcRound_(enTrans, 2),
    });
  });

  forecastAll.forEach(function (fcItem) {
    const sku = String(fcItem.sku).toUpperCase();
    if (skusAgregados[sku] || !(fcItem.cantidad_sugerida > 0)) return;
    const pol = polMap[sku] || {};
    const tol = tolMap[sku] ? tolMap[sku].banda_pct : 0.40;
    const cant = fcItem.cantidad_sugerida;
    lineasCalculadas.push({
      sku: sku,
      descripcion: fcItem.descripcion || sku,
      unidad: fcItem.unidad || 'unidad',
      origen_demanda: 'CONSUMO',
      cant_calculada: cant,
      cant_solicitada: cant,
      rango_min: Math.max(0, Math.floor(cant * (1 - tol))),
      rango_max: Math.ceil(cant * (1 + tol)),
      tolerancia_pct: tol,
      puertas_ref: '',
      cubeta: pol.cubeta || 'B_MIN_MAX',
      stock_conciliado: fcItem.stock_fisico,
      en_transito: fcItem.recepciones_pendientes || 0,
    });
  });

  const bloqRes = handleCalidadBloqueos_({});
  const confianza = bloqRes.bloqueos_criticos > 0 ? 'BAJA' : (bloqRes.advertencias > 0 ? 'MEDIA' : 'ALTA');

  const yearSuffix = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yy');
  const seq = nextCorrelative_('SOL_' + yearSuffix, 'SOL-' + yearSuffix, 3);
  const solId = (typeof seq === 'object' && seq.formatted) ? seq.formatted : String(seq);
  const nowStr = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');

  const cabPayload = {
    sol_id: solId,
    fecha: fcToday_(),
    semana_iso: semanaIso,
    sede: sede,
    estado: 'BORRADOR',
    creada_por: (user && user.username) || 'sistema',
    aprobada_por: '',
    confianza: confianza,
    bloqueos: bloqRes.bloqueos_criticos + ' críticos, ' + bloqRes.advertencias + ' advertencias',
    nota: 'Puertas: ' + puertasValidas.length + ' | Excluidas: ' + puertasExcluidas.length + ' | Ronda ' + ronda,
    uid: 'SOL-' + Utilities.getUuid().substring(0, 8),
    updated_at: nowStr,
  };
  createRow_('solicitudes_cab', cabPayload, user, requestId);

  lineasCalculadas.forEach(function (lin, idx) {
    createRow_('solicitudes_det', Object.assign({}, lin, {
      sol_id: solId,
      linea: idx + 1,
      cant_recibida: 0,
      estado_linea: 'PENDIENTE',
      uid: 'SDET-' + Utilities.getUuid().substring(0, 8),
    }), user, requestId ? requestId + '_s' + idx : null);
  });

  return {
    ok: true,
    sol_id: solId,
    confianza: confianza,
    puertas_incluidas: puertasValidas.length,
    puertas_excluidas: puertasExcluidas,
    lineas_creadas: lineasCalculadas.length,
    bloqueos: bloqRes,
    lineas: lineasCalculadas,
  };
}

function handleSolicitudList_(params) {
  const cabs = listEntity_('solicitudes_cab', params || { pageSize: 200 }).rows;
  const dets = listEntity_('solicitudes_det', { pageSize: 5000 }).rows;
  const rows = cabs.map(function (c) {
    const ls = dets.filter(function (d) { return d.sol_id === c.sol_id; });
    return Object.assign({}, c, { total_lineas: ls.length, lineas: ls });
  });
  return { total: rows.length, rows: rows };
}

function handleSolicitudGet_(params) {
  if (!params || !params.sol_id) throw appError_('VALIDATION', 'Debe indicar sol_id.');
  const cab = getByPk_('solicitudes_cab', params.sol_id);
  const dets = listEntity_('solicitudes_det', { filters: { sol_id: { eq: params.sol_id } }, pageSize: 500 }).rows;
  return Object.assign({}, cab, { lineas: dets });
}

function handleSolicitudUpdate_(params, user, requestId) {
  if (!params || !params.sol_id) throw appError_('VALIDATION', 'Debe indicar sol_id.');
  const changes = Object.assign({}, params.changes || {}, {
    updated_at: Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss'),
  });
  return updateByPk_('solicitudes_cab', params.sol_id, changes, user, requestId);
}

function handleSolicitudAprobar_(params, user, requestId) {
  if (!params || !params.sol_id) throw appError_('VALIDATION', 'Debe indicar sol_id para aprobar.');
  return handleSolicitudUpdate_({
    sol_id: params.sol_id,
    changes: { estado: 'APROBADA', aprobada_por: (user && user.username) || 'admin' },
  }, user, requestId);
}

function handleSolicitudEnviar_(params, user, requestId) {
  if (!params || !params.sol_id) throw appError_('VALIDATION', 'Debe indicar sol_id para enviar.');
  return handleSolicitudUpdate_({
    sol_id: params.sol_id,
    changes: { estado: 'ENVIADA' },
  }, user, requestId);
}

function handleRecepcionRegistrarSolicitud_(params, user, requestId) {
  if (!params || !params.sol_id || !Array.isArray(params.lineas) || !params.lineas.length) {
    throw appError_('VALIDATION', 'Requiere sol_id y lineas[] con { sku, cant_recibida }.');
  }
  const sol = handleSolicitudGet_({ sol_id: params.sol_id });
  const results = [];

  params.lineas.forEach(function (lin, idx) {
    const qRec = Number(lin.cant_recibida || 0);
    if (qRec <= 0) return;
    const detMatch = (sol.lineas || []).find(function (d) {
      return String(d.sku).toUpperCase() === String(lin.sku).toUpperCase();
    });
    const recRes = handleRecepcionesCreate_({
      oc_id: params.sol_id,
      sku: lin.sku,
      cant_recibida: qRec,
      taller: sol.sede || 'Bodega',
      precio_neto_unit: lin.precio_neto_unit || 0,
      observaciones: 'Recepción contra solicitud ' + params.sol_id,
    }, user, requestId ? requestId + '_r' + idx : null);

    if (detMatch) {
      const nuevaRec = Number(detMatch.cant_recibida || 0) + qRec;
      const estadoLin = nuevaRec >= Number(detMatch.cant_solicitada || 0) ? 'COMPLETA' : 'PARCIAL';
      updateRowByIndex_('solicitudes_det', detMatch._rowNumber, {
        cant_recibida: nuevaRec,
        estado_linea: estadoLin,
      }, user, null);
    }
    results.push(recRes);
  });

  const solPost = handleSolicitudGet_({ sol_id: params.sol_id });
  const todasCompletas = solPost.lineas.length > 0 && solPost.lineas.every(function (d) { return d.estado_linea === 'COMPLETA'; });
  handleSolicitudUpdate_({
    sol_id: params.sol_id,
    changes: { estado: todasCompletas ? 'CERRADA' : 'RECIBIDA PARCIAL' },
  }, user, null);

  return { ok: true, sol_id: params.sol_id, recepciones: results.length, estado: todasCompletas ? 'CERRADA' : 'RECIBIDA PARCIAL' };
}

function handleControlCerrarSemana_(params, user, requestId) {
  const semanaIso = (params && params.semana_iso) || (params && params.semana) || Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, "yyyy-'W'ww");
  const ctx = fcBuildContext_();
  const polRows = listEntity_('politica_sku', { pageSize: 1000 }).rows;
  const errExist = listEntity_('control_error', { pageSize: 2000 }).rows;
  const existKey = {};
  errExist.forEach(function (e) { existKey[String(e.semana) + '|' + String(e.sku).toUpperCase()] = true; });

  const desde7 = fcAddDays_(ctx.hoy, -7);
  const compras7 = ctx.compras.filter(function (c) { return String(c.fecha || '') >= desde7; });
  const movs7 = ctx.movs.filter(function (m) { return String(m.fecha || '') >= desde7 && m.tipo.indexOf('Salida') === 0; });

  const creados = [];
  polRows.forEach(function (pol) {
    const skuU = String(pol.sku).toUpperCase();
    if (existKey[semanaIso + '|' + skuU]) return;
    const compReal = compras7.filter(function (c) { return String(c.sku).toUpperCase() === skuU; })
      .reduce(function (a, c) { return a + Number(c.cant_recibida || 0); }, 0);
    const consReal = movs7.filter(function (m) { return String(m.sku).toUpperCase() === skuU; })
      .reduce(function (a, m) { return a + Number(m.cantidad || 0); }, 0);
    if (compReal === 0 && consReal === 0) return;

    const cat = ctx.catalog.find(function (c) { return String(c.sku).toUpperCase() === skuU; }) || {};
    const ver = cat.sku ? fcVerifiedStock_(cat, ctx.movsBySku[skuU], ctx.comprasBySku[skuU]) : { stock: 0 };
    const stockIni = Math.max(0, ver.stock - compReal + consReal);

    const r = handleControlErrorCreate_({
      semana: semanaIso,
      sku: skuU,
      descripcion: pol.descripcion || cat.descripcion || skuU,
      stock_inicial: fcRound_(stockIni, 2),
      compra_sugerida: 0,
      comprado_real: fcRound_(compReal, 2),
      consumido_salidas: fcRound_(consReal, 2),
      stock_min_objetivo: Number(cat.stock_minimo || 0),
      costo_unit_sin_iva: Number(pol.precio_unit_sin_iva || cat.costo_valoracion || 0),
      ajuste_regla: 'Cierre automático ' + semanaIso,
    }, user, null);
    creados.push(r.row);
  });

  const fbRes = fcRunWeeklyFeedback_(ctx);
  const tolPropuestas = handleToleranciaGet_({}).items.filter(function (t) {
    return t.colchon_propuesto !== t.colchon_actual || t.alerta_sesgo;
  });

  return {
    ok: true,
    semana_iso: semanaIso,
    control_error_creados: creados.length,
    forecast_feedback: fbRes,
    propuestas_tolerancia: tolPropuestas,
  };
}

function setupV44Sheets_() {
  const ss = getSpreadsheet_();
  const defs = [
    {
      name: 'Solicitudes_Cab',
      headers: ['sol_id', 'fecha', 'semana_iso', 'sede', 'estado', 'creada_por', 'aprobada_por', 'confianza', 'bloqueos', 'nota', 'uid', 'updated_at'],
    },
    {
      name: 'Solicitudes_Det',
      headers: ['sol_id', 'linea', 'sku', 'descripcion', 'unidad', 'origen_demanda', 'cant_calculada', 'cant_solicitada', 'rango_min', 'rango_max', 'tolerancia_pct', 'puertas_ref', 'cubeta', 'stock_conciliado', 'en_transito', 'cant_recibida', 'estado_linea', 'uid'],
    },
    {
      name: 'BOM_Observaciones',
      headers: ['obs_id', 'modelo', 'sku', 'puerta_sku', 'cantidad_real', 'm2', 'fecha', 'valida', 'motivo_descarte'],
    },
  ];
  const created = [];
  defs.forEach(function (d) {
    if (!ss.getSheetByName(d.name)) {
      const sh = ss.insertSheet(d.name);
      sh.getRange(1, 1, 1, d.headers.length).setValues([d.headers]);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, d.headers.length).setFontWeight('bold');
      created.push(d.name);
    }
  });
  return created;
}



/* ========================================================================== *
 * SECCIÓN 13: SDD-015 — CICLO DE VIDA DE SKU (BAJA LÓGICA, SUSTITUCIÓN Y FUSIÓN)
 * ========================================================================== */

const SDD015_LIFECYCLE_HEADERS = [
  'Activo',
  'Estado Ciclo',
  'Sustituido Por',
  'Motivo Baja',
  'Fecha Baja',
  'Baja Por',
];

const SDD015_REF_SHEETS = [
  // Transaccionales
  { group: 'Transaccionales', sheet: 'Compras', headerRow: 1, skuCols: ['SKU'], mode: 'reassign' },
  { group: 'Transaccionales', sheet: 'MOVIMIENTOSInsumosOperativo', headerRow: 1, skuCols: ['SKU'], mode: 'reassign' },
  { group: 'Transaccionales', sheet: 'InsumosInstaladores', headerRow: 1, skuCols: ['Código SKU', 'SKU'], mode: 'reassign' },
  { group: 'Transaccionales', sheet: 'RecepcionesBodega', headerRow: 1, skuCols: ['SKU'], mode: 'reassign' },
  { group: 'Transaccionales', sheet: 'PrestamosEquipos', headerRow: 1, skuCols: ['SKU Equipo', 'SKU'], mode: 'reassign' },
  // Abastecimiento
  { group: 'Abastecimiento', sheet: 'Cotizaciones_Detalle', headerRow: 1, skuCols: ['SKU'], mode: 'reassign' },
  { group: 'Abastecimiento', sheet: 'Solicitudes_Det', headerRow: 1, skuCols: ['sku', 'SKU'], mode: 'reassign' },
  { group: 'Abastecimiento', sheet: 'OrdenesCompra', headerRow: 1, skuCols: ['SKU', 'sku'], mode: 'reassign' },
  // Recetas y Políticas
  { group: 'Recetas y Políticas', sheet: 'BOM_Puertas', headerRow: 1, skuCols: ['sku', 'SKU'], mode: 'consolidate_bom', keyCols: ['modelo', 'Modelo Puerta'] },
  { group: 'Recetas y Políticas', sheet: 'Validacion_BOM_Maestro', headerRow: 1, skuCols: ['SKU', 'sku'], mode: 'consolidate_bom', keyCols: ['Modelo Puerta', 'modelo_puerta'] },
  { group: 'Recetas y Políticas', sheet: 'Politica_SKU', headerRow: 1, skuCols: ['SKU', 'sku'], mode: 'dedupe_single' },
  // Precios y Mapeo
  { group: 'Precios y Mapeo', sheet: 'Precios_Proveedor', headerRow: 1, skuCols: ['SKU Interno', 'SKU'], mode: 'dedupe_pair', keyCols: ['Proveedor'] },
  { group: 'Precios y Mapeo', sheet: 'Metales_Precios_Ref', headerRow: 1, skuCols: ['SKU'], mode: 'dedupe_single' },
  { group: 'Precios y Mapeo', sheet: 'Equivalencias', headerRow: 3, skuCols: ['SKU Catálogo', 'SKU'], mode: 'reassign' },
  // Forecast y Error
  { group: 'Forecast y Error', sheet: 'Forecast_Config', headerRow: 1, skuCols: ['sku', 'SKU'], mode: 'dedupe_single' },
  { group: 'Forecast y Error', sheet: 'Consumption_Observations', headerRow: 1, skuCols: ['sku', 'SKU'], mode: 'reassign' },
  { group: 'Forecast y Error', sheet: 'Consumption_Learning', headerRow: 1, skuCols: ['sku', 'SKU'], mode: 'dedupe_single' },
  { group: 'Forecast y Error', sheet: 'Control_Error_Compras', headerRow: 1, skuCols: ['SKU', 'sku'], mode: 'reassign' },
];

function isSkuInactivoSDD015_(cat) {
  if (!cat) return false;
  const activo = String(cat.activo || 'SI').trim().toUpperCase();
  const ciclo = String(cat.estado_ciclo || 'ACTIVO').trim().toUpperCase();
  if (activo === 'NO' || activo === 'FALSE' || activo === '0') return true;
  return ciclo === 'INACTIVO' || ciclo === 'DESCONTINUADO' || ciclo === 'ARCHIVADO';
}

function getSkuPrefixFamily_(sku) {
  const m = String(sku || '').trim().toUpperCase().match(/^([A-Z]+)-/);
  return m ? m[1] : '';
}

function sdd015ColLetter_(colNum) {
  let temp = '';
  let n = colNum;
  while (n > 0) {
    const rem = (n - 1) % 26;
    temp = String.fromCharCode(65 + rem) + temp;
    n = Math.floor((n - 1) / 26);
  }
  return temp;
}

/**
 * Inicializa las 6 columnas de ciclo de vida en la hoja Catalogo (Fila 3)
 * y garantiza que los SKUs existentes tengan Activo='SI' y Estado Ciclo='ACTIVO'.
 */
function setupSDD015CatalogoLifecycle_() {
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('Catalogo');
  if (!sh) return { ok: false, reason: 'No existe hoja Catalogo' };

  const headerRow = SCHEMA.catalogo.headerRow;
  const firstRow = SCHEMA.catalogo.firstRow;
  let lastCol = Math.max(1, sh.getLastColumn());
  const headers = sh.getRange(headerRow, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });

  const addedCols = [];
  SDD015_LIFECYCLE_HEADERS.forEach(function (hName) {
    if (headers.indexOf(hName) === -1) {
      lastCol += 1;
      sh.getRange(headerRow, lastCol).setValue(hName).setFontWeight('bold');
      headers.push(hName);
      addedCols.push(hName);
    }
  });

  const cols = headerMap_(sh, headerRow);
  const colSku = cols['SKU'];
  const colActivo = cols['Activo'];
  const colEstadoCiclo = cols['Estado Ciclo'];
  const lastRow = sh.getLastRow();
  let initializedRows = 0;

  if (lastRow >= firstRow && colSku && colActivo && colEstadoCiclo) {
    const numRows = lastRow - firstRow + 1;
    const skuVals = sh.getRange(firstRow, colSku, numRows, 1).getValues();
    const actVals = sh.getRange(firstRow, colActivo, numRows, 1).getValues();
    const estVals = sh.getRange(firstRow, colEstadoCiclo, numRows, 1).getValues();
    let changed = false;

    for (let i = 0; i < numRows; i++) {
      const sku = String(skuVals[i][0] || '').trim();
      if (!sku || sku.toUpperCase().indexOf('TOTAL') === 0) continue;
      if (!String(actVals[i][0] || '').trim()) {
        actVals[i][0] = 'SI';
        changed = true;
        initializedRows += 1;
      }
      if (!String(estVals[i][0] || '').trim()) {
        estVals[i][0] = String(actVals[i][0]).toUpperCase() === 'NO' ? 'INACTIVO' : 'ACTIVO';
        changed = true;
      }
    }

    if (changed) {
      sh.getRange(firstRow, colActivo, numRows, 1).setValues(actVals);
      sh.getRange(firstRow, colEstadoCiclo, numRows, 1).setValues(estVals);
    }

    // SDD-015 §2.2: Prioridad de Estado Ciclo en ESTADO y COMPRA SUGERIDA = 0 si Activo = "NO"
    const colEstadoCalc = cols['ESTADO'];
    const colCompraSug = cols['COMPRA SUGERIDA'];
    const actLetter = sdd015ColLetter_(colActivo);
    const estCicloLetter = sdd015ColLetter_(colEstadoCiclo);

    if (colEstadoCalc && addedCols.length > 0) {
      const fVals = sh.getRange(firstRow, colEstadoCalc, numRows, 1).getFormulas();
      for (let i = 0; i < numRows; i++) {
        const f = String(fVals[i][0] || '').trim();
        const rNum = firstRow + i;
        if (f && f.indexOf(actLetter + rNum) === -1) {
          const inner = f.charAt(0) === '=' ? f.substring(1) : f;
          fVals[i][0] = '=IF(' + actLetter + rNum + '="NO",IF(' + estCicloLetter + rNum + '<>"",' + estCicloLetter + rNum + ',"INACTIVO"),' + inner + ')';
        }
      }
      sh.getRange(firstRow, colEstadoCalc, numRows, 1).setFormulas(fVals);
    }

    if (colCompraSug && addedCols.length > 0) {
      const cVals = sh.getRange(firstRow, colCompraSug, numRows, 1).getFormulas();
      for (let i = 0; i < numRows; i++) {
        const f = String(cVals[i][0] || '').trim();
        const rNum = firstRow + i;
        if (f && f.indexOf(actLetter + rNum) === -1) {
          const inner = f.charAt(0) === '=' ? f.substring(1) : f;
          cVals[i][0] = '=IF(' + actLetter + rNum + '="NO",0,' + inner + ')';
        }
      }
      sh.getRange(firstRow, colCompraSug, numRows, 1).setFormulas(cVals);
    }
  }

  return {
    ok: true,
    added_columns: addedCols,
    initialized_rows: initializedRows,
  };
}

function findHeaderColIndex_(headers, candidates) {
  for (let c = 0; c < candidates.length; c++) {
    const target = String(candidates[c]).trim().toLowerCase();
    for (let i = 0; i < headers.length; i++) {
      const h = String(headers[i] || '').trim().toLowerCase();
      if (h === target || h.replace(/\s*\[auto\]\s*/i, '') === target) {
        return i + 1;
      }
    }
  }
  return -1;
}

/**
 * Inspecciona referencias de un SKU en las 14+ hojas dependientes y ejecuta
 * los pre-checks de seguridad B-01 a B-05 (SDD-015 §3 y §5).
 */
function inspectSkuRefsAndBlocks_(sku) {
  const skuUpper = String(sku || '').trim().toUpperCase();
  if (!skuUpper) throw appError_('VALIDATION', 'Debe indicar un SKU válido.');

  const catItem = getByPk_('catalogo', skuUpper);
  const ss = getSpreadsheet_();
  const porHoja = [];
  let totalRefs = 0;
  let bomRefsCount = 0;
  const openDocs = [];
  const openLoans = [];

  // Mapas de cabeceras abiertas para B-02
  const openCotIds = {};
  try {
    const cotCab = listEntity_('cotizaciones_cabecera', { pageSize: 5000 }).rows;
    cotCab.forEach(function (c) {
      const est = String(c.estado || '').trim().toUpperCase();
      if (est === 'BORRADOR' || est === 'ENVIADA' || est === 'PENDIENTE') {
        openCotIds[String(c.cot_id || '').trim().toUpperCase()] = est;
      }
    });
  } catch (e) {}

  const openSolIds = {};
  try {
    const solCab = listEntity_('solicitudes_cab', { pageSize: 5000 }).rows;
    solCab.forEach(function (s) {
      const est = String(s.estado || '').trim().toUpperCase();
      if (est === 'BORRADOR' || est === 'APROBADA' || est === 'ENVIADA' || est === 'PENDIENTE' || est === 'PARCIAL') {
        openSolIds[String(s.sol_id || '').trim().toUpperCase()] = est;
      }
    });
  } catch (e) {}

  SDD015_REF_SHEETS.forEach(function (refDef) {
    const sh = ss.getSheetByName(refDef.sheet);
    if (!sh) return;
    const lastRow = sh.getLastRow();
    if (lastRow <= refDef.headerRow) return;
    const lastCol = Math.max(1, sh.getLastColumn());
    const headers = sh.getRange(refDef.headerRow, 1, 1, lastCol).getValues()[0];
    const skuColIdx = findHeaderColIndex_(headers, refDef.skuCols);
    if (skuColIdx === -1) return;

    const numRows = lastRow - refDef.headerRow;
    const data = sh.getRange(refDef.headerRow + 1, 1, numRows, lastCol).getValues();
    let count = 0;

    const colEstado = findHeaderColIndex_(headers, ['Estado', 'estado', 'estado_linea']);
    const colDocId = findHeaderColIndex_(headers, ['Cot ID', 'cot_id', 'sol_id', 'OC ID', 'oc_id', 'ID', 'id']);
    const colPend = findHeaderColIndex_(headers, ['Pendiente', 'cant_pendiente', 'Devuelto']);

    for (let i = 0; i < data.length; i++) {
      const val = String(data[i][skuColIdx - 1] || '').trim().toUpperCase();
      if (val !== skuUpper) continue;
      count += 1;

      // B-02: Documentos abiertos
      if (refDef.sheet === 'Cotizaciones_Detalle' && colDocId !== -1) {
        const cid = String(data[i][colDocId - 1] || '').trim().toUpperCase();
        if (cid && openCotIds[cid]) {
          openDocs.push({ tipo: 'COTIZACION', id: cid, estado: openCotIds[cid], hoja: refDef.sheet });
        }
      } else if (refDef.sheet === 'Solicitudes_Det' && colDocId !== -1) {
        const sid = String(data[i][colDocId - 1] || '').trim().toUpperCase();
        if (sid && openSolIds[sid]) {
          openDocs.push({ tipo: 'SOLICITUD', id: sid, estado: openSolIds[sid], hoja: refDef.sheet });
        }
      } else if (refDef.sheet === 'OrdenesCompra') {
        const est = colEstado !== -1 ? String(data[i][colEstado - 1] || '').trim().toUpperCase() : '';
        if (est === 'EMITIDA' || est === 'PARCIAL' || est === 'ABIERTA' || est === 'BORRADOR') {
          const oid = colDocId !== -1 ? String(data[i][colDocId - 1] || '').trim() : ('OC-R' + (refDef.headerRow + 1 + i));
          openDocs.push({ tipo: 'ORDEN_COMPRA', id: oid, estado: est, hoja: refDef.sheet });
        }
      }

      // B-03: Préstamo activo sin devolver
      if (refDef.sheet === 'PrestamosEquipos') {
        const est = colEstado !== -1 ? String(data[i][colEstado - 1] || '').trim().toUpperCase() : '';
        const pendVal = colPend !== -1 ? Number(data[i][colPend - 1] || 0) : 0;
        if (est === 'PRESTADO' || est === 'ACTIVO' || est === 'PARCIAL' || est === 'PENDIENTE' || pendVal > 0) {
          const pid = colDocId !== -1 ? String(data[i][colDocId - 1] || '').trim() : ('PREST-R' + (refDef.headerRow + 1 + i));
          openLoans.push({ id: pid, estado: est || 'PENDIENTE' });
        }
      }
    }

    if (count > 0) {
      totalRefs += count;
      if (refDef.sheet === 'BOM_Puertas' || refDef.sheet === 'Validacion_BOM_Maestro') {
        bomRefsCount += count;
      }
      porHoja.push({
        grupo: refDef.group,
        hoja: refDef.sheet,
        registros: count,
      });
    }
  });

  // Deduplicar openDocs por tipo+id
  const uniqueOpenDocs = [];
  const seenDoc = {};
  openDocs.forEach(function (d) {
    const k = d.tipo + ':' + d.id;
    if (!seenDoc[k]) {
      seenDoc[k] = true;
      uniqueOpenDocs.push(d);
    }
  });

  const bloqueos = [];
  const stockActual = Number(catItem.stock_actual || 0);
  const pmpActual = Number(catItem.pmp || catItem.precio_ref_neto || 0);

  // B-01
  if (/^GEN-/i.test(skuUpper)) {
    bloqueos.push({
      codigo: 'B-01',
      severidad: 'BLOQUEO',
      mensaje: 'Contenedor genérico GEN-*: no puede eliminarse, inactivarse ni fusionarse.',
    });
  }

  // B-02
  if (uniqueOpenDocs.length > 0) {
    bloqueos.push({
      codigo: 'B-02',
      severidad: 'BLOQUEO',
      mensaje: 'Tiene documentos abiertos pendientes (' + uniqueOpenDocs.map(function (d) { return d.id + ' [' + d.estado + ']'; }).join(', ') + '). Ciérralos o reasígnalos primero.',
      documentos: uniqueOpenDocs,
    });
  }

  // B-03
  if (/^EQU-/i.test(skuUpper) && openLoans.length > 0) {
    bloqueos.push({
      codigo: 'B-03',
      severidad: 'BLOQUEO',
      mensaje: 'Equipo con préstamo activo sin devolver (' + openLoans.map(function (l) { return l.id; }).join(', ') + '). Registra la devolución primero.',
      prestamos: openLoans,
    });
  }

  // B-04
  if (bomRefsCount > 0) {
    bloqueos.push({
      codigo: 'B-04',
      severidad: 'DECISION',
      mensaje: 'Está activo en ' + bomRefsCount + ' línea(s) de receta BOM (BOM_Puertas / Validacion_BOM_Maestro). Indica un sucesor para migrar la receta o confirma desactivar sin migrar.',
      bom_refs: bomRefsCount,
    });
  }

  // B-05
  if (stockActual !== 0) {
    bloqueos.push({
      codigo: 'B-05',
      severidad: 'ADVERTENCIA',
      mensaje: 'El SKU mantiene stock actual de ' + stockActual + ' ' + (catItem.unidad || 'u.') + '. Puedes permitir salidas hasta agotar existencia (0) o emitir Ajuste (-) por obsolescencia (solo admin).',
      stock_actual: stockActual,
      valor_estimado: Number((stockActual * pmpActual).toFixed(2)),
    });
  }

  const tieneBloqueoDuro = bloqueos.some(function (b) { return b.severidad === 'BLOQUEO'; });
  const puedeEliminar = !tieneBloqueoDuro && totalRefs === 0 && stockActual === 0;

  return {
    ok: true,
    sku: skuUpper,
    descripcion: catItem.descripcion || '',
    categoria: catItem.categoria || '',
    unidad: catItem.unidad || '',
    activo: String(catItem.activo || 'SI').toUpperCase(),
    estado_ciclo: String(catItem.estado_ciclo || 'ACTIVO').toUpperCase(),
    sustituido_por: catItem.sustituido_por || '',
    motivo_baja: catItem.motivo_baja || '',
    stock_actual: stockActual,
    pmp: pmpActual,
    total_refs: totalRefs,
    por_hoja: porHoja,
    bloqueos: bloqueos,
    tiene_bloqueo_duro: tieneBloqueoDuro,
    puede_eliminar: puedeEliminar,
    bom_refs: bomRefsCount,
    documentos_abiertos: uniqueOpenDocs,
    prestamos_activos: openLoans,
  };
}

function handleCatalogoCheckRefs_(params) {
  return inspectSkuRefsAndBlocks_(params && params.sku);
}

/**
 * Caso A — Eliminar SKU sin historial (catalogo.delete)
 * Limpia solo columnas de entrada sin deleteRow() para preservar fórmulas.
 */
function handleCatalogoDelete_(params, user, requestId) {
  const sku = String((params && params.sku) || '').trim().toUpperCase();
  const check = inspectSkuRefsAndBlocks_(sku);

  if (check.bloqueos.some(function (b) { return b.codigo === 'B-01'; })) {
    throw appError_('BLOCKED_B01', 'B-01: Los SKU genéricos GEN-* no pueden eliminarse.');
  }
  if (check.total_refs > 0) {
    const detalle = check.por_hoja.map(function (h) { return h.registros + ' en ' + h.hoja; }).join(', ');
    throw appError_('HAS_HISTORY', '409 HAS_HISTORY: No se puede eliminar ' + sku + ' porque tiene historial (' + detalle + '). Usa "Dar de baja" o "Fusionar".');
  }
  if (check.stock_actual !== 0) {
    throw appError_('HAS_STOCK', 'No se puede eliminar ' + sku + ' porque tiene stock actual (' + check.stock_actual + '). Debe estar en 0.');
  }

  const def = SCHEMA.catalogo;
  const sh = getSheet_(def.sheet);
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);

  try {
    const cols = headerMap_(sh, def.headerRow);
    const pkCol = cols[def.inputs[def.pk]];
    const lastRow = sh.getLastRow();
    const pkVals = sh.getRange(def.firstRow, pkCol, lastRow - def.firstRow + 1, 1).getValues();
    let targetRow = -1;
    for (let i = 0; i < pkVals.length; i++) {
      if (String(pkVals[i][0] || '').trim().toUpperCase() === sku) {
        targetRow = def.firstRow + i;
        break;
      }
    }
    if (targetRow === -1) throw appError_('NOT_FOUND', 'SKU no encontrado en Catálogo: ' + sku);

    const before = readRow_(sh, targetRow, cols, def);
    Object.keys(def.inputs).forEach(function (apiKey) {
      const colIdx = cols[def.inputs[apiKey]];
      if (colIdx) sh.getRange(targetRow, colIdx).clearContent();
    });
    SpreadsheetApp.flush();

    logAudit_(user, 'DELETE', 'catalogo', sku, before, null);
    touchVersion('catalogo');
    return { ok: true, deleted: true, sku: sku, clearedRow: targetRow };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Caso D — Inactivar sin sustituto (catalogo.inactivar)
 * Opcionalmente emite Ajuste (-) por obsolescencia (solo admin) y pasa directo a ARCHIVADO.
 */
function handleCatalogoInactivar_(params, user, requestId) {
  setupSDD015CatalogoLifecycle_();
  const sku = String((params && params.sku) || '').trim().toUpperCase();
  const motivo = String((params && params.motivo_baja) || 'OBSOLETO').trim();
  const bajaFisica = Boolean(params && params.baja_fisica_obsolescencia);
  const confirmarSinBom = Boolean(params && params.confirmar_eliminar_bom);

  const check = inspectSkuRefsAndBlocks_(sku);
  const hardBlocks = check.bloqueos.filter(function (b) { return b.severidad === 'BLOQUEO'; });
  if (hardBlocks.length > 0) {
    throw appError_('BLOCKED', hardBlocks.map(function (b) { return b.codigo + ': ' + b.mensaje; }).join(' | '));
  }
  if (check.bom_refs > 0 && !confirmarSinBom) {
    throw appError_('BLOCKED_B04', 'B-04: El SKU está activo en ' + check.bom_refs + ' línea(s) de receta BOM. Confirma continuar sin migrar o usa "Descontinuar con sucesor".');
  }

  let movAjuste = null;
  let stockRestante = check.stock_actual;
  const hoy = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');

  if (bajaFisica && check.stock_actual > 0) {
    if (!user || user.role !== 'admin') {
      throw appError_('FORBIDDEN', 'Solo el rol admin puede emitir Ajuste (-) por baja física de obsolescencia.');
    }
    movAjuste = createMovimiento_({
      fecha: hoy,
      tipo: 'Ajuste (-)',
      sku: sku,
      cantidad: check.stock_actual,
      taller_destino: 'Bodega',
      entregado_a: user.name || user.username || 'Admin',
      observaciones: 'SDD-015 Baja física por OBSOLESCENCIA (' + motivo + ')',
      ref_tipo: 'OBSOLESCENCIA',
      ref_id: 'BAJA-' + sku,
      omitir_puerta_admin: true,
      operation_id: requestId ? ('BAJA-OBS-' + requestId) : undefined,
    }, user, requestId);
    stockRestante = 0;
  }

  const nuevoEstadoCiclo = stockRestante <= 0 ? 'ARCHIVADO' : 'INACTIVO';
  const upd = updateByPk_('catalogo', sku, {
    activo: 'NO',
    estado_ciclo: nuevoEstadoCiclo,
    sustituido_por: '',
    motivo_baja: motivo,
    fecha_baja: hoy,
    baja_por: (user && user.username) || 'sistema',
  }, user, requestId);

  touchVersion('catalogo');
  touchVersion('inventario');
  return {
    ok: true,
    sku: sku,
    estado_ciclo: nuevoEstadoCiclo,
    activo: 'NO',
    ajuste_obsolescencia: movAjuste,
    row: upd.row,
  };
}

/**
 * Detecta ciclos de sustitución (A -> B -> A)
 */
function hasSubstitutionCycle_(origenSku, sucesorSku) {
  const catRows = listEntity_('catalogo', { pageSize: 5000 }).rows;
  const map = {};
  catRows.forEach(function (r) {
    if (r.sku) map[String(r.sku).trim().toUpperCase()] = String(r.sustituido_por || '').trim().toUpperCase();
  });
  let curr = String(sucesorSku || '').trim().toUpperCase();
  const visited = {};
  visited[String(origenSku || '').trim().toUpperCase()] = true;
  while (curr) {
    if (visited[curr]) return true;
    visited[curr] = true;
    curr = map[curr] || '';
  }
  return false;
}

/**
 * Caso C — Descontinuar con sucesor (catalogo.descontinuar)
 */
function handleCatalogoDescontinuar_(params, user, requestId) {
  setupSDD015CatalogoLifecycle_();
  const sku = String((params && params.sku) || '').trim().toUpperCase();
  const sucesor = String((params && (params.sustituido_por || params.sucesor)) || '').trim().toUpperCase();
  const motivo = String((params && params.motivo_baja) || 'SUSTITUIDO').trim();
  const migrarBom = Boolean(params && params.migrar_bom);
  const migrarPolitica = Boolean(params && params.migrar_politica);

  if (!sucesor) throw appError_('VALIDATION', 'Debe especificar el SKU sucesor (sustituido_por).');
  if (sku === sucesor) throw appError_('VALIDATION', 'El SKU sucesor no puede ser el mismo SKU.');

  const sucCat = getByPk_('catalogo', sucesor);
  if (isSkuInactivoSDD015_(sucCat)) {
    throw appError_('VALIDATION', 'El SKU sucesor ' + sucesor + ' debe estar ACTIVO.');
  }
  if (hasSubstitutionCycle_(sku, sucesor)) {
    throw appError_('CONFLICT', 'Ciclo de sustitución detectado entre ' + sku + ' y ' + sucesor + '.');
  }

  const check = inspectSkuRefsAndBlocks_(sku);
  const hardBlocks = check.bloqueos.filter(function (b) { return b.severidad === 'BLOQUEO'; });
  if (hardBlocks.length > 0) {
    throw appError_('BLOCKED', hardBlocks.map(function (b) { return b.codigo + ': ' + b.mensaje; }).join(' | '));
  }

  const migrated = { bom: 0, validacion_bom: 0, politica: 0 };
  if (migrarBom) {
    migrated.bom = reassignSheetSku_('BOM_Puertas', 1, ['sku', 'SKU'], sku, sucesor, 'consolidate_bom', ['modelo', 'Modelo Puerta']);
    migrated.validacion_bom = reassignSheetSku_('Validacion_BOM_Maestro', 1, ['SKU', 'sku'], sku, sucesor, 'consolidate_bom', ['Modelo Puerta', 'modelo_puerta']);
    touchVersion('bom');
  }
  if (migrarPolitica) {
    migrated.politica = reassignSheetSku_('Politica_SKU', 1, ['SKU', 'sku'], sku, sucesor, 'dedupe_single', []);
  }

  const hoy = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const nuevoEstadoCiclo = check.stock_actual <= 0 ? 'ARCHIVADO' : 'DESCONTINUADO';

  const upd = updateByPk_('catalogo', sku, {
    activo: 'NO',
    estado_ciclo: nuevoEstadoCiclo,
    sustituido_por: sucesor,
    motivo_baja: motivo,
    fecha_baja: hoy,
    baja_por: (user && user.username) || 'sistema',
  }, user, requestId);

  touchVersion('catalogo');
  return {
    ok: true,
    sku: sku,
    sustituido_por: sucesor,
    estado_ciclo: nuevoEstadoCiclo,
    migrated: migrated,
    row: upd.row,
  };
}

/**
 * Reactivar SKU (solo admin; no aplica a SKU fusionados por DUPLICADO_FUSION)
 */
function handleCatalogoReactivar_(params, user, requestId) {
  if (!user || user.role !== 'admin') {
    throw appError_('FORBIDDEN', 'Solo el rol admin puede reactivar SKUs.');
  }
  setupSDD015CatalogoLifecycle_();
  const sku = String((params && params.sku) || '').trim().toUpperCase();
  const item = getByPk_('catalogo', sku);

  if (String(item.motivo_baja || '').trim().toUpperCase() === 'DUPLICADO_FUSION') {
    throw appError_('FORBIDDEN', 'Un SKU archivado por fusión atómica (DUPLICADO_FUSION) no puede reactivarse porque su historial fue transferido a ' + (item.sustituido_por || 'su destino') + '.');
  }

  const upd = updateByPk_('catalogo', sku, {
    activo: 'SI',
    estado_ciclo: 'ACTIVO',
    sustituido_por: '',
    motivo_baja: '',
    fecha_baja: '',
    baja_por: '',
  }, user, requestId);

  touchVersion('catalogo');
  return { ok: true, sku: sku, estado_ciclo: 'ACTIVO', activo: 'SI', row: upd.row };
}

/**
 * Transición automática a ARCHIVADO cuando un SKU DESCONTINUADO/INACTIVO llega a stock 0
 */
function tryAutoArchiveSkuZeroStock_(sku, user) {
  try {
    const skuUpper = String(sku || '').trim().toUpperCase();
    const cat = getByPk_('catalogo', skuUpper);
    const ciclo = String(cat.estado_ciclo || 'ACTIVO').trim().toUpperCase();
    if (ciclo !== 'DESCONTINUADO' && ciclo !== 'INACTIVO') return;
    if (Number(cat.stock_actual || 0) > 0) return;

    const check = inspectSkuRefsAndBlocks_(skuUpper);
    if (check.documentos_abiertos && check.documentos_abiertos.length > 0) return;

    updateByPk_('catalogo', skuUpper, {
      activo: 'NO',
      estado_ciclo: 'ARCHIVADO',
    }, user || { username: 'sistema' }, null);
  } catch (e) {
    // Silencioso para no interrumpir movimiento principal
  }
}

/**
 * Calcula el PMP consolidado estimado a partir de Compras de uno o más SKUs
 */
function estimateConsolidatedPmp_(skus) {
  const targetSet = {};
  skus.forEach(function (s) { targetSet[String(s || '').trim().toUpperCase()] = true; });
  let totalQty = 0;
  let totalCost = 0;
  try {
    const compras = listEntity_('compras', { pageSize: 10000 }).rows;
    compras.forEach(function (c) {
      const s = String(c.sku || '').trim().toUpperCase();
      if (!targetSet[s]) return;
      const qty = Number(c.cant_recibida || c.cant_pedida || 0);
      const unit = Number(c.precio_unit_pagado || c.costo_neto_unit || 0);
      if (qty > 0 && unit > 0) {
        const isCcf = String(c.tipo_dte || '').toUpperCase().indexOf('CCF') !== -1 || c.tipo_dte === '03';
        const neto = isCcf ? (unit / 1.13) : unit;
        totalQty += qty;
        totalCost += qty * neto;
      }
    });
  } catch (e) {}
  return totalQty > 0 ? Number((totalCost / totalQty).toFixed(4)) : 0;
}

/**
 * Caso B Paso 1 — Vista previa de fusión (catalogo.mergePreview) · Solo admin
 */
function handleCatalogoMergePreview_(params, user) {
  if (!user || user.role !== 'admin') {
    throw appError_('FORBIDDEN', 'Solo el rol admin puede ejecutar fusiones de SKUs.');
  }
  const origen = String((params && params.origen) || '').trim().toUpperCase();
  const destino = String((params && params.destino) || '').trim().toUpperCase();

  if (!origen || !destino) throw appError_('VALIDATION', 'Debe especificar SKU origen y SKU destino.');
  if (origen === destino) throw appError_('VALIDATION', 'El SKU origen y el SKU destino deben ser distintos.');
  if (/^GEN-/i.test(origen) || /^GEN-/i.test(destino)) {
    throw appError_('BLOCKED_B01', 'B-01: Los SKUs genéricos GEN-* no pueden participar en una fusión.');
  }

  const catOrigen = getByPk_('catalogo', origen);
  const catDestino = getByPk_('catalogo', destino);
  if (isSkuInactivoSDD015_(catDestino)) {
    throw appError_('VALIDATION', 'El SKU destino ' + destino + ' debe estar ACTIVO.');
  }

  const checkOrigen = inspectSkuRefsAndBlocks_(origen);
  const bloqueos = checkOrigen.bloqueos.filter(function (b) { return b.severidad === 'BLOQUEO'; });
  const advertencias = [];

  // B-06: Unidades distintas
  const uOrig = String(catOrigen.unidad || '').trim().toLowerCase();
  const uDest = String(catDestino.unidad || '').trim().toLowerCase();
  if (uOrig && uDest && uOrig !== uDest) {
    advertencias.push({
      codigo: 'B-06-UNIDAD',
      severidad: 'ADVERTENCIA',
      mensaje: 'Unidades distintas: origen usa "' + catOrigen.unidad + '" y destino usa "' + catDestino.unidad + '". Verifica equivalencia antes de fusionar.',
    });
  }

  // B-06: Familias incompatibles (EQU-* vs no EQU-*)
  const famOrig = getSkuPrefixFamily_(origen);
  const famDest = getSkuPrefixFamily_(destino);
  if ((famOrig === 'EQU' && famDest !== 'EQU') || (famOrig !== 'EQU' && famDest === 'EQU')) {
    advertencias.push({
      codigo: 'B-06-FAMILIA',
      severidad: 'ADVERTENCIA',
      mensaje: 'Familias incompatibles (' + famOrig + ' vs ' + famDest + '): no mezcles equipos/herramientas con insumos consumibles.',
    });
  } else if (famOrig && famDest && famOrig !== famDest) {
    advertencias.push({
      codigo: 'B-06-FAMILIA',
      severidad: 'INFO',
      mensaje: 'Prefijos de familia distintos (' + famOrig + ' → ' + famDest + ').',
    });
  }

  // B-06: Doble conteo físico registrado
  const hasConteoOrig = catOrigen.ultimo_conteo !== '' && catOrigen.ultimo_conteo !== null && catOrigen.ultimo_conteo !== undefined;
  const hasConteoDest = catDestino.ultimo_conteo !== '' && catDestino.ultimo_conteo !== null && catDestino.ultimo_conteo !== undefined;
  const conflictoConteo = hasConteoOrig && hasConteoDest;
  if (conflictoConteo) {
    advertencias.push({
      codigo: 'B-06-CONTEO',
      severidad: 'CRITICA',
      mensaje: 'Ambos SKUs tienen conteo físico registrado (origen: ' + catOrigen.ultimo_conteo + ' el ' + (catOrigen.fecha_conteo || 's/f') + '; destino: ' + catDestino.ultimo_conteo + ' el ' + (catDestino.fecha_conteo || 's/f') + '). Debes confirmar el conteo físico único resultante o dejarlo vacío para recontar.',
    });
  }

  const pmpOrig = Number(catOrigen.pmp || catOrigen.precio_ref_neto || 0);
  const pmpDest = Number(catDestino.pmp || catDestino.precio_ref_neto || 0);
  const pmpEst = estimateConsolidatedPmp_([origen, destino]) || pmpDest || pmpOrig;
  const stockOrig = Number(catOrigen.stock_actual || 0);
  const stockDest = Number(catDestino.stock_actual || 0);

  return {
    ok: true,
    origen: {
      sku: origen,
      descripcion: catOrigen.descripcion,
      unidad: catOrigen.unidad,
      categoria: catOrigen.categoria,
      stock_inicial: Number(catOrigen.stock_inicial || 0),
      stock_actual: stockOrig,
      ultimo_conteo: catOrigen.ultimo_conteo,
      fecha_conteo: catOrigen.fecha_conteo,
      pmp: pmpOrig,
    },
    destino: {
      sku: destino,
      descripcion: catDestino.descripcion,
      unidad: catDestino.unidad,
      categoria: catDestino.categoria,
      stock_inicial: Number(catDestino.stock_inicial || 0),
      stock_actual: stockDest,
      ultimo_conteo: catDestino.ultimo_conteo,
      fecha_conteo: catDestino.fecha_conteo,
      pmp: pmpDest,
    },
    por_hoja: checkOrigen.por_hoja,
    total_filas_reasignar: checkOrigen.total_refs,
    stock_combinado: Number((stockOrig + stockDest).toFixed(4)),
    pmp_destino_actual: pmpDest,
    pmp_estimado_post_fusion: pmpEst,
    conflicto_conteo: conflictoConteo,
    bloqueos: bloqueos,
    advertencias: advertencias,
    puede_fusionar: bloqueos.length === 0,
  };
}

/**
 * Reasigna SKU origen -> destino en una hoja específica, evitando duplicados
 * en tablas de recetas (BOM), políticas o precios por proveedor.
 */
function reassignSheetSku_(sheetName, headerRow, skuCols, origenSku, destinoSku, mode, keyCols) {
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName(sheetName);
  if (!sh) return 0;
  const lastRow = sh.getLastRow();
  if (lastRow <= headerRow) return 0;
  const lastCol = Math.max(1, sh.getLastColumn());
  const headers = sh.getRange(headerRow, 1, 1, lastCol).getValues()[0];
  const skuColIdx = findHeaderColIndex_(headers, skuCols);
  if (skuColIdx === -1) return 0;

  const keyColIdx = (keyCols && keyCols.length) ? findHeaderColIndex_(headers, keyCols) : -1;
  const numRows = lastRow - headerRow;
  const range = sh.getRange(headerRow + 1, 1, numRows, lastCol);
  const data = range.getValues();

  // Recolectar llaves ya existentes para destino
  const destKeys = {};
  let destSingleExists = false;
  for (let i = 0; i < data.length; i++) {
    const val = String(data[i][skuColIdx - 1] || '').trim().toUpperCase();
    if (val === destinoSku) {
      destSingleExists = true;
      if (keyColIdx !== -1) {
        const k = String(data[i][keyColIdx - 1] || '').trim().toUpperCase();
        destKeys[k] = true;
      }
    }
  }

  let updated = 0;
  for (let i = 0; i < data.length; i++) {
    const val = String(data[i][skuColIdx - 1] || '').trim().toUpperCase();
    if (val !== origenSku) continue;

    if (mode === 'dedupe_single' && destSingleExists) {
      // Ya existe configuración en destino: desactivar/limpiar duplicado de origen
      for (let c = 0; c < lastCol; c++) data[i][c] = '';
      updated += 1;
    } else if ((mode === 'consolidate_bom' || mode === 'dedupe_pair') && keyColIdx !== -1) {
      const k = String(data[i][keyColIdx - 1] || '').trim().toUpperCase();
      if (destKeys[k]) {
        // Evitar duplicar par (modelo, sku) o (sku, proveedor)
        for (let c = 0; c < lastCol; c++) data[i][c] = '';
      } else {
        data[i][skuColIdx - 1] = destinoSku;
        destKeys[k] = true;
      }
      updated += 1;
    } else {
      data[i][skuColIdx - 1] = destinoSku;
      if (mode === 'dedupe_single') destSingleExists = true;
      updated += 1;
    }
  }

  if (updated > 0) {
    range.setValues(data);
  }
  return updated;
}

/**
 * Caso B Paso 2 — Fusión atómica de duplicados (catalogo.merge)
 * Exclusivo de admin, bajo LockService + idempotencia en _TXN + snapshot en _LOG.
 */
function handleCatalogoMerge_(params, user, requestId) {
  if (!user || user.role !== 'admin') {
    throw appError_('FORBIDDEN', 'Solo el rol admin puede ejecutar fusiones atómicas de SKUs.');
  }
  setupSDD015CatalogoLifecycle_();

  const origen = String((params && params.origen) || '').trim().toUpperCase();
  const destino = String((params && params.destino) || '').trim().toUpperCase();
  const motivo = String((params && params.motivo) || 'DUPLICADO_FUSION').trim();
  const nuevoConteoConfirmado = (params && params.nuevo_conteo_confirmado !== undefined && params.nuevo_conteo_confirmado !== '' && params.nuevo_conteo_confirmado !== null)
    ? Number(params.nuevo_conteo_confirmado)
    : null;

  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);

  try {
    // 1. Idempotencia en _TXN
    const opId = (params && params.operation_id) || (requestId ? ('MERGE-' + requestId) : ('MERGE-' + origen + '-' + destino + '-' + Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyyMMddHHmm')));
    const payloadHash = sha256_(JSON.stringify({ origen: origen, destino: destino, motivo: motivo, nuevoConteoConfirmado: nuevoConteoConfirmado }));
    const shTxn = getSheet_('_TXN');
    const txnRows = shTxn.getDataRange().getValues();
    for (let i = 1; i < txnRows.length; i++) {
      if (String(txnRows[i][0] || '').trim() === opId) {
        if (String(txnRows[i][2] || '').trim() === payloadHash) {
          try { return JSON.parse(txnRows[i][5]); } catch (e) { return { ok: true, idempotent: true, operation_id: opId }; }
        }
        throw appError_('CONFLICT', '409 CONFLICT: operation_id de fusión ya utilizado con datos distintos.');
      }
    }

    // 2. Re-validar preview y bloqueos
    const preview = handleCatalogoMergePreview_({ origen: origen, destino: destino }, user);
    if (!preview.puede_fusionar) {
      throw appError_('BLOCKED', preview.bloqueos.map(function (b) { return b.codigo + ': ' + b.mensaje; }).join(' | '));
    }

    const beforeSnapshot = { origen: preview.origen, destino: preview.destino };

    // 3. Reasignar todas las hojas dependientes
    const reasignadoPorHoja = [];
    let totalReasignado = 0;
    SDD015_REF_SHEETS.forEach(function (refDef) {
      const cnt = reassignSheetSku_(refDef.sheet, refDef.headerRow, refDef.skuCols, origen, destino, refDef.mode, refDef.keyCols);
      if (cnt > 0) {
        totalReasignado += cnt;
        reasignadoPorHoja.push({ hoja: refDef.sheet, filas: cnt });
      }
    });

    // 4. Actualizar destino: alias sku_anterior, suma de stock_inicial y conteo físico único
    const catOrigRaw = getByPk_('catalogo', origen);
    const catDestRaw = getByPk_('catalogo', destino);
    const aliasList = String(catDestRaw.sku_anterior || '')
      .split(',')
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return Boolean(s); });
    if (aliasList.indexOf(origen) === -1) aliasList.push(origen);

    const hoy = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
    const destChanges = {
      sku_anterior: aliasList.join(', '),
      stock_inicial: Number(catDestRaw.stock_inicial || 0) + Number(catOrigRaw.stock_inicial || 0),
    };

    if (nuevoConteoConfirmado !== null && !isNaN(nuevoConteoConfirmado)) {
      destChanges.ultimo_conteo = nuevoConteoConfirmado;
      destChanges.fecha_conteo = hoy;
    } else if (preview.conflicto_conteo) {
      // Limpiar último conteo para forzar conteo físico único post-fusión
      destChanges.ultimo_conteo = '';
      destChanges.fecha_conteo = '';
    }

    updateByPk_('catalogo', destino, destChanges, user, null);

    // 5. Archivar origen
    updateByPk_('catalogo', origen, {
      activo: 'NO',
      estado_ciclo: 'ARCHIVADO',
      sustituido_por: destino,
      motivo_baja: 'DUPLICADO_FUSION',
      fecha_baja: hoy,
      baja_por: (user && user.username) || 'admin',
      stock_inicial: 0,
      ultimo_conteo: '',
      fecha_conteo: '',
    }, user, null);

    // 6. Recalcular PMP consolidado del destino
    const pmpNuevo = estimateConsolidatedPmp_([destino]);
    if (pmpNuevo > 0) {
      const shCat = getSheet_('Catalogo');
      const catData = shCat.getDataRange().getValues();
      for (let r = 3; r < catData.length; r++) {
        if (String(catData[r][0] || '').trim().toUpperCase() === destino) {
          shCat.getRange(r + 1, 21).setValue(pmpNuevo);
          break;
        }
      }
    }

    SpreadsheetApp.flush();
    const afterOrigen = getByPk_('catalogo', origen);
    const afterDestino = getByPk_('catalogo', destino);

    const result = {
      ok: true,
      operation_id: opId,
      origen: origen,
      destino: destino,
      motivo: motivo,
      total_reasignado: totalReasignado,
      reasignado_por_hoja: reasignadoPorHoja,
      pmp_destino_nuevo: pmpNuevo || Number(afterDestino.pmp || 0),
      destino_row: afterDestino,
      origen_row: afterOrigen,
    };

    // 7. Auditoría _LOG y registro en _TXN
    logAudit_(user, 'MERGE_SKU', 'catalogo', origen + '->' + destino, beforeSnapshot, {
      origen: afterOrigen,
      destino: afterDestino,
      reasignado_por_hoja: reasignadoPorHoja,
    });

    shTxn.appendRow([
      opId,
      'MERGE_SKU',
      payloadHash,
      'CONFIRMADO',
      (user && user.username) || 'admin',
      JSON.stringify(result),
      new Date().toISOString(),
    ]);

    touchVersion('catalogo');
    touchVersion('inventario');
    touchVersion('compras');
    touchVersion('bom');

    return result;
  } finally {
    lock.releaseLock();
  }
}


/* ========================================================================== *
 * SECCIÓN 14: SDD-016 — REQUERIMIENTO DE METALES POR PUERTA (N PUERTAS)
 * ========================================================================== */

const SH_REQ_METALES = 'Req_Metales';
const SH_REQ_PEDIDOS = 'Req_Pedidos';

const REQ_METAL_ESTADOS_PERMITIDOS = ['POR FABRICAR', 'EN PROCESO', 'EN ARMADO', 'ARMADO'];

function normalizarEstadoPuertaReq_(estado) {
  return String(estado || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

function isPuertaEnEtapaMetales_(estado) {
  return REQ_METAL_ESTADOS_PERMITIDOS.indexOf(normalizarEstadoPuertaReq_(estado)) !== -1;
}

const REQ_METALES_HEADERS = [
  'req_id', 'puerta_id', 'sku', 'material', 'cantidad', 'unidad',
  'uso', 'confirmada', 'nota', 'estado', 'creado_por', 'creado_en',
  'modificado_por', 'modificado_en', 'uid', 'capa', 'costo_unit_ref', 'subtotal_est',
];

function normalizarCapaReq_(capa, sku) {
  const c = String(capa || '').trim().toUpperCase();
  if (c === 'METAL' || c === 'HERRAJE' || c === 'PINTURA_ESPECIAL') return c;
  const s = String(sku || '').trim().toUpperCase();
  if (s.indexOf('HER-') === 0) return 'HERRAJE';
  if (s.indexOf('PIN-') === 0) return 'PINTURA_ESPECIAL';
  return 'METAL';
}

function getCostoUnitarioCatalogoMap_() {
  const catRows = listEntity_('catalogo', { pageSize: 5000 }).rows || [];
  const map = {};
  catRows.forEach(function (c) {
    if (!c.sku) return;
    const skuUp = String(c.sku).trim().toUpperCase();
    const costo = Number(c.costo_valoracion || 0) || Number(c.pmp || 0) || Number(c.precio_ref_neto || 0) || 0;
    map[skuUp] = {
      sku: skuUp,
      descripcion: c.descripcion || skuUp,
      unidad: c.unidad || 'unidad',
      categoria: c.categoria || '',
      costo_unit: Math.round(costo * 10000) / 10000,
    };
  });
  return map;
}

function ensureReqMetalesV48Headers_() {
  const sh = getSheet_(SH_REQ_METALES);
  ensureSheetHeaders_(sh, REQ_METALES_HEADERS);
  return sh;
}

const REQ_PEDIDOS_HEADERS = [
  'pedido_id', 'fecha', 'tipo', 'puertas_json', 'cant_puertas',
  'total_lineas', 'resumen_unidades', 'lineas_sin_confirmar',
  'formato', 'generado_por', 'snapshot_json', 'uid',
];

function setupReqMetales() {
  return setupReqMetales_();
}

function setupReqMetales_() {
  getSheet_(SH_REQ_METALES);
  getSheet_(SH_REQ_PEDIDOS);
  return { ok: true, sheets: [SH_REQ_METALES, SH_REQ_PEDIDOS] };
}

function readReqSheetObjects_(sheetName) {
  const sh = getSheet_(sheetName);
  const lastRow = sh.getLastRow();
  const lastCol = Math.max(1, sh.getLastColumn());
  if (lastRow <= 1) return [];
  const raw = sh.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = raw[0].map(function (h) { return String(h || '').trim(); });
  const out = [];
  for (let i = 1; i < raw.length; i++) {
    const row = raw[i];
    if (!String(row[0] || '').trim()) continue;
    const obj = { _row: i + 1 };
    for (let c = 0; c < headers.length; c++) {
      if (headers[c]) obj[headers[c]] = row[c];
    }
    out.push(obj);
  }
  return out;
}

function findReqTxnCached_(opId) {
  if (!opId) return null;
  try {
    const shTxn = getSheet_('_TXN');
    const rows = shTxn.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() === opId) {
        try { return JSON.parse(rows[i][5]); } catch (e) { return { ok: true, idempotent: true, operation_id: opId }; }
      }
    }
  } catch (e) {}
  return null;
}

function recordReqTxn_(opId, modulo, payload, user, resultObj) {
  if (!opId) return;
  try {
    const shTxn = getSheet_('_TXN');
    const hash = sha256_(JSON.stringify(payload || {}));
    shTxn.appendRow([
      opId,
      modulo,
      hash,
      'CONFIRMADO',
      (user && user.username) || 'sistema',
      JSON.stringify(resultObj || { ok: true }),
      Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss'),
    ]);
  } catch (e) {}
}

function assertPuertaEditableReqMetal_(puertaId, user) {
  const puerta = getByPk_('agenda_puertas', puertaId);
  const role = (user && user.role) || 'lectura';
  if (!isPuertaEnEtapaMetales_(puerta.estado) && role !== 'admin') {
    throw appError_(
      'FORBIDDEN',
      'R-06: La puerta ' + puertaId + ' está en estado "' + puerta.estado +
      '". Solo se permiten requerimientos de metales para puertas en Por fabricar, En proceso o En armado (admin puede anular esta restricción).'
    );
  }
  return puerta;
}

function handleReqMetalList_(params) {
  const p = params || {};
  const rows = readReqSheetObjects_(SH_REQ_METALES);
  const puertaId = String(p.puerta_id || '').trim();
  const incluirAnuladas = Boolean(p.incluir_anuladas);

  const filtradas = rows.filter(function (r) {
    if (!incluirAnuladas && String(r.estado || '').trim().toUpperCase() === 'ANULADA') return false;
    if (puertaId && String(r.puerta_id || '').trim() !== puertaId) return false;
    return true;
  }).map(function (r) {
    return Object.assign({}, r, {
      capa: normalizarCapaReq_(r.capa, r.sku),
      costo_unit_ref: Number(r.costo_unit_ref || 0),
      subtotal_est: Number(r.subtotal_est || 0),
    });
  });

  // R-07: última fecha de exportación por puerta
  const pedidos = readReqSheetObjects_(SH_REQ_PEDIDOS);
  const ultimaExportPorPuerta = {};
  pedidos.forEach(function (ped) {
    let lista = [];
    try { lista = JSON.parse(ped.puertas_json || '[]'); } catch (e) {}
    const fechaStr = ped.fecha instanceof Date ? ped.fecha.toISOString() : String(ped.fecha || '');
    lista.forEach(function (pid) {
      if (!ultimaExportPorPuerta[pid] || fechaStr > ultimaExportPorPuerta[pid]) {
        ultimaExportPorPuerta[pid] = fechaStr;
      }
    });
  });

  return {
    ok: true,
    items: filtradas,
    ultima_exportacion_por_puerta: ultimaExportPorPuerta,
  };
}

function handleReqMetalUpsert_(params, user, requestId) {
  const p = params || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const reqUid = String(p.requestId || p.uid || requestId || '').trim();
    const opId = reqUid ? ('RQM-UPS-' + reqUid) : '';
    const cached = findReqTxnCached_(opId);
    if (cached) return cached;

    const puertaId = String(p.puerta_id || '').trim();
    const linea = p.linea || {};
    const cantidad = Number(linea.cantidad);
    if (!puertaId) throw appError_('VALIDATION', 'puerta_id es obligatorio.');
    if (!(cantidad > 0)) throw appError_('VALIDATION', 'La cantidad debe ser mayor a 0.');

    assertPuertaEditableReqMetal_(puertaId, user);

    const sku = String(linea.sku || 'NUEVO').trim().toUpperCase();
    const material = String(linea.material || '').trim();
    const unidad = String(linea.unidad || 'barra 6 m').trim();
    const uso = String(linea.uso || 'Marco').trim();
    const confirmada = linea.confirmada === true || String(linea.confirmada || '').trim().toUpperCase() === 'SI' ? 'SI' : 'NO';
    const nota = String(linea.nota || '').trim();
    const capa = normalizarCapaReq_(linea.capa, sku);
    if (!material) throw appError_('VALIDATION', 'El nombre del material es obligatorio.');

    const nowIso = new Date().toISOString();
    const username = (user && user.username) || 'sistema';
    const sh = ensureReqMetalesV48Headers_();
    const rows = readReqSheetObjects_(SH_REQ_METALES);
    const costoMap = getCostoUnitarioCatalogoMap_();
    const costoUnit = (costoMap[sku] && costoMap[sku].costo_unit) || Number(linea.costo_unit_ref || 0) || 0;
    const subtotalEst = Math.round(cantidad * costoUnit * 100) / 100;

    let reqId = String(linea.req_id || '').trim();
    const existente = reqId ? rows.find(function (r) { return String(r.req_id).trim() === reqId; }) : null;

    if (existente) {
      const updated = [
        existente.req_id, puertaId, sku, material, cantidad, unidad,
        uso, confirmada, nota, 'Activa',
        existente.creado_por || username, existente.creado_en || nowIso,
        username, nowIso, reqUid || existente.uid || '',
        capa, costoUnit, subtotalEst,
      ];
      sh.getRange(existente._row, 1, 1, REQ_METALES_HEADERS.length).setValues([updated]);
      logAudit_(user, 'UPDATE', SH_REQ_METALES, reqId, existente, updated);
    } else {
      const seq = nextCorrelative_('RQM', 'RQM-26', 4);
      reqId = seq.formatted;
      const nueva = [
        reqId, puertaId, sku, material, cantidad, unidad,
        uso, confirmada, nota, 'Activa',
        username, nowIso, username, nowIso, reqUid,
        capa, costoUnit, subtotalEst,
      ];
      sh.appendRow(nueva);
      logAudit_(user, 'CREATE', SH_REQ_METALES, reqId, null, nueva);
    }

    const res = { ok: true, req_id: reqId, puerta_id: puertaId, capa: capa, costo_unit_ref: costoUnit, subtotal_est: subtotalEst };
    recordReqTxn_(opId, 'REQ_METALES', { puertaId: puertaId, linea: linea }, user, res);
    touchVersion('reqmetales');
    return res;
  } finally {
    lock.releaseLock();
  }
}

function handleReqMetalConfirmar_(params, user, requestId) {
  const p = params || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const reqId = String(p.req_id || '').trim();
    if (!reqId) throw appError_('VALIDATION', 'req_id es obligatorio.');
    const confirmada = p.confirmada === true || String(p.confirmada || '').trim().toUpperCase() === 'SI' ? 'SI' : 'NO';

    const sh = getSheet_(SH_REQ_METALES);
    const rows = readReqSheetObjects_(SH_REQ_METALES);
    const row = rows.find(function (r) { return String(r.req_id).trim() === reqId; });
    if (!row) throw appError_('NOT_FOUND', 'Línea no encontrada: ' + reqId);

    assertPuertaEditableReqMetal_(String(row.puerta_id || '').trim(), user);

    const nowIso = new Date().toISOString();
    const username = (user && user.username) || 'sistema';
    sh.getRange(row._row, 8).setValue(confirmada);
    sh.getRange(row._row, 13, 1, 2).setValues([[username, nowIso]]);
    logAudit_(user, 'CONFIRM', SH_REQ_METALES, reqId, { confirmada: row.confirmada }, { confirmada: confirmada });
    touchVersion('reqmetales');
    return { ok: true, req_id: reqId, confirmada: confirmada };
  } finally {
    lock.releaseLock();
  }
}

function handleReqMetalAnular_(params, user, requestId) {
  const p = params || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const reqId = String(p.req_id || '').trim();
    if (!reqId) throw appError_('VALIDATION', 'req_id es obligatorio.');

    const sh = getSheet_(SH_REQ_METALES);
    const rows = readReqSheetObjects_(SH_REQ_METALES);
    const row = rows.find(function (r) { return String(r.req_id).trim() === reqId; });
    if (!row) throw appError_('NOT_FOUND', 'Línea no encontrada: ' + reqId);

    assertPuertaEditableReqMetal_(String(row.puerta_id || '').trim(), user);

    const nowIso = new Date().toISOString();
    const username = (user && user.username) || 'sistema';
    sh.getRange(row._row, 10).setValue('Anulada');
    sh.getRange(row._row, 13, 1, 2).setValues([[username, nowIso]]);
    logAudit_(user, 'ANULAR', SH_REQ_METALES, reqId, { estado: row.estado }, { estado: 'Anulada' });
    touchVersion('reqmetales');
    return { ok: true, req_id: reqId, estado: 'Anulada' };
  } finally {
    lock.releaseLock();
  }
}

function handleReqMetalCargarBom_(params, user, requestId) {
  const p = params || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const reqUid = String(p.requestId || requestId || '').trim();
    const opId = reqUid ? ('RQM-BOM-' + reqUid) : '';
    const cached = findReqTxnCached_(opId);
    if (cached) return cached;

    const puertaId = String(p.puerta_id || '').trim();
    if (!puertaId) throw appError_('VALIDATION', 'puerta_id es obligatorio.');
    const puerta = assertPuertaEditableReqMetal_(puertaId, user);

    const modelo = String(puerta.modelo || '').trim().toUpperCase();
    const unidadesPuerta = Math.max(1, Number(puerta.unidades || 1));

    let bomRows = [];
    try {
      bomRows = fcRead_('bom').rows.filter(function (b) {
        const modMatch = String(b.modelo || '').trim().toUpperCase() === modelo;
        const isAct = String(b.activo || 'SI').trim().toUpperCase() !== 'NO';
        const isMet = String(b.sku || '').trim().toUpperCase().indexOf('MET-') === 0;
        return modMatch && isAct && isMet;
      });
    } catch (e) {}

    if (!bomRows.length) {
      return { ok: true, insertadas: 0, message: 'No hay receta BOM de metales (MET-*) para el modelo ' + modelo };
    }

    const catRows = listEntity_('catalogo', { pageSize: 5000 }).rows;
    const catMap = {};
    catRows.forEach(function (c) {
      if (c.sku) catMap[String(c.sku).trim().toUpperCase()] = c;
    });

    const existingActive = readReqSheetObjects_(SH_REQ_METALES).filter(function (r) {
      return String(r.puerta_id || '').trim() === puertaId && String(r.estado || '').toUpperCase() !== 'ANULADA';
    });
    const existingSkus = {};
    existingActive.forEach(function (r) {
      existingSkus[String(r.sku || '').trim().toUpperCase()] = true;
    });

    const sh = getSheet_(SH_REQ_METALES);
    const nowIso = new Date().toISOString();
    const username = (user && user.username) || 'sistema';
    const nuevas = [];
    const omitidas = [];

    bomRows.forEach(function (b) {
      const sku = String(b.sku || '').trim().toUpperCase();
      if (!sku) return;
      if (existingSkus[sku] && !p.forzar_duplicado) {
        omitidas.push(sku);
        return;
      }
      const cat = catMap[sku] || {};
      const cant = Math.round(Number(b.cantidad_por_puerta || 0) * unidadesPuerta * 100) / 100;
      if (!(cant > 0)) return;
      const seq = nextCorrelative_('RQM', 'RQM-26', 4);
      const capaBom = normalizarCapaReq_(b.capa, sku);
      const costoBom = Number(cat.costo_valoracion || 0) || Number(cat.pmp || 0) || Number(cat.precio_ref_neto || 0) || 0;
      nuevas.push([
        seq.formatted,
        puertaId,
        sku,
        cat.descripcion || b.material || sku,
        cant,
        cat.unidad_compra || cat.unidad || 'barra 6 m',
        'Marco',
        'NO',
        'Propuesto desde BOM (' + modelo + ' × ' + unidadesPuerta + ')',
        'Activa',
        username,
        nowIso,
        username,
        nowIso,
        reqUid ? (reqUid + ':' + sku) : '',
        capaBom,
        Math.round(costoBom * 10000) / 10000,
        Math.round(cant * costoBom * 100) / 100,
      ]);
    });

    if (nuevas.length > 0) {
      ensureReqMetalesV48Headers_();
      sh.getRange(sh.getLastRow() + 1, 1, nuevas.length, REQ_METALES_HEADERS.length).setValues(nuevas);
      logAudit_(user, 'CARGAR_BOM', SH_REQ_METALES, puertaId, null, { modelo: modelo, insertadas: nuevas.length });
      touchVersion('reqmetales');
    }

    const res = {
      ok: true,
      puerta_id: puertaId,
      modelo: modelo,
      insertadas: nuevas.length,
      omitidas_existentes: omitidas,
    };
    recordReqTxn_(opId, 'REQ_METALES_BOM', { puertaId: puertaId, modelo: modelo }, user, res);
    return res;
  } finally {
    lock.releaseLock();
  }
}

/**
 * R-02, R-03, R-04: Consolida de 1 a N puertas sin mezclar unidades distintas.
 */
function handleReqMetalConsolidar_(params) {
  const p = params || {};
  const puertas = (p.puertas || []).map(function (id) { return String(id || '').trim(); }).filter(Boolean);
  if (!puertas.length) throw appError_('VALIDATION', 'Seleccione al menos 1 puerta para consolidar.');

  const setPuertas = {};
  puertas.forEach(function (id) { setPuertas[id] = true; });

  const lineas = readReqSheetObjects_(SH_REQ_METALES).filter(function (r) {
    return String(r.estado || '').trim().toUpperCase() !== 'ANULADA' && setPuertas[String(r.puerta_id || '').trim()];
  });

  const mapa = {};
  const totalesPorUnidad = {};

  lineas.forEach(function (l) {
    const sku = String(l.sku || 'NUEVO').trim().toUpperCase();
    const material = String(l.material || '').trim();
    const unidad = String(l.unidad || 'unidad').trim();
    const key = (sku !== 'NUEVO' ? sku : material.toUpperCase()) + '|' + unidad.toLowerCase();
    const cant = Number(l.cantidad || 0);
    const isConf = String(l.confirmada || '').trim().toUpperCase() === 'SI';
    const pid = String(l.puerta_id || '').trim();

    if (!mapa[key]) {
      mapa[key] = {
        key: key,
        sku: sku,
        material: material,
        unidad: unidad,
        capa: normalizarCapaReq_(l.capa, sku),
        por_puerta: {},
        total: 0,
        confirmado: 0,
        pendiente: 0,
      };
    }
    mapa[key].por_puerta[pid] = Math.round(((mapa[key].por_puerta[pid] || 0) + cant) * 100) / 100;
    mapa[key].total = Math.round((mapa[key].total + cant) * 100) / 100;
    if (isConf) {
      mapa[key].confirmado = Math.round((mapa[key].confirmado + cant) * 100) / 100;
    }
    mapa[key].pendiente = Math.max(0, Math.round((mapa[key].total - mapa[key].confirmado) * 100) / 100);
    totalesPorUnidad[unidad] = Math.round(((totalesPorUnidad[unidad] || 0) + cant) * 100) / 100;
  });

  const filas = Object.keys(mapa).map(function (k) { return mapa[k]; }).sort(function (a, b) {
    return a.material.localeCompare(b.material);
  });
  const lineasSinConfirmar = filas.filter(function (f) { return f.pendiente > 0; }).length;

  return {
    ok: true,
    puertas: puertas,
    cant_puertas: puertas.length,
    filas: filas,
    totales_por_unidad: totalesPorUnidad,
    lineas_sin_confirmar: lineasSinConfirmar,
  };
}

function handleReqMetalExportar_(params, user, requestId) {
  const p = params || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const reqUid = String(p.requestId || requestId || '').trim();
    const opId = reqUid ? ('PMT-EXP-' + reqUid) : '';
    const cached = findReqTxnCached_(opId);
    if (cached) return cached;

    const tipo = String(p.tipo || 'CONSOLIDADO').trim().toUpperCase();
    const formato = String(p.formato || 'XLSX').trim().toUpperCase();
    const consolidado = handleReqMetalConsolidar_({ puertas: p.puertas || [] });

    const resumenUnidades = Object.keys(consolidado.totales_por_unidad)
      .map(function (u) { return consolidado.totales_por_unidad[u] + ' ' + u; })
      .join(' | ');

    const seq = nextCorrelative_('PMT', 'PMT-26', 3);
    const pedidoId = seq.formatted;
    const nowIso = new Date().toISOString();
    const username = (user && user.username) || 'sistema';

    const sh = getSheet_(SH_REQ_PEDIDOS);
    sh.appendRow([
      pedidoId,
      nowIso,
      tipo,
      JSON.stringify(consolidado.puertas),
      consolidado.cant_puertas,
      consolidado.filas.length,
      resumenUnidades,
      consolidado.lineas_sin_confirmar,
      formato,
      username,
      JSON.stringify(consolidado),
      reqUid,
    ]);

    logAudit_(user, 'EXPORT', SH_REQ_PEDIDOS, pedidoId, null, {
      tipo: tipo,
      formato: formato,
      puertas: consolidado.puertas,
      resumen_unidades: resumenUnidades,
    });
    touchVersion('reqmetales');

    const res = {
      ok: true,
      pedido_id: pedidoId,
      fecha: nowIso,
      resumen_unidades: resumenUnidades,
      data: consolidado,
    };
    recordReqTxn_(opId, 'REQ_PEDIDOS', { tipo: tipo, formato: formato, puertas: consolidado.puertas }, user, res);
    return res;
  } finally {
    lock.releaseLock();
  }
}

function handleReqMetalPedidosList_() {
  const rows = readReqSheetObjects_(SH_REQ_PEDIDOS);
  return { ok: true, items: rows.reverse() };
}

/**
 * Guarda en lote todas las líneas de metales y especificaciones asignadas a una puerta.
 */
function handleReqMetalSaveBatch_(params, user, requestId) {
  const p = params || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const reqUid = String(p.requestId || p.uid || requestId || '').trim();
    const opId = reqUid ? ('RQM-BAT-' + reqUid) : '';
    const cached = findReqTxnCached_(opId);
    if (cached) return cached;

    const puertaId = String(p.puerta_id || '').trim();
    const lineas = Array.isArray(p.lineas) ? p.lineas : [];
    if (!puertaId) throw appError_('VALIDATION', 'puerta_id es obligatorio.');
    if (!lineas.length) throw appError_('VALIDATION', 'Debe enviar al menos 1 línea de metal para guardar.');

    const puerta = assertPuertaEditableReqMetal_(puertaId, user);

    const normalizadas = lineas.map(function (ln, idx) {
      const material = String((ln && ln.material) || '').trim();
      const cantidad = Number(ln && ln.cantidad);
      if (!material) throw appError_('VALIDATION', 'Línea #' + (idx + 1) + ': el material es obligatorio.');
      if (!(cantidad > 0)) throw appError_('VALIDATION', 'Línea #' + (idx + 1) + ' (' + material + '): la cantidad debe ser mayor a 0.');
      const skuNorm = String((ln && ln.sku) || 'NUEVO').trim().toUpperCase();
      return {
        req_id: String((ln && ln.req_id) || '').trim(),
        sku: skuNorm,
        material: material,
        cantidad: Math.round(cantidad * 100) / 100,
        unidad: String((ln && ln.unidad) || 'barra 6 m').trim(),
        uso: String((ln && ln.uso) || 'Marco').trim(),
        confirmada: (ln && (ln.confirmada === true || String(ln.confirmada || '').trim().toUpperCase() === 'SI')) ? 'SI' : 'NO',
        nota: String((ln && ln.nota) || '').trim(),
        capa: normalizarCapaReq_(ln && ln.capa, skuNorm),
        costo_unit_ref: Number((ln && ln.costo_unit_ref) || 0),
      };
    });

    const sh = ensureReqMetalesV48Headers_();
    const existentes = readReqSheetObjects_(SH_REQ_METALES);
    const mapExistentes = {};
    existentes.forEach(function (r) { mapExistentes[String(r.req_id || '').trim()] = r; });
    const costoMap = getCostoUnitarioCatalogoMap_();

    const nowIso = new Date().toISOString();
    const username = (user && user.username) || 'sistema';
    const toAppend = [];
    const reqIds = [];
    let creadas = 0;
    let actualizadas = 0;

    normalizadas.forEach(function (item, idx) {
      const ex = item.req_id ? mapExistentes[item.req_id] : null;
      const costoUnit = (costoMap[item.sku] && costoMap[item.sku].costo_unit) || item.costo_unit_ref || 0;
      const subEst = Math.round(item.cantidad * costoUnit * 100) / 100;
      if (ex) {
        const updatedRow = [
          ex.req_id, puertaId, item.sku, item.material, item.cantidad, item.unidad,
          item.uso, item.confirmada, item.nota, 'Activa',
          ex.creado_por || username, ex.creado_en || nowIso,
          username, nowIso, reqUid ? (reqUid + ':' + idx) : (ex.uid || ''),
          item.capa, costoUnit, subEst,
        ];
        sh.getRange(ex._row, 1, 1, REQ_METALES_HEADERS.length).setValues([updatedRow]);
        reqIds.push(ex.req_id);
        actualizadas++;
      } else {
        const seq = nextCorrelative_('RQM', 'RQM-26', 4);
        const newId = seq.formatted;
        toAppend.push([
          newId, puertaId, item.sku, item.material, item.cantidad, item.unidad,
          item.uso, item.confirmada, item.nota, 'Activa',
          username, nowIso, username, nowIso, reqUid ? (reqUid + ':' + idx) : '',
          item.capa, costoUnit, subEst,
        ]);
        reqIds.push(newId);
        creadas++;
      }
    });

    if (toAppend.length > 0) {
      sh.getRange(sh.getLastRow() + 1, 1, toAppend.length, REQ_METALES_HEADERS.length).setValues(toAppend);
    }

    logAudit_(user, 'SAVE_BATCH', SH_REQ_METALES, puertaId, null, {
      puerta_id: puertaId, estado_puerta: puerta.estado, creadas: creadas, actualizadas: actualizadas, req_ids: reqIds,
    });
    touchVersion('reqmetales');

    const res = { ok: true, puerta_id: puertaId, guardadas: reqIds.length, creadas: creadas, actualizadas: actualizadas, req_ids: reqIds };
    recordReqTxn_(opId, 'REQ_METALES_BATCH', { puertaId: puertaId, count: reqIds.length }, user, res);
    return res;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Vista General de Puertas y Metales Requeridos (reqmetal.resumenGeneral)
 */
function handleReqMetalResumenGeneral_(params) {
  const p = params || {};
  const soloEtapaFab = p.solo_etapa_fabricacion !== false;
  const filtroTaller = String(p.taller || '').trim();
  const filtroEstado = String(p.estado || '').trim();
  const soloConMetales = Boolean(p.solo_con_metales);

  const puertasRes = listEntity_('agenda_puertas', { pageSize: 5000 });
  const puertasAll = (puertasRes && puertasRes.rows) || [];

  const reqData = handleReqMetalList_({ incluir_anuladas: false });
  const lineasActivas = reqData.items || [];
  const ultimaExport = reqData.ultima_exportacion_por_puerta || {};

  const lineasPorPuerta = {};
  lineasActivas.forEach(function (l) {
    const pid = String(l.puerta_id || '').trim();
    if (!pid) return;
    if (!lineasPorPuerta[pid]) lineasPorPuerta[pid] = [];
    lineasPorPuerta[pid].push({
      req_id: l.req_id,
      sku: l.sku,
      material: l.material,
      cantidad: Number(l.cantidad || 0),
      unidad: l.unidad || 'barra 6 m',
      uso: l.uso || 'Marco',
      capa: normalizarCapaReq_(l.capa, l.sku),
      costo_unit_ref: Number(l.costo_unit_ref || 0),
      subtotal_est: Number(l.subtotal_est || 0),
      confirmada: String(l.confirmada || '').trim().toUpperCase() === 'SI' ? 'SI' : 'NO',
      nota: l.nota || '',
      modificado_por: l.modificado_por || '',
      modificado_en: l.modificado_en instanceof Date ? l.modificado_en.toISOString() : String(l.modificado_en || ''),
    });
  });

  const totalesGlobalesUnidad = {};
  const porEstado = { 'Por fabricar': 0, 'En proceso': 0, 'En armado': 0 };
  let conMetales = 0;
  let sinMetales = 0;
  let totalLineas = 0;
  let lineasPendientes = 0;
  const resultado = [];

  puertasAll.forEach(function (puerta) {
    const pid = String(puerta.sku_puerta || '').trim();
    if (!pid) return;
    if (soloEtapaFab && !isPuertaEnEtapaMetales_(puerta.estado)) return;
    if (filtroTaller && filtroTaller !== 'TODOS' && String(puerta.taller || '').trim() !== filtroTaller) return;
    if (filtroEstado && filtroEstado !== 'TODOS' && normalizarEstadoPuertaReq_(puerta.estado) !== normalizarEstadoPuertaReq_(filtroEstado)) return;

    const lns = lineasPorPuerta[pid] || [];
    if (soloConMetales && lns.length === 0) return;

    const resumenUnidad = {};
    let pend = 0;
    let conf = 0;
    lns.forEach(function (l) {
      const u = String(l.unidad || 'unidad').trim();
      resumenUnidad[u] = Math.round(((resumenUnidad[u] || 0) + l.cantidad) * 100) / 100;
      totalesGlobalesUnidad[u] = Math.round(((totalesGlobalesUnidad[u] || 0) + l.cantidad) * 100) / 100;
      if (l.confirmada === 'SI') conf++;
      else pend++;
    });

    const resumenTexto = Object.keys(resumenUnidad)
      .map(function (u) { return resumenUnidad[u] + ' ' + u; })
      .join(' · ');

    const lastExp = ultimaExport[pid] || '';
    const modPostExport = Boolean(lastExp && lns.some(function (l) {
      return String(l.modificado_en || '') > String(lastExp);
    }));

    const normEst = normalizarEstadoPuertaReq_(puerta.estado);
    if (normEst === 'POR FABRICAR') porEstado['Por fabricar']++;
    else if (normEst === 'EN PROCESO') porEstado['En proceso']++;
    else if (normEst === 'EN ARMADO' || normEst === 'ARMADO') porEstado['En armado']++;

    if (lns.length > 0) conMetales++;
    else sinMetales++;
    totalLineas += lns.length;
    lineasPendientes += pend;

    resultado.push({
      puerta_id: pid,
      cliente: puerta.cliente || '',
      modelo: puerta.modelo || '',
      taller: puerta.taller || '',
      estado: puerta.estado || '',
      medidas: puerta.medidas || '',
      color: puerta.color || '',
      dia_entrega: puerta.dia_entrega || '',
      unidades: Number(puerta.unidades || 1),
      lineas: lns,
      total_lineas: lns.length,
      confirmadas: conf,
      pendientes_confirmar: pend,
      resumen_unidades: resumenUnidad,
      resumen_unidades_texto: resumenTexto || 'Sin metales asignados',
      ultima_exportacion: lastExp,
      modificado_post_export: modPostExport,
    });
  });

  return {
    ok: true,
    puertas: resultado,
    kpis: {
      total_puertas: resultado.length,
      con_metales: conMetales,
      sin_metales: sinMetales,
      total_lineas: totalLineas,
      lineas_pendientes: lineasPendientes,
      por_estado: porEstado,
    },
    totales_globales_por_unidad: totalesGlobalesUnidad,
    ultima_exportacion_por_puerta: ultimaExport,
  };
}


/* ========================================================================== *
 * SECCIÓN 15: PARÁMETROS DE AJUSTE DIMENSIONAL Y CHECK DE PISO (PUERTAS)
 * ========================================================================== */

const SH_CONFIG_MEDIDAS_PUERTA = 'Config_Medidas_Puerta';

const DEFAULT_AJUSTES_MEDIDAS_PUERTA = {
  descuento_alto_con_piso_cm: 6.5,
  descuento_alto_sin_piso_cm: 7.0,
  descuento_ancho_tubo_cm: 11.5,
  holgura_extra_alto_cm: 0,
  holgura_extra_ancho_cm: 0,
  largo_barra_m: 6.0,
};

const AJUSTES_MEDIDAS_META = {
  descuento_alto_con_piso_cm: { unidad: 'cm', descripcion: 'Descuento de alto cuando el vano YA tiene piso instalado' },
  descuento_alto_sin_piso_cm: { unidad: 'cm', descripcion: 'Descuento de alto cuando el vano NO tiene piso instalado' },
  descuento_ancho_tubo_cm: { unidad: 'cm', descripcion: 'Descuento de ancho por grosor del tubo/marco estructural' },
  holgura_extra_alto_cm: { unidad: 'cm', descripcion: 'Ajuste adicional opcional en alto (cm)' },
  holgura_extra_ancho_cm: { unidad: 'cm', descripcion: 'Ajuste adicional opcional en ancho (cm)' },
  largo_barra_m: { unidad: 'm', descripcion: 'Largo estándar de barra metálica comercial' },
};

function ensurePuertasPisoColumns_() {
  try {
    const sh = getSheet_('AgendaDePuertas');
    const lastCol = Math.max(1, sh.getLastColumn());
    const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
      return String(h || '').trim();
    });
    const toAdd = [];
    if (headers.indexOf('Tiene Piso') === -1) toAdd.push('Tiene Piso');
    if (headers.indexOf('Medidas Fabricación') === -1) toAdd.push('Medidas Fabricación');
    if (toAdd.length > 0) {
      const startCol = headers.length + 1;
      sh.getRange(1, startCol, 1, toAdd.length).setValues([toAdd]).setFontWeight('bold');
    }
  } catch (e) { }
}

function getPuertasAjustesConfig_() {
  const cache = CacheService.getScriptCache();
  try {
    const cached = cache.get('dicorms_ajustes_medidas_puerta');
    if (cached) return JSON.parse(cached);
  } catch (e) { }

  const cfg = Object.assign({}, DEFAULT_AJUSTES_MEDIDAS_PUERTA);
  try {
    const sh = getSheet_(SH_CONFIG_MEDIDAS_PUERTA);
    const lastRow = sh.getLastRow();
    if (lastRow <= 1) {
      const nowIso = new Date().toISOString();
      const seedRows = Object.keys(DEFAULT_AJUSTES_MEDIDAS_PUERTA).map(function (k) {
        const meta = AJUSTES_MEDIDAS_META[k] || { unidad: 'cm', descripcion: k };
        return [k, DEFAULT_AJUSTES_MEDIDAS_PUERTA[k], meta.unidad, meta.descripcion, 'sistema', nowIso];
      });
      sh.getRange(2, 1, seedRows.length, 6).setValues(seedRows);
    } else {
      const data = sh.getRange(2, 1, lastRow - 1, 2).getValues();
      data.forEach(function (row) {
        const k = String(row[0] || '').trim();
        const v = Number(row[1]);
        if (k && Object.prototype.hasOwnProperty.call(cfg, k) && !isNaN(v)) {
          cfg[k] = v;
        }
      });
    }
  } catch (e) { }

  try {
    cache.put('dicorms_ajustes_medidas_puerta', JSON.stringify(cfg), 600);
  } catch (e) { }
  return cfg;
}

function parseDimensionesPuertaCm_(medidasStr) {
  const raw = String(medidasStr || '').trim();
  if (!raw) return null;
  const nums = raw.replace(/,/g, '.').match(/\d+(\.\d+)?/g);
  if (!nums || nums.length < 2) return null;

  let v1 = Number(nums[0]);
  let v2 = Number(nums[1]);
  if (!(v1 > 0) || !(v2 > 0)) return null;

  const lower = raw.toLowerCase();
  const mencionaCm = /\bcm\b/.test(lower);
  const mencionaM = /\b(m|mt|mts|metro|metros)\b/.test(lower);
  const alertas = [];

  // Regla RGL-006: detectar captura tipo "216 mt" cuando en realidad son cm
  let enCm = mencionaCm;
  if (!mencionaCm) {
    if (v1 > 10 || v2 > 10) {
      enCm = true;
      if (mencionaM) {
        alertas.push('RGL-006: Se detectó unidad en metros con valores > 10 ("' + raw + '"); normalizado automáticamente a centímetros.');
      }
    } else {
      enCm = false;
    }
  }

  let altoCm = enCm ? v1 : v1 * 100;
  let anchoCm = enCm ? v2 : v2 * 100;
  altoCm = Math.round(altoCm * 100) / 100;
  anchoCm = Math.round(anchoCm * 100) / 100;

  return {
    alto_cm: altoCm,
    ancho_cm: anchoCm,
    unidad_detectada: enCm ? 'cm' : 'm',
    alertas: alertas,
  };
}

function calcularAjusteMedidasPuerta_(medidasRaw, tienePiso, overrideParams) {
  const cfg = Object.assign({}, getPuertasAjustesConfig_(), overrideParams || {});
  const parsed = parseDimensionesPuertaCm_(medidasRaw);
  const tienePisoBool = tienePiso === true || String(tienePiso || '').trim().toUpperCase() === 'SI' || String(tienePiso || '').trim().toUpperCase() === 'TRUE';

  const descAltoBase = tienePisoBool
    ? Number(cfg.descuento_alto_con_piso_cm)
    : Number(cfg.descuento_alto_sin_piso_cm);
  const descAltoTotal = Math.round((descAltoBase + Number(cfg.holgura_extra_alto_cm || 0)) * 100) / 100;
  const descAnchoTotal = Math.round((Number(cfg.descuento_ancho_tubo_cm) + Number(cfg.holgura_extra_ancho_cm || 0)) * 100) / 100;

  if (!parsed) {
    return {
      ok: true,
      valido: false,
      tiene_piso: tienePisoBool,
      parametros: cfg,
      descuento_alto_cm: descAltoTotal,
      descuento_ancho_cm: descAnchoTotal,
      informe_texto: 'Ingrese medidas válidas de vano (ej: 2.15 x 1.50 m o 215 x 150 cm) para calcular el ajuste.',
      alertas: [],
    };
  }

  const altoFinalCm = Math.max(0, Math.round((parsed.alto_cm - descAltoTotal) * 100) / 100);
  const anchoFinalCm = Math.max(0, Math.round((parsed.ancho_cm - descAnchoTotal) * 100) / 100);
  const altoEntradaM = Math.round((parsed.alto_cm / 100) * 1000) / 1000;
  const anchoEntradaM = Math.round((parsed.ancho_cm / 100) * 1000) / 1000;
  const altoFinalM = Math.round((altoFinalCm / 100) * 1000) / 1000;
  const anchoFinalM = Math.round((anchoFinalCm / 100) * 1000) / 1000;

  const alertas = parsed.alertas.slice();
  if (!tienePisoBool) {
    alertas.push('RGL-008: Vano SIN piso instalado — se aplica descuento de ' + descAltoTotal + ' cm en alto.');
  }

  const medidasFabricacionStr = altoFinalCm + ' x ' + anchoFinalCm + ' cm (' + altoFinalM + ' x ' + anchoFinalM + ' m)';
  const informeTexto = [
    'INFORME DE AJUSTE DE MEDIDAS:',
    '• Entra (Vano): Alto ' + parsed.alto_cm + ' cm (' + altoEntradaM + ' m) × Ancho ' + parsed.ancho_cm + ' cm (' + anchoEntradaM + ' m)',
    '• Piso instalado: ' + (tienePisoBool ? 'SÍ (descuento alto -' + descAltoTotal + ' cm)' : 'NO (descuento alto -' + descAltoTotal + ' cm)'),
    '• Grosor tubo / marco ancho: -' + descAnchoTotal + ' cm',
    '• Queda (Fabricación): Alto ' + altoFinalCm + ' cm (' + altoFinalM + ' m) × Ancho ' + anchoFinalCm + ' cm (' + anchoFinalM + ' m)',
  ].join('\n');

  return {
    ok: true,
    valido: true,
    tiene_piso: tienePisoBool,
    parametros: cfg,
    entrada: {
      alto_cm: parsed.alto_cm,
      ancho_cm: parsed.ancho_cm,
      alto_m: altoEntradaM,
      ancho_m: anchoEntradaM,
    },
    descuentos: {
      alto_cm: descAltoTotal,
      ancho_cm: descAnchoTotal,
      motivo_alto: tienePisoBool ? 'Con piso' : 'Sin piso',
      motivo_ancho: 'Grosor de tubo / marco',
    },
    salida: {
      alto_cm: altoFinalCm,
      ancho_cm: anchoFinalCm,
      alto_m: altoFinalM,
      ancho_m: anchoFinalM,
      medidas_fabricacion: medidasFabricacionStr,
    },
    informe_texto: informeTexto,
    alertas: alertas,
  };
}

function handlePuertasAjustesGet_() {
  return {
    ok: true,
    parametros: getPuertasAjustesConfig_(),
    defaults: DEFAULT_AJUSTES_MEDIDAS_PUERTA,
    meta: AJUSTES_MEDIDAS_META,
  };
}

function handlePuertasAjustesSave_(params, user, requestId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const incoming = (params && (params.parametros || params)) || {};
    const actual = getPuertasAjustesConfig_();
    const nuevo = Object.assign({}, actual);

    Object.keys(DEFAULT_AJUSTES_MEDIDAS_PUERTA).forEach(function (k) {
      if (incoming[k] !== undefined && incoming[k] !== null && incoming[k] !== '') {
        const val = Number(incoming[k]);
        if (isNaN(val) || val < 0) {
          throw appError_('VALIDATION', 'Parámetro inválido para ' + k + ': debe ser un número >= 0.');
        }
        nuevo[k] = Math.round(val * 100) / 100;
      }
    });

    const sh = getSheet_(SH_CONFIG_MEDIDAS_PUERTA);
    const nowIso = new Date().toISOString();
    const username = (user && user.username) || 'sistema';
    const rows = Object.keys(DEFAULT_AJUSTES_MEDIDAS_PUERTA).map(function (k) {
      const meta = AJUSTES_MEDIDAS_META[k] || { unidad: 'cm', descripcion: k };
      return [k, nuevo[k], meta.unidad, meta.descripcion, username, nowIso];
    });

    if (sh.getLastRow() > 1) {
      sh.getRange(2, 1, sh.getLastRow() - 1, 6).clearContent();
    }
    sh.getRange(2, 1, rows.length, 6).setValues(rows);

    CacheService.getScriptCache().remove('dicorms_ajustes_medidas_puerta');
    logAudit_(user, 'UPDATE_CONFIG', SH_CONFIG_MEDIDAS_PUERTA, 'MEDIDAS_PUERTA', actual, nuevo);
    touchVersion('puertas');

    return { ok: true, parametros: nuevo };
  } finally {
    lock.releaseLock();
  }
}

function handlePuertasCalcularMedidas_(params) {
  const p = params || {};
  return calcularAjusteMedidasPuerta_(p.medidas, p.tiene_piso, p.parametros || null);
}

function handlePuertaCreate_(params, user, requestId) {
  ensurePuertasPisoColumns_();
  const payload = Object.assign({}, params || {});
  if (payload.tiene_piso !== undefined) {
    const tp = payload.tiene_piso === true || String(payload.tiene_piso).trim().toUpperCase() === 'SI';
    payload.tiene_piso = tp ? 'SI' : 'NO';
    if (!payload.medidas_fabricacion && payload.medidas) {
      const calc = calcularAjusteMedidasPuerta_(payload.medidas, tp, null);
      if (calc.valido) payload.medidas_fabricacion = calc.salida.medidas_fabricacion;
    }
  }
  return createRow_('agenda_puertas', payload, user, requestId);
}

function handlePuertaUpdate_(params, user, requestId) {
  ensurePuertasPisoColumns_();
  const changes = Object.assign({}, (params && params.changes) || {});
  if (changes.tiene_piso !== undefined) {
    const tp = changes.tiene_piso === true || String(changes.tiene_piso).trim().toUpperCase() === 'SI';
    changes.tiene_piso = tp ? 'SI' : 'NO';
    if (!changes.medidas_fabricacion && changes.medidas) {
      const calc = calcularAjusteMedidasPuerta_(changes.medidas, tp, null);
      if (calc.valido) changes.medidas_fabricacion = calc.salida.medidas_fabricacion;
    }
  }
  return updateByPk_('agenda_puertas', params.sku_puerta, changes, user, requestId);
}


/* ========================================================================== *
 * SECCIÓN 16: IMPORTACIÓN DE PRECIOS EN 3 NIVELES + ALERTA DE INFLACIÓN
 * ========================================================================== */

const SH_IMPORTAR_PRECIOS = 'Importar_Precios';
const UMBRAL_INFLACION_DEFAULT_PCT = 5.0;

/**
 * Catálogo semilla de precios reales verificados (Freund, Didelco, Lemus).
 * Puede ampliarse con filas adicionales o complementarse desde Importar_Precios / precios.importBatch.
 */
const SEED_PRECIOS_PROVEEDORES_V47 = [
  { sku: 'MET-001', proveedor: 'Didelco', codigo_proveedor: '140618005', descripcion: 'TUBO CUADRADO GALVANIZADO 4x2x6m', ultimo_precio: 23.25, incluye_iva: 'NO', fecha: '2026-12-01', ref: 'Cotización Didelco vigente (+8% vs $21.53)' },
  { sku: 'MET-001', proveedor: 'Lemus', codigo_proveedor: 'TREC-00007', descripcion: 'TUBO GALVANIZADO RECTANGULAR 4X2PLGX1.20MM', ultimo_precio: 26.50, incluye_iva: 'SI', fecha: '2026-08-10', ref: 'Cotización Construlemus 68889' },
  { sku: 'MET-007', proveedor: 'Didelco', codigo_proveedor: '160100016', descripcion: 'LAM.HO.1/16"(1.35MM)COM 2X1M COM', ultimo_precio: 22.06, incluye_iva: 'NO', fecha: '2026-09-08', ref: 'Cotización Didelco 5093303' },
  { sku: 'MET-008', proveedor: 'Lemus', codigo_proveedor: 'TGAL-00014', descripcion: 'TUBO GALVANIZADO CUADRADO 1PLGX1.20MM', ultimo_precio: 9.10, incluye_iva: 'SI', fecha: '2026-08-10', ref: 'Cotización Construlemus 68889' },
  { sku: 'MET-009', proveedor: 'Lemus', codigo_proveedor: 'TREC-00006', descripcion: 'TUBO GALVANIZADO RECTANGULAR 2X1PLGX1.20MM', ultimo_precio: 13.75, incluye_iva: 'SI', fecha: '2026-08-10', ref: 'Cotización Construlemus 68889' },
  { sku: 'ABR-001', proveedor: 'Freund', codigo_proveedor: '572931', descripcion: 'DISCO LIJA SECO 127 mm PFERD 80', ultimo_precio: 0.6195, incluye_iva: 'NO', fecha: '2026-11-19', ref: '3187445259-CO_FREUND_41102736.pdf' },
  { sku: 'ABR-005', proveedor: 'Freund', codigo_proveedor: '572934', descripcion: 'DISCO LIJA SECO 127 mm PFERD 240', ultimo_precio: 0.7080, incluye_iva: 'NO', fecha: '2026-11-19', ref: '3187445259-CO_FREUND_41102736.pdf' },
  { sku: 'ABR-004', proveedor: 'Freund', codigo_proveedor: '650198', descripcion: 'DISCO LIJA SECO 127 mm PFERD 1000', ultimo_precio: 0.7080, incluye_iva: 'NO', fecha: '2026-11-19', ref: '3187445259-CO_FREUND_41102736.pdf' },
  { sku: 'HER-007', proveedor: 'Freund', codigo_proveedor: '748403', descripcion: 'CERRADURA ENTRADA LL-M CROMADO', ultimo_precio: 23.8850, incluye_iva: 'NO', fecha: '2026-11-19', ref: '3187445259-CO_FREUND_41102736.pdf' },
  { sku: 'HER-016', proveedor: 'Freund', codigo_proveedor: '47753429', descripcion: 'PASADOR PIE ZINCADO (5 in) 127 mm', ultimo_precio: 4.8673, incluye_iva: 'NO', fecha: '2026-11-16', ref: 'CO_FREUND_39951481.pdf' },
  { sku: 'CON-010', proveedor: 'Freund', codigo_proveedor: '544634', descripcion: 'TIRRO USO GENERAL 50 mm x 45.72 m', ultimo_precio: 2.2566, incluye_iva: 'NO', fecha: '2026-11-16', ref: 'CO_FREUND_39982798.pdf' },
  { sku: 'CON-003', proveedor: 'Freund', codigo_proveedor: '11375682', descripcion: 'WIPE TELA MULTIUSO 0.453 kg', ultimo_precio: 0.8407, incluye_iva: 'NO', fecha: '2026-11-16', ref: 'CO_FREUND_40111479.pdf' },
  { sku: 'CON-009', proveedor: 'Freund', codigo_proveedor: '619579', descripcion: 'PLASTICO STRECHT 45.7 cm x 457.2 m 60 GAUGE 2 kg', ultimo_precio: 10.8407, incluye_iva: 'NO', fecha: '2026-11-19', ref: '3187445259-CO_FREUND_41102736.pdf' },
  { sku: 'EQU-005', proveedor: 'Freund', codigo_proveedor: '767400', descripcion: 'LIJADORA ROTO ORBITAL 320 W 127 mm', ultimo_precio: 38.9381, incluye_iva: 'NO', fecha: '2026-11-16', ref: 'CO_FREUND_39970253.pdf' },
  { sku: 'SEL-002', proveedor: 'Freund', codigo_proveedor: '1634575', descripcion: 'JET BOND MASILLA PESADA D2A123 (0.90 gal) 3.4 L', ultimo_precio: 24.3363, incluye_iva: 'NO', fecha: '2026-11-19', ref: '3187445259-CO_FREUND_41102736.pdf' },
];

function computePrecioNetoSinIva_(precio, incluyeIva) {
  const p = Number(precio || 0);
  if (!(p > 0)) return 0;
  const inc = incluyeIva === true || String(incluyeIva || '').trim().toUpperCase() === 'SI' || String(incluyeIva || '').trim().toUpperCase() === 'TRUE';
  return Number((inc ? (p / (1 + SCRIPT_CONFIG.IVA_DEFAULT)) : p).toFixed(4));
}

function getPreciosContextParaIa_() {
  let metales = [];
  let proveedores = [];
  try {
    metales = (listEntity_('metales_precios', { pageSize: 200 }).rows || []).map(function (m) {
      return {
        sku: m.sku,
        material: m.material,
        didelco_sin_iva: Number(m.didelco_sin_iva || 0),
        lemus_sin_iva: Number(m.lemus_sin_iva || 0),
        mejor_proveedor: m.mejor_proveedor || '',
        mejor_precio: Number(m.mejor_precio || 0),
        ult_fecha: m.ult_fecha || '',
      };
    });
  } catch (e) { }
  try {
    proveedores = (listEntity_('precios_proveedor', { pageSize: 200 }).rows || []).slice(0, 80).map(function (p) {
      return {
        sku: p.sku,
        proveedor: p.proveedor,
        codigo_proveedor: p.codigo_proveedor || '',
        precio_neto_sin_iva: Number(p.precio_neto || computePrecioNetoSinIva_(p.ultimo_precio, p.incluye_iva)),
        fecha: p.fecha || '',
      };
    });
  } catch (e) { }
  return { metales: metales, proveedores: proveedores };
}

/**
 * NIVEL 2: Importación recurrente por lote (precios.importBatch)
 * - Valida SKUs contra Catalogo
 * - Actualiza Precios_Proveedor respetando Precio Neto Sin IVA $ [Auto]
 * - Sincroniza Metales_Precios_Ref si el SKU es MET-* y proveedor es Didelco/Lemus (respetando fórmulas [Auto])
 * - Detecta subidas de precio >= umbral_inflacion_pct (default 5%) y registra ALERTA_INFLACION en Log_Agente_Eventos
 */
function handlePreciosImportBatch_(params, user, requestId) {
  const p = params || {};
  const lineas = Array.isArray(p.lineas) ? p.lineas : (Array.isArray(p.items) ? p.items : []);
  if (!lineas.length) {
    throw appError_('VALIDATION', 'Debe enviar al menos 1 línea en lineas para precios.importBatch.');
  }
  const umbralInflacion = Number(p.umbral_inflacion_pct !== undefined ? p.umbral_inflacion_pct : UMBRAL_INFLACION_DEFAULT_PCT);
  const validarCatalogo = p.validar_catalogo !== false;

  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const reqUid = String(p.requestId || requestId || '').trim();
    const opId = reqUid ? ('PRE-IMP-' + reqUid) : '';
    const cached = findReqTxnCached_(opId);
    if (cached) return cached;

    const catRows = listEntity_('catalogo', { pageSize: 5000 }).rows || [];
    const catMap = {};
    catRows.forEach(function (c) {
      if (c.sku) catMap[String(c.sku).trim().toUpperCase()] = c;
    });

    const preciosActuales = listEntity_('precios_proveedor', { pageSize: 2000 }).rows || [];
    const precioMap = {};
    preciosActuales.forEach(function (pr) {
      const key = String(pr.sku || '').trim().toUpperCase() + '|' + String(pr.proveedor || '').trim().toLowerCase();
      precioMap[key] = pr;
    });

    const hoy = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
    let importados = 0;
    let metalesActualizados = 0;
    const omitidos = [];
    const alertasInflacion = [];
    const ahorrosDetectados = [];

    lineas.forEach(function (ln, idx) {
      const sku = String((ln && ln.sku) || '').trim().toUpperCase();
      const proveedor = String((ln && ln.proveedor) || '').trim();
      const precioVal = Number(ln && (ln.ultimo_precio !== undefined ? ln.ultimo_precio : ln.precio));
      const incluyeIva = ln && (ln.incluye_iva === true || String(ln.incluye_iva || '').trim().toUpperCase() === 'SI');

      if (!sku || !proveedor || !(precioVal > 0)) {
        omitidos.push({ indice: idx + 1, sku: sku, proveedor: proveedor, motivo: 'SKU, proveedor o precio > 0 incompleto' });
        return;
      }
      if (validarCatalogo && !catMap[sku]) {
        omitidos.push({ indice: idx + 1, sku: sku, proveedor: proveedor, motivo: 'SKU no existe en Catalogo' });
        return;
      }

      const nuevoNeto = computePrecioNetoSinIva_(precioVal, incluyeIva);
      const key = sku + '|' + proveedor.toLowerCase();
      const previo = precioMap[key];
      const previoNeto = previo ? Number(previo.precio_neto || computePrecioNetoSinIva_(previo.ultimo_precio, previo.incluye_iva)) : 0;

      // Detección de inflación o ahorro significativo
      if (previoNeto > 0 && nuevoNeto > 0) {
        const diffPct = Number((((nuevoNeto - previoNeto) / previoNeto) * 100).toFixed(2));
        if (diffPct >= umbralInflacion) {
          const alerta = {
            sku: sku,
            proveedor: proveedor,
            precio_anterior_neto: previoNeto,
            precio_nuevo_neto: nuevoNeto,
            variacion_pct: diffPct,
            ref: (ln && ln.ref) || '',
          };
          alertasInflacion.push(alerta);
          registrarEventoAgenteDinamico_(
            'PRECIOS',
            'ALERTA_INFLACION',
            {
              titulo: 'Subida de precio +' + diffPct + '% en ' + sku + ' (' + proveedor + ')',
              explicacion: 'Precio neto subió de $' + previoNeto.toFixed(2) + ' a $' + nuevoNeto.toFixed(2) + ' (+' + diffPct + '%). Evaluar proveedor alterno.',
            },
            alerta
          );
        } else if (diffPct <= -3) {
          ahorrosDetectados.push({
            sku: sku,
            proveedor: proveedor,
            precio_anterior_neto: previoNeto,
            precio_nuevo_neto: nuevoNeto,
            variacion_pct: diffPct,
          });
        }
      }

      // 1. Upsert en Precios_Proveedor (sin tocar Precio Neto Sin IVA $ [Auto])
      const desc = String((ln && ln.descripcion) || (catMap[sku] && catMap[sku].descripcion) || sku).trim();
      const codProv = String((ln && ln.codigo_proveedor) || '').trim();
      const fechaLin = String((ln && ln.fecha) || hoy).trim();
      const refLin = String((ln && ln.ref) || 'Importación Lote').trim();

      handlePreciosUpsert_({
        sku: sku,
        proveedor: proveedor,
        codigo_proveedor: codProv,
        descripcion: desc,
        ultimo_precio: precioVal,
        incluye_iva: incluyeIva ? 'SI' : 'NO',
        fecha: fechaLin,
        ref: refLin,
      }, user);
      importados++;

      // 2. Sincronizar Metales_Precios_Ref automáticamente si es MET-* de Didelco o Lemus
      const provLower = proveedor.toLowerCase();
      if (sku.indexOf('MET-') === 0 && (provLower.indexOf('didelco') !== -1 || provLower.indexOf('lemus') !== -1)) {
        const metalPayload = {
          sku: sku,
          material: desc,
          ult_fecha: fechaLin,
          nota: refLin,
        };
        if (provLower.indexOf('didelco') !== -1) {
          metalPayload.didelco_sin_iva = Number(nuevoNeto.toFixed(4));
          if (codProv) metalPayload.cod_didelco = codProv;
        }
        if (provLower.indexOf('lemus') !== -1) {
          metalPayload.lemus_sin_iva = Number(nuevoNeto.toFixed(4));
          if (codProv) metalPayload.cod_lemus = codProv;
        }
        handleMetalesPreciosUpsert_(metalPayload, user, null);
        metalesActualizados++;
      }
    });

    logAudit_(user, 'IMPORT_PRECIOS_BATCH', 'precios_proveedor', 'BATCH_' + hoy, null, {
      importados: importados,
      metales_actualizados: metalesActualizados,
      omitidos: omitidos.length,
      alertas_inflacion: alertasInflacion.length,
    });
    touchVersion('compras');

    const res = {
      ok: true,
      importados: importados,
      metales_actualizados: metalesActualizados,
      omitidos: omitidos,
      alertas_inflacion: alertasInflacion,
      ahorros_detectados: ahorrosDetectados,
      umbral_inflacion_pct: umbralInflacion,
    };
    recordReqTxn_(opId, 'PRECIOS_BATCH', { count: importados }, user, res);
    return res;
  } finally {
    lock.releaseLock();
  }
}

/**
 * NIVEL 1: Carga inicial 1-clic en Apps Script (seedPreciosProveedores / precios.seedInicial)
 */
function seedPreciosProveedores_() {
  const user = { username: 'admin_seed', role: 'admin' };
  const res = handlePreciosImportBatch_({
    lineas: SEED_PRECIOS_PROVEEDORES_V47,
    validar_catalogo: false,
    umbral_inflacion_pct: UMBRAL_INFLACION_DEFAULT_PCT,
  }, user, null);
  Logger.log('seedPreciosProveedores_: ' + JSON.stringify(res));
  return res;
}

function seedPreciosProveedores() {
  return seedPreciosProveedores_();
}

function handlePreciosSeedInicial_(params, user, requestId) {
  return handlePreciosImportBatch_({
    lineas: SEED_PRECIOS_PROVEEDORES_V47,
    validar_catalogo: false,
    umbral_inflacion_pct: (params && params.umbral_inflacion_pct) || UMBRAL_INFLACION_DEFAULT_PCT,
    requestId: requestId,
  }, user, requestId);
}

/**
 * NIVEL 2 (Bandeja Sheets): Lee filas pegadas en la pestaña 'Importar_Precios',
 * ejecuta precios.importBatch y marca el resultado en la columna 'Estado Importación'.
 */
function procesarBandejaImportarPrecios() {
  const sh = getSheet_(SH_IMPORTAR_PRECIOS);
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) {
    return { ok: true, message: 'La bandeja Importar_Precios no tiene filas pendientes.' };
  }
  const data = sh.getRange(2, 1, lastRow - 1, 9).getValues();
  const pendientes = [];
  const rowIndices = [];

  for (let i = 0; i < data.length; i++) {
    const r = data[i];
    const sku = String(r[0] || '').trim().toUpperCase();
    const estado = String(r[8] || '').trim().toUpperCase();
    if (!sku || estado.indexOf('IMPORTADO') === 0) continue;
    pendientes.push({
      sku: sku,
      proveedor: String(r[1] || '').trim(),
      codigo_proveedor: String(r[2] || '').trim(),
      descripcion: String(r[3] || '').trim(),
      ultimo_precio: Number(r[4] || 0),
      incluye_iva: String(r[5] || 'NO').trim().toUpperCase() === 'SI' ? 'SI' : 'NO',
      fecha: r[6] instanceof Date ? Utilities.formatDate(r[6], SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd') : String(r[6] || ''),
      ref: String(r[7] || 'Importar_Precios').trim(),
    });
    rowIndices.push(i + 2);
  }

  if (!pendientes.length) {
    return { ok: true, message: 'No hay filas nuevas pendientes en Importar_Precios.' };
  }

  const user = { username: 'bandeja_sheets', role: 'admin' };
  const res = handlePreciosImportBatch_({ lineas: pendientes, validar_catalogo: true }, user, null);
  const hoy = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const omitidosPorIdx = {};
  (res.omitidos || []).forEach(function (o) { omitidosPorIdx[o.indice - 1] = o.motivo; });

  rowIndices.forEach(function (sheetRow, idx) {
    const err = omitidosPorIdx[idx];
    sh.getRange(sheetRow, 9).setValue(err ? ('ERROR: ' + err) : ('IMPORTADO ' + hoy));
  });

  Logger.log('procesarBandejaImportarPrecios: ' + JSON.stringify(res));
  return res;
}

/**
 * NIVEL 3: Extracción asistida por IA (Groq) desde texto pegado de PDF/cotización/WhatsApp
 * Devuelve vista previa estructurada lista para aprobar y enviar a precios.importBatch.
 */
function handlePreciosExtraerDesdeTexto_(params, user) {
  const texto = String((params && (params.texto || params.contenido)) || '').trim();
  const proveedorHint = String((params && params.proveedor) || '').trim();
  const refHint = String((params && params.ref) || 'Cotización PDF/Texto').trim();
  if (!texto || texto.length < 10) {
    throw appError_('VALIDATION', 'Pegue el texto de la cotización (mínimo 10 caracteres) para extraer precios.');
  }

  const catRows = listEntity_('catalogo', { pageSize: 500 }).rows || [];
  const catalogoResumen = catRows
    .filter(function (c) { return !isSkuInactivoSDD015_(c); })
    .map(function (c) { return c.sku + ': ' + c.descripcion + ' (' + c.unidad + ')'; })
    .slice(0, 180)
    .join('\n');

  const systemPrompt = [
    'Eres un extractor técnico de precios de cotizaciones y facturas para Grupo Decorm (El Salvador).',
    'Proveedores frecuentes: Didelco, Lemus (Construlemus), Freund, Ferretería Santa Sofía.',
    'A partir del texto de la cotización/factura y el catálogo de SKUs internos, extrae cada ítem con su SKU interno más probable.',
    'REGLAS CRÍTICAS ANTI-ERROR DE PRECIO UNITARIO (OBLIGATORIAS):',
    '- En Construlemus / Lemus ("Orden de Pedido"): columnas "Uni. | Nombre | P.Unitario | Exenta | Gravada". USAR SIEMPRE "P.Unitario" en precio_unitario, NUNCA "Gravada" ni "Total Venta". Pon "Gravada" en total_linea.',
    '- En Ferretería Santa Sofía: si NO hay columna de precio unitario y hay 2 o más ítems, devuelve precio_unitario: 0 y sin_precio_unitario: true (NUNCA copies el Total global a ningún ítem). Si solo hay 1 ítem, calcula total_documento / cantidad.',
    '- En Didelco y Freund: usar SIEMPRE la columna "Precio" (sin IVA) en precio_unitario, NUNCA la columna "Total" (pon esa columna en total_linea).',
    '- Nunca inventes precios ni códigos. Si el texto dice "IVA incluido" o "precios con IVA" (o es Lemus/Santa Sofía), pon incluye_iva: true; si los precios son netos / sin IVA (Didelco/Freund), pon incluye_iva: false.',
    'Responde ESTRICTAMENTE en JSON con esta estructura:',
    '{',
    '  "proveedor_detectado": "Didelco | Lemus | Freund | Ferretería Santa Sofía | Otro",',
    '  "fecha_detectada": "YYYY-MM-DD",',
    '  "ref_detectada": "N° cotización o referencia",',
    '  "total_documento": 0.00,',
    '  "lineas": [',
    '    {',
    '      "sku": "MET-001 (o SIN_MATCH si no corresponde a ningún SKU)",',
    '      "codigo_prov": "...",',
    '      "descripcion": "...",',
    '      "cantidad": 1,',
    '      "precio_unitario": 0.00,',
    '      "total_linea": 0.00,',
    '      "incluye_iva": false,',
    '      "sin_precio_unitario": false,',
    '      "confianza": "ALTA | MEDIA | BAJA"',
    '    }',
    '  ],',
    '  "observaciones": ["..."]',
    '}',
  ].join('\n');

  const userPrompt = JSON.stringify({
    proveedor_sugerido: proveedorHint,
    ref_sugerida: refHint,
    catalogo_skus_activos: catalogoResumen,
    texto_cotizacion: texto,
  });

  const groqRes = callGroqJson_('openai/gpt-oss-120b', systemPrompt, userPrompt, 0.05);
  if (!groqRes.ok) {
    throw appError_(groqRes.error || 'GROQ_ERROR', groqRes.message || 'No se pudo extraer precios con Groq.');
  }

  const data = groqRes.data || {};
  const hoy = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const provFinal = data.proveedor_detectado || proveedorHint || 'Proveedor';
  const fechaFinal = data.fecha_detectada || hoy;
  const refFinal = data.ref_detectada || refHint;
  const totalDocumento = Number(data.total_documento || 0);
  const rawLineas = Array.isArray(data.lineas) ? data.lineas : [];

  const lineasOut = rawLineas.map(function (l) {
    const inc = Boolean(l.incluye_iva);
    const cantRaw = Number(l.cantidad || l.cant_recibida || 0);
    const cantidad = cantRaw > 0 ? cantRaw : 1;
    const totalLinea = Number(l.total_linea || 0);
    let precioUnit = Number(
      l.precio_unitario !== undefined ? l.precio_unitario : (l.ultimo_precio !== undefined ? l.ultimo_precio : 0)
    );
    let sinPrecioUnitario = Boolean(l.sin_precio_unitario) || !(precioUnit > 0);

    // Regla Santa Sofía / 1 solo ítem sin precio unitario pero con total_documento
    if (rawLineas.length === 1 && sinPrecioUnitario && totalDocumento > 0 && cantidad > 0) {
      precioUnit = Number((totalDocumento / cantidad).toFixed(4));
      sinPrecioUnitario = false;
    }

    const codProv = String(l.codigo_prov !== undefined ? l.codigo_prov : (l.codigo_proveedor || '')).trim();
    return {
      sku: String(l.sku || '').trim().toUpperCase(),
      proveedor: provFinal,
      codigo_prov: codProv,
      codigo_proveedor: codProv,
      descripcion: String(l.descripcion || '').trim(),
      cantidad: cantidad,
      precio_unitario: precioUnit,
      ultimo_precio: precioUnit,
      total_linea: totalLinea,
      incluye_iva: inc,
      sin_precio_unitario: sinPrecioUnitario,
      precio_neto_estimado: computePrecioNetoSinIva_(precioUnit, inc),
      fecha: fechaFinal,
      ref: refFinal,
      confianza: l.confianza || 'MEDIA',
    };
  });

  return {
    ok: true,
    proveedor_detectado: provFinal,
    fecha_detectada: fechaFinal,
    ref_detectada: refFinal,
    total_documento: totalDocumento,
    lineas: lineasOut,
    observaciones: data.observaciones || [],
  };
}


/* ========================================================================== *
 * SECCIÓN 17: SDD-017 — DIAGNÓSTICO Y SANEAMIENTO DE INTEGRIDAD DE STOCK
 * ========================================================================== */

/**
 * Diagnóstico de solo lectura sobre MOVIMIENTOSInsumosOperativo, Compras y Catalogo.
 * Detecta BUG-01..BUG-06 (tipos no canónicos, IDs duplicados, filas fantasma,
 * salidas repetidas como ABR-001 x3, compras duplicadas Freund 41102736 y fórmulas en Catalogo).
 */
function diagnosticarIntegridadStockV472() {
  const shMov = getSheet_('MOVIMIENTOSInsumosOperativo');
  const colsMov = headerMap_(shMov, 1);
  const lastRowMov = shMov.getLastRow();
  const maxColMov = Math.max(1, shMov.getLastColumn());
  const movVals = lastRowMov >= 2 ? shMov.getRange(2, 1, lastRowMov - 1, maxColMov).getValues() : [];

  const cId = getColIdx_(colsMov, 'ID');
  const cFecha = getColIdx_(colsMov, 'Fecha');
  const cTipo = getColIdx_(colsMov, 'Tipo');
  const cSku = getColIdx_(colsMov, 'SKU');
  const cCant = getColIdx_(colsMov, 'Cantidad');
  const cTaller = getColIdx_(colsMov, 'Taller / destino');
  const cOrigen = getColIdx_(colsMov, 'origen');

  const idsSeen = {};
  const idsDuplicados = [];
  const tiposNoCanonicos = [];
  const filasFantasma = [];
  const salidasDuplicadasMismoDia = [];
  const firmaMovMap = {};

  for (let i = 0; i < movVals.length; i++) {
    const rowNum = i + 2;
    const r = movVals[i];
    const id = cId ? String(r[cId - 1] || '').trim() : '';
    const fechaRaw = cFecha ? r[cFecha - 1] : '';
    const fechaStr = fechaRaw instanceof Date
      ? Utilities.formatDate(fechaRaw, SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd')
      : String(fechaRaw || '').trim().slice(0, 10);
    const tipo = cTipo ? String(r[cTipo - 1] || '').trim() : '';
    const sku = cSku ? String(r[cSku - 1] || '').trim().toUpperCase() : '';
    const cant = cCant ? Number(r[cCant - 1] || 0) : 0;
    const taller = cTaller ? String(r[cTaller - 1] || '').trim() : '';
    const origen = cOrigen ? String(r[cOrigen - 1] || '').trim() : '';

    // Fila fantasma: sin Fecha/SKU/Cantidad pero con ID u origen arrastrado
    if (!fechaStr && !sku && !(cant > 0)) {
      if (id || origen) {
        filasFantasma.push({ fila: rowNum, id: id, origen: origen });
      }
      continue;
    }

    if (id) {
      if (idsSeen[id]) {
        idsDuplicados.push({ fila: rowNum, id: id, primera_fila: idsSeen[id] });
      } else {
        idsSeen[id] = rowNum;
      }
    }

    if (tipo && TIPOS_MOVIMIENTO_CANONICOS.indexOf(tipo) === -1 && !isTipoEntradaCompra_(tipo)) {
      tiposNoCanonicos.push({ fila: rowNum, id: id, sku: sku, tipo: tipo, cantidad: cant });
    }

    // Detectar salidas repetidas idénticas el mismo día (ej. ABR-001 513 x3)
    if (fechaStr && sku && cant > 0 && String(tipo).toLowerCase().indexOf('salida') === 0) {
      const firma = fechaStr + '|' + sku + '|' + cant + '|' + taller.toLowerCase();
      if (firmaMovMap[firma]) {
        salidasDuplicadasMismoDia.push({
          fila: rowNum,
          primera_fila: firmaMovMap[firma],
          fecha: fechaStr,
          sku: sku,
          cantidad: cant,
          taller: taller,
          tipo: tipo,
        });
      } else {
        firmaMovMap[firma] = rowNum;
      }
    }
  }

  // Auditoría de Compras duplicadas (ej. Freund 2026-11-19 cotización 41102736)
  const comprasRows = listEntity_('compras', { pageSize: 5000 }).rows || [];
  const comprasMap = {};
  const comprasDuplicadas = [];
  comprasRows.forEach(function (c) {
    const key = [
      String(c.fecha || '').slice(0, 10),
      String(c.proveedor || '').trim().toLowerCase(),
      String(c.sku || '').trim().toUpperCase(),
      Number(c.cant_recibida || 0),
    ].join('|');
    if (comprasMap[key]) {
      comprasDuplicadas.push({
        sku: c.sku,
        fecha: c.fecha,
        proveedor: c.proveedor,
        cant_recibida: c.cant_recibida,
        fila_1: comprasMap[key]._rowNumber,
        precio_1: comprasMap[key].precio_unit_pagado,
        dte_1: comprasMap[key].n_dte || '',
        fila_2: c._rowNumber,
        precio_2: c.precio_unit_pagado,
        dte_2: c.n_dte || '',
      });
    } else {
      comprasMap[key] = c;
    }
  });

  // Auditoría de fórmulas en Catalogo!M4, Q4, R4
  const shCat = getSheet_('Catalogo');
  const fM4 = String(shCat.getRange('M4').getFormula() || '');
  const fQ4 = String(shCat.getRange('Q4').getFormula() || '');
  const fR4 = String(shCat.getRange('R4').getFormula() || '');

  // Reporte de saldos ABR-001 (escenario con y sin duplicado de 200)
  let abr001 = null;
  try {
    const catAbr = getByPk_('catalogo', 'ABR-001');
    abr001 = {
      stock_inicial: Number(catAbr.stock_inicial || 0),
      entradas_compras: Number(catAbr.entradas_compras || 0),
      salidas_actuales: Number(catAbr.salidas || 0),
      stock_teorico_actual: Number(catAbr.stock_teorico || 0),
      ultimo_conteo: catAbr.ultimo_conteo,
      fecha_conteo: catAbr.fecha_conteo,
    };
  } catch (e) { }

  const reporte = {
    ok: true,
    version: SCRIPT_CONFIG.VERSION,
    movimientos: {
      total_filas_evaluadas: movVals.length,
      tipos_no_canonicos: tiposNoCanonicos.length,
      detalle_tipos_no_canonicos: tiposNoCanonicos.slice(0, 20),
      ids_duplicados: idsDuplicados.length,
      filas_fantasma: filasFantasma.length,
      salidas_duplicadas_mismo_dia: salidasDuplicadasMismoDia,
    },
    compras: {
      posibles_duplicados: comprasDuplicadas,
    },
    catalogo_formulas: {
      M4_tiene_comodin_salida: fM4.indexOf('"Salida*"') !== -1,
      Q4_tiene_comodin_salida_y_ajustes: fQ4.indexOf('"Salida*"') !== -1 && fQ4.indexOf('Ajuste (+)') !== -1 && fQ4.indexOf('Ajuste (-)') !== -1,
      M4: fM4,
      Q4: fQ4,
      R4: fR4,
    },
    abr_001: abr001,
  };
  Logger.log('diagnosticarIntegridadStockV472: ' + JSON.stringify(reporte));
  return reporte;
}

/**
 * FUNCIÓN ADMINISTRATIVA ÚNICA (SDD-017 §4 y §5):
 * Sanea de forma segura e idempotente el Google Sheet en producción:
 *  1. Limpia duplicados de salida en mismo día (incidente ABR-001 513 x3, conservando la 1ra fila).
 *  2. Limpia filas fantasma vacías con ID='MOV-0107' / origen='MIGRACION' (elimina ERROR CANT).
 *  3. Normaliza 'Salida (Taller)' / 'Salida (Instalador)' -> 'Salida' (preservando ref_tipo/ref_id/origen).
 *  4. Renumera correlativos MOV-NNNN duplicados o vacíos y sincroniza _SEQ.MOV.
 *  5. Actualiza fórmulas en Catalogo!M4:M1050 y Catalogo!Q4:Q1050 (100% Excel + Google Sheets).
 *  6. Opcionalmente limpia compras duplicadas Freund 2026-11-19 (solo si eliminarComprasDuplicadasFreund: true).
 *  7. Opcionalmente alinea Catalogo!R4:R1050 al conteo físico (solo si stockDesdeConteoFisico: true).
 */
function repararIntegridadStockV472(opciones) {
  // v4.8.1: Redirigido a repararSeguroV472() para impedir borrado masivo de movimientos o fórmulas con separador fijo.
  Logger.log('⚠ repararIntegridadStockV472() fue deprecada; ejecutando repararSeguroV472()...');
  return repararSeguroV472();
}

function repararIntegridadStockV472_LEGACY_DESHABILITADA_(opciones) {
  const opts = Object.assign({
    limpiarDuplicadosSalidaMismoDia: true,
    limpiarFantasmas: true,
    normalizarTipos: true,
    renumerarCorrelativos: true,
    actualizarFormulasCatalogo: true,
    stockDesdeConteoFisico: false,
    eliminarComprasDuplicadasFreund: false,
  }, opciones || {});

  const user = { username: 'admin_sdd017', role: 'admin' };
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);

  try {
    const shMov = getSheet_('MOVIMIENTOSInsumosOperativo');
    const colsMov = headerMap_(shMov, 1);
    const defMov = SCHEMA.movimientos;

    // Asegurar columnas de trazabilidad en MOVIMIENTOSInsumosOperativo si faltaran
    ['ref_tipo', 'ref_id', 'lote_id', 'origen', 'uid', 'updated_at'].forEach(function (k) {
      const colName = defMov.inputs[k];
      if (!getColIdx_(colsMov, colName)) {
        const nextCol = shMov.getLastColumn() + 1;
        shMov.getRange(1, nextCol).setValue(colName).setFontWeight('bold');
        colsMov[colName] = nextCol;
        colsMov[colName.toLowerCase()] = nextCol;
      }
    });

    const lastRowMov = shMov.getLastRow();
    const maxColMov = Math.max(1, shMov.getLastColumn());
    const movVals = lastRowMov >= 2 ? shMov.getRange(2, 1, lastRowMov - 1, maxColMov).getValues() : [];

    const cId = getColIdx_(colsMov, 'ID');
    const cFecha = getColIdx_(colsMov, 'Fecha');
    const cTipo = getColIdx_(colsMov, 'Tipo');
    const cSku = getColIdx_(colsMov, 'SKU');
    const cCant = getColIdx_(colsMov, 'Cantidad');
    const cTaller = getColIdx_(colsMov, 'Taller / destino');
    const cRefTipo = getColIdx_(colsMov, 'ref_tipo');
    const cRefId = getColIdx_(colsMov, 'ref_id');
    const cOrigen = getColIdx_(colsMov, 'origen');
    const cUid = getColIdx_(colsMov, 'uid');
    const cUpd = getColIdx_(colsMov, 'updated_at');

    const inputColIndicesMov = Object.keys(defMov.inputs)
      .map(function (k) { return getColIdx_(colsMov, defMov.inputs[k]); })
      .filter(Boolean);

    const duplicadosLimpiados = [];
    const fantasmasLimpiadas = [];
    const tiposNormalizados = [];
    const firmaVista = {};

    // Paso 1, 2 y 3 sobre MOVIMIENTOSInsumosOperativo
    for (let i = 0; i < movVals.length; i++) {
      const rowNum = i + 2;
      const r = movVals[i];
      const id = cId ? String(r[cId - 1] || '').trim() : '';
      const fechaRaw = cFecha ? r[cFecha - 1] : '';
      const fechaStr = fechaRaw instanceof Date
        ? Utilities.formatDate(fechaRaw, SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd')
        : String(fechaRaw || '').trim().slice(0, 10);
      const tipo = cTipo ? String(r[cTipo - 1] || '').trim() : '';
      const sku = cSku ? String(r[cSku - 1] || '').trim().toUpperCase() : '';
      const cant = cCant ? Number(r[cCant - 1] || 0) : 0;
      const taller = cTaller ? String(r[cTaller - 1] || '').trim() : '';
      const origen = cOrigen ? String(r[cOrigen - 1] || '').trim() : '';

      // Limpieza de filas fantasma vacías (generan ERROR CANT)
      if (!fechaStr && !sku && !(cant > 0)) {
        if (opts.limpiarFantasmas && (id || origen)) {
          inputColIndicesMov.forEach(function (ci) { shMov.getRange(rowNum, ci).clearContent(); });
          fantasmasLimpiadas.push(rowNum);
        }
        continue;
      }

      // Limpieza de salidas duplicadas idénticas el mismo día (incidente ABR-001 513 x3)
      if (opts.limpiarDuplicadosSalidaMismoDia && fechaStr && sku && cant > 0 && String(tipo).toLowerCase().indexOf('salida') === 0) {
        const firma = fechaStr + '|' + sku + '|' + cant + '|' + taller.toLowerCase();
        if (firmaVista[firma]) {
          logAudit_(user, 'SDD017_CLEAR_DUP_MOV', 'movimientos', 'Row_' + rowNum, {
            fila: rowNum, id: id, fecha: fechaStr, tipo: tipo, sku: sku, cantidad: cant, taller: taller,
          }, null);
          inputColIndicesMov.forEach(function (ci) { shMov.getRange(rowNum, ci).clearContent(); });
          duplicadosLimpiados.push({ fila: rowNum, sku: sku, cantidad: cant, fecha: fechaStr });
          continue;
        }
        firmaVista[firma] = rowNum;
      }

      // Normalización de Tipo ('Salida (Taller)' / 'Salida (Instalador)' -> 'Salida')
      if (opts.normalizarTipos && tipo && String(tipo).toLowerCase().indexOf('salida') === 0 && tipo !== 'Salida') {
        shMov.getRange(rowNum, cTipo).setValue('Salida');
        if (cRefTipo && !String(r[cRefTipo - 1] || '').trim()) {
          const isInst = tipo.toLowerCase().indexOf('instalador') !== -1 || taller.toLowerCase() === 'instaladores';
          shMov.getRange(rowNum, cRefTipo).setValue(isInst ? 'INSTALADOR' : 'TALLER');
        }
        if (cRefId && !String(r[cRefId - 1] || '').trim() && taller) {
          shMov.getRange(rowNum, cRefId).setValue(taller);
        }
        if (cOrigen && !origen) {
          shMov.getRange(rowNum, cOrigen).setValue('APP_WEB');
        }
        tiposNormalizados.push({ fila: rowNum, antes: tipo, despues: 'Salida', sku: sku });
      }
    }

    // Paso 4: Renumeración de correlativos MOV-NNNN y sincronización de _SEQ
    let renumerados = 0;
    let maxSeqMov = 0;
    if (opts.renumerarCorrelativos && cId) {
      SpreadsheetApp.flush();
      const postVals = lastRowMov >= 2 ? shMov.getRange(2, 1, lastRowMov - 1, maxColMov).getValues() : [];
      const seenIds = {};
      const filasPorRenumerar = [];

      // Primera pasada: registrar IDs válidos únicos y encontrar el máximo actual
      for (let i = 0; i < postVals.length; i++) {
        const rowNum = i + 2;
        const r = postVals[i];
        const hasData = (cFecha && r[cFecha - 1] !== '' && r[cFecha - 1] !== null) || (cSku && String(r[cSku - 1] || '').trim() !== '');
        if (!hasData) continue;

        const id = String(r[cId - 1] || '').trim();
        const m = /^MOV-(\d+)$/i.exec(id);
        if (m && !seenIds[id.toUpperCase()]) {
          seenIds[id.toUpperCase()] = rowNum;
          const n = Number(m[1]);
          if (n > maxSeqMov) maxSeqMov = n;
        } else {
          filasPorRenumerar.push(rowNum);
        }
      }

      // Segunda pasada: asignar nuevos correlativos únicos secuenciales
      filasPorRenumerar.forEach(function (rowNum) {
        maxSeqMov++;
        const nuevoId = 'MOV-' + ('0000' + maxSeqMov).slice(-4);
        shMov.getRange(rowNum, cId).setValue(nuevoId);
        if (cUid && !String(shMov.getRange(rowNum, cUid).getValue() || '').trim()) {
          shMov.getRange(rowNum, cUid).setValue('MOV-' + Utilities.getUuid().substring(0, 8));
        }
        if (cUpd) {
          shMov.getRange(rowNum, cUpd).setValue(Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss'));
        }
        renumerados++;
      });

      // Sincronizar _SEQ clave 'MOV'
      const shSeq = getSheet_('_SEQ');
      const seqData = shSeq.getDataRange().getValues();
      const nowStr = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
      let seqRow = -1;
      for (let s = 1; s < seqData.length; s++) {
        if (String(seqData[s][0] || '').trim() === 'MOV') {
          seqRow = s + 1;
          break;
        }
      }
      if (seqRow === -1) {
        shSeq.appendRow(['MOV', maxSeqMov, nowStr]);
      } else {
        shSeq.getRange(seqRow, 2, 1, 2).setValues([[maxSeqMov, nowStr]]);
      }
    }

    // Paso 5: Actualizar fórmulas en Catalogo!M4:M1050 y Catalogo!Q4:Q1050 (y opcionalmente R)
    let catalogoFormulasActualizadas = 0;
    if (opts.actualizarFormulasCatalogo) {
      const shCat = getSheet_('Catalogo');
      const shCom = getSheet_('Compras');
      const maxRowCat = Math.max(1050, shCat.getLastRow());
      const movBound = Math.max(5046, shMov.getMaxRows());
      const comBound = Math.max(5050, shCom.getMaxRows());

      const formulasM = [];
      const formulasQ = [];
      const formulasR = [];
      for (let r = 4; r <= maxRowCat; r++) {
        formulasM.push([
          '=IF($A' + r + '="",0,SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$' + movBound + ',MOVIMIENTOSInsumosOperativo!$D$2:$D$' + movBound + ',$A' + r + ',MOVIMIENTOSInsumosOperativo!$C$2:$C$' + movBound + ',"Salida*")+SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$' + movBound + ',MOVIMIENTOSInsumosOperativo!$D$2:$D$' + movBound + ',$A' + r + ',MOVIMIENTOSInsumosOperativo!$C$2:$C$' + movBound + ',"Ajuste (-)"))',
        ]);
        formulasQ.push([
          '=IF(OR($A' + r + '="",P' + r + '=""),0,SUMIFS(Compras!$G$2:$G$' + comBound + ',Compras!$C$2:$C$' + comBound + ',$A' + r + ',Compras!$A$2:$A$' + comBound + ',">"&P' + r + ')+SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$' + movBound + ',MOVIMIENTOSInsumosOperativo!$D$2:$D$' + movBound + ',$A' + r + ',MOVIMIENTOSInsumosOperativo!$C$2:$C$' + movBound + ',"Devolución",MOVIMIENTOSInsumosOperativo!$B$2:$B$' + movBound + ',">"&P' + r + ')+SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$' + movBound + ',MOVIMIENTOSInsumosOperativo!$D$2:$D$' + movBound + ',$A' + r + ',MOVIMIENTOSInsumosOperativo!$C$2:$C$' + movBound + ',"Ajuste (+)",MOVIMIENTOSInsumosOperativo!$B$2:$B$' + movBound + ',">"&P' + r + ')-SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$' + movBound + ',MOVIMIENTOSInsumosOperativo!$D$2:$D$' + movBound + ',$A' + r + ',MOVIMIENTOSInsumosOperativo!$C$2:$C$' + movBound + ',"Salida*",MOVIMIENTOSInsumosOperativo!$B$2:$B$' + movBound + ',">"&P' + r + ')-SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$' + movBound + ',MOVIMIENTOSInsumosOperativo!$D$2:$D$' + movBound + ',$A' + r + ',MOVIMIENTOSInsumosOperativo!$C$2:$C$' + movBound + ',"Ajuste (-)",MOVIMIENTOSInsumosOperativo!$B$2:$B$' + movBound + ',">"&P' + r + '))',
        ]);
        if (opts.stockDesdeConteoFisico) {
          formulasR.push(['=IF($A' + r + '="",0,IF(AND(O' + r + '<>"",P' + r + '<>""),O' + r + '+Q' + r + ',N' + r + '))']);
        }
      }

      const numRows = maxRowCat - 3;
      shCat.getRange(4, 13, numRows, 1).setFormulas(formulasM); // Col M
      shCat.getRange(4, 17, numRows, 1).setFormulas(formulasQ); // Col Q
      if (opts.stockDesdeConteoFisico) {
        shCat.getRange(4, 18, numRows, 1).setFormulas(formulasR); // Col R
      }
      catalogoFormulasActualizadas = numRows;
    }

    // Paso 6 (Opcional, requiere confirmación explícita): Limpiar bloque duplicado Freund 2026-11-19 (cotización 41102736)
    const comprasLimpiadas = [];
    if (opts.eliminarComprasDuplicadasFreund) {
      const comprasRows = listEntity_('compras', { pageSize: 5000 }).rows || [];
      const grupos = {};
      comprasRows.forEach(function (c) {
        const key = [
          String(c.fecha || '').slice(0, 10),
          String(c.proveedor || '').trim().toLowerCase(),
          String(c.sku || '').trim().toUpperCase(),
          Number(c.cant_recibida || 0),
        ].join('|');
        if (!grupos[key]) grupos[key] = [];
        grupos[key].push(c);
      });
      Object.keys(grupos).forEach(function (k) {
        const arr = grupos[k];
        if (arr.length < 2) return;
        // Solo limpiar bloque conocido Freund 2026-11-19 (SEL-002, ABR-001, ABR-005, ABR-004) conservando fila con DTE o precio neto menor
        if (k.indexOf('2026-11-19|freund|') !== 0) return;
        arr.sort(function (a, b) {
          const aHasDte = String(a.n_dte || '').trim() ? 1 : 0;
          const bHasDte = String(b.n_dte || '').trim() ? 1 : 0;
          if (aHasDte !== bHasDte) return bHasDte - aHasDte;
          return Number(a.precio_unit_pagado || 999999) - Number(b.precio_unit_pagado || 999999);
        });
        // Conservar arr[0], limpiar inputs de arr[1..n] sin anidar LockService
        const shComDup = getSheet_(SCHEMA.compras.sheet);
        const colsComDup = headerMap_(shComDup, SCHEMA.compras.headerRow);
        for (let d = 1; d < arr.length; d++) {
          const dup = arr[d];
          Object.keys(SCHEMA.compras.inputs).forEach(function (apiKey) {
            const ci = getColIdx_(colsComDup, SCHEMA.compras.inputs[apiKey]);
            if (ci) shComDup.getRange(dup._rowNumber, ci).clearContent();
          });
          logAudit_(user, 'SDD017_CLEAR_DUP_COMPRA', 'compras', 'Row_' + dup._rowNumber, dup, null);
          comprasLimpiadas.push({ fila: dup._rowNumber, sku: dup.sku, cant_recibida: dup.cant_recibida, precio: dup.precio_unit_pagado });
        }
      });
    }

    SpreadsheetApp.flush();
    touchVersion('inventario');
    touchVersion('compras');

    const resumen = {
      ok: true,
      version: SCRIPT_CONFIG.VERSION,
      duplicados_salida_limpiados: duplicadosLimpiados,
      filas_fantasma_limpiadas: fantasmasLimpiadas.length,
      tipos_normalizados: tiposNormalizados.length,
      correlativos_renumerados: renumerados,
      ultimo_seq_mov: maxSeqMov,
      catalogo_filas_formulas_actualizadas: catalogoFormulasActualizadas,
      compras_duplicadas_freund_limpiadas: comprasLimpiadas,
      diagnostico_post_reparacion: diagnosticarIntegridadStockV472(),
    };

    logAudit_(user, 'SDD017_REPARAR_INTEGRIDAD', 'sistema', 'V472', null, {
      duplicados: duplicadosLimpiados.length,
      fantasmas: fantasmasLimpiadas.length,
      tipos: tiposNormalizados.length,
      renumerados: renumerados,
      seq_mov: maxSeqMov,
      compras_freund_limpiadas: comprasLimpiadas.length,
    });

    Logger.log('repararIntegridadStockV472: ' + JSON.stringify(resumen));
    return resumen;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Helper 1-clic (solo ejecutar tras confirmar con Cristian la nota sobre ABR-001 G121 en SDD-017 §4.2):
 * Limpia el bloque duplicado de Freund del 2026-11-19 en Compras conservando los registros netos / con DTE.
 */
function limpiarComprasDuplicadasFreundV472() {
  return repararIntegridadStockV472({
    limpiarDuplicadosSalidaMismoDia: false,
    limpiarFantasmas: false,
    normalizarTipos: false,
    renumerarCorrelativos: false,
    actualizarFormulasCatalogo: false,
    eliminarComprasDuplicadasFreund: true,
  });
}

function repararSeguroV472() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const shMov = getSheet_('MOVIMIENTOSInsumosOperativo');
    const shCat = getSheet_('Catalogo');
    const shCom = getSheet_('Compras');
    const colsMov = headerMap_(shMov, 1);

    const cId = getColIdx_(colsMov, 'ID');
    const cFecha = getColIdx_(colsMov, 'Fecha');
    const cTipo = getColIdx_(colsMov, 'Tipo');
    const cSku = getColIdx_(colsMov, 'SKU');
    const cCant = getColIdx_(colsMov, 'Cantidad');
    const cOrigen = getColIdx_(colsMov, 'origen');
    const inputCols = Object.keys(SCHEMA.movimientos.inputs)
      .map(function (k) { return getColIdx_(colsMov, SCHEMA.movimientos.inputs[k]); })
      .filter(Boolean);

    const lastRow = shMov.getLastRow();
    const maxCol = Math.max(1, shMov.getLastColumn());
    const vals = lastRow >= 2 ? shMov.getRange(2, 1, lastRow - 1, maxCol).getValues() : [];

    // 1. Solo limpiar: (a) duplicados exactos del incidente 2026-12-06 ABR-001 x513 y (b) filas fantasma vacías
    let vioIncidenteAbr513 = false;
    for (let i = 0; i < vals.length; i++) {
      const rNum = i + 2;
      const r = vals[i];
      const fechaRaw = cFecha ? r[cFecha - 1] : '';
      const fechaStr = fechaRaw instanceof Date
        ? Utilities.formatDate(fechaRaw, SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd')
        : String(fechaRaw || '').trim().slice(0, 10);
      const tipo = cTipo ? String(r[cTipo - 1] || '').trim() : '';
      const sku = cSku ? String(r[cSku - 1] || '').trim().toUpperCase() : '';
      const cant = cCant ? Number(r[cCant - 1] || 0) : 0;
      const id = cId ? String(r[cId - 1] || '').trim() : '';
      const origen = cOrigen ? String(r[cOrigen - 1] || '').trim() : '';

      // Filas fantasma sin fecha ni SKU ni cantidad
      if (!fechaStr && !sku && !(cant > 0)) {
        if (id || origen) {
          inputCols.forEach(function (ci) { shMov.getRange(rNum, ci).clearContent(); });
          if (cId) shMov.getRange(rNum, cId).clearContent();
        }
        continue;
      }

      // Solo el triple disparo del 2026-12-06 (ABR-001 x 513): conservar la 1ra fila, limpiar 2da y 3ra
      if (fechaStr === '2026-12-06' && sku === 'ABR-001' && cant === 513) {
        if (vioIncidenteAbr513) {
          inputCols.forEach(function (ci) { shMov.getRange(rNum, ci).clearContent(); });
          if (cId) shMov.getRange(rNum, cId).clearContent();
          continue;
        }
        vioIncidenteAbr513 = true;
      }

      // Normalizar 'Salida (Taller)' / 'Salida (Instalador)' -> 'Salida'
      if (tipo && tipo.toLowerCase().indexOf('salida') === 0 && tipo !== 'Salida') {
        shMov.getRange(rNum, cTipo).setValue('Salida');
      }
    }

    // 2. Renumerar solo IDs duplicados o vacíos y sincronizar _SEQ
    SpreadsheetApp.flush();
    const postVals = lastRow >= 2 ? shMov.getRange(2, 1, lastRow - 1, maxCol).getValues() : [];
    const seen = {};
    const porRenumerar = [];
    let maxSeq = 0;
    for (let i = 0; i < postVals.length; i++) {
      const rNum = i + 2;
      const r = postVals[i];
      const hasData = (cFecha && r[cFecha - 1] !== '' && r[cFecha - 1] !== null) || (cSku && String(r[cSku - 1] || '').trim() !== '');
      if (!hasData) continue;
      const id = String(r[cId - 1] || '').trim();
      const m = /^MOV-(\d+)$/i.exec(id);
      if (m && !seen[id.toUpperCase()]) {
        seen[id.toUpperCase()] = true;
        if (Number(m[1]) > maxSeq) maxSeq = Number(m[1]);
      } else {
        porRenumerar.push(rNum);
      }
    }
    porRenumerar.forEach(function (rNum) {
      maxSeq++;
      shMov.getRange(rNum, cId).setValue('MOV-' + ('0000' + maxSeq).slice(-4));
    });
    const shSeq = getSheet_('_SEQ');
    const seqData = shSeq.getDataRange().getValues();
    const nowStr = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    let seqRow = -1;
    for (let s = 1; s < seqData.length; s++) {
      if (String(seqData[s][0] || '').trim() === 'MOV') { seqRow = s + 1; break; }
    }
    if (seqRow === -1) shSeq.appendRow(['MOV', maxSeq, nowStr]);
    else shSeq.getRange(seqRow, 2, 1, 2).setValues([[maxSeq, nowStr]]);

    // 3. Auto-detectar separador de fórmulas (',' vs ';') probando en M4 antes de escribir en bloque
    const maxRowCat = Math.max(1050, shCat.getLastRow());
    const movBound = Math.max(5046, shMov.getMaxRows());
    const comBound = Math.max(5050, shCom.getMaxRows());

    function buildM(r, s) {
      return '=IF($A' + r + '=""' + s + '0' + s +
        'SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$' + movBound + s + 'MOVIMIENTOSInsumosOperativo!$D$2:$D$' + movBound + s + '$A' + r + s + 'MOVIMIENTOSInsumosOperativo!$C$2:$C$' + movBound + s + '"Salida*")+' +
        'SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$' + movBound + s + 'MOVIMIENTOSInsumosOperativo!$D$2:$D$' + movBound + s + '$A' + r + s + 'MOVIMIENTOSInsumosOperativo!$C$2:$C$' + movBound + s + '"Ajuste (-)"))';
    }
    function buildQ(r, s) {
      return '=IF(OR($A' + r + '=""' + s + 'P' + r + '="")' + s + '0' + s +
        'SUMIFS(Compras!$G$2:$G$' + comBound + s + 'Compras!$C$2:$C$' + comBound + s + '$A' + r + s + 'Compras!$A$2:$A$' + comBound + s + '">"&P' + r + ')+' +
        'SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$' + movBound + s + 'MOVIMIENTOSInsumosOperativo!$D$2:$D$' + movBound + s + '$A' + r + s + 'MOVIMIENTOSInsumosOperativo!$C$2:$C$' + movBound + s + '"Devolución"' + s + 'MOVIMIENTOSInsumosOperativo!$B$2:$B$' + movBound + s + '">"&P' + r + ')+' +
        'SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$' + movBound + s + 'MOVIMIENTOSInsumosOperativo!$D$2:$D$' + movBound + s + '$A' + r + s + 'MOVIMIENTOSInsumosOperativo!$C$2:$C$' + movBound + s + '"Ajuste (+)"' + s + 'MOVIMIENTOSInsumosOperativo!$B$2:$B$' + movBound + s + '">"&P' + r + ')-' +
        'SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$' + movBound + s + 'MOVIMIENTOSInsumosOperativo!$D$2:$D$' + movBound + s + '$A' + r + s + 'MOVIMIENTOSInsumosOperativo!$C$2:$C$' + movBound + s + '"Salida*"' + s + 'MOVIMIENTOSInsumosOperativo!$B$2:$B$' + movBound + s + '">"&P' + r + ')-' +
        'SUMIFS(MOVIMIENTOSInsumosOperativo!$G$2:$G$' + movBound + s + 'MOVIMIENTOSInsumosOperativo!$D$2:$D$' + movBound + s + '$A' + r + s + 'MOVIMIENTOSInsumosOperativo!$C$2:$C$' + movBound + s + '"Ajuste (-)"' + s + 'MOVIMIENTOSInsumosOperativo!$B$2:$B$' + movBound + s + '">"&P' + r + '))';
    }

    let sep = ',';
    shCat.getRange('M4').setFormula(buildM(4, ','));
    SpreadsheetApp.flush();
    if (shCat.getRange('M4').getDisplayValue() === '#ERROR!') {
      sep = ';';
    }

    const formulasM = [];
    const formulasQ = [];
    for (let r = 4; r <= maxRowCat; r++) {
      formulasM.push([buildM(r, sep)]);
      formulasQ.push([buildQ(r, sep)]);
    }
    const numRows = maxRowCat - 3;
    shCat.getRange(4, 13, numRows, 1).setFormulas(formulasM);
    shCat.getRange(4, 17, numRows, 1).setFormulas(formulasQ);

    SpreadsheetApp.flush();
    touchVersion('inventario');
    Logger.log('Listo. Separador usado: "' + sep + '" | M4=' + shCat.getRange('M4').getDisplayValue() + ' | R4=' + shCat.getRange('R4').getDisplayValue());
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * SECCIÓN 18: SDD-018 — COSTEO REAL DE 3 CAPAS Y RECETA_COSTEO_PUERTA
 * ============================================================================
 * INVARIANTE INNEGOCIABLE (CA-01):
 * Ninguna función de esta sección escribe en MOVIMIENTOSInsumosOperativo ni
 * modifica Catalogo!I:S (STOCK ACTUAL). Todo el costeo es 100% planeación
 * y estimación sin rebaja automática de inventario.
 */

const SH_RECETA_COSTEO = 'Receta_Costeo_Puerta';
const SH_AGENTE_PREGUNTAS = 'Agente_Preguntas_Aprendizaje';

const RECETA_COSTEO_HEADERS = [
  'receta_id', 'modelo', 'sku', 'descripcion', 'cantidad_estandar',
  'unidad', 'condicion', 'origen_dato', 'confianza', 'activo',
  'ultima_validacion', 'updated_at', 'uid',
];

const AGENTE_PREGUNTAS_HEADERS = [
  'pregunta_id', 'fecha_cierre', 'categoria', 'puerta_id', 'sku_ref',
  'pregunta', 'contexto_datos', 'opciones_json', 'estado',
  'respuesta_usuario', 'accion_aplicada', 'respondido_por', 'respondido_en', 'uid',
];

const SEED_RECETA_COSTEO_PUERTA = [
  ['REC-0001', 'GENERAL', 'ABR-001', 'Disco de lija seco 127 mm Pferd grano 80 (velcro)', 4, 'disco', 'SIEMPRE', 'ESTIMADO_INICIAL', 'MEDIA', 'SI', '', '', 'seed-rec-0001'],
  ['REC-0002', 'GENERAL', 'ABR-003', 'Lija flexible multimaterial P80 230x280 mm (Fandeli)', 2, 'pliego', 'SIEMPRE', 'ESTIMADO_INICIAL', 'MEDIA', 'SI', '', '', 'seed-rec-0002'],
  ['REC-0003', 'GENERAL', 'ABR-002', 'Lija flexible multimaterial P320 230x280 mm (Fandeli)', 2, 'pliego', 'SIEMPRE', 'ESTIMADO_INICIAL', 'MEDIA', 'SI', '', '', 'seed-rec-0003'],
  ['REC-0004', 'GENERAL', 'SEL-008', 'Adhesivo híbrido blanco (Hi-Bond)', 0.35, 'unidad', 'SI_PLATINA', 'ESTIMADO_INICIAL', 'MEDIA', 'SI', '', '', 'seed-rec-0004'],
  ['REC-0005', 'GENERAL', 'PIN-031', 'Pintura estándar según color de puerta', 0.25, 'unidad', 'POR_COLOR', 'ESTIMADO_INICIAL', 'MEDIA', 'SI', '', '', 'seed-rec-0005'],
];

/**
 * Auto-detecta el separador de argumentos de fórmulas del libro (',' vs ';')
 * probando en una celda auxiliar segura fuera de los datos y restaurándola.
 */
function detectFormulaSeparator_(sh) {
  let sep = ',';
  if (!sh) return sep;
  try {
    const testCol = Math.max(sh.getLastColumn() + 2, 22);
    const cell = sh.getRange(1, testCol);
    const prevFormula = cell.getFormula();
    const prevValue = cell.getValue();
    cell.setFormula('=IF(1=1,1,0)');
    SpreadsheetApp.flush();
    if (String(cell.getDisplayValue() || '') === '#ERROR!') {
      sep = ';';
    }
    if (prevFormula) cell.setFormula(prevFormula);
    else cell.setValue(prevValue);
  } catch (e) {
    sep = ',';
  }
  return sep;
}

/**
 * Asegura la existencia y el seed inicial (idempotente) de Receta_Costeo_Puerta.
 */
function ensureRecetaCosteoSeeded_() {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(SH_RECETA_COSTEO);
  let created = false;
  let seeded = 0;
  if (!sh) {
    sh = ss.insertSheet(SH_RECETA_COSTEO);
    sh.getRange(1, 1, 1, RECETA_COSTEO_HEADERS.length).setValues([RECETA_COSTEO_HEADERS]);
    sh.setFrozenRows(1);
    created = true;
  } else if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, RECETA_COSTEO_HEADERS.length).setValues([RECETA_COSTEO_HEADERS]);
    sh.setFrozenRows(1);
  } else {
    ensureSheetHeaders_(sh, RECETA_COSTEO_HEADERS);
  }

  if (sh.getLastRow() <= 1) {
    sh.getRange(2, 1, SEED_RECETA_COSTEO_PUERTA.length, RECETA_COSTEO_HEADERS.length)
      .setValues(SEED_RECETA_COSTEO_PUERTA);
    seeded = SEED_RECETA_COSTEO_PUERTA.length;
  }
  return { sheet: sh, created: created, seeded: seeded };
}

/**
 * Asegura la existencia de la hoja Agente_Preguntas_Aprendizaje.
 */
function ensureAgentePreguntasSheet_() {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(SH_AGENTE_PREGUNTAS);
  let created = false;
  if (!sh) {
    sh = ss.insertSheet(SH_AGENTE_PREGUNTAS);
    sh.getRange(1, 1, 1, AGENTE_PREGUNTAS_HEADERS.length).setValues([AGENTE_PREGUNTAS_HEADERS]);
    sh.setFrozenRows(1);
    created = true;
  } else if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, AGENTE_PREGUNTAS_HEADERS.length).setValues([AGENTE_PREGUNTAS_HEADERS]);
    sh.setFrozenRows(1);
  } else {
    ensureSheetHeaders_(sh, AGENTE_PREGUNTAS_HEADERS);
  }
  return { sheet: sh, created: created };
}

/**
 * Setup idempotente de SDD-018 (v4.8.0.0):
 *  1) Agrega columnas capa, costo_unit_ref y subtotal_est a Req_Metales,
 *     rellena capa por defecto y aplica fórmulas locale-safe (',' vs ';') sin #ERROR!.
 *  2) Crea y siembra Receta_Costeo_Puerta (5 consumibles estándar).
 *  3) Crea Agente_Preguntas_Aprendizaje.
 *  NUNCA toca MOVIMIENTOSInsumosOperativo ni Catalogo!I:S.
 */
function setupSDD018() {
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    // 1. Extender Req_Metales
    const shReq = ensureReqMetalesV48Headers_();
    const sep = detectFormulaSeparator_(shReq);
    const lastRow = shReq.getLastRow();
    let reqBackfilled = 0;

    if (lastRow >= 2) {
      const data = shReq.getRange(2, 1, lastRow - 1, REQ_METALES_HEADERS.length).getValues();
      const capasCol = [];
      const formulasCosto = [];
      const formulasSubtotal = [];

      for (let i = 0; i < data.length; i++) {
        const rNum = i + 2;
        const sku = String(data[i][2] || '').trim().toUpperCase();
        const capaActual = String(data[i][15] || '').trim();
        const capaFinal = capaActual ? normalizarCapaReq_(capaActual, sku) : normalizarCapaReq_('', sku);
        if (!capaActual && sku) reqBackfilled++;
        capasCol.push([capaFinal]);

        // Fórmulas estándar compatibles con Excel y Google Sheets con separador auto-detectado
        formulasCosto.push([
          '=IF(C' + rNum + '=""' + sep + '0' + sep + 'IFERROR(INDEX(Catalogo!$V$4:$V$1050' + sep + 'MATCH(C' + rNum + sep + 'Catalogo!$A$4:$A$1050' + sep + '0))' + sep + '0))'
        ]);
        formulasSubtotal.push([
          '=IF(OR(C' + rNum + '=""' + sep + 'E' + rNum + '="")' + sep + '0' + sep + 'ROUND(E' + rNum + '*Q' + rNum + sep + '2))'
        ]);
      }

      shReq.getRange(2, 16, data.length, 1).setValues(capasCol);
      shReq.getRange(2, 17, data.length, 1).setFormulas(formulasCosto);
      shReq.getRange(2, 18, data.length, 1).setFormulas(formulasSubtotal);
      SpreadsheetApp.flush();
    }

    // 2. Receta_Costeo_Puerta
    const recetaRes = ensureRecetaCosteoSeeded_();

    // 3. Agente_Preguntas_Aprendizaje
    const preguntasRes = ensureAgentePreguntasSheet_();

    touchVersion('reqmetales');
    touchVersion('reglas');

    return {
      ok: true,
      version: SCRIPT_CONFIG.VERSION,
      formula_separator: sep,
      req_metales_rows: Math.max(0, lastRow - 1),
      req_metales_capa_backfilled: reqBackfilled,
      receta_created: recetaRes.created,
      receta_seeded: recetaRes.seeded,
      preguntas_created: preguntasRes.created,
      afecta_inventario: false,
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Resuelve SKU de pintura PIN-* según texto de AgendaDePuertas.color.
 */
function resolvePinturaPorColor_(colorStr, costoMap, fallbackSku) {
  const fb = String(fallbackSku || 'PIN-031').trim().toUpperCase();
  const normColor = String(colorStr || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (!normColor) return fb;

  const stopWords = { DE: 1, LA: 1, EL: 1, Y: 1, CON: 1, SIN: 1, EN: 1, PUERTA: 1, BALCON: 1, COLOR: 1 };
  const tokens = normColor
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(function (t) { return t.length >= 3 && !stopWords[t]; });

  if (tokens.length === 0) return fb;

  let bestSku = fb;
  let bestScore = 0;

  Object.keys(costoMap || {}).forEach(function (sku) {
    if (sku.indexOf('PIN-') !== 0) return;
    const item = costoMap[sku];
    const descNorm = String((item && item.descripcion) || '')
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    let score = 0;
    tokens.forEach(function (tok) {
      if (descNorm.indexOf(tok) !== -1) score += tok.length;
    });
    if (score > bestScore) {
      bestScore = score;
      bestSku = sku;
    }
  });

  return bestSku;
}

/**
 * Evalúa si una línea de Receta_Costeo_Puerta aplica a la puerta actual.
 */
function evaluarCondicionReceta_(condicion, puerta, tienePinturaEspecialManual) {
  const cond = String(condicion || 'SIEMPRE').trim().toUpperCase();
  if (cond === 'SIEMPRE') return true;
  if (cond === 'SI_PLATINA') {
    const plat = String((puerta && puerta.platina) || '').trim().toUpperCase();
    if (!plat) return false;
    if (plat === 'NO' || plat === 'N/A' || plat === 'NINGUNA' || plat === 'SIN PLATINA' || plat === '0') return false;
    return true;
  }
  if (cond === 'SI_ABATIBLE') {
    const txt = [
      (puerta && puerta.vidrio) || '',
      (puerta && puerta.notas_tecnicas) || '',
      (puerta && puerta.modelo) || '',
    ].join(' ').toUpperCase();
    return txt.indexOf('ABATIBLE') !== -1 || txt.indexOf('BATIENTE') !== -1 || txt.indexOf('VENTANA') !== -1;
  }
  if (cond === 'POR_COLOR') {
    // Si el taller ya cargó PINTURA_ESPECIAL en Capa 2, no duplicar la pintura estándar
    return !tienePinturaEspecialManual;
  }
  return false;
}

/**
 * Núcleo de cálculo de costeo real estimado en 3 capas para una puerta (solo lectura).
 */
function calcularCosteoPuertaCore_(puerta, lineasPuerta, costoMap, recetaActiva) {
  const pid = String((puerta && puerta.sku_puerta) || '').trim();
  const modeloPuerta = String((puerta && puerta.modelo) || '').trim().toUpperCase();
  const unidades = Math.max(1, Number((puerta && puerta.unidades) || 1));

  const metales = [];
  const herrajes = [];
  const consumiblesEst = [];
  const alertasMap = {};

  let costoMetales = 0;
  let costoHerrajes = 0;
  let costoConsumibles = 0;
  let tienePinturaEspecialManual = false;

  function registrarAlertaPrecio(sku, material, capa) {
    const key = String(sku || material || '').toUpperCase();
    if (!key || alertasMap[key]) return;
    alertasMap[key] = {
      sku: sku || 'NUEVO',
      material: material || sku || 'Sin descripción',
      capa: capa,
      motivo: 'Sin precio de valoración en Catálogo ($0.00)',
    };
  }

  // Capas 1 y 2 desde Req_Metales activas
  (lineasPuerta || []).forEach(function (l) {
    const sku = String(l.sku || 'NUEVO').trim().toUpperCase();
    const capa = normalizarCapaReq_(l.capa, sku);
    const cantidad = Number(l.cantidad || 0);
    const catInfo = costoMap[sku];
    const costoUnit = (catInfo && Number(catInfo.costo_unit || 0) > 0)
      ? Number(catInfo.costo_unit)
      : Number(l.costo_unit_ref || 0);
    const subtotal = Math.round(cantidad * costoUnit * 100) / 100;

    if (capa === 'PINTURA_ESPECIAL') {
      tienePinturaEspecialManual = true;
    }

    const item = {
      req_id: l.req_id || '',
      sku: sku,
      material: l.material || (catInfo && catInfo.descripcion) || sku,
      capa: capa,
      cantidad: cantidad,
      unidad: l.unidad || (catInfo && catInfo.unidad) || 'unidad',
      uso: l.uso || '',
      confirmada: String(l.confirmada || '').trim().toUpperCase() === 'SI' ? 'SI' : 'NO',
      costo_unit: Math.round(costoUnit * 10000) / 10000,
      subtotal: subtotal,
      sin_precio: !(costoUnit > 0),
    };

    if (!(costoUnit > 0)) {
      registrarAlertaPrecio(sku, item.material, capa);
    }

    if (capa === 'METAL') {
      metales.push(item);
      costoMetales += subtotal;
    } else {
      herrajes.push(item);
      costoHerrajes += subtotal;
    }
  });

  // Capa 3: Consumibles estándar desde Receta_Costeo_Puerta
  // Prioridad: receta específica del modelo sobre 'GENERAL' para el mismo SKU
  const recetaPorSku = {};
  (recetaActiva || []).forEach(function (rec) {
    const recMod = String(rec.modelo || 'GENERAL').trim().toUpperCase();
    if (recMod !== 'GENERAL' && recMod !== modeloPuerta) return;
    const skuKey = String(rec.sku || '').trim().toUpperCase();
    if (!skuKey) return;
    const existente = recetaPorSku[skuKey];
    if (!existente || (recMod === modeloPuerta && String(existente.modelo || '').toUpperCase() === 'GENERAL')) {
      recetaPorSku[skuKey] = rec;
    }
  });

  Object.keys(recetaPorSku).forEach(function (skuKey) {
    const rec = recetaPorSku[skuKey];
    if (!evaluarCondicionReceta_(rec.condicion, puerta, tienePinturaEspecialManual)) return;

    const cond = String(rec.condicion || 'SIEMPRE').trim().toUpperCase();
    const skuEfectivo = cond === 'POR_COLOR'
      ? resolvePinturaPorColor_(puerta && puerta.color, costoMap, skuKey)
      : skuKey;

    const catInfo = costoMap[skuEfectivo] || costoMap[skuKey];
    const costoUnit = (catInfo && Number(catInfo.costo_unit || 0)) || 0;
    const cantBase = Number(rec.cantidad_estandar || 0);
    const cantTotal = Math.round(cantBase * unidades * 1000) / 1000;
    const subtotal = Math.round(cantTotal * costoUnit * 100) / 100;
    const descFinal = (catInfo && catInfo.descripcion) || rec.descripcion || skuEfectivo;

    if (!(costoUnit > 0)) {
      registrarAlertaPrecio(skuEfectivo, descFinal, 'CONSUMIBLE_EST');
    }

    consumiblesEst.push({
      receta_id: rec.receta_id || '',
      sku: skuEfectivo,
      sku_receta: skuKey,
      material: descFinal,
      capa: 'CONSUMIBLE_EST',
      condicion: cond,
      cantidad_por_puerta: cantBase,
      cantidad: cantTotal,
      unidad: rec.unidad || (catInfo && catInfo.unidad) || 'unidad',
      costo_unit: Math.round(costoUnit * 10000) / 10000,
      subtotal: subtotal,
      origen_dato: rec.origen_dato || 'ESTIMADO_INICIAL',
      confianza: rec.confianza || 'MEDIA',
      etiqueta: 'AUTO · SOLO COSTEO',
      sin_precio: !(costoUnit > 0),
    });

    costoConsumibles += subtotal;
  });

  costoMetales = Math.round(costoMetales * 100) / 100;
  costoHerrajes = Math.round(costoHerrajes * 100) / 100;
  costoConsumibles = Math.round(costoConsumibles * 100) / 100;
  const costoTotal = Math.round((costoMetales + costoHerrajes + costoConsumibles) * 100) / 100;
  const costoPorUnidad = Math.round((costoTotal / unidades) * 100) / 100;
  const alertasSinPrecio = Object.keys(alertasMap).map(function (k) { return alertasMap[k]; });

  return {
    puerta_id: pid,
    cliente: (puerta && puerta.cliente) || '',
    modelo: (puerta && puerta.modelo) || '',
    taller: (puerta && puerta.taller) || '',
    estado: (puerta && puerta.estado) || '',
    color: (puerta && puerta.color) || '',
    platina: (puerta && puerta.platina) || '',
    unidades: unidades,
    metales: metales,
    herrajes: herrajes,
    consumibles_est: consumiblesEst,
    costo_metales: costoMetales,
    costo_herrajes: costoHerrajes,
    costo_consumibles_est: costoConsumibles,
    costo_directo_total: costoTotal,
    costo_por_unidad: costoPorUnidad,
    alertas_sin_precio: alertasSinPrecio,
    pintura_especial_manual: tienePinturaEspecialManual,
    afecta_inventario: false,
    aviso_seguridad: 'Planeación y costeo — no genera salida de inventario',
  };
}

/**
 * Endpoint costeo.porPuerta — Costeo real estimado en 3 capas de una puerta.
 */
function handleCosteoPorPuerta_(params) {
  const p = params || {};
  const puertaId = String(p.puerta_id || p.sku_puerta || '').trim();
  if (!puertaId) throw appError_('VALIDATION', 'puerta_id es obligatorio.');

  ensureRecetaCosteoSeeded_();
  const puertasRes = listEntity_('agenda_puertas', { pageSize: 5000 });
  const puerta = ((puertasRes && puertasRes.rows) || []).find(function (r) {
    return String(r.sku_puerta || '').trim() === puertaId;
  });
  if (!puerta) throw appError_('NOT_FOUND', 'Puerta no encontrada en AgendaDePuertas: ' + puertaId);

  const reqData = handleReqMetalList_({ puerta_id: puertaId, incluir_anuladas: false });
  const costoMap = getCostoUnitarioCatalogoMap_();
  const recetaAll = (listEntity_('receta_costeo_puerta', { pageSize: 500 }).rows || []).filter(function (r) {
    return String(r.activo || 'SI').trim().toUpperCase() !== 'NO';
  });

  const costeo = calcularCosteoPuertaCore_(puerta, reqData.items || [], costoMap, recetaAll);
  return Object.assign({ ok: true }, costeo);
}

/**
 * Endpoint costeo.resumenFabricacion — Costeo agregado de todas las puertas activas en fabricación.
 */
function handleCosteoResumenFabricacion_(params) {
  const p = params || {};
  const filtroTaller = String(p.taller || '').trim();
  const filtroEstado = String(p.estado || '').trim();

  ensureRecetaCosteoSeeded_();
  const puertasRes = listEntity_('agenda_puertas', { pageSize: 5000 });
  const puertasAll = (puertasRes && puertasRes.rows) || [];
  const reqData = handleReqMetalList_({ incluir_anuladas: false });
  const costoMap = getCostoUnitarioCatalogoMap_();
  const recetaActiva = (listEntity_('receta_costeo_puerta', { pageSize: 500 }).rows || []).filter(function (r) {
    return String(r.activo || 'SI').trim().toUpperCase() !== 'NO';
  });

  const lineasPorPuerta = {};
  (reqData.items || []).forEach(function (l) {
    const pid = String(l.puerta_id || '').trim();
    if (!pid) return;
    if (!lineasPorPuerta[pid]) lineasPorPuerta[pid] = [];
    lineasPorPuerta[pid].push(l);
  });

  const puertasOut = [];
  let sumMetales = 0;
  let sumHerrajes = 0;
  let sumConsumibles = 0;
  let sumTotal = 0;
  let puertasConAlertas = 0;

  puertasAll.forEach(function (puerta) {
    const pid = String(puerta.sku_puerta || '').trim();
    if (!pid) return;
    if (!isPuertaEnEtapaMetales_(puerta.estado)) return;
    if (filtroTaller && filtroTaller !== 'TODOS' && String(puerta.taller || '').trim() !== filtroTaller) return;
    if (filtroEstado && filtroEstado !== 'TODOS' && normalizarEstadoPuertaReq_(puerta.estado) !== normalizarEstadoPuertaReq_(filtroEstado)) return;

    const c = calcularCosteoPuertaCore_(puerta, lineasPorPuerta[pid] || [], costoMap, recetaActiva);
    puertasOut.push(c);
    sumMetales += c.costo_metales;
    sumHerrajes += c.costo_herrajes;
    sumConsumibles += c.costo_consumibles_est;
    sumTotal += c.costo_directo_total;
    if (c.alertas_sin_precio.length > 0) puertasConAlertas++;
  });

  return {
    ok: true,
    puertas: puertasOut,
    totales: {
      puertas_activas: puertasOut.length,
      costo_metales: Math.round(sumMetales * 100) / 100,
      costo_herrajes: Math.round(sumHerrajes * 100) / 100,
      costo_consumibles_est: Math.round(sumConsumibles * 100) / 100,
      costo_directo_total: Math.round(sumTotal * 100) / 100,
      puertas_con_alertas_precio: puertasConAlertas,
    },
    afecta_inventario: false,
  };
}

/**
 * Endpoint costeo.receta.list — Lista la receta estándar de consumibles (Capa 3).
 */
function handleCosteoRecetaList_(params) {
  const p = params || {};
  ensureRecetaCosteoSeeded_();
  const rows = (listEntity_('receta_costeo_puerta', { pageSize: 500 }).rows || []);
  const soloActivos = p.solo_activos === true;
  const costoMap = getCostoUnitarioCatalogoMap_();

  const items = rows.filter(function (r) {
    if (soloActivos && String(r.activo || 'SI').trim().toUpperCase() === 'NO') return false;
    return Boolean(String(r.receta_id || r.sku || '').trim());
  }).map(function (r) {
    const sku = String(r.sku || '').trim().toUpperCase();
    const cat = costoMap[sku];
    const costoUnit = (cat && Number(cat.costo_unit || 0)) || 0;
    const cant = Number(r.cantidad_estandar || 0);
    return Object.assign({}, r, {
      sku: sku,
      cantidad_estandar: cant,
      costo_unit_catalogo: Math.round(costoUnit * 10000) / 10000,
      subtotal_est_puerta: Math.round(cant * costoUnit * 100) / 100,
    });
  });

  return {
    ok: true,
    items: items,
    total: items.length,
  };
}

/**
 * Endpoint costeo.receta.upsert — Crea o actualiza una línea de Receta_Costeo_Puerta.
 */
function handleCosteoRecetaUpsert_(params, user, requestId) {
  const p = params || {};
  ensureRecetaCosteoSeeded_();

  const sku = String(p.sku || '').trim().toUpperCase();
  if (!sku) throw appError_('VALIDATION', 'sku es obligatorio para Receta_Costeo_Puerta.');

  const cantidad = Number(p.cantidad_estandar);
  if (isNaN(cantidad) || cantidad < 0) {
    throw appError_('VALIDATION', 'cantidad_estandar debe ser un número mayor o igual a 0.');
  }

  const condicion = String(p.condicion || 'SIEMPRE').trim().toUpperCase();
  const validCond = ['SIEMPRE', 'SI_PLATINA', 'SI_ABATIBLE', 'POR_COLOR'];
  if (validCond.indexOf(condicion) === -1) {
    throw appError_('VALIDATION', 'condicion inválida. Permitidas: ' + validCond.join(', '));
  }

  let recetaId = String(p.receta_id || '').trim();
  const modelo = String(p.modelo || 'GENERAL').trim().toUpperCase();

  if (!recetaId) {
    const existentes = (listEntity_('receta_costeo_puerta', { pageSize: 500 }).rows || []);
    const match = existentes.find(function (r) {
      return String(r.modelo || 'GENERAL').trim().toUpperCase() === modelo &&
        String(r.sku || '').trim().toUpperCase() === sku;
    });
    if (match && match.receta_id) {
      recetaId = String(match.receta_id).trim();
    } else {
      recetaId = nextCorrelative_('REC_COST', 'REC', 4).formatted;
    }
  }

  const hoy = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const costoMap = getCostoUnitarioCatalogoMap_();
  const catInfo = costoMap[sku];

  const payload = {
    receta_id: recetaId,
    modelo: modelo,
    sku: sku,
    descripcion: String(p.descripcion || (catInfo && catInfo.descripcion) || sku).trim(),
    cantidad_estandar: Math.round(cantidad * 1000) / 1000,
    unidad: String(p.unidad || (catInfo && catInfo.unidad) || 'unidad').trim(),
    condicion: condicion,
    origen_dato: String(p.origen_dato || 'VALIDADO_ADMIN').trim().toUpperCase(),
    confianza: String(p.confianza || 'ALTA').trim().toUpperCase(),
    activo: String(p.activo || 'SI').trim().toUpperCase() === 'NO' ? 'NO' : 'SI',
    ultima_validacion: String(p.ultima_validacion || hoy).trim(),
  };

  const res = upsertByPk_('receta_costeo_puerta', recetaId, payload, user, requestId);
  touchVersion('reqmetales');

  return {
    ok: true,
    receta: payload,
    upsert: res,
  };
}

/* ============================================================================
 * SECCIÓN 19: SDD-018 — MOTOR DE APRENDIZAJE DIARIO IA (18:30 EL SALVADOR)
 * ============================================================================
 * INVARIANTE INNEGOCIABLE (CA-01):
 * El cierre diario y las respuestas del usuario NUNCA escriben en
 * MOVIMIENTOSInsumosOperativo ni alteran Catalogo!I:S.
 */

/**
 * Instala el disparador diario a las 18:30 (America/El_Salvador) para el cierre
 * de aprendizaje del agente IA.
 */
function installDailyLearningTrigger() {
  const fnName = 'ejecutarCierreAprendizajeDiario';
  const triggers = ScriptApp.getProjectTriggers();
  let removed = 0;
  triggers.forEach(function (t) {
    if (t.getHandlerFunction() === fnName) {
      ScriptApp.deleteTrigger(t);
      removed++;
    }
  });

  ScriptApp.newTrigger(fnName)
    .timeBased()
    .everyDays(1)
    .atHour(18)
    .nearMinute(30)
    .inTimezone(SCRIPT_CONFIG.TIMEZONE)
    .create();

  Logger.log('✔ Trigger diario de aprendizaje IA instalado (18:30 America/El_Salvador).');
  return {
    ok: true,
    handler: fnName,
    hora: '18:30',
    timezone: SCRIPT_CONFIG.TIMEZONE,
    triggers_reemplazados: removed,
  };
}

/**
 * Wrapper público para ejecución desde Trigger de Google Apps Script.
 */
function ejecutarCierreAprendizajeDiario() {
  return ejecutarCierreAprendizajeDiario_({ forzar: false }, { username: 'trigger_1830', role: 'admin' });
}

/**
 * Motor de cierre diario (Señales A, B, C y D + síntesis Groq con fallback determinístico).
 */
function ejecutarCierreAprendizajeDiario_(params, user) {
  const p = params || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    ensureRecetaCosteoSeeded_();
    ensureAgentePreguntasSheet_();

    const tz = SCRIPT_CONFIG.TIMEZONE || 'America/El_Salvador';
    const now = new Date();
    const fechaCierre = String(p.fecha || Utilities.formatDate(now, tz, 'yyyy-MM-dd')).trim();
    const fechaCompact = fechaCierre.replace(/-/g, '');
    const forzar = Boolean(p.forzar);
    const maxPreguntas = Math.min(5, Math.max(1, Number(p.max_preguntas || 5)));

    const existentes = (listEntity_('agente_preguntas_aprendizaje', { pageSize: 1000 }).rows || []);
    const delDia = existentes.filter(function (r) {
      return String(r.fecha_cierre || '').trim().slice(0, 10) === fechaCierre;
    });

    if (delDia.length > 0 && !forzar) {
      return {
        ok: true,
        idempotent: true,
        fecha_cierre: fechaCierre,
        preguntas_generadas: 0,
        existentes_del_dia: delDia.length,
        mensaje: 'Ya existe un cierre ejecutado para ' + fechaCierre + '. Usa forzar=true para generar preguntas adicionales.',
        preguntas: delDia,
      };
    }

    // Evitar duplicar preguntas ya PENDIENTES sobre el mismo tema (categoria + sku_ref + puerta_id)
    const pendientesKey = {};
    existentes.forEach(function (r) {
      if (String(r.estado || '').trim().toUpperCase() !== 'PENDIENTE') return;
      const k = [
        String(r.categoria || '').trim().toUpperCase(),
        String(r.sku_ref || '').trim().toUpperCase(),
        String(r.puerta_id || '').trim().toUpperCase(),
      ].join('|');
      pendientesKey[k] = true;
    });

    const costoMap = getCostoUnitarioCatalogoMap_();
    const puertasAll = (listEntity_('agenda_puertas', { pageSize: 5000 }).rows || []);
    const puertasById = {};
    const puertasActivasFab = [];
    puertasAll.forEach(function (pt) {
      const pid = String(pt.sku_puerta || '').trim();
      if (!pid) return;
      puertasById[pid] = pt;
      if (isPuertaEnEtapaMetales_(pt.estado)) puertasActivasFab.push(pt);
    });

    const reqActivas = (handleReqMetalList_({ incluir_anuladas: false }).items || []);
    const recetaActiva = (listEntity_('receta_costeo_puerta', { pageSize: 500 }).rows || []).filter(function (r) {
      return String(r.activo || 'SI').trim().toUpperCase() !== 'NO';
    });
    const bomRows = (fcRead_('bom').rows || []).filter(function (b) {
      return String(b.activo || 'SI').trim().toUpperCase() !== 'NO';
    });
    const movRows = (listEntity_('movimientos', { pageSize: 5000 }).rows || []);

    const hallazgos = [];
    function pushHallazgo(h) {
      const k = [
        String(h.categoria || '').toUpperCase(),
        String(h.sku_ref || '').toUpperCase(),
        String(h.puerta_id || '').toUpperCase(),
      ].join('|');
      if (pendientesKey[k]) return;
      pendientesKey[k] = true;
      hallazgos.push(h);
    }

    // ------------------------------------------------------------------
    // SEÑAL A (COSTEO_CONSUMIBLE): Desviación >= 25% entre salidas reales
    // de consumibles (últimos 7 días) y Receta_Costeo_Puerta
    // ------------------------------------------------------------------
    const cutoffDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const salidasConsumible7d = {};
    const puertasConMov7d = {};

    movRows.forEach(function (m) {
      const tipo = String(m.tipo || m.tipo_movimiento || '').trim();
      if (!isTipoSalida_(tipo)) return;
      const fRaw = m.fecha;
      let dt = null;
      if (fRaw instanceof Date) dt = fRaw;
      else if (fRaw) {
        const parsed = new Date(fRaw);
        if (!isNaN(parsed.getTime())) dt = parsed;
      }
      if (!dt || dt < cutoffDate) return;

      const sku = String(m.sku || '').trim().toUpperCase();
      const cant = Math.abs(Number(m.cantidad || 0));
      if (!sku || !(cant > 0)) return;
      salidasConsumible7d[sku] = (salidasConsumible7d[sku] || 0) + cant;

      const refPuerta = String(m.puerta_sku || m.ref_id || '').trim();
      if (refPuerta) puertasConMov7d[refPuerta] = true;
    });

    const basePuertasRecientes = Math.max(Object.keys(puertasConMov7d).length, puertasActivasFab.length, 1);
    recetaActiva.forEach(function (rec) {
      const sku = String(rec.sku || '').trim().toUpperCase();
      const std = Number(rec.cantidad_estandar || 0);
      const totalSal = Number(salidasConsumible7d[sku] || 0);
      if (!(std > 0) || !(totalSal > 0)) return;

      const promReal = Math.round((totalSal / basePuertasRecientes) * 100) / 100;
      const desvPct = Math.round((Math.abs(promReal - std) / std) * 100);
      if (desvPct >= 25 && promReal > 0) {
        const desc = rec.descripcion || (costoMap[sku] && costoMap[sku].descripcion) || sku;
        const unit = rec.unidad || 'unidad';
        pushHallazgo({
          prioridad: 90 + Math.min(desvPct, 100),
          categoria: 'COSTEO_CONSUMIBLE',
          puerta_id: '',
          sku_ref: sku,
          pregunta: 'En los últimos 7 días salieron ' + totalSal + ' ' + unit + ' de ' + desc + ' (' + sku + ') para ' + basePuertasRecientes + ' puerta(s) activa(s) (~' + promReal + ' ' + unit + '/puerta vs ' + std + ' en receta). ¿Actualizo el estándar de costeo a ' + promReal + ' ' + unit + '/puerta?',
          contexto_datos: 'Salidas 7d: ' + totalSal + ' ' + unit + ' | Base puertas: ' + basePuertasRecientes + ' | Promedio real: ' + promReal + ' vs Receta actual: ' + std + ' (desviación ' + desvPct + '%)',
          opciones: [
            {
              id: 'OPT_UPDATE_RECETA',
              label: 'Sí, actualizar a ' + promReal + ' ' + unit + '/puerta',
              action: 'UPDATE_RECETA',
              payload: {
                receta_id: rec.receta_id,
                modelo: rec.modelo || 'GENERAL',
                sku: sku,
                descripcion: desc,
                cantidad_estandar: promReal,
                unidad: unit,
                condicion: rec.condicion || 'SIEMPRE',
              },
            },
            {
              id: 'OPT_KEEP',
              label: 'No, fue consumo puntual (mantener ' + std + ')',
              action: 'KEEP',
              payload: { motivo: 'Consumo puntual fuera de estándar' },
            },
            {
              id: 'OPT_DISMISS',
              label: 'Descartar pregunta',
              action: 'DISMISS',
              payload: {},
            },
          ],
        });
      }
    });

    // ------------------------------------------------------------------
    // SEÑAL B (BOM_METAL / HERRAJE_ESTANDAR): Mismo SKU agregado
    // manualmente en >= 2 puertas del mismo modelo y ausente en BOM_Puertas
    // ------------------------------------------------------------------
    const bomSet = {};
    bomRows.forEach(function (b) {
      const k = String(b.modelo || '').trim().toUpperCase() + '|' + String(b.sku || '').trim().toUpperCase();
      bomSet[k] = true;
    });

    const modeloSkuPuertas = {};
    reqActivas.forEach(function (l) {
      const sku = String(l.sku || '').trim().toUpperCase();
      const pid = String(l.puerta_id || '').trim();
      if (!sku || sku === 'NUEVO' || !pid) return;
      const pt = puertasById[pid];
      const mod = String((pt && pt.modelo) || '').trim().toUpperCase();
      if (!mod || mod === 'PERSONALIZADA') return;

      const key = mod + '|' + sku;
      if (bomSet[key]) return;
      if (!modeloSkuPuertas[key]) {
        modeloSkuPuertas[key] = {
          modelo: mod,
          sku: sku,
          material: l.material || (costoMap[sku] && costoMap[sku].descripcion) || sku,
          capa: normalizarCapaReq_(l.capa, sku),
          unidad: l.unidad || 'unidad',
          puertas: {},
          cantidades: [],
        };
      }
      modeloSkuPuertas[key].puertas[pid] = true;
      modeloSkuPuertas[key].cantidades.push(Number(l.cantidad || 0));
    });

    Object.keys(modeloSkuPuertas).forEach(function (key) {
      const g = modeloSkuPuertas[key];
      const listaPuertas = Object.keys(g.puertas);
      if (listaPuertas.length < 2) return;
      const promCant = Math.round((g.cantidades.reduce(function (a, b) { return a + b; }, 0) / g.cantidades.length) * 100) / 100;
      const cat = g.capa === 'METAL' ? 'BOM_METAL' : 'HERRAJE_ESTANDAR';
      pushHallazgo({
        prioridad: 85 + listaPuertas.length * 5,
        categoria: cat,
        puerta_id: listaPuertas[0],
        sku_ref: g.sku,
        pregunta: 'Se agregó ' + g.material + ' (' + g.sku + ') en ' + listaPuertas.length + ' puertas del modelo ' + g.modelo + ' (' + listaPuertas.slice(0, 3).join(', ') + ') sin estar en BOM_Puertas (promedio ' + promCant + ' ' + g.unidad + '). ¿Lo registro como estándar observado del modelo ' + g.modelo + '?',
        contexto_datos: 'Modelo: ' + g.modelo + ' | SKU: ' + g.sku + ' | Puertas: ' + listaPuertas.join(', ') + ' | Promedio: ' + promCant + ' ' + g.unidad,
        opciones: [
          {
            id: 'OPT_ADD_BOM_OBS',
            label: 'Sí, registrar observación BOM (' + promCant + ' ' + g.unidad + ')',
            action: 'ADD_BOM_OBS',
            payload: {
              modelo: g.modelo,
              sku: g.sku,
              puerta_sku: listaPuertas[0],
              cantidad_real: promCant,
            },
          },
          {
            id: 'OPT_ADD_REGLA',
            label: 'Crear regla activa para modelo ' + g.modelo,
            action: 'ADD_REGLA',
            payload: {
              modulo: 'PUERTAS',
              tipo: 'VALIDACION',
              condicion_logica: 'Modelo ' + g.modelo + ' requiere ' + g.sku + ' (' + promCant + ' ' + g.unidad + ')',
              mensaje_alerta: 'El modelo ' + g.modelo + ' normalmente utiliza ' + g.material + ' (' + g.sku + ', ~' + promCant + ' ' + g.unidad + '). Verificar inclusión en materiales.',
              severidad: 'ADVERTENCIA',
            },
          },
          {
            id: 'OPT_KEEP',
            label: 'Solo fue excepción de esas puertas',
            action: 'KEEP',
            payload: {},
          },
        ],
      });
    });

    // ------------------------------------------------------------------
    // SEÑAL C (PRECIO_FALTANTE): SKUs con costo $0.00 usados en puertas activas
    // ------------------------------------------------------------------
    const sinPrecioPorSku = {};
    reqActivas.forEach(function (l) {
      const pid = String(l.puerta_id || '').trim();
      const pt = puertasById[pid];
      if (!pt || !isPuertaEnEtapaMetales_(pt.estado)) return;
      const sku = String(l.sku || '').trim().toUpperCase();
      if (!sku || sku === 'NUEVO') return;
      const cat = costoMap[sku];
      const costoUnit = (cat && Number(cat.costo_unit || 0)) || 0;
      if (costoUnit > 0) return;

      if (!sinPrecioPorSku[sku]) {
        sinPrecioPorSku[sku] = {
          sku: sku,
          material: l.material || (cat && cat.descripcion) || sku,
          puertas: {},
        };
      }
      sinPrecioPorSku[sku].puertas[pid] = true;
    });

    Object.keys(sinPrecioPorSku).forEach(function (sku) {
      const sp = sinPrecioPorSku[sku];
      const lista = Object.keys(sp.puertas);
      pushHallazgo({
        prioridad: 75 + lista.length * 4,
        categoria: 'PRECIO_FALTANTE',
        puerta_id: lista[0] || '',
        sku_ref: sku,
        pregunta: 'El material ' + sp.material + ' (' + sku + ') está asignado en ' + lista.length + ' puerta(s) en fabricación (' + lista.slice(0, 3).join(', ') + '), pero tiene costo $0.00 en Catálogo. ¿Debo crear una alerta operativa para cotizar y cargar su precio?',
        contexto_datos: 'SKU sin precio: ' + sku + ' | Puertas afectadas: ' + lista.join(', ') + ' | Impacto: costeo directo subestimado',
        opciones: [
          {
            id: 'OPT_ADD_REGLA_PRECIO',
            label: 'Sí, activar alerta para exigir precio en ' + sku,
            action: 'ADD_REGLA',
            payload: {
              modulo: 'COMPRAS',
              tipo: 'VALIDACION',
              condicion_logica: 'SKU ' + sku + ' sin precio de valoración en Catálogo',
              mensaje_alerta: 'Falta registrar precio neto sin IVA de ' + sp.material + ' (' + sku + ') en Precios_Proveedor / Catálogo para costeo exacto de puertas.',
              severidad: 'ADVERTENCIA',
            },
          },
          {
            id: 'OPT_KEEP_PRECIO',
            label: 'Lo cargaré manualmente en Precios',
            action: 'KEEP',
            payload: { nota: 'Pendiente carga manual en Precios_Proveedor' },
          },
        ],
      });
    });

    // ------------------------------------------------------------------
    // SEÑAL D (HERRAJE_ESTANDAR): Puerta en fabricación con cerradura/haladera
    // especificada en AgendaDePuertas pero sin líneas de Capa 2 (HERRAJE)
    // ------------------------------------------------------------------
    const capasPorPuerta = {};
    reqActivas.forEach(function (l) {
      const pid = String(l.puerta_id || '').trim();
      if (!pid) return;
      if (!capasPorPuerta[pid]) capasPorPuerta[pid] = { METAL: 0, HERRAJE: 0, PINTURA_ESPECIAL: 0 };
      const c = normalizarCapaReq_(l.capa, l.sku);
      capasPorPuerta[pid][c] = (capasPorPuerta[pid][c] || 0) + 1;
    });

    puertasActivasFab.forEach(function (pt) {
      const pid = String(pt.sku_puerta || '').trim();
      const cerr = String(pt.cerradura || '').trim();
      const hala = String(pt.haladera || '').trim();
      const cerrValida = cerr && ['NO', 'NINGUNA', 'N/A', 'PENDIENTE', 'SIN CERRADURA'].indexOf(cerr.toUpperCase()) === -1;
      const halaValida = hala && ['NO', 'NINGUNA', 'N/A', 'PENDIENTE', 'SIN HALADERA'].indexOf(hala.toUpperCase()) === -1;
      if (!cerrValida && !halaValida) return;

      const stats = capasPorPuerta[pid] || { METAL: 0, HERRAJE: 0 };
      if (stats.METAL > 0 && stats.HERRAJE === 0) {
        const esp = [cerrValida ? ('Cerradura: ' + cerr) : '', halaValida ? ('Haladera: ' + hala) : '']
          .filter(Boolean).join(' · ');
        pushHallazgo({
          prioridad: 70,
          categoria: 'HERRAJE_ESTANDAR',
          puerta_id: pid,
          sku_ref: 'HER-PENDIENTE',
          pregunta: 'La puerta ' + pid + ' (' + (pt.cliente || pt.modelo || 'Sin cliente') + ') ya tiene metales asignados y especifica "' + esp + '", pero no tiene herrajes cargados en Capa 2. ¿Los herrajes los suministra el cliente o deben cargarse al costeo?',
          contexto_datos: 'Puerta: ' + pid + ' | Modelo: ' + (pt.modelo || '') + ' | Metales: ' + stats.METAL + ' lín. | Herrajes Capa 2: 0 | ' + esp,
          opciones: [
            {
              id: 'OPT_REGLA_HERRAJE',
              label: 'Deben cargarse: activar recordatorio en Taller',
              action: 'ADD_REGLA',
              payload: {
                modulo: 'PUERTAS',
                tipo: 'VALIDACION',
                condicion_logica: 'Puerta con cerradura/haladera especificada sin herrajes en Req_Metales (Capa 2)',
                mensaje_alerta: 'Antes de cerrar materiales de puerta, confirmar herrajes (cerradura/haladera/bisagras) en Capa 2 para costeo y picking.',
                severidad: 'ADVERTENCIA',
              },
            },
            {
              id: 'OPT_KEEP_CLIENTE',
              label: 'Los suministra el cliente / ya contemplados',
              action: 'KEEP',
              payload: { puerta_id: pid, motivo: 'Herrajes suministrados por cliente' },
            },
          ],
        });
      }
    });

    // Ordenar por prioridad y recortar a máximo 5 preguntas/día
    hallazgos.sort(function (a, b) { return (b.prioridad || 0) - (a.prioridad || 0); });
    const seleccionados = hallazgos.slice(0, maxPreguntas);

    // Síntesis opcional con Groq (respetando fallback 100% determinístico si falla)
    let groqUsado = false;
    if (seleccionados.length > 0 && !p.sin_ia) {
      try {
        const sysPrompt = 'Eres el Agente de Aprendizaje Operativo de Grupo Decorm (fábrica de puertas metálicas en El Salvador). ' +
          'Tu tarea es pulir la redacción en español claro, directo y profesional de máximo 5 preguntas diarias para el administrador. ' +
          'No inventes números, SKUs ni puertas; mantén intactos todos los datos numéricos. ' +
          'Devuelve JSON estricto: {"preguntas":[{"index":0,"pregunta":"..."}]}.';
        const usrPrompt = JSON.stringify(seleccionados.map(function (h, idx) {
          return {
            index: idx,
            categoria: h.categoria,
            puerta_id: h.puerta_id,
            sku_ref: h.sku_ref,
            pregunta_borrador: h.pregunta,
            contexto_datos: h.contexto_datos,
          };
        }));
        const gRes = callGroqJson_('llama-3.3-70b-versatile', sysPrompt, usrPrompt, 0.15);
        if (gRes && gRes.ok && gRes.data && Array.isArray(gRes.data.preguntas)) {
          gRes.data.preguntas.forEach(function (gp) {
            const idx = Number(gp.index);
            if (!isNaN(idx) && seleccionados[idx] && gp.pregunta && String(gp.pregunta).trim().length >= 15) {
              seleccionados[idx].pregunta = String(gp.pregunta).trim();
              groqUsado = true;
            }
          });
        }
      } catch (eGroq) {
        // Fallback determinístico automático
      }
    }

    // Persistir preguntas en Agente_Preguntas_Aprendizaje (mapeado por encabezado, nunca posicional)
    const seqBase = delDia.length;
    const guardadas = [];
    seleccionados.forEach(function (h, i) {
      const numStr = ('00' + (seqBase + i + 1)).slice(-2);
      const preguntaId = 'PRG-' + fechaCompact + '-' + numStr;
      const opcionesJson = JSON.stringify(h.opciones || []);
      createRow_('agente_preguntas_aprendizaje', {
        pregunta_id: preguntaId,
        fecha_cierre: fechaCierre,
        categoria: h.categoria,
        puerta_id: h.puerta_id || '',
        sku_ref: h.sku_ref || '',
        pregunta: h.pregunta,
        contexto_datos: h.contexto_datos || '',
        opciones_json: opcionesJson,
        estado: 'PENDIENTE',
        respuesta_usuario: '',
        accion_aplicada: '',
        respondido_por: '',
        respondido_en: '',
        uid: Utilities.getUuid(),
      }, user, null);
      guardadas.push({
        pregunta_id: preguntaId,
        fecha_cierre: fechaCierre,
        categoria: h.categoria,
        puerta_id: h.puerta_id || '',
        sku_ref: h.sku_ref || '',
        pregunta: h.pregunta,
        contexto_datos: h.contexto_datos || '',
        opciones_json: opcionesJson,
        opciones: h.opciones || [],
        estado: 'PENDIENTE',
      });
    });

    registrarEventoAgenteDinamico_(
      'APRENDIZAJE_IA',
      'OK',
      {
        titulo: 'Cierre diario de aprendizaje IA (' + fechaCierre + ')',
        explicacion: 'Generadas ' + guardadas.length + ' pregunta(s) de ' + hallazgos.length + ' señal(es) detectada(s). Groq: ' + (groqUsado ? 'SI' : 'FALLBACK_DETERMINISTICO'),
      },
      { fecha_cierre: fechaCierre, generadas: guardadas.length, total_senales: hallazgos.length, usuario: (user && user.username) || 'sistema' }
    );

    touchVersion('reglas');

    return {
      ok: true,
      idempotent: false,
      fecha_cierre: fechaCierre,
      preguntas_generadas: guardadas.length,
      total_senales_detectadas: hallazgos.length,
      groq_usado: groqUsado,
      preguntas: guardadas,
      afecta_inventario: false,
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Endpoint agente.aprendizaje.list — Lista preguntas de aprendizaje diario.
 */
function handleAgenteAprendizajeList_(params) {
  const p = params || {};
  ensureAgentePreguntasSheet_();
  const rows = (listEntity_('agente_preguntas_aprendizaje', { pageSize: 1000 }).rows || []);

  const estadoFiltro = String(p.estado || '').trim().toUpperCase();
  const categoriaFiltro = String(p.categoria || '').trim().toUpperCase();
  const desde = String(p.desde || '').trim();
  const hasta = String(p.hasta || '').trim();

  let pendientes = 0;
  let respondidas = 0;
  let descartadas = 0;

  const normalizadas = rows.filter(function (r) {
    return Boolean(String(r.pregunta_id || '').trim());
  }).map(function (r) {
    const est = String(r.estado || 'PENDIENTE').trim().toUpperCase();
    if (est === 'PENDIENTE') pendientes++;
    else if (est === 'RESPONDIDA') respondidas++;
    else if (est === 'DESCARTADA') descartadas++;

    let opciones = [];
    try {
      const parsed = JSON.parse(r.opciones_json || '[]');
      if (Array.isArray(parsed)) opciones = parsed;
    } catch (e) {}

    const fechaStr = r.fecha_cierre instanceof Date
      ? Utilities.formatDate(r.fecha_cierre, SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd')
      : String(r.fecha_cierre || '').trim().slice(0, 10);

    return Object.assign({}, r, {
      fecha_cierre: fechaStr,
      estado: est,
      opciones: opciones,
    });
  });

  const filtradas = normalizadas.filter(function (r) {
    if (estadoFiltro && estadoFiltro !== 'TODAS' && estadoFiltro !== 'TODOS' && r.estado !== estadoFiltro) return false;
    if (categoriaFiltro && categoriaFiltro !== 'TODAS' && String(r.categoria || '').toUpperCase() !== categoriaFiltro) return false;
    if (desde && r.fecha_cierre && r.fecha_cierre < desde) return false;
    if (hasta && r.fecha_cierre && r.fecha_cierre > hasta) return false;
    return true;
  });

  // Pendientes primero, luego fecha descendente, luego pregunta_id descendente
  filtradas.sort(function (a, b) {
    if (a.estado === 'PENDIENTE' && b.estado !== 'PENDIENTE') return -1;
    if (b.estado === 'PENDIENTE' && a.estado !== 'PENDIENTE') return 1;
    if (a.fecha_cierre !== b.fecha_cierre) return b.fecha_cierre.localeCompare(a.fecha_cierre);
    return String(b.pregunta_id || '').localeCompare(String(a.pregunta_id || ''));
  });

  return {
    ok: true,
    preguntas: filtradas,
    pendientes: pendientes,
    respondidas: respondidas,
    descartadas: descartadas,
    total: normalizadas.length,
  };
}

/**
 * Endpoint agente.aprendizaje.ejecutarCierre — Dispara el cierre diario bajo demanda.
 */
function handleAgenteAprendizajeEjecutarCierre_(params, user) {
  return ejecutarCierreAprendizajeDiario_(params || {}, user);
}

/**
 * Endpoint agente.aprendizaje.responder — Procesa la respuesta del administrador
 * y aplica la acción estructurada correspondiente sin tocar nunca inventario.
 */
function handleAgenteAprendizajeResponder_(params, user, requestId) {
  const p = params || {};
  const preguntaId = String(p.pregunta_id || '').trim();
  if (!preguntaId) throw appError_('VALIDATION', 'pregunta_id es obligatorio.');

  ensureAgentePreguntasSheet_();
  ensureRecetaCosteoSeeded_();

  const rows = (listEntity_('agente_preguntas_aprendizaje', { pageSize: 1000 }).rows || []);
  const preg = rows.find(function (r) { return String(r.pregunta_id || '').trim() === preguntaId; });
  if (!preg) throw appError_('NOT_FOUND', 'Pregunta no encontrada: ' + preguntaId);

  const estadoActual = String(preg.estado || 'PENDIENTE').trim().toUpperCase();
  if (estadoActual !== 'PENDIENTE' && !p.forzar) {
    throw appError_('VALIDATION', 'La pregunta ' + preguntaId + ' ya fue procesada (' + estadoActual + ').');
  }

  let opciones = [];
  try {
    const parsed = JSON.parse(preg.opciones_json || '[]');
    if (Array.isArray(parsed)) opciones = parsed;
  } catch (e) {}

  const opcionId = String(p.opcion_id || '').trim();
  const opcionSel = opcionId
    ? opciones.find(function (o) { return String(o.id || '').trim() === opcionId; })
    : null;

  const actionType = String(
    p.accion || (opcionSel && opcionSel.action) || (p.descartar ? 'DISMISS' : 'KEEP')
  ).trim().toUpperCase();

  const actionPayload = Object.assign(
    {},
    (opcionSel && opcionSel.payload) || {},
    p.payload || {}
  );

  const notaUsuario = String(p.respuesta_usuario || (opcionSel && opcionSel.label) || '').trim();
  const hoy = Utilities.formatDate(new Date(), SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const nowIso = new Date().toISOString();
  const username = (user && user.username) || 'admin';

  let nuevoEstado = 'RESPONDIDA';
  let accionAplicada = '';
  let detalleAccion = null;

  if (actionType === 'UPDATE_RECETA') {
    const recPayload = Object.assign({}, actionPayload, {
      origen_dato: 'APRENDIDO_IA',
      confianza: 'ALTA',
      ultima_validacion: hoy,
    });
    if (p.cantidad_estandar !== undefined && p.cantidad_estandar !== null && p.cantidad_estandar !== '') {
      recPayload.cantidad_estandar = Number(p.cantidad_estandar);
    }
    const updRes = handleCosteoRecetaUpsert_(recPayload, user, requestId);
    accionAplicada = 'UPDATE_RECETA: ' + recPayload.sku + ' -> ' + recPayload.cantidad_estandar + ' ' + (recPayload.unidad || 'u') + ' (APRENDIDO_IA)';
    detalleAccion = updRes.receta;
  } else if (actionType === 'ADD_REGLA') {
    const reglaPayload = Object.assign({
      modulo: 'PUERTAS',
      tipo: 'VALIDACION',
      condicion_logica: preg.contexto_datos || preg.pregunta,
      mensaje_alerta: notaUsuario || preg.pregunta,
      severidad: 'ADVERTENCIA',
    }, actionPayload, {
      estado: 'ACTIVA',
      origen: 'APRENDIZAJE_IA',
    });
    const rRes = handleGuardarRegla_(reglaPayload, user, requestId);
    accionAplicada = 'ADD_REGLA: ' + (rRes.regla && rRes.regla.id_regla ? rRes.regla.id_regla : 'NUEVA') + ' activada en Reglas_Aprendidas';
    detalleAccion = rRes.regla;
  } else if (actionType === 'ADD_BOM_OBS') {
    const obsId = nextCorrelative_('BOM_OBS', 'OBS', 4).formatted;
    const obsPayload = {
      obs_id: obsId,
      modelo: String(actionPayload.modelo || 'GENERAL').trim(),
      sku: String(actionPayload.sku || preg.sku_ref || '').trim().toUpperCase(),
      puerta_sku: String(actionPayload.puerta_sku || preg.puerta_id || '').trim(),
      cantidad_real: Number(actionPayload.cantidad_real || 1),
      m2: Number(actionPayload.m2 || 0),
      fecha: hoy,
      valida: 'SI',
      motivo_descarte: notaUsuario || '',
    };
    const obsRes = createRow_('bom_observaciones', obsPayload, user, requestId);
    accionAplicada = 'ADD_BOM_OBS: ' + obsId + ' (' + obsPayload.modelo + ' / ' + obsPayload.sku + ' = ' + obsPayload.cantidad_real + ')';
    detalleAccion = obsRes;
  } else if (actionType === 'DISMISS') {
    nuevoEstado = 'DESCARTADA';
    accionAplicada = 'DISMISS: Pregunta descartada por ' + username;
  } else {
    // KEEP u respuesta libre
    nuevoEstado = 'RESPONDIDA';
    accionAplicada = 'KEEP: Configuración actual mantenida' + (notaUsuario ? (' — ' + notaUsuario) : '');
  }

  const updPreg = updateByPk_('agente_preguntas_aprendizaje', preguntaId, {
    estado: nuevoEstado,
    respuesta_usuario: notaUsuario || accionAplicada,
    accion_aplicada: accionAplicada,
    respondido_por: username,
    respondido_en: nowIso,
  }, user, requestId);

  registrarEventoAgenteDinamico_(
    'APRENDIZAJE_IA',
    nuevoEstado,
    {
      titulo: 'Respuesta aprendizaje IA (' + preguntaId + ')',
      explicacion: accionAplicada,
    },
    { pregunta_id: preguntaId, action: actionType, respuesta_usuario: notaUsuario, respondido_por: username }
  );

  touchVersion('reglas');

  return {
    ok: true,
    pregunta_id: preguntaId,
    estado: nuevoEstado,
    action: actionType,
    accion_aplicada: accionAplicada,
    detalle: detalleAccion,
    update: updPreg,
    afecta_inventario: false,
  };
}

/* ============================================================================
 * SECCIÓN 20: SDD-019 — DICORMS WEB v5.0.0.0
 * Módulos aditivos: Ventas PDF · Supervisión IA · Bodega y Compras (Gastos)
 * ============================================================================
 * INVARIANTES NO NEGOCIABLES:
 *  - Cero salidas automáticas en MOVIMIENTOSInsumosOperativo ni Catalogo!I:S.
 *  - Precios de venta aislados en archivo Google Sheets restringido separado
 *    (Script Property: VENTAS_PRECIOS_SHEET_ID). Nunca en el libro operativo.
 *  - Cristian (admin / bodega / compras / dev) puede preparar, presentar Y
 *    resolver propuestas individuales de compra/gasto (Sonsonate y Santa Ana).
 *  - Solo admin activa cambios de Supervisor_Parametros_IA.
 */

const SDD019_SHEETS = [
  'Ventas_Ordenes',
  'Ventas_Puertas',
  'Ventas_Especificaciones',
  'Ventas_Extracciones',
  'Ventas_Correcciones',
  'Supervisor_Clasificacion',
  'Supervisor_Propuestas_IA',
  'Supervisor_Parametros_IA',
  'Puertas_README',
  'Bodega_Requerimientos',
  'Bodega_Consolidados',
  'Gastos_Propuestas',
  'Gastos_Resoluciones',
  'Auditoria_Nuevos_Modulos',
];

const SDD019_DEFAULT_PARAMS_IA = [
  ['PAI-001', '1.0', 'peso_chambrana_doble_o_l', 3, 'Puntos por chambrana doble o en L', 'ACTIVO', 'sistema', '2026-12-19'],
  ['PAI-002', '1.0', 'peso_forjados_colochos', 3, 'Puntos por forjados o colochos decorativos', 'ACTIVO', 'sistema', '2026-12-19'],
  ['PAI-003', '1.0', 'peso_doble_hoja', 3, 'Puntos por puerta de doble hoja', 'ACTIVO', 'sistema', '2026-12-19'],
  ['PAI-004', '1.0', 'peso_ventanal_abatible', 2, 'Puntos por ventanal separado o abatible', 'ACTIVO', 'sistema', '2026-12-19'],
  ['PAI-005', '1.0', 'peso_mocheta_chambrana_frontal', 2, 'Puntos por mocheta o chambrana frontal', 'ACTIVO', 'sistema', '2026-12-19'],
  ['PAI-006', '1.0', 'umbral_intermedia', 2, 'Puntaje mínimo para Nivel 2 (Intermedia)', 'ACTIVO', 'sistema', '2026-12-19'],
  ['PAI-007', '1.0', 'umbral_compleja', 5, 'Puntaje mínimo para Nivel 3 (Compleja)', 'ACTIVO', 'sistema', '2026-12-19'],
];

/**
 * Inicializador principal v5.0.0.0 (ejecutable 1 vez desde Apps Script).
 */
function setupV5(groqApiKey) {
  const base = setupV4(groqApiKey);
  const v5 = setupSDD019();
  return Object.assign({}, base, { sdd019_v5: v5 });
}

/**
 * Crea las 14 pestañas nuevas de SDD-019 sin modificar ninguna hoja v4.8.1.0.
 */
function setupSDD019() {
  const lock = LockService.getScriptLock();
  lock.waitLock(SCRIPT_CONFIG.LOCK_TIMEOUT_MS);
  try {
    const ss = getSpreadsheet_();
    const created = [];
    SDD019_SHEETS.forEach(function (name) {
      let sh = ss.getSheetByName(name);
      const headers = AUTO_PROVISION_SHEETS[name];
      if (!sh) {
        sh = ss.insertSheet(name);
        sh.getRange(1, 1, 1, headers.length).setValues([headers]);
        sh.setFrozenRows(1);
        sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
        created.push(name);
      } else if (sh.getLastRow() === 0) {
        sh.getRange(1, 1, 1, headers.length).setValues([headers]);
        sh.setFrozenRows(1);
        sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
      } else {
        ensureSheetHeaders_(sh, headers);
      }
    });

    const shParams = ss.getSheetByName('Supervisor_Parametros_IA');
    if (shParams && shParams.getLastRow() <= 1) {
      shParams.getRange(2, 1, SDD019_DEFAULT_PARAMS_IA.length, SDD019_DEFAULT_PARAMS_IA[0].length)
        .setValues(SDD019_DEFAULT_PARAMS_IA);
    }

    touchVersion('ventas');
    touchVersion('supervision');
    touchVersion('gastos');

    return {
      ok: true,
      version: SCRIPT_CONFIG.VERSION,
      created_sheets: created,
      total_sdd019_sheets: SDD019_SHEETS.length,
      precios_sheet_configured: Boolean(PropertiesService.getScriptProperties().getProperty('VENTAS_PRECIOS_SHEET_ID')),
      pdf_folder_configured: Boolean(PropertiesService.getScriptProperties().getProperty('VENTAS_PDF_FOLDER_ID')),
    };
  } finally {
    lock.releaseLock();
  }
}

function readSheetRowsV5_(sheetName) {
  const sh = getSheet_(sheetName);
  const lastRow = sh.getLastRow();
  const lastCol = Math.max(1, sh.getLastColumn());
  if (lastRow <= 1) return [];
  const raw = sh.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = raw[0].map(function (h) { return String(h || '').trim(); });
  const rows = [];
  for (let i = 1; i < raw.length; i++) {
    const r = raw[i];
    if (r.every(function (v) { return v === '' || v === null || v === undefined; })) continue;
    const obj = { _row: i + 1 };
    headers.forEach(function (h, idx) {
      if (!h) return;
      obj[h] = r[idx] instanceof Date
        ? Utilities.formatDate(r[idx], SCRIPT_CONFIG.TIMEZONE, 'yyyy-MM-dd')
        : r[idx];
    });
    rows.push(obj);
  }
  return rows;
}

function appendObjectV5_(sheetName, obj) {
  const sh = getSheet_(sheetName);
  const headers = AUTO_PROVISION_SHEETS[sheetName];
  ensureSheetHeaders_(sh, headers);
  const row = headers.map(function (h) {
    return obj[h] !== undefined && obj[h] !== null ? obj[h] : '';
  });
  sh.appendRow(row);
}

function updateRowObjectV5_(sheetName, rowNumber, changes) {
  const sh = getSheet_(sheetName);
  const lastCol = Math.max(1, sh.getLastColumn());
  const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h || '').trim(); });
  Object.keys(changes || {}).forEach(function (k) {
    const idx = headers.indexOf(k);
    if (idx !== -1) {
      sh.getRange(rowNumber, idx + 1).setValue(changes[k]);
    }
  });
}

function logAuditoriaV5_(user, modulo, accion, referenciaId, resultado, detalleObj) {
  try {
    appendObjectV5_('Auditoria_Nuevos_Modulos', {
      timestamp: new Date().toISOString(),
      usuario: (user && user.username) || 'sistema',
      rol: (user && user.role) || 'lectura',
      modulo: modulo,
      accion: accion,
      referencia_id: referenciaId || '',
      resultado: resultado || 'OK',
      detalle_json: JSON.stringify(detalleObj || {}),
    });
  } catch (e) {}
}

function assertVentasPreciosAccess_(user) {
  const role = String((user && user.role) || '').toLowerCase();
  const username = String((user && user.username) || '').toLowerCase();
  if (role === 'ventas') return true;
  const allowRaw = String(PropertiesService.getScriptProperties().getProperty('PRECIOS_ALLOWED_USERS') || '');
  const allowedUsers = allowRaw.split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
  if (allowedUsers.indexOf(username) !== -1) return true;
  if (role === 'admin' && (allowedUsers.length === 0 || allowedUsers.indexOf(username) !== -1)) return true;
  throw appError_('FORBIDDEN', 'Acceso restringido: solo Ventas (Saira y Daniela) y usuarios autorizados pueden consultar o editar precios comerciales.');
}

function getVentasPreciosSpreadsheet_() {
  const sheetId = PropertiesService.getScriptProperties().getProperty('VENTAS_PRECIOS_SHEET_ID');
  if (!sheetId) {
    throw appError_('CONFIG_REQUIRED', 'Configure VENTAS_PRECIOS_SHEET_ID en Script Properties apuntando al libro restringido de precios.');
  }
  const ss = SpreadsheetApp.openById(sheetId);
  let sh = ss.getSheetByName('Ventas_Precios');
  if (!sh) {
    sh = ss.insertSheet('Ventas_Precios');
    const hdr = ['door_id', 'order_id', 'precio_venta', 'moneda', 'notas_comerciales', 'usuario', 'updated_at'];
    sh.getRange(1, 1, 1, hdr.length).setValues([hdr]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, hdr.length).setFontWeight('bold');
  }
  return sh;
}

/* ---- MÓDULO 1: VENTAS PDF ---- */

function handleSalesListOrders_(params) {
  const estadoFiltro = String((params && params.estado) || '').trim().toUpperCase();
  const incluirAnuladas = Boolean(params && params.include_anulada) || estadoFiltro === 'ANULADA';
  const ordenes = readSheetRowsV5_('Ventas_Ordenes').filter(function (o) {
    const est = String(o.estado || '').toUpperCase();
    if (!incluirAnuladas && est === 'ANULADA') return false;
    return !estadoFiltro || estadoFiltro === 'TODOS' || est === estadoFiltro;
  });
  const puertas = readSheetRowsV5_('Ventas_Puertas').filter(function (pt) {
    return String(pt.estado || '').toUpperCase() !== 'ANULADA';
  });
  const countByOrder = {};
  puertas.forEach(function (pt) {
    const k = String(pt.order_id || '');
    countByOrder[k] = (countByOrder[k] || 0) + 1;
  });
  const items = ordenes.map(function (o) {
    return Object.assign({}, o, {
      num_puertas: Number(o.num_puertas || countByOrder[String(o.order_id || '')] || 0),
    });
  }).reverse();
  return { ok: true, total: items.length, items: items };
}

function handleSalesDeleteOrder_(params, user) {
  const orderId = String((params && params.order_id) || '').trim();
  if (!orderId) throw appError_('VALIDATION', 'order_id es obligatorio para eliminar la orden.');

  const ordenes = readSheetRowsV5_('Ventas_Ordenes');
  const ord = ordenes.find(function (o) { return String(o.order_id) === orderId; });
  if (!ord) throw appError_('NOT_FOUND', 'Orden no encontrada: ' + orderId);

  const nowIso = new Date().toISOString();
  updateRowObjectV5_('Ventas_Ordenes', ord._row, {
    estado: 'ANULADA',
    updated_at: nowIso,
  });

  // Marcar puertas hijas como ANULADA para no contaminar agenda de supervisión ni bodega (CA-01: 0 movimientos)
  const puertas = readSheetRowsV5_('Ventas_Puertas');
  let puertasAnuladas = 0;
  puertas.forEach(function (pt) {
    if (String(pt.order_id) === orderId && String(pt.estado || '').toUpperCase() !== 'ANULADA') {
      updateRowObjectV5_('Ventas_Puertas', pt._row, {
        estado: 'ANULADA',
        updated_at: nowIso,
      });
      puertasAnuladas++;
    }
  });

  logAuditoriaV5_(user, 'VENTAS_PDF', 'DELETE_ORDER', orderId, 'OK', { puertas_anuladas: puertasAnuladas });
  touchVersion('ventas');
  return { ok: true, order_id: orderId, estado: 'ANULADA', puertas_anuladas: puertasAnuladas };
}

function handleSalesUploadPdf_(params, user, requestId) {
  const p = params || {};
  const fileName = String(p.fileName || ('orden_' + Date.now() + '.pdf')).trim();
  const base64Data = String(p.base64 || '').trim();
  const textoPdf = String(p.texto_pdf || p.texto || '').trim();
  if (!base64Data && !textoPdf) {
    throw appError_('VALIDATION', 'Envíe base64 o texto_pdf del documento.');
  }

  const reqUid = String(p.requestId || requestId || '').trim();
  const opId = reqUid ? ('SLS-UP-' + reqUid) : '';
  const cached = findReqTxnCached_(opId);
  if (cached) return cached;

  const pdfSha = sha256_(base64Data || (fileName + '|' + textoPdf));
  const ordenesExistentes = readSheetRowsV5_('Ventas_Ordenes');
  const dup = ordenesExistentes.find(function (o) {
    return String(o.estado || '').toUpperCase() !== 'ANULADA' && String(o.pdf_sha256 || '') === pdfSha;
  });

  // Drive es OPCIONAL: si no se configura VENTAS_PDF_FOLDER_ID, solo se registran los datos en Sheets
  const folderId = PropertiesService.getScriptProperties().getProperty('VENTAS_PDF_FOLDER_ID');
  let documentId = 'LOCAL-' + pdfSha.replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
  let savedInDrive = false;
  if (folderId && base64Data) {
    const blob = Utilities.newBlob(Utilities.base64Decode(base64Data), 'application/pdf', fileName);
    const folder = DriveApp.getFolderById(folderId);
    const file = folder.createFile(blob);
    documentId = file.getId();
    savedInDrive = true;
  }
  const orderId = nextCorrelative_('ORD_V5', 'ORD-26', 4).formatted;
  const nowIso = new Date().toISOString();

  appendObjectV5_('Ventas_Ordenes', {
    order_id: orderId,
    cliente: String(p.cliente || 'PENDIENTE DE CONFIRMACIÓN'),
    ubicacion: String(p.ubicacion || ''),
    fecha_entrega: String(p.fecha_entrega || ''),
    responsable: (user && user.username) || '',
    tipo_pedido: String(p.tipo_pedido || 'COMERCIAL'),
    num_puertas: 0,
    estado: 'CARGADA',
    document_id: documentId,
    pdf_nombre: fileName,
    pdf_sha256: pdfSha,
    notas_generales: dup ? ('ADVERTENCIA_DUPLICADO: Similar a ' + dup.order_id) : '',
    creado_por: (user && user.username) || '',
    creado_en: nowIso,
    validado_por: '',
    validado_en: '',
    updated_at: nowIso,
  });

  logAuditoriaV5_(user, 'VENTAS_PDF', 'UPLOAD_PDF', orderId, 'OK', { document_id: documentId, saved_in_drive: savedInDrive, fileName: fileName, duplicado_de: dup ? dup.order_id : null });
  touchVersion('ventas');

  const res = {
    ok: true,
    order_id: orderId,
    document_id: documentId,
    saved_in_drive: savedInDrive,
    fileName: fileName,
    duplicado_detectado: Boolean(dup),
    duplicado_de_order_id: dup ? dup.order_id : null,
  };
  recordReqTxn_(opId, 'SALES_UPLOAD_PDF', { orderId: orderId, documentId: documentId }, user, res);
  return res;
}

function splitPdfTextIntoChunksV5_(rawText, maxCharsPerChunk) {
  const txt = String(rawText || '').trim();
  if (!txt) return [];
  const limit = Number(maxCharsPerChunk || 2800);

  // Dividir por marcadores de página comunes (form-feed o "--- PÁGINA N ---")
  let parts = txt.split(/\f+|(?:^|\n)\s*(?:---|===)?\s*P[ÁA]GINA\s+\d+[^\n]*(?:---|===)?\s*(?:\n|$)/i)
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return s.length > 0; });

  if (parts.length <= 1) {
    if (txt.length <= limit) return [txt];
    parts = [];
    for (let i = 0; i < txt.length; i += limit) {
      parts.push(txt.slice(i, i + limit));
    }
    return parts;
  }

  // Agrupar páginas pequeñas en lotes de hasta `limit` caracteres (máx 2 páginas por lote para no truncar JSON)
  const chunks = [];
  let buf = '';
  let pagesInBuf = 0;
  parts.forEach(function (part) {
    if (buf && (buf.length + part.length > limit || pagesInBuf >= 2)) {
      chunks.push(buf);
      buf = part;
      pagesInBuf = 1;
    } else {
      buf = buf ? (buf + '\n\n--- SIGUIENTE PAGINA ---\n' + part) : part;
      pagesInBuf += 1;
    }
  });
  if (buf) chunks.push(buf);
  return chunks;
}

function handleSalesInterpretPdf_(params, user, requestId) {
  const p = params || {};
  const orderId = String(p.order_id || '').trim();
  const textoExtraido = String(p.texto_pdf || p.texto || '').trim();
  const appendMode = Boolean(p.append);
  if (!orderId) throw appError_('VALIDATION', 'order_id es obligatorio.');

  const ordenes = readSheetRowsV5_('Ventas_Ordenes');
  const ord = ordenes.find(function (o) { return String(o.order_id) === orderId; });
  if (!ord) throw appError_('NOT_FOUND', 'Orden no encontrada: ' + orderId);

  if (!textoExtraido || textoExtraido.length < 15) {
    throw appError_('VALIDATION', 'El PDF no tiene texto suficiente para interpretar (¿es una imagen escaneada sin OCR?).');
  }

  const systemPrompt = [
    'Eres un extractor técnico de órdenes de puertas metálicas para GRUPO DECORM (El Salvador).',
    'El texto puede contener UNO o VARIOS clientes y UNA o VARIAS puertas por página.',
    'REGLA CRÍTICA: Extrae TODAS las puertas que aparezcan en el fragmento. Nunca inventes medidas, tipo de tubo, bisagras, chambrana ni descuentos. Si falta o es ilegible, usa "PENDIENTE DE CONFIRMACIÓN".',
    'No incluyas ni calcules precios de venta.',
    'Si aparece "CLIENTE SAIRA" o "CLIENTE DANIELA", colócalo en "responsable".',
    'Responde ESTRICTAMENTE en JSON con este formato:',
    '{ "puertas": [{ "cliente": "...", "responsable": "SAIRA|DANIELA|PENDIENTE", "ubicacion": "...", "fecha_entrega": "...", "taller": "Santa Ana|Sonsonate|PENDIENTE", "tipo": "PRINCIPAL|INTERIOR|SECUNDARIA|BAÑO|PERSONALIZADA", "modelo": "...", "alto": "...", "ancho": "...", "unidad": "cm|m", "lado_chapa": "...", "sentido_apertura": "...", "piso": "SI|NO|PENDIENTE", "vidrio": "...", "color": "...", "tipo_pintura": "...", "acabado": "...", "chambrana": "...", "mocheta": "...", "colochos": "...", "forjados": "...", "doble_hoja": "...", "ventanal": "...", "refuerzos": "...", "cerradura": "...", "manillon": "...", "haladera": "...", "bisagras": "...", "cantidad_bisagras": "", "descuadres": "...", "notas_instalacion": "...", "observaciones": "...", "pagina_fuente": 1, "confianza": "ALTA|MEDIA|BAJA" }] }',
  ].join('\n');

  const chunks = splitPdfTextIntoChunksV5_(textoExtraido, 2800);
  const todasPuertas = [];
  const erroresChunks = [];

  for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
    const chunkText = chunks[cIdx];
    // Pausa corta entre lotes para evitar HTTP 429 (rate limit de Groq) en PDFs extensos (~12 lotes)
    if (cIdx > 0 && typeof Utilities !== 'undefined' && typeof Utilities.sleep === 'function') {
      Utilities.sleep(300);
    }
    const promptUsuario = 'LOTE ' + (cIdx + 1) + ' DE ' + chunks.length + ':\n' + chunkText;
    let groqRes = callGroqJson_('openai/gpt-oss-120b', systemPrompt, promptUsuario, 0.05);
    if (!groqRes.ok && String(groqRes.error || '') === 'GROQ_HTTP_ERROR_429') {
      if (typeof Utilities !== 'undefined' && typeof Utilities.sleep === 'function') {
        Utilities.sleep(1500);
      }
      groqRes = callGroqJson_('openai/gpt-oss-120b', systemPrompt, promptUsuario, 0.05);
    }
    if (!groqRes.ok) {
      const errCode = String(groqRes.error || '');
      const errMsg = String(groqRes.message || errCode || 'Error Groq');
      erroresChunks.push('Lote ' + (cIdx + 1) + ': ' + errMsg);
      // Cortar temprano ante error fatal de cuenta/modelo/autenticación para no repetir N veces
      if (
        errCode === 'NO_GROQ_KEY' ||
        errCode === 'GROQ_HTTP_ERROR_401' ||
        errCode === 'GROQ_HTTP_ERROR_404' ||
        errMsg.toLowerCase().indexOf('model_not_found') !== -1
      ) {
        break;
      }
      continue;
    }
    const d = groqRes.data || {};
    const arr = Array.isArray(d.puertas) ? d.puertas : [];
    arr.forEach(function (pt) {
      if (!pt.cliente && d.cliente) pt.cliente = d.cliente;
      if (!pt.ubicacion && d.ubicacion) pt.ubicacion = d.ubicacion;
      if (!pt.fecha_entrega && d.fecha_entrega) pt.fecha_entrega = d.fecha_entrega;
      if (!pt.pagina_fuente) pt.pagina_fuente = cIdx + 1;
      todasPuertas.push(pt);
    });
  }

  if (todasPuertas.length === 0) {
    throw appError_(
      'GROQ_EMPTY',
      'No se detectaron puertas en el PDF. ' +
      (erroresChunks.length ? ('Detalles: ' + erroresChunks.join(' | ')) : 'Verifique que el texto extraído contenga fichas de puertas (si el PDF es escaneado, use OCR primero).')
    );
  }

  const extractionId = nextCorrelative_('EXT_V5', 'EXT-26', 4).formatted;
  const nowIso = new Date().toISOString();

  todasPuertas.forEach(function (pt, idx) {
    const doorId = nextCorrelative_('DOOR_V5', 'PTE-26', 4).formatted;
    const cli = String(pt.cliente || ord.cliente || 'PENDIENTE DE CONFIRMACIÓN').trim();
    const obsExtras = [];
    if (pt.responsable) obsExtras.push('Resp: ' + pt.responsable);
    if (pt.taller) obsExtras.push('Taller: ' + pt.taller);
    if (pt.ubicacion) obsExtras.push('Ubicación: ' + pt.ubicacion);
    if (pt.fecha_entrega) obsExtras.push('Entrega: ' + pt.fecha_entrega);
    const obsFinal = [pt.observaciones || '', obsExtras.join(' · ')].filter(Boolean).join(' | ');

    appendObjectV5_('Ventas_Puertas', {
      door_id: doorId,
      order_id: orderId,
      cliente: cli,
      tipo: String(pt.tipo || 'PENDIENTE DE CONFIRMACIÓN'),
      modelo: String(pt.modelo || 'PENDIENTE DE CONFIRMACIÓN'),
      alto: String(pt.alto || 'PENDIENTE DE CONFIRMACIÓN'),
      ancho: String(pt.ancho || 'PENDIENTE DE CONFIRMACIÓN'),
      unidad: String(pt.unidad || 'cm'),
      lado_chapa: String(pt.lado_chapa || 'PENDIENTE DE CONFIRMACIÓN'),
      sentido_apertura: String(pt.sentido_apertura || 'PENDIENTE DE CONFIRMACIÓN'),
      estado: 'EN_REVISION',
      updated_at: nowIso,
    });

    appendObjectV5_('Ventas_Especificaciones', {
      door_id: doorId,
      order_id: orderId,
      piso: String(pt.piso || 'PENDIENTE'),
      vidrio: String(pt.vidrio || ''),
      color: String(pt.color || ''),
      tipo_pintura: String(pt.tipo_pintura || ''),
      acabado: String(pt.acabado || ''),
      chambrana: String(pt.chambrana || 'PENDIENTE DE CONFIRMACIÓN'),
      mocheta: String(pt.mocheta || ''),
      colochos: String(pt.colochos || ''),
      forjados: String(pt.forjados || ''),
      doble_hoja: String(pt.doble_hoja || ''),
      ventanal: String(pt.ventanal || ''),
      refuerzos: String(pt.refuerzos || ''),
      cerradura: String(pt.cerradura || ''),
      manillon: String(pt.manillon || ''),
      haladera: String(pt.haladera || ''),
      bisagras: String(pt.bisagras || ''),
      cantidad_bisagras: String(pt.cantidad_bisagras || ''),
      descuadres: String(pt.descuadres || ''),
      notas_instalacion: String(pt.notas_instalacion || ''),
      observaciones: obsFinal,
      fotos_ref: '',
      pendientes_json: '[]',
      updated_at: nowIso,
    });

    appendObjectV5_('Ventas_Extracciones', {
      extraction_id: extractionId,
      document_id: ord.document_id || '',
      order_id: orderId,
      pagina_fuente: pt.pagina_fuente || (idx + 1),
      campo: 'puerta_' + (idx + 1),
      valor_ia: JSON.stringify(pt),
      confianza: String(pt.confianza || 'MEDIA'),
      estado_revision: 'PENDIENTE',
      creado_en: nowIso,
    });
  });

  const prevCount = appendMode ? Number(ord.num_puertas || 0) : 0;
  const clientesUnicos = {};
  todasPuertas.forEach(function (pt) {
    const c = String(pt.cliente || '').trim();
    if (c) clientesUnicos[c.toUpperCase()] = c;
  });
  const names = Object.keys(clientesUnicos).map(function (k) { return clientesUnicos[k]; });
  const clienteResumen = names.length === 1
    ? names[0]
    : (names.length > 1 ? ('MULTI-CLIENTE (' + names.length + ' clientes)') : ord.cliente);

  updateRowObjectV5_('Ventas_Ordenes', ord._row, {
    cliente: clienteResumen,
    ubicacion: String(todasPuertas[0].ubicacion || ord.ubicacion || ''),
    fecha_entrega: String(todasPuertas[0].fecha_entrega || ord.fecha_entrega || ''),
    num_puertas: prevCount + todasPuertas.length,
    estado: 'EN_REVISION',
    updated_at: nowIso,
  });

  logAuditoriaV5_(user, 'VENTAS_PDF', 'INTERPRET_PDF', orderId, 'OK', {
    extraction_id: extractionId,
    puertas: todasPuertas.length,
    lotes_procesados: chunks.length,
    errores_lotes: erroresChunks.length,
  });
  touchVersion('ventas');
  return {
    ok: true,
    order_id: orderId,
    extraction_id: extractionId,
    puertas_detectadas: todasPuertas.length,
    lotes_procesados: chunks.length,
    errores_lotes: erroresChunks,
    data: { puertas: todasPuertas },
  };
}

function handleSalesGetExtraction_(params) {
  const orderId = String((params && params.order_id) || '').trim();
  const extracciones = readSheetRowsV5_('Ventas_Extracciones').filter(function (r) {
    return !orderId || String(r.order_id) === orderId;
  });
  const puertas = readSheetRowsV5_('Ventas_Puertas').filter(function (r) {
    return !orderId || String(r.order_id) === orderId;
  });
  const specs = readSheetRowsV5_('Ventas_Especificaciones').filter(function (r) {
    return !orderId || String(r.order_id) === orderId;
  });
  return { ok: true, extracciones: extracciones, puertas: puertas, especificaciones: specs };
}

function handleSalesCorrectExtraction_(params, user) {
  const p = params || {};
  const doorId = String(p.door_id || '').trim();
  const campo = String(p.campo || '').trim();
  const valorCorregido = p.valor_corregido !== undefined ? String(p.valor_corregido) : '';
  if (!doorId || !campo) throw appError_('VALIDATION', 'door_id y campo son obligatorios.');

  const puertas = readSheetRowsV5_('Ventas_Puertas');
  const specs = readSheetRowsV5_('Ventas_Especificaciones');
  const pt = puertas.find(function (r) { return String(r.door_id) === doorId; });
  const sp = specs.find(function (r) { return String(r.door_id) === doorId; });
  if (!pt && !sp) throw appError_('NOT_FOUND', 'Puerta no encontrada: ' + doorId);

  let valorOriginal = '';
  const nowIso = new Date().toISOString();
  if (pt && Object.prototype.hasOwnProperty.call(pt, campo)) {
    valorOriginal = String(pt[campo] || '');
    const ch = { updated_at: nowIso };
    ch[campo] = valorCorregido;
    updateRowObjectV5_('Ventas_Puertas', pt._row, ch);
  } else if (sp && Object.prototype.hasOwnProperty.call(sp, campo)) {
    valorOriginal = String(sp[campo] || '');
    const ch = { updated_at: nowIso };
    ch[campo] = valorCorregido;
    updateRowObjectV5_('Ventas_Especificaciones', sp._row, ch);
  }

  const corrId = nextCorrelative_('COR_V5', 'COR-26', 4).formatted;
  appendObjectV5_('Ventas_Correcciones', {
    correccion_id: corrId,
    extraction_id: String(p.extraction_id || ''),
    order_id: String((pt && pt.order_id) || (sp && sp.order_id) || ''),
    door_id: doorId,
    campo: campo,
    valor_original_ia: valorOriginal,
    valor_corregido: valorCorregido,
    usuario: (user && user.username) || '',
    fecha: nowIso,
    estado_validacion: 'CORREGIDO',
  });

  logAuditoriaV5_(user, 'VENTAS_PDF', 'CORRECT_FIELD', doorId, 'OK', { campo: campo, antes: valorOriginal, despues: valorCorregido });
  touchVersion('ventas');
  return { ok: true, correccion_id: corrId, door_id: doorId, campo: campo, valor_corregido: valorCorregido };
}

function handleSalesValidateOrder_(params, user) {
  const orderId = String((params && params.order_id) || '').trim();
  if (!orderId) throw appError_('VALIDATION', 'order_id es obligatorio.');
  const ordenes = readSheetRowsV5_('Ventas_Ordenes');
  const ord = ordenes.find(function (o) { return String(o.order_id) === orderId; });
  if (!ord) throw appError_('NOT_FOUND', 'Orden no encontrada: ' + orderId);

  const nowIso = new Date().toISOString();
  updateRowObjectV5_('Ventas_Ordenes', ord._row, {
    estado: 'VALIDADA',
    validado_por: (user && user.username) || '',
    validado_en: nowIso,
    updated_at: nowIso,
  });

  readSheetRowsV5_('Ventas_Puertas').forEach(function (pt) {
    if (String(pt.order_id) === orderId) {
      updateRowObjectV5_('Ventas_Puertas', pt._row, { estado: 'VALIDADA', updated_at: nowIso });
    }
  });

  logAuditoriaV5_(user, 'VENTAS_PDF', 'VALIDATE_ORDER', orderId, 'OK', { validado_por: (user && user.username) || '' });
  touchVersion('ventas');
  touchVersion('supervision');
  touchVersion('gastos');
  return { ok: true, order_id: orderId, estado: 'VALIDADA' };
}

function handleSalesGetDoorPrices_(params, user) {
  assertVentasPreciosAccess_(user);
  const sh = getVentasPreciosSpreadsheet_();
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return { ok: true, items: [] };
  const raw = sh.getRange(1, 1, lastRow, sh.getLastColumn()).getValues();
  const hdr = raw[0].map(function (h) { return String(h || '').trim(); });
  const orderId = String((params && params.order_id) || '').trim();
  const items = [];
  for (let i = 1; i < raw.length; i++) {
    const obj = {};
    hdr.forEach(function (h, c) { obj[h] = raw[i][c]; });
    if (orderId && String(obj.order_id) !== orderId) continue;
    items.push(obj);
  }
  return { ok: true, items: items };
}

function handleSalesSaveDoorPrice_(params, user) {
  assertVentasPreciosAccess_(user);
  const p = params || {};
  const doorId = String(p.door_id || '').trim();
  const orderId = String(p.order_id || '').trim();
  const precio = Number(p.precio_venta);
  if (!doorId || !(precio >= 0)) throw appError_('VALIDATION', 'door_id y precio_venta >= 0 son obligatorios.');

  const sh = getVentasPreciosSpreadsheet_();
  const lastRow = sh.getLastRow();
  const nowIso = new Date().toISOString();
  let foundRow = -1;
  if (lastRow > 1) {
    const ids = sh.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === doorId) {
        foundRow = i + 2;
        break;
      }
    }
  }
  const vals = [doorId, orderId, precio, String(p.moneda || 'USD'), String(p.notas_comerciales || ''), (user && user.username) || '', nowIso];
  if (foundRow !== -1) sh.getRange(foundRow, 1, 1, vals.length).setValues([vals]);
  else sh.appendRow(vals);

  logAuditoriaV5_(user, 'VENTAS_PRECIOS', 'SAVE_PRICE', doorId, 'OK', { order_id: orderId });
  return { ok: true, door_id: doorId, order_id: orderId, saved: true };
}

/* ---- MÓDULO 2: SUPERVISIÓN IA ---- */

function handleSupervisionGetAgenda_(params) {
  const ordenes = readSheetRowsV5_('Ventas_Ordenes').filter(function (o) {
    return String(o.estado).toUpperCase() === 'VALIDADA';
  });
  const puertas = readSheetRowsV5_('Ventas_Puertas');
  const specs = readSheetRowsV5_('Ventas_Especificaciones');
  const clasif = readSheetRowsV5_('Supervisor_Clasificacion');

  const items = [];
  ordenes.forEach(function (ord) {
    puertas.filter(function (pt) { return String(pt.order_id) === String(ord.order_id); }).forEach(function (pt) {
      const sp = specs.find(function (s) { return String(s.door_id) === String(pt.door_id); }) || {};
      const cl = clasif.find(function (c) { return String(c.door_id) === String(pt.door_id); }) || null;
      items.push(Object.assign({}, pt, {
        fecha_entrega: ord.fecha_entrega,
        ubicacion: ord.ubicacion,
        responsable: ord.responsable,
        especificaciones: sp,
        clasificacion: cl,
      }));
    });
  });

  return { ok: true, total: items.length, items: items };
}

function getActiveSupervisorWeights_() {
  const defaults = {
    peso_chambrana_doble_o_l: 3,
    peso_forjados_colochos: 3,
    peso_doble_hoja: 3,
    peso_ventanal_abatible: 2,
    peso_mocheta_chambrana_frontal: 2,
    umbral_intermedia: 2,
    umbral_compleja: 5,
    version: '1.0',
  };
  try {
    const rows = readSheetRowsV5_('Supervisor_Parametros_IA').filter(function (r) {
      return String(r.estado || 'ACTIVO').toUpperCase() === 'ACTIVO';
    });
    rows.forEach(function (r) {
      const clave = String(r.clave || '').trim();
      const val = Number(r.valor);
      if (clave && !isNaN(val)) defaults[clave] = val;
      if (r.version) defaults.version = String(r.version);
    });
  } catch (e) {}
  return defaults;
}

function handleSupervisionClassifyDifficulty_(params, user) {
  const doorId = String((params && params.door_id) || '').trim();
  if (!doorId) throw appError_('VALIDATION', 'door_id es obligatorio.');
  const pt = readSheetRowsV5_('Ventas_Puertas').find(function (r) { return String(r.door_id) === doorId; });
  if (!pt) throw appError_('NOT_FOUND', 'Puerta no encontrada: ' + doorId);
  const sp = readSheetRowsV5_('Ventas_Especificaciones').find(function (r) { return String(r.door_id) === doorId; }) || {};
  const w = getActiveSupervisorWeights_();

  let pts = 0;
  const razones = [];
  const txt = JSON.stringify(sp).toUpperCase();
  if (/DOBLE|EN L/.test(String(sp.chambrana || '').toUpperCase())) {
    pts += w.peso_chambrana_doble_o_l;
    razones.push('Chambrana doble o en L (+' + w.peso_chambrana_doble_o_l + ')');
  } else if (/FRONTAL/.test(String(sp.chambrana || '').toUpperCase())) {
    pts += w.peso_mocheta_chambrana_frontal;
    razones.push('Chambrana frontal (+' + w.peso_mocheta_chambrana_frontal + ')');
  }
  if (sp.mocheta) {
    pts += w.peso_mocheta_chambrana_frontal;
    razones.push('Incluye mocheta (+' + w.peso_mocheta_chambrana_frontal + ')');
  }
  if (sp.forjados || sp.colochos) {
    pts += w.peso_forjados_colochos;
    razones.push('Forjados o colochos decorativos (+' + w.peso_forjados_colochos + ')');
  }
  if (sp.doble_hoja) {
    pts += w.peso_doble_hoja;
    razones.push('Doble hoja (+' + w.peso_doble_hoja + ')');
  }
  if (sp.ventanal || /ABATIBLE/.test(txt)) {
    pts += w.peso_ventanal_abatible;
    razones.push('Ventanal separado o abatible (+' + w.peso_ventanal_abatible + ')');
  }
  if (sp.refuerzos) {
    pts += 2;
    razones.push('Refuerzos adicionales (+2)');
  }

  const nivel = pts >= w.umbral_compleja ? 3 : (pts >= w.umbral_intermedia ? 2 : 1);
  const etiqueta = nivel === 3 ? 'Compleja' : (nivel === 2 ? 'Intermedia' : 'Sencilla');
  const nowIso = new Date().toISOString();

  appendObjectV5_('Supervisor_Clasificacion', {
    door_id: doorId,
    order_id: pt.order_id,
    nivel: nivel,
    etiqueta: etiqueta,
    puntuacion: pts,
    justificacion: razones.length ? razones.join('; ') : 'Diseño estándar sin particularidades complejas.',
    version_parametros: w.version,
    clasificado_por: (user && user.username) || 'sistema',
    fecha: nowIso,
  });

  touchVersion('supervision');
  return { ok: true, door_id: doorId, nivel: nivel, etiqueta: etiqueta, puntuacion: pts, razones: razones, version_parametros: w.version };
}

function handleSupervisionGetReadme_(params, user) {
  const doorId = String((params && params.door_id) || '').trim();
  if (!doorId) throw appError_('VALIDATION', 'door_id es obligatorio.');
  const pt = readSheetRowsV5_('Ventas_Puertas').find(function (r) { return String(r.door_id) === doorId; });
  if (!pt) throw appError_('NOT_FOUND', 'Puerta no encontrada: ' + doorId);
  const sp = readSheetRowsV5_('Ventas_Especificaciones').find(function (r) { return String(r.door_id) === doorId; }) || {};
  const ord = readSheetRowsV5_('Ventas_Ordenes').find(function (r) { return String(r.order_id) === String(pt.order_id); }) || {};

  const tienePiso = String(sp.piso || '').toUpperCase() === 'SI';
  const medidasCalc = calcularAjusteMedidasPuerta_(pt.alto + ' x ' + pt.ancho + ' ' + (pt.unidad || 'cm'), tienePiso, null);

  // RGL-009: Detección de zona costera / exposición al salitre
  const textoZona = [ord.ubicacion || '', sp.observaciones || '', sp.notas_instalacion || ''].join(' ').toLowerCase();
  const esZonaCostera = /san diego|la libertad|acajutla|la uni[oó]n|costa|playa|salitre|puerto/.test(textoZona);
  const advertencias = [];
  if (esZonaCostera) {
    advertencias.push('RGL-009 (SALITRE/COSTA): Exigir acero galvanizado, sellado anti-agua y recubrimiento anticorrosivo.');
  }
  if (String(sp.piso || 'PENDIENTE').toUpperCase() === 'PENDIENTE') {
    advertencias.push('RGL-008: Condición de piso PENDIENTE DE CONFIRMACIÓN antes de cortar.');
  }

  const contenido = [
    '# README Técnico — ' + doorId,
    '- **Cliente:** ' + (pt.cliente || ''),
    '- **Pedido:** ' + (pt.order_id || ''),
    '- **Modelo:** ' + (pt.modelo || ''),
    '- **Fecha entrega:** ' + (ord.fecha_entrega || 'Por confirmar'),
    '- **Medida original:** ' + pt.alto + ' × ' + pt.ancho + ' ' + (pt.unidad || 'cm'),
    '- **Piso:** ' + (sp.piso || 'PENDIENTE'),
    '- **Descuento alto / ancho (Config_Medidas_Puerta):** ' + (medidasCalc.valido ? ('-' + medidasCalc.descuentos.alto_cm + ' cm alto | -' + medidasCalc.descuentos.ancho_cm + ' cm ancho') : 'PENDIENTE DE CONFIRMACIÓN'),
    '- **Medida final sugerida:** ' + (medidasCalc.valido ? medidasCalc.salida.medidas_fabricacion : 'PENDIENTE DE CONFIRMACIÓN'),
    '- **Chambrana / Mocheta:** ' + (sp.chambrana || 'N/A') + ' / ' + (sp.mocheta || 'N/A'),
    '- **Accesorios:** Cerradura: ' + (sp.cerradura || 'N/A') + ' | Haladera: ' + (sp.haladera || 'N/A') + ' | Bisagras: ' + (sp.bisagras || 'N/A'),
    '- **Observaciones:** ' + (sp.observaciones || 'Ninguna'),
    advertencias.length ? ('- **Advertencias:** ' + advertencias.join(' | ')) : '- **Advertencias:** Ninguna',
  ].join('\n');

  const readmeId = nextCorrelative_('RDM_V5', 'RDM-26', 4).formatted;
  appendObjectV5_('Puertas_README', {
    readme_id: readmeId,
    door_id: doorId,
    order_id: pt.order_id,
    version: '1.0',
    contenido_md: contenido,
    resumen_json: JSON.stringify(Object.assign({}, medidasCalc, { advertencias: advertencias })),
    generado_por: (user && user.username) || 'sistema',
    generado_en: new Date().toISOString(),
  });

  return { ok: true, readme_id: readmeId, door_id: doorId, contenido_md: contenido, medidas: medidasCalc, advertencias: advertencias };
}

function handleSupervisionListParamProposals_() {
  const propuestas = readSheetRowsV5_('Supervisor_Propuestas_IA').reverse();
  const parametros = readSheetRowsV5_('Supervisor_Parametros_IA');
  return { ok: true, propuestas: propuestas, parametros: parametros };
}

function handleSupervisionProposeParam_(params, user) {
  const p = params || {};
  if (!p.caracteristica || !p.regla_propuesta) {
    throw appError_('VALIDATION', 'caracteristica y regla_propuesta son obligatorios.');
  }
  const propId = nextCorrelative_('PIA_V5', 'PIA-26', 4).formatted;
  appendObjectV5_('Supervisor_Propuestas_IA', {
    propuesta_ia_id: propId,
    fecha: new Date().toISOString(),
    propuesto_por: (user && user.username) || '',
    caracteristica: String(p.caracteristica),
    regla_propuesta: String(p.regla_propuesta),
    motivo: String(p.motivo || ''),
    estado: 'PROPUESTA',
    resuelto_por: '',
    comentario_admin: '',
    resuelto_en: '',
  });
  logAuditoriaV5_(user, 'SUPERVISION', 'PROPOSE_PARAM_IA', propId, 'OK', p);
  touchVersion('supervision');
  return { ok: true, propuesta_ia_id: propId, estado: 'PROPUESTA' };
}

function handleAdminResolveParamProposal_(params, user) {
  if (!user || user.role !== 'admin') {
    throw appError_('FORBIDDEN', 'Solo admin puede aprobar o rechazar ajustes de parámetros IA.');
  }
  const p = params || {};
  const id = String(p.propuesta_ia_id || '').trim();
  const decision = String(p.decision || '').trim().toUpperCase();
  if (!id || ['APROBADA', 'RECHAZADA'].indexOf(decision) === -1) {
    throw appError_('VALIDATION', 'propuesta_ia_id y decision (APROBADA|RECHAZADA) son obligatorios.');
  }
  const rows = readSheetRowsV5_('Supervisor_Propuestas_IA');
  const row = rows.find(function (r) { return String(r.propuesta_ia_id) === id; });
  if (!row) throw appError_('NOT_FOUND', 'Propuesta IA no encontrada: ' + id);

  updateRowObjectV5_('Supervisor_Propuestas_IA', row._row, {
    estado: decision,
    resuelto_por: user.username,
    comentario_admin: String(p.comentario_admin || ''),
    resuelto_en: new Date().toISOString(),
  });
  logAuditoriaV5_(user, 'ADMIN', 'RESOLVE_PARAM_IA', id, decision, p);
  touchVersion('supervision');
  return { ok: true, propuesta_ia_id: id, estado: decision };
}

/* ---- MÓDULO 3: BODEGA / COMPRAS (CRISTIAN: SONSONATE Y SANTA ANA) ---- */

function handleSupplyGetTechnicalOrders_() {
  return handleSupervisionGetAgenda_({});
}

function handleSupplyGetMaterialReqs_(params) {
  const orderId = String((params && params.order_id) || '').trim();
  const items = readSheetRowsV5_('Bodega_Requerimientos').filter(function (r) {
    return !orderId || String(r.order_id) === orderId;
  });
  return { ok: true, items: items, afecta_inventario: false };
}

function handleSupplyGetConsolidated_() {
  const reqs = readSheetRowsV5_('Bodega_Requerimientos');
  const cat = listEntity_('catalogo', { pageSize: 5000 }).rows || [];
  const stockMap = {};
  cat.forEach(function (c) {
    if (c.sku) stockMap[String(c.sku).toUpperCase()] = Number(c.stock_actual || 0);
  });

  const cons = {};
  reqs.forEach(function (r) {
    const sku = String(r.sku || '').toUpperCase();
    const key = sku + '|' + String(r.unidad || '').toLowerCase();
    if (!cons[key]) {
      cons[key] = {
        sku: sku,
        material: r.material || sku,
        unidad: r.unidad || 'unidad',
        cantidad_total: 0,
        stock_actual: stockMap[sku] || 0,
        faltante: 0,
      };
    }
    cons[key].cantidad_total = Number((cons[key].cantidad_total + Number(r.cantidad || 0)).toFixed(2));
    cons[key].faltante = Math.max(0, Number((cons[key].cantidad_total - cons[key].stock_actual).toFixed(2)));
  });

  return {
    ok: true,
    items: Object.keys(cons).map(function (k) { return cons[k]; }),
    afecta_inventario: false,
  };
}

function handleSupplyListExpenseProposals_(params) {
  const estadoFiltro = String((params && params.estado) || '').trim().toUpperCase();
  const propuestas = readSheetRowsV5_('Gastos_Propuestas').filter(function (r) {
    return !estadoFiltro || estadoFiltro === 'TODOS' || String(r.estado || '').toUpperCase() === estadoFiltro;
  }).reverse();
  const resoluciones = readSheetRowsV5_('Gastos_Resoluciones').reverse();
  return { ok: true, propuestas: propuestas, resoluciones: resoluciones };
}

function handleSupplyPrepareExpenseProposal_(params, user) {
  const p = params || {};
  if (!p.descripcion || !(Number(p.cantidad) > 0) || !(Number(p.monto_individual) >= 0)) {
    throw appError_('VALIDATION', 'descripcion, cantidad > 0 y monto_individual >= 0 son obligatorios.');
  }
  const sedeValida = validarTallerCanonico_(p.sede || 'Sonsonate');
  const existingId = String(p.proposal_id || '').trim();
  const nowIso = new Date().toISOString();

  if (existingId) {
    const rows = readSheetRowsV5_('Gastos_Propuestas');
    const prev = rows.find(function (r) { return String(r.proposal_id) === existingId; });
    if (prev) {
      const prevEstado = String(prev.estado || '').toUpperCase();
      if (prevEstado === 'RECHAZADA') {
        throw appError_('STATE_ERROR', 'Una propuesta RECHAZADA no puede reenviarse ni ejecutarse; cree una nueva propuesta.');
      }
      const nextVer = Number(prev.version || 1) + 1;
      const cambioSustancial =
        Number(prev.monto_individual) !== Number(p.monto_individual) ||
        String(prev.proveedor || '') !== String(p.proveedor || '') ||
        String(prev.sku || '').toUpperCase() !== String(p.sku || '').toUpperCase() ||
        String(prev.descripcion || '') !== String(p.descripcion || '');
      const nextEstado = (prevEstado === 'OBSERVACIONES' || (prevEstado === 'AVALADA' && cambioSustancial))
        ? 'REENVIADA'
        : String(p.estado || 'PRESENTADA').toUpperCase();

      updateRowObjectV5_('Gastos_Propuestas', prev._row, {
        order_id: String(p.order_id !== undefined ? p.order_id : prev.order_id),
        cliente: String(p.cliente !== undefined ? p.cliente : prev.cliente),
        necesidad_operativa: String(p.necesidad_operativa !== undefined ? p.necesidad_operativa : prev.necesidad_operativa),
        sede: sedeValida,
        sku: String(p.sku || '').toUpperCase(),
        descripcion: String(p.descripcion),
        cantidad: Number(p.cantidad),
        unidad: String(p.unidad || prev.unidad || 'unidad'),
        monto_individual: Number(p.monto_individual),
        proveedor: String(p.proveedor || ''),
        cotizacion_ref: String(p.cotizacion_ref || ''),
        justificacion: String(p.justificacion || ''),
        prioridad: String(p.prioridad || prev.prioridad || 'MEDIA').toUpperCase(),
        estado: nextEstado,
        version: nextVer,
        updated_at: nowIso,
      });
      logAuditoriaV5_(user, 'BODEGA_GASTOS', 'RESUBMIT_PROPOSAL', existingId, nextEstado, { version: nextVer, aval_invalidado: prevEstado === 'AVALADA' && cambioSustancial });
      touchVersion('gastos');
      return { ok: true, proposal_id: existingId, estado: nextEstado, version: nextVer, aval_invalidado: prevEstado === 'AVALADA' && cambioSustancial };
    }
  }

  const proposalId = existingId || nextCorrelative_('GAS_V5', 'GAS-26', 4).formatted;
  const estadoInicial = String(p.estado || 'PRESENTADA').toUpperCase();
  appendObjectV5_('Gastos_Propuestas', {
    proposal_id: proposalId,
    fecha: nowIso,
    order_id: String(p.order_id || ''),
    cliente: String(p.cliente || ''),
    necesidad_operativa: String(p.necesidad_operativa || ''),
    sede: sedeValida,
    sku: String(p.sku || '').toUpperCase(),
    descripcion: String(p.descripcion),
    cantidad: Number(p.cantidad),
    unidad: String(p.unidad || 'unidad'),
    monto_individual: Number(p.monto_individual),
    proveedor: String(p.proveedor || ''),
    cotizacion_ref: String(p.cotizacion_ref || ''),
    justificacion: String(p.justificacion || ''),
    prioridad: String(p.prioridad || 'MEDIA').toUpperCase(),
    presentado_por: (user && user.username) || '',
    estado: estadoInicial,
    version: Number(p.version || 1),
    updated_at: nowIso,
  });
  logAuditoriaV5_(user, 'BODEGA_GASTOS', 'PREPARE_PROPOSAL', proposalId, 'OK', p);
  touchVersion('gastos');
  return { ok: true, proposal_id: proposalId, estado: estadoInicial, version: Number(p.version || 1) };
}

function handleAdminResolveExpenseProposal_(params, user) {
  const role = String((user && user.role) || '').toLowerCase();
  if (['admin', 'compras', 'bodega'].indexOf(role) === -1) {
    throw appError_('FORBIDDEN', 'Solo Cristian (admin/compras/bodega) puede resolver propuestas de gasto.');
  }
  const p = params || {};
  const proposalId = String(p.proposal_id || '').trim();
  const resolucion = String(p.resolucion || '').trim().toUpperCase();
  if (!proposalId || ['AVALADA', 'RECHAZADA', 'OBSERVACIONES'].indexOf(resolucion) === -1) {
    throw appError_('VALIDATION', 'proposal_id y resolucion (AVALADA|RECHAZADA|OBSERVACIONES) son obligatorios.');
  }
  const rows = readSheetRowsV5_('Gastos_Propuestas');
  const row = rows.find(function (r) { return String(r.proposal_id) === proposalId; });
  if (!row) throw appError_('NOT_FOUND', 'Propuesta de gasto no encontrada: ' + proposalId);
  if (String(row.estado || '').toUpperCase() === 'RECHAZADA') {
    throw appError_('STATE_ERROR', 'La propuesta ' + proposalId + ' ya fue RECHAZADA y no puede resolverse nuevamente.');
  }

  const approvalId = nextCorrelative_('APR_V5', 'APR-26', 4).formatted;
  const nowIso = new Date().toISOString();
  appendObjectV5_('Gastos_Resoluciones', {
    approval_id: approvalId,
    proposal_id: proposalId,
    resolucion: resolucion,
    comentario: String(p.comentario || ''),
    resuelto_por: (user && user.username) || '',
    rol_resolutor: role,
    fecha: nowIso,
  });
  updateRowObjectV5_('Gastos_Propuestas', row._row, { estado: resolucion, updated_at: nowIso });
  logAuditoriaV5_(user, 'BODEGA_GASTOS', 'RESOLVE_PROPOSAL', proposalId, resolucion, { approval_id: approvalId, comentario: p.comentario || '' });
  touchVersion('gastos');
  return { ok: true, approval_id: approvalId, proposal_id: proposalId, resolucion: resolucion };
}

/* ---- EXPORTACIONES POR PERFIL ---- */

function handleExportsSalesPdf_(params, user) {
  assertVentasPreciosAccess_(user);
  const ordenes = readSheetRowsV5_('Ventas_Ordenes');
  const precios = handleSalesGetDoorPrices_(params, user).items;
  return { ok: true, perfil: 'ventas', incluye_precios: true, ordenes: ordenes, precios: precios };
}

function handleExportsSupervisorPdf_(params) {
  const agenda = handleSupervisionGetAgenda_(params || {});
  return { ok: true, perfil: 'supervisor', incluye_precios: false, items: agenda.items };
}

function handleExportsSupplyPdf_(params) {
  const consolidado = handleSupplyGetConsolidated_();
  return { ok: true, perfil: 'bodega_compras', incluye_precios: false, items: consolidado.items };
}

/* ---- UTILIDADES DE CONFIGURACIÓN Y CONSOLIDADO v5 (EJECUTABLES EN APPS SCRIPT) ---- */

function crearHojaVentasPreciosV5() {
  const props = PropertiesService.getScriptProperties();
  let sheetId = props.getProperty('VENTAS_PRECIOS_SHEET_ID');
  let ssPrecios;
  if (!sheetId) {
    ssPrecios = SpreadsheetApp.create('DICORMS_Ventas_Precios');
    sheetId = ssPrecios.getId();
    props.setProperty('VENTAS_PRECIOS_SHEET_ID', sheetId);
    const sh = ssPrecios.getSheets()[0];
    sh.setName('Ventas_Precios');
    const hdr = ['door_id', 'order_id', 'precio_venta', 'moneda', 'notas_comerciales', 'usuario', 'updated_at'];
    sh.getRange(1, 1, 1, hdr.length).setValues([hdr]).setFontWeight('bold');
    sh.setFrozenRows(1);
  } else {
    ssPrecios = SpreadsheetApp.openById(sheetId);
  }
  Logger.log('✔ DICORMS_Ventas_Precios listo: ' + ssPrecios.getUrl());
  return { ok: true, sheet_id: sheetId, url: ssPrecios.getUrl() };
}

function sincronizarVentasConsolidadoV5() {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName('Ventas_Consolidado');
  if (!sh) sh = ss.insertSheet('Ventas_Consolidado');
  sh.clear();

  const headers = [
    'order_id', 'door_id', 'cliente', 'tipo', 'modelo', 'alto', 'ancho', 'unidad',
    'lado_chapa', 'sentido_apertura', 'piso', 'vidrio', 'color', 'chambrana',
    'cerradura', 'haladera', 'bisagras', 'estado', 'fecha_entrega', 'ubicacion',
    'observaciones', 'pdf_nombre', 'updated_at',
  ];
  const ordenes = readSheetRowsV5_('Ventas_Ordenes');
  const puertas = readSheetRowsV5_('Ventas_Puertas');
  const specs = readSheetRowsV5_('Ventas_Especificaciones');

  const rows = [headers];
  puertas.forEach(function (pt) {
    if (String(pt.estado || '').toUpperCase() === 'ANULADA') return;
    const ord = ordenes.find(function (o) { return String(o.order_id) === String(pt.order_id); }) || {};
    const sp = specs.find(function (s) { return String(s.door_id) === String(pt.door_id); }) || {};
    rows.push([
      pt.order_id || '', pt.door_id || '', pt.cliente || ord.cliente || '',
      pt.tipo || '', pt.modelo || '', pt.alto || '', pt.ancho || '', pt.unidad || '',
      pt.lado_chapa || '', pt.sentido_apertura || '', sp.piso || '', sp.vidrio || '',
      sp.color || '', sp.chambrana || '', sp.cerradura || '', sp.haladera || '',
      sp.bisagras || '', pt.estado || '', ord.fecha_entrega || '', ord.ubicacion || '',
      sp.observaciones || '', ord.pdf_nombre || '', pt.updated_at || '',
    ]);
  });

  sh.getRange(1, 1, rows.length, headers.length).setValues(rows);
  sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  sh.setFrozenRows(1);
  Logger.log('✔ Ventas_Consolidado actualizado con ' + (rows.length - 1) + ' puerta(s).');
  return { ok: true, puertas: rows.length - 1 };
}

function crearUsuariosV5() {
  const ss = getSpreadsheet_();
  const shUsers = ss.getSheetByName('Usuarios') || ss.getSheetByName('_USERS') || ss.getSheetByName('USUARIOS');
  if (!shUsers) throw new Error('No se encontró la hoja _USERS / Usuarios');

  const data = shUsers.getDataRange().getValues();
  const existentes = data.slice(1).map(function (r) {
    return String(r[0] || '').trim().toLowerCase();
  });

  // Cambia estos PINs temporales antes o después de ejecutar con cambiarPinUsuario(usuario, nuevoPin)
  const nuevos = [
    { username: 'saira', nombre: 'Saira Ventas', rol: 'ventas', salt: 'salt_saira_v5', pin: '111111', taller: 'Todos' },
    { username: 'daniela', nombre: 'Daniela Ventas', rol: 'ventas', salt: 'salt_daniela_v5', pin: '222222', taller: 'Todos' },
  ];

  const creados = [];
  nuevos.forEach(function (u) {
    if (existentes.indexOf(u.username) !== -1) return;
    shUsers.appendRow([u.username, u.nombre, u.rol, u.salt, sha256_(u.pin), u.taller, true, 0, '']);
    creados.push(u.username);
  });

  Logger.log('✔ Usuarios creados: ' + JSON.stringify(creados));
  return { ok: true, creados: creados };
}
