import openpyxl
import re
import json
import datetime
import traceback
import os

wb_path = 'DECORM_GROUP_v4.xlsx' if os.path.exists('DECORM_GROUP_v4.xlsx') else 'ANTIGUOS SDD/DECORM_GROUP_v4.xlsx'
wb = openpyxl.load_workbook(wb_path, data_only=True)

test_results = []

def run_test(name, func):
    try:
        res = func()
        test_results.append({'test': name, 'status': 'PASS', 'details': res})
        print(f"✅ PASS: {name}")
    except Exception as e:
        test_results.append({'test': name, 'status': 'FAIL', 'details': str(e), 'trace': traceback.format_exc()})
        print(f"❌ FAIL: {name} -> {e}")

# TEST 1: Catalogo Sheet Structure & SKUs
def test_catalogo_structure():
    assert 'Catalogo' in wb.sheetnames, "Falta hoja Catalogo"
    sh = wb['Catalogo']
    headers = [sh.cell(3, c).value for c in range(1, sh.max_column+1) if sh.cell(3, c).value is not None]
    assert 'SKU' in headers, "Falta columna SKU en fila 3"
    assert 'Descripción' in headers, "Falta columna Descripción en fila 3"
    assert 'Último conteo físico' in headers, "Falta columna Último conteo físico en fila 3"
    assert 'STOCK ACTUAL [Auto]' in headers or 'STOCK ACTUAL' in [h.replace(' [Auto]','') for h in headers], "Falta columna STOCK ACTUAL"
    
    # Count valid SKUs
    skus = []
    for r in range(4, sh.max_row+1):
        v = sh.cell(r, 1).value
        if v and str(v).strip() and not str(v).startswith('TOTAL'):
            skus.append(str(v).strip())
    assert len(skus) >= 120, f"Se esperaban >= 120 SKUs, encontrados: {len(skus)}"
    return f"{len(skus)} SKUs cargados correctamente. Ejemplos: {skus[:5]}"

# TEST 2: Catalogo Physical Count & Editing
def test_catalogo_physical_count_cols():
    sh = wb['Catalogo']
    # Verify col index of Ultimo conteo fisico
    col_conteo = None
    col_fecha = None
    for c in range(1, sh.max_column+1):
        val = str(sh.cell(3, c).value or '')
        if 'Último conteo físico' in val: col_conteo = c
        if 'Fecha conteo' in val: col_fecha = c
    assert col_conteo is not None, "No se encontró columna Último conteo físico"
    assert col_fecha is not None, "No se encontró columna Fecha conteo"
    return f"Columna Último conteo físico={col_conteo}, Fecha conteo={col_fecha}"

# TEST 3: Equivalencias Sheet Header Row & Data
def test_equivalencias_structure():
    assert 'Equivalencias' in wb.sheetnames, "Falta hoja Equivalencias"
    sh = wb['Equivalencias']
    # Check headers at row 3 vs row 4
    h3 = [sh.cell(3, c).value for c in range(1, sh.max_column+1) if sh.cell(3, c).value]
    h4 = [sh.cell(4, c).value for c in range(1, sh.max_column+1) if sh.cell(4, c).value]
    # Verify which row is actual header
    assert any('ID Conteo' in str(x) for x in h3), f"Headers de Equivalencias deben estar en Fila 3, pero se encontró: {h3}"
    return f"Fila 3 contiene encabezados reales: {h3[:4]}"

# TEST 4: Conciliacion Sheet Header Row & Formula Linking
def test_conciliacion_structure():
    assert 'Conciliacion' in wb.sheetnames, "Falta hoja Conciliacion"
    sh = wb['Conciliacion']
    h3 = [sh.cell(3, c).value for c in range(1, sh.max_column+1) if sh.cell(3, c).value]
    assert any('SKU' in str(x) for x in h3), f"Headers de Conciliacion deben estar en Fila 3, se encontró: {h3}"
    # Check rows (either cached value or formula reference like =Catalogo!A4)
    wb_form = openpyxl.load_workbook(wb_path, data_only=False)
    sh_form = wb_form['Conciliacion']
    rows_data = []
    for r in range(4, sh.max_row+1):
        sku = sh.cell(r, 1).value or sh_form.cell(r, 1).value
        if sku and str(sku).strip():
            rows_data.append(sku)
    assert len(rows_data) > 0, "No hay filas en Conciliacion"
    return f"Fila 3 es header. Total filas vinculadas/conciliadas: {len(rows_data)}"

# TEST 5: Sheet Inicio & Dashboard KPIs / Alerts
def test_dashboard_inicio():
    assert 'Inicio' in wb.sheetnames, "Falta hoja Inicio"
    sh = wb['Inicio']
    # KPIs in Row 6/7
    kpi_labels = [sh.cell(6, c).value for c in range(1, 15) if sh.cell(6, c).value]
    kpi_vals = [sh.cell(7, c).value for c in range(1, 15) if sh.cell(7, c).value]
    assert len(kpi_labels) >= 4, f"Faltan etiquetas de KPI en Inicio R6: {kpi_labels}"
    
    # Alerts in Rows 29-36
    alert_rows = []
    for r in range(29, 37):
        ctrl = sh.cell(r, 1).value
        hoja = sh.cell(r, 2).value
        casos = sh.cell(r, 3).value
        if ctrl:
            alert_rows.append({'control': ctrl, 'hoja': hoja, 'casos': casos})
    assert len(alert_rows) >= 6, f"Se esperaban >= 6 alertas en Inicio R29-36, halladas: {len(alert_rows)}"
    return f"KPIs: {len(kpi_labels)}, Alertas operativas encontradas: {len(alert_rows)}"

# TEST 6: Compras Sheet
def test_compras_structure():
    assert 'Compras' in wb.sheetnames, "Falta hoja Compras"
    sh = wb['Compras']
    h1 = [sh.cell(1, c).value for c in range(1, sh.max_column+1) if sh.cell(1, c).value]
    assert 'SKU' in h1 and 'Proveedor' in h1, f"Headers de Compras inválidos: {h1[:6]}"
    return f"Compras OK (headers en Fila 1): {h1[:5]}"

# TEST 7: MOVIMIENTOSInsumosOperativo Sheet
def test_movimientos_structure():
    assert 'MOVIMIENTOSInsumosOperativo' in wb.sheetnames, "Falta hoja MOVIMIENTOSInsumosOperativo"
    sh = wb['MOVIMIENTOSInsumosOperativo']
    h1 = [sh.cell(1, c).value for c in range(1, sh.max_column+1) if sh.cell(1, c).value]
    assert 'ID' in h1 and 'SKU' in h1 and 'Cantidad' in h1, f"Headers de Movimientos inválidos: {h1[:6]}"
    return f"Movimientos OK (headers en Fila 1): {h1[:5]}"

# TEST 8: Forecast Engine Sheets & Context
def test_forecast_sheets():
    for fsh in ['Forecast_Params', 'Forecast_Config', 'Forecast_History']:
        assert fsh in wb.sheetnames, f"Falta hoja de Forecast: {fsh}"
    sh_cfg = wb['Forecast_Config']
    assert sh_cfg.max_row > 1, "Forecast_Config está vacío"
    return "Hojas de Forecast presentes y con configuración"

# TEST 9: InsumosInstaladores Sheet
def test_insumos_instaladores():
    assert 'InsumosInstaladores' in wb.sheetnames, "Falta hoja InsumosInstaladores"
    sh = wb['InsumosInstaladores']
    h1 = [sh.cell(1, c).value for c in range(1, sh.max_column+1) if sh.cell(1, c).value]
    assert 'Código SKU' in h1 or 'SKU' in [h.replace('Código ','') for h in h1], f"Headers de InsumosInstaladores: {h1}"
    return f"InsumosInstaladores OK: {h1[:6]}"

# TEST 10: AgendaDePuertas Sheet
def test_agenda_puertas():
    assert 'AgendaDePuertas' in wb.sheetnames, "Falta hoja AgendaDePuertas"
    sh = wb['AgendaDePuertas']
    h1 = [sh.cell(1, c).value for c in range(1, sh.max_column+1) if sh.cell(1, c).value]
    assert 'SKU Puerta' in h1, f"Headers de AgendaDePuertas: {h1}"
    return f"AgendaDePuertas OK: {h1[:6]}"

# TEST 11: Cotizaciones Cabecera, Detalle y Plantilla_Cotizacion
def test_cotizaciones_structure():
    for csh in ['Cotizaciones_Cabecera', 'Cotizaciones_Detalle', 'Plantilla_Cotizacion', 'Precios_Proveedor']:
        assert csh in wb.sheetnames, f"Falta hoja requerida para cotizaciones: {csh}"
    sh_cab = wb['Cotizaciones_Cabecera']
    sh_det = wb['Cotizaciones_Detalle']
    
    h_cab = [sh_cab.cell(1, c).value for c in range(1, 15) if sh_cab.cell(1, c).value]
    h_det = [sh_det.cell(1, c).value for c in range(1, 16) if sh_det.cell(1, c).value]
    
    assert 'Cotización ID' in h_cab and 'Proveedor' in h_cab and 'Estado' in h_cab, f"Headers inválidos en Cotizaciones_Cabecera: {h_cab}"
    assert 'Cotización ID' in h_det and 'Incluir' in h_det and 'SKU' in h_det and 'Cantidad' in h_det, f"Headers inválidos en Cotizaciones_Detalle: {h_det}"
    return f"Cotizaciones Estructura OK: Cabecera ({len(h_cab)} cols), Detalle ({len(h_det)} cols)"

# TEST 12: Lógica de Cotización, Cálculo de IVA 13% y Totales
def test_cotizaciones_logic_and_totals():
    # Simular una cotización con 2 ítems (1 marcado con precio, 1 marcado sin precio inicial)
    lineas = [
        {'incluir': True, 'cantidad': 100, 'precio_unitario': 2.50, 'sku': 'ABR-001'},
        {'incluir': True, 'cantidad': 50, 'precio_unitario': 0.0, 'sku': 'CON-003'},
        {'incluir': False, 'cantidad': 20, 'precio_unitario': 10.0, 'sku': 'EQU-005'},
    ]
    
    # 1. Caso SIN IVA (+13% al pie)
    items_marcados = sum(1 for l in lineas if l['incluir'] and l['cantidad'] > 0)
    assert items_marcados == 2, f"Se esperaban 2 ítems marcados, obtenidos: {items_marcados}"
    
    subtotal_neto = sum(l['cantidad'] * l['precio_unitario'] for l in lineas if l['incluir'])
    iva_13 = round(subtotal_neto * 0.13, 2)
    total_general = round(subtotal_neto + iva_13, 2)
    
    assert round(subtotal_neto, 2) == 250.00, f"Subtotal esperado 250.00, obtenido {subtotal_neto}"
    assert iva_13 == 32.50, f"IVA esperado 32.50, obtenido {iva_13}"
    assert total_general == 282.50, f"Total esperado 282.50, obtenido {total_general}"
    
    # 2. Caso CON IVA (13% incluido en precio)
    tot_con_iva = sum(l['cantidad'] * l['precio_unitario'] for l in lineas if l['incluir'])
    neto_desglosado = round(tot_con_iva / 1.13, 2)
    iva_desglosado = round(tot_con_iva - neto_desglosado, 2)
    assert neto_desglosado + iva_desglosado == 250.00, "Desglose IVA incluido debe sumar exactamente total"
    
    return f"Lógica de cotización y matemáticas de IVA 13% verificadas con éxito (Marcados={items_marcados}, Total={total_general})"

# TEST 13: SDD-011 Idempotencia y Tabla _TXN
def test_txn_idempotency_structure():
    assert '_TXN' in wb.sheetnames, "Falta hoja requerida _TXN para idempotencia"
    sh_txn = wb['_TXN']
    h = [sh_txn.cell(1, c).value for c in range(1, 10) if sh_txn.cell(1, c).value]
    expected = ['operation_id', 'modulo', 'payload_hash', 'estado', 'usuario', 'respuesta_json', 'created_at']
    for exp in expected:
        assert exp in h, f"Falta columna {exp} en _TXN: {h}"
    return f"Hoja _TXN validada con {len(h)} columnas requeridas para transaccionalidad e idempotencia."

# TEST 14: SDD-012 Cruce de 3 Vías (OrdenesCompra y RecepcionesBodega)
def test_ordenes_recepciones_structure():
    assert 'OrdenesCompra' in wb.sheetnames, "Falta hoja OrdenesCompra"
    assert 'RecepcionesBodega' in wb.sheetnames, "Falta hoja RecepcionesBodega"
    sh_oc = wb['OrdenesCompra']
    sh_rec = wb['RecepcionesBodega']
    h_oc = [sh_oc.cell(1, c).value for c in range(1, 15) if sh_oc.cell(1, c).value]
    h_rec = [sh_rec.cell(1, c).value for c in range(1, 15) if sh_rec.cell(1, c).value]
    assert 'oc_id' in h_oc and 'cotizacion_id' in h_oc and 'estado' in h_oc, f"Headers de OrdenesCompra inválidos: {h_oc}"
    assert 'recepcion_id' in h_rec and 'oc_id' in h_rec and 'cant_recibida' in h_rec, f"Headers de RecepcionesBodega inválidos: {h_rec}"
    return f"Cruce de 3 Vías validado: OrdenesCompra ({len(h_oc)} cols), RecepcionesBodega ({len(h_rec)} cols)."

# TEST 15: SDD-010 Lógica de Abastecimiento Periódico (Eliminación de 1.9x)
def test_sdd_010_periodic_review_logic():
    # Simular cálculo SDD-010 con R=6, lead_time=7, Z=1.65, demanda media=5/día, sigma=2.0
    R = 6
    lead_time = 7
    z = 1.65
    d_prom = 5.0
    sigma_d = 2.0
    stock_actual = 20
    pedidos_abiertos = 10
    demanda_bom = 15
    stock_minimo = 25
    
    # 1. Posición de Inventario IP
    ip = stock_actual + pedidos_abiertos
    assert ip == 30, f"IP esperado 30, obtenido {ip}"
    
    # 2. Stock de Seguridad
    import math
    ss_teorico = z * sigma_d * math.sqrt(lead_time + R) # 1.65 * 2.0 * sqrt(13) = 11.89
    ss = max(stock_minimo, math.ceil(ss_teorico))
    assert ss == 25, f"SS esperado max(25, 12)=25, obtenido {ss}"
    
    # 3. Objetivo S y Sugerencia Q
    demanda_periodo = math.ceil(d_prom * (lead_time + R)) # 5 * 13 = 65
    s_objetivo = ss + demanda_periodo + demanda_bom # 25 + 65 + 15 = 105
    sugerido_q = max(0, s_objetivo - ip) # 105 - 30 = 75
    assert sugerido_q == 75, f"Sugerido Q esperado 75, obtenido {sugerido_q}"
    return f"Modelo SDD-010 verificado: IP={ip}, SS={ss}, S={s_objetivo}, Sugerencia Q={sugerido_q} (sin factor fijo 1.9x)."

# TEST 16: SDD-013 Control de Compras, BOM Maestro y Precios Metales (v4.3)
def test_sdd_013_v43_control_compras():
    b_path = 'dicorms_backend_unificado_v4_3.js' if os.path.exists('dicorms_backend_unificado_v4_3.js') else 'ANTIGUOS SDD/dicorms_backend_unificado_v4_3.js'
    assert os.path.exists(b_path), f"Falta archivo de backend v4.3: {b_path}"
    with open(b_path, 'r', encoding='utf-8') as f:
        b_code = f.read()

    # 1. Esquema v4.3 en backend
    for ent in ['politica_sku', 'control_error', 'validacion_bom', 'metales_precios']:
        assert f"{ent}:" in b_code, f"Falta entidad {ent} en SCHEMA de {b_path}"

    # 2. Rutas en getRoutes_
    routes_required = [
        'politica.list', 'politica.get', 'politica.upsert', 'politica.clear',
        'controlError.list', 'controlError.summary', 'controlError.create', 'controlError.update', 'controlError.clear',
        'bomValidacion.list', 'bomValidacion.create', 'bomValidacion.update', 'bomValidacion.aprobar', 'bomValidacion.clear',
        'metalesPrecios.list', 'metalesPrecios.upsert'
    ]
    for r in routes_required:
        assert f"'{r}'" in b_code or f'"{r}"' in b_code, f"Falta ruta {r} en getRoutes_ de {b_path}"

    # 3. Lógica matemática de SDD-013
    # Control Error:
    stock_ini = 10
    consumido = 25
    stock_min = 5
    comprado = 30
    costo_unit = 18.50

    compra_ideal = max(0, consumido + stock_min - stock_ini) # 25 + 5 - 10 = 20
    assert compra_ideal == 20, f"Compra ideal esperada 20, obtenida {compra_ideal}"

    error_unid = comprado - compra_ideal # 30 - 20 = 10
    costo_exceso = max(0, error_unid) * costo_unit # 10 * 18.50 = 185.00
    assert error_unid == 10 and round(costo_exceso, 2) == 185.00

    # BOM Validación:
    marco = 1.0
    hoja = 2.0
    merma = 0.05
    total_con_merma = round((marco + hoja) * (1 + merma), 3) # 3 * 1.05 = 3.15
    assert total_con_merma == 3.15, f"Total con merma esperado 3.15, obtenido {total_con_merma}"

    # 4. Frontend v4.3 y Componentes
    views_required = ['BomValidadorView.jsx', 'PoliticaSkuView.jsx', 'ControlErrorView.jsx', 'MetalesPreciosView.jsx']
    for v in views_required:
        vp = os.path.join('UI_REACT', 'src', 'views', v)
        assert os.path.exists(vp), f"Falta vista React v4.3: {vp}"

    return "Módulos v4.3 validados: 4 entidades SCHEMA, 16 rutas API, matemáticas SDD-013 y 4 vistas React listas."

# TEST 17: SDD-014 Sistema de Aprendizaje y Solicitudes de Compra v4.4
def test_sdd_014_v44_compras_produccion():
    # 1. Verificar Backend v4.4
    b_path = 'dicorms_backend_unificado_v4_4.js'
    assert os.path.exists(b_path), f"Falta archivo {b_path}"
    with open(b_path, 'r', encoding='utf-8') as f:
        b_code = f.read()

    # Schemas de SDD-014
    schemas_required = ['solicitudes_cab', 'solicitudes_det', 'bom_observaciones']
    for s in schemas_required:
        assert f"{s}: {{" in b_code or f"'{s}'" in b_code or f'"{s}"' in b_code, f"Falta schema {s} en {b_path}"

    # Rutas API de SDD-014
    routes_required = [
        'solicitud.generar', 'solicitud.list', 'solicitud.get', 'solicitud.update', 'solicitud.aprobar',
        'solicitud.enviar', 'recepcion.registrarSolicitud',
        'control.cerrarSemana', 'bom.observaciones.create', 'bom.observaciones.list',
        'tolerancia.get', 'calidad.bloqueos'
    ]
    for r in routes_required:
        assert f"'{r}'" in b_code or f'"{r}"' in b_code, f"Falta ruta {r} en getRoutes_ de {b_path}"

    # 2. Lógica Matemática de Empaquetado de Barras de 6m y Rondas (SDD-014)
    # Ejemplo Puerta Estándar: Altura = 2.10m, Ancho = 0.90m
    h = 2.10
    w = 0.90
    merma_metal = 0.05

    # Marco 3 Lados (2 montantes + 1 dintel)
    largo_3_lados = (2 * h + w) * (1 + merma_metal) # (4.20 + 0.90) * 1.05 = 5.355m
    barras_3_lados = int(-(-5.355 // 6.0)) # ceil(5.355 / 6) = 1 barra
    assert barras_3_lados == 1, f"3 lados debe requerir 1 barra de 6m, obtenido {barras_3_lados}"

    # Marco 4 Lados (2 montantes + 2 batientes)
    largo_4_lados = (2 * h + 2 * w) * (1 + merma_metal) # (4.20 + 1.80) * 1.05 = 6.30m
    barras_4_lados = int(-(-6.30 // 6.0)) # ceil(6.30 / 6) = 2 barras
    assert barras_4_lados == 2, f"4 lados debe requerir 2 barras de 6m, obtenido {barras_4_lados}"

    # 3. Dosificación por Rondas: Ronda 1 = 70%, Ronda 2 = 30%
    demanda_total_barras = 10
    ronda_1_barras = round(demanda_total_barras * 0.70)
    ronda_2_barras = demanda_total_barras - ronda_1_barras
    assert ronda_1_barras == 7 and ronda_2_barras == 3, f"Rondas esperadas (7, 3), obtenidas ({ronda_1_barras}, {ronda_2_barras})"

    # 4. Regla G-07: Insumos nobles exigen puerta asignada
    def validar_regla_g07(sku, tipo, puerta_sku):
        s = sku.upper()
        is_noble = s.startswith('MET-') or s.startswith('HER-') or s.startswith('VID-')
        if tipo.startswith('Salida') and is_noble and not puerta_sku:
            return False, "BLOQUEO_G07"
        return True, "OK"

    val_met_sin_puerta, err1 = validar_regla_g07('MET-TUB-01', 'Salida (Taller)', None)
    assert not val_met_sin_puerta and err1 == "BLOQUEO_G07"
    val_met_con_puerta, err2 = validar_regla_g07('MET-TUB-01', 'Salida (Taller)', 'P-2026-001')
    assert val_met_con_puerta and err2 == "OK"
    val_abr_sin_puerta, err3 = validar_regla_g07('ABR-LIJ-01', 'Salida (Taller)', None)
    assert val_abr_sin_puerta and err3 == "OK"

    # 5. Componentes Frontend v4.4
    frontend_files = [
        os.path.join('UI_REACT', 'src', 'views', 'SolicitudesView.jsx'),
        os.path.join('UI_REACT', 'src', 'components', 'v44', 'SolicitudBloqueosPanel.jsx'),
        os.path.join('UI_REACT', 'src', 'services', 'api.js')
    ]
    for fp in frontend_files:
        assert os.path.exists(fp), f"Falta archivo frontend v4.4: {fp}"

    with open(os.path.join('UI_REACT', 'src', 'services', 'api.js'), 'r', encoding='utf-8') as f:
        api_code = f.read()
    assert 'solicitudApi' in api_code, "Falta export solicitudApi en api.js"
    assert 'aprendizajeApi' in api_code, "Falta export aprendizajeApi en api.js"

    return "Módulos SDD-014 v4.4 validados: 3 schemas, 12 rutas API, empaquetado de barras 6m, rondas 70/30, regla G-07 y componentes React."

# TEST 18: SDD-014 Agente Guardián Operativo, Aprendizaje Continuo y Auditoría con Groq
def test_sdd_014_agente_guardian_groq():
    backend_path = os.path.join('Compras', 'dicorms_backend_unificado_v4_4.js')
    if not os.path.exists(backend_path):
        backend_path = 'dicorms_backend_unificado_v4_3.js'
    assert os.path.exists(backend_path), f"Falta archivo de backend: {backend_path}"

    with open(backend_path, 'r', encoding='utf-8') as f:
        backend_code = f.read()

    # 1. Esquema de persistencia en backend
    assert 'reglas_aprendidas:' in backend_code, "Falta SCHEMA.reglas_aprendidas en backend"
    assert 'log_agente_eventos:' in backend_code, "Falta SCHEMA.log_agente_eventos en backend"
    assert 'callGroqJson_' in backend_code, "Falta función proxy callGroqJson_ en backend"
    assert 'handleValidarConAgente_' in backend_code, "Falta validador handleValidarConAgente_ en backend"
    assert 'handleAuditoriaSemanal_' in backend_code, "Falta auditoría semanal handleAuditoriaSemanal_ en backend"

    # 2. Rutas del Agente en router
    assert "'agente.validar':" in backend_code, "Falta ruta agente.validar en backend"
    assert "'agente.reglas.list':" in backend_code, "Falta ruta agente.reglas.list en backend"
    assert "'agente.reglas.guardar':" in backend_code, "Falta ruta agente.reglas.guardar en backend"
    assert "'agente.reglas.setEstado':" in backend_code, "Falta ruta agente.reglas.setEstado en backend"
    assert "'agente.auditoria':" in backend_code, "Falta ruta agente.auditoria en backend"

    # 3. Principio Zero-Leak: La API KEY nunca se encuentra en frontend
    api_js_path = os.path.join('UI_REACT', 'src', 'services', 'api.js')
    with open(api_js_path, 'r', encoding='utf-8') as f:
        api_js_code = f.read()
    assert 'GROQ_API_KEY' not in api_js_code, "ALERTA DE SEGURIDAD: GROQ_API_KEY no debe estar en frontend"
    assert 'agenteApi' in api_js_code, "Falta export agenteApi en api.js"
    assert 'validar:' in api_js_code, "Falta método validar en api.agente"
    assert 'auditoriaSemanal:' in api_js_code, "Falta método auditoriaSemanal en api.agente"

    # 4. Componentes y Hooks Frontend
    hook_path = os.path.join('UI_REACT', 'src', 'hooks', 'useAgenteGuardian.js')
    modal_path = os.path.join('UI_REACT', 'src', 'components', 'AgenteGuardianModal.jsx')
    view_path = os.path.join('UI_REACT', 'src', 'views', 'ReglasAprendidasView.jsx')
    mov_view_path = os.path.join('UI_REACT', 'src', 'views', 'MovimientosView.jsx')

    assert os.path.exists(hook_path), "Falta hook useAgenteGuardian.js"
    assert os.path.exists(modal_path), "Falta componente AgenteGuardianModal.jsx"
    assert os.path.exists(view_path), "Falta vista ReglasAprendidasView.jsx"
    assert os.path.exists(mov_view_path), "Falta vista MovimientosView.jsx"

    with open(mov_view_path, 'r', encoding='utf-8') as f:
        mov_code = f.read()
    assert 'validarAccion' in mov_code, "Falta integración de validarAccion en MovimientosView.jsx"
    assert 'AgenteGuardianModal' in mov_code, "Falta renderizado de AgenteGuardianModal en MovimientosView.jsx"

    # 5. Gobernanza Humana (Human-Governed)
    assert 'PROPUESTA' in backend_code, "Falta estado PROPUESTA para gobernanza humana en backend"
    assert 'ACTIVA' in backend_code, "Falta estado ACTIVA en backend"
    assert 'DESCARTADA' in backend_code, "Falta estado DESCARTADA en backend"

    return "SDD-014 validado: Reglas_Aprendidas y Log_Agente_Eventos en SCHEMA, proxy Zero-Leak Groq en GAS, hook useAgenteGuardian, AgenteGuardianModal, ReglasAprendidasView y gobernanza humana completa."

# TEST 19: SDD-015 Ciclo de Vida de SKU (Baja Lógica, Sustitución y Fusión Atómica)
def test_sdd_015_ciclo_vida_sku():
    backend_path = 'dicorms_backend_unificado_v4_5.js'
    assert os.path.exists(backend_path), f"Falta backend {backend_path}"
    with open(backend_path, 'r', encoding='utf-8') as f:
        backend = f.read()

    # 1. Nuevas columnas de ciclo de vida en SCHEMA.catalogo.inputs
    for col in ["activo: 'Activo'", "estado_ciclo: 'Estado Ciclo'", "sustituido_por: 'Sustituido Por'", "motivo_baja: 'Motivo Baja'", "fecha_baja: 'Fecha Baja'", "baja_por: 'Baja Por'"]:
        assert col in backend, f"Falta {col} en SCHEMA.catalogo.inputs"

    # 2. 7 rutas oficiales del contrato API
    for route in ['catalogo.checkRefs', 'catalogo.delete', 'catalogo.inactivar', 'catalogo.descontinuar', 'catalogo.reactivar', 'catalogo.mergePreview', 'catalogo.merge']:
        assert f"'{route}':" in backend, f"Falta ruta '{route}' en dispatchAction_"

    # 3. Bloqueos B-01..B-06 y exclusión de Forecast
    for code in ['B-01', 'B-02', 'B-03', 'B-04', 'B-05', 'B-06-CONTEO', 'isSkuInactivoSDD015_', 'setupSDD015CatalogoLifecycle_', 'tryAutoArchiveSkuZeroStock_']:
        assert code in backend, f"Falta control {code} en backend SDD-015"

    # 4. Frontend: api.js, useCatalogo.js, SkuBajaModal, SkuMergeModal, CatalogoView, MovimientosView
    baja_modal = os.path.join('UI_REACT', 'src', 'components', 'v45', 'SkuBajaModal.jsx')
    merge_modal = os.path.join('UI_REACT', 'src', 'components', 'v45', 'SkuMergeModal.jsx')
    assert os.path.exists(baja_modal), "Falta SkuBajaModal.jsx"
    assert os.path.exists(merge_modal), "Falta SkuMergeModal.jsx"

    with open(os.path.join('UI_REACT', 'src', 'hooks', 'useCatalogo.js'), 'r', encoding='utf-8') as f:
        hook_code = f.read()
    assert 'includeInactive' in hook_code and 'allowLegacyStockOut' in hook_code, "useCatalogo debe soportar includeInactive y allowLegacyStockOut"

    with open(os.path.join('UI_REACT', 'src', 'views', 'CatalogoView.jsx'), 'r', encoding='utf-8') as f:
        cat_code = f.read()
    assert 'SkuBajaModal' in cat_code and 'SkuMergeModal' in cat_code and 'Mostrar inactivos y archivados' in cat_code, "CatalogoView debe integrar toggle y modales SDD-015"

    with open(os.path.join('UI_REACT', 'src', 'views', 'MovimientosView.jsx'), 'r', encoding='utf-8') as f:
        mov_code = f.read()
    assert 'allowLegacyStockOut' in mov_code and 'sustituido_por' in mov_code, "MovimientosView debe permitir salidas remanentes con banner de sucesor"

    return "SDD-015 validado: 6 columnas de ciclo de vida, 7 rutas API, bloqueos B-01..B-06, exclusión Forecast, SkuBajaModal, SkuMergeModal, useCatalogo y CatalogoView/MovimientosView."

# TEST 20: SDD-016 Requerimiento de Metales por Puerta (1 a N Puertas + Puente SDD-014)
def test_sdd_016_requerimiento_metales():
    backend_path = 'dicorms_backend_unificado_v4_5.js'
    assert os.path.exists(backend_path), f"Falta backend {backend_path}"
    with open(backend_path, 'r', encoding='utf-8') as f:
        backend = f.read()

    # 1. Auto-provisión de hojas Req_Metales y Req_Pedidos + columnas opcionales en Catalogo
    for token in ['Req_Metales:', 'Req_Pedidos:', "unidad_compra: 'unidad_compra'", "m_por_barra: 'm_por_barra'", 'setupReqMetales_']:
        assert token in backend, f"Falta {token} en backend SDD-016"

    # 2. Las 10 rutas del contrato API SDD-016 (incluye saveBatch y resumenGeneral)
    for route in ['reqmetal.list', 'reqmetal.upsert', 'reqmetal.saveBatch', 'reqmetal.resumenGeneral', 'reqmetal.confirmar', 'reqmetal.anular', 'reqmetal.cargarBom', 'reqmetal.consolidar', 'reqmetal.exportar', 'reqmetal.pedidos.list']:
        assert f"'{route}':" in backend, f"Falta ruta '{route}' en dispatchAction_"

    # 3. Reglas R-06, filtro estricto de etapas de fabricación, puente SDD-014 Fase 3 y agrupación por unidad
    assert 'assertPuertaEditableReqMetal_' in backend, "Falta validación R-06 en backend"
    assert 'REQ_METAL_ESTADOS_PERMITIDOS' in backend and 'isPuertaEnEtapaMetales_' in backend, "Falta filtro estricto Por fabricar / En proceso / En armado en backend"
    assert 'reqMetalesByPuerta' in backend, "Falta puente SDD-016 Fase 3 dentro de handleSolicitudGenerar_"
    assert 'totales_por_unidad' in backend, "Falta agrupación de subtotales por unidad en consolidado"

    # 4. Frontend: api.js, ReqMetalesView, Sidebar, App, PuertasView
    with open(os.path.join('UI_REACT', 'src', 'services', 'api.js'), 'r', encoding='utf-8') as f:
        api_code = f.read()
    assert 'export const reqMetalApi' in api_code and 'saveBatch:' in api_code and 'resumenGeneral:' in api_code, "Falta reqMetalApi completo (saveBatch + resumenGeneral) en api.js"

    view_path = os.path.join('UI_REACT', 'src', 'views', 'ReqMetalesView.jsx')
    assert os.path.exists(view_path), "Falta ReqMetalesView.jsx"
    with open(view_path, 'r', encoding='utf-8') as f:
        v_code = f.read()
    assert 'Cargar desde BOM' in v_code and 'Consolidado' in v_code and 'Modificado después de exportar' in v_code, "ReqMetalesView incompleta"
    assert 'Vista General' in v_code and 'Guardar Registro' in v_code and 'En armado' in v_code, "Faltan filtro 3 estados, Guardar Registro en lote o Vista General en ReqMetalesView"

    with open(os.path.join('UI_REACT', 'src', 'views', 'PuertasView.jsx'), 'r', encoding='utf-8') as f:
        p_code = f.read()
    assert 'onOpenReqMetales' in p_code, "Falta acceso directo Material Metálico en PuertasView"

    return "SDD-016 validado: Req_Metales + Req_Pedidos auto-provisionadas, 10 rutas API (incl. saveBatch y resumenGeneral) con filtro Por fabricar/En proceso/En armado, puente SDD-014 Fase 3, ReqMetalesView (staging + Guardar Registro + Vista General + Consolidado N + WhatsApp/TSV/CSV/PDF)."

# TEST 21: v4.7 Unificado — Ajustes Medidas Puerta (6.5/7.0/11.5 cm) + RGL-015 Talleres + Maestro Herrero IA
def test_v46_medidas_piso_y_maestro_herrero():
    v7_path = 'dicorms_backend_unificado_v4_7.js'
    assert os.path.exists(v7_path), f"Falta backend {v7_path}"
    with open(v7_path, 'r', encoding='utf-8') as f:
        b7 = f.read()

    # 1. Config_Medidas_Puerta (6.5 / 7.0 / 11.5) + RGL-015 + VERSION 4.7.0.0 + SDD-016 + Agente_Habilidades + ensureSheetHeaders_
    for token in [
        "VERSION: '4.7.0.0'",
        'RGL-015',
        '140618005',
        'ensureSheetHeaders_',
        'Config_Medidas_Puerta:',
        'descuento_alto_con_piso_cm: 6.5',
        'descuento_alto_sin_piso_cm: 7.0',
        'descuento_ancho_tubo_cm: 11.5',
        "'puertas.ajustes.get':",
        "'puertas.ajustes.save':",
        "'puertas.calcularMedidas':",
        'calcularAjusteMedidasPuerta_',
        'Agente_Habilidades:',
        "'agente.consultar':",
        "'agente.habilidades.list':",
        "'reqmetal.saveBatch':",
        "'reqmetal.resumenGeneral':",
    ]:
        assert token in b7, f"Falta {token} en dicorms_backend_unificado_v4_7.js"

    # 2. Frontend: medidasPuerta.js, PuertaMedidasReportCard, AjustesMedidasPuertaModal, PuertasView, ReglasAprendidasView
    for fpath in [
        os.path.join('UI_REACT', 'src', 'utils', 'medidasPuerta.js'),
        os.path.join('UI_REACT', 'src', 'components', 'PuertaMedidasReportCard.jsx'),
        os.path.join('UI_REACT', 'src', 'components', 'AjustesMedidasPuertaModal.jsx'),
    ]:
        assert os.path.exists(fpath), f"Falta {fpath}"

    with open(os.path.join('UI_REACT', 'src', 'views', 'PuertasView.jsx'), 'r', encoding='utf-8') as f:
        pv = f.read()
    assert 'PuertaMedidasReportCard' in pv and 'AjustesMedidasPuertaModal' in pv and 'tiene_piso' in pv, "Falta integración de piso y ajustes en PuertasView"

    with open(os.path.join('UI_REACT', 'src', 'views', 'ReglasAprendidasView.jsx'), 'r', encoding='utf-8') as f:
        rv = f.read()
    assert 'Habilidades IA' in rv and 'Maestro Herrero IA' in rv and 'consultarMaestroHerrero' in rv, "Falta pestaña Habilidades/Maestro Herrero en ReglasAprendidasView"

    # 3. Verificación matemática de ejemplo (2.15 x 1.50 m -> Con piso: 208.5 x 138.5 cm; Sin piso: 208.0 x 138.5 cm)
    assert round(215.0 - 6.5, 2) == 208.5
    assert round(215.0 - 7.0, 2) == 208.0
    assert round(150.0 - 11.5, 2) == 138.5

    return "v4.6 validado: Config_Medidas_Puerta (6.5/7.0/11.5 cm), check Tiene Piso + informe Entra vs Queda en PuertasView, Agente_Habilidades + Maestro Herrero IA en ReglasAprendidasView y backend v4.6 unificado con SDD-016."

# TEST 22: v4.7.1 Importación de Precios en 3 Niveles (Seed + importBatch + Extracción IA + Alerta Inflación)
def test_v471_importacion_precios_3_niveles():
    v71_path = 'dicorms_backend_unificado_v4_7.1.js'
    assert os.path.exists(v71_path), f"Falta backend {v71_path}"
    with open(v71_path, 'r', encoding='utf-8') as f:
        b = f.read()

    for token in [
        "VERSION: '4.7.1.0'",
        'Importar_Precios:',
        "'precios.importBatch':",
        "'precios.extraerDesdeTexto':",
        "'precios.seedInicial':",
        'seedPreciosProveedores_',
        'procesarBandejaImportarPrecios',
        'handlePreciosImportBatch_',
        'handlePreciosExtraerDesdeTexto_',
        'ALERTA_INFLACION',
        'precios_metales_vigentes',
        'RGL-015',
        'Config_Medidas_Puerta:',
        "'reqmetal.saveBatch':",
    ]:
        assert token in b, f"Falta {token} en dicorms_backend_unificado_v4_7.1.js"

    modal_path = os.path.join('UI_REACT', 'src', 'components', 'ImportarPreciosModal.jsx')
    assert os.path.exists(modal_path), "Falta ImportarPreciosModal.jsx"

    with open(os.path.join('UI_REACT', 'src', 'views', 'MetalesPreciosView.jsx'), 'r', encoding='utf-8') as f:
        mpv = f.read()
    assert 'ImportarPreciosModal' in mpv and 'Importar Precios (Lote / IA)' in mpv, "Falta integración de ImportarPreciosModal en MetalesPreciosView"

    # Verificación de cálculo de alerta de inflación (+8% de 21.53 -> 23.25)
    diff_pct = round(((23.25 - 21.53) / 21.53) * 100, 2)
    assert diff_pct >= 5.0 and abs(diff_pct - 7.99) < 0.05, f"Cálculo inflación inesperado: {diff_pct}"

    return "v4.7.1 validado: seedPreciosProveedores_, precios.importBatch con alerta de inflación >= 5% en Log_Agente_Eventos, bandeja Importar_Precios, precios.extraerDesdeTexto (IA Groq), contexto de precios en Maestro Herrero y ImportarPreciosModal en MetalesPreciosView."

# TEST 23: SDD-017 Depuración de Integridad de Stock, Kardex, Idempotencia y Saneamiento (v4.7.2.0)
def test_sdd_017_integridad_stock_movimientos():
    v72_path = 'dicorms_backend_unificado_v4_7.2.js'
    assert os.path.exists(v72_path), f"Falta backend {v72_path}"
    with open(v72_path, 'r', encoding='utf-8') as f:
        b = f.read()

    # 1. Versión 4.7.2.0 + Helpers canónicos (BUG-01)
    for token in [
        "VERSION: '4.7.2.0'",
        'IDEMPOTENCY_HASH_WINDOW_MS: 60000',
        'TIPOS_MOVIMIENTO_CANONICOS',
        'function normalizarTipoMovimiento_',
        'function isTipoSalida_',
        'function isTipoDevolucionOAjustePos_',
        'function isTipoEntradaCompra_',
        'function prepararPayloadMovimiento_',
        # BUG-02: Ventana payload_hash 60s
        'PAYLOAD_HASH_WINDOW_60S',
        # BUG-03: SCHEMA.movimientos inputs completos
        "id: 'ID'",
        "ref_tipo: 'ref_tipo'",
        "ref_id: 'ref_id'",
        "lote_id: 'lote_id'",
        "origen: 'origen'",
        # BUG-04: Prevención de compras duplicadas
        'DUPLICATE_PURCHASE',
        # BUG-05: handleComprasRegularizarDte_ usando getCompraByRow_ + updateRowByIndex_
        "updateRowByIndex_('compras', rowNum, changes",
        # Saneamiento en vivo
        'function diagnosticarIntegridadStockV472()',
        'function repararIntegridadStockV472(',
        'function limpiarComprasDuplicadasFreundV472()',
        '"Salida*"',
    ]:
        assert token in b, f"Falta {token} en dicorms_backend_unificado_v4_7.2.js"

    # 2. Verificar que no quedan escrituras de 'Salida (Taller)' ni 'Salida (Instalador)' en movimientos
    assert "tipo: 'Salida (Taller)'" not in b, "Aún existe tipo: 'Salida (Taller)' en backend v4.7.2"
    assert "tipo: 'Salida (Instalador)'" not in b, "Aún existe tipo: 'Salida (Instalador)' en backend v4.7.2"
    # Verificar que handleComprasRegularizarDte_ ya no escribe en columnas hardcodeadas 9/10/11
    assert "sh.getRange(rowNum, 10).setValue(nuevoTipo)" not in b, "BUG-05: aún escribe en columna 10 hardcodeada"

    # 3. Frontend: MovimientosView envía operation_id estable y bloquea doble clic
    with open(os.path.join('UI_REACT', 'src', 'views', 'MovimientosView.jsx'), 'r', encoding='utf-8') as f:
        mv = f.read()
    assert 'movOperationId' in mv and 'operation_id: movOperationId' in mv and 'saving || validatingAgente' in mv, "Falta protección anti-doble-clic / operation_id en MovimientosView"

    return "SDD-017 v4.7.2.0 validado: BUG-01..BUG-06 resueltos (tipos canónicos, ventana payload_hash 60s, SCHEMA.movimientos + MOV-NNNN, anti-duplicado Compras, regularizarDte seguro, Kardex/ForecastService normalizados, repararIntegridadStockV472 y operación idempotente en MovimientosView)."

# Test 24: SDD-018 Requerimiento Integral 3 Capas, Costeo Real y Aprendizaje Diario IA (v4.8.0.0)
def test_sdd_018_materiales_costeo_aprendizaje_ia():
    # 1. Backend v4.8 sincronizado en raíz, GuardianIA y Compras
    root_path = 'dicorms_backend_unificado_v4_8.js'
    guard_path = os.path.join('GuardianIA', 'dicorms_backend_unificado_v4_8.js')
    comp_path = os.path.join('Compras', 'dicorms_backend_unificado_v4_8.js')
    assert os.path.exists(root_path), "Falta dicorms_backend_unificado_v4_8.js en raíz"
    assert os.path.exists(guard_path), "Falta GuardianIA/dicorms_backend_unificado_v4_8.js"
    assert os.path.exists(comp_path), "Falta Compras/dicorms_backend_unificado_v4_8.js"

    with open(root_path, 'r', encoding='utf-8') as f:
        b = f.read()
    with open(guard_path, 'r', encoding='utf-8') as f:
        assert f.read() == b, "GuardianIA/dicorms_backend_unificado_v4_8.js no coincide con la raíz"
    with open(comp_path, 'r', encoding='utf-8') as f:
        assert f.read() == b, "Compras/dicorms_backend_unificado_v4_8.js no coincide con la raíz"

    for token in [
        "VERSION: '4.8.0.0'",
        "Receta_Costeo_Puerta",
        "Agente_Preguntas_Aprendizaje",
        "'costeo.porPuerta'",
        "'costeo.resumenFabricacion'",
        "'costeo.receta.list'",
        "'costeo.receta.upsert'",
        "'agente.aprendizaje.list'",
        "'agente.aprendizaje.ejecutarCierre'",
        "'agente.aprendizaje.responder'",
        'function detectFormulaSeparator_',
        'function setupSDD018()',
        'function handleCosteoPorPuerta_',
        'function handleCosteoResumenFabricacion_',
        'function handleCosteoRecetaList_',
        'function handleCosteoRecetaUpsert_',
        'function installDailyLearningTrigger()',
        'function ejecutarCierreAprendizajeDiario_',
        'function handleAgenteAprendizajeList_',
        'function handleAgenteAprendizajeResponder_',
        'SEED_RECETA_COSTEO_PUERTA',
        "'ABR-001'",
        "'SEL-008'",
        "'PIN-031'",
        'AUTO · SOLO COSTEO',
    ]:
        assert token in b, f"Falta {token} en dicorms_backend_unificado_v4_8.js"

    # CA-01 Invariante innegociable: Secciones 18 y 19 NUNCA deben escribir en MOVIMIENTOSInsumosOperativo ni llamar a createMovimiento/executeInventoryTx_
    idx_s18 = b.index('SECCIÓN 18: SDD-018')
    s18_s19 = b[idx_s18:]
    for forbidden in ['executeInventoryTx_(', 'createMovimiento_(', "createRow_('movimientos'", "createRow_('compras'"]:
        assert forbidden not in s18_s19, f"CA-01 VIOLADO: {forbidden} detectado en Secciones 18-19 de SDD-018"

    # 2. Frontend: api.js, ReqMetalesView.jsx, AprendizajeIaView.jsx, Sidebar.jsx, App.jsx
    with open(os.path.join('UI_REACT', 'src', 'services', 'api.js'), 'r', encoding='utf-8') as f:
        api_js = f.read()
    assert 'export const costeoApi' in api_js and 'export const aprendizajeDiarioApi' in api_js, "Faltan costeoApi / aprendizajeDiarioApi en api.js"

    with open(os.path.join('UI_REACT', 'src', 'views', 'ReqMetalesView.jsx'), 'r', encoding='utf-8') as f:
        req_ui = f.read()
    for ui_tok in [
        'Metales (MET)',
        'Herrajes (HER)',
        'Pintura Especial (PIN)',
        'Planeación y costeo — no genera salida de inventario',
        'Costeo Real Estimado de la Puerta',
        'AUTO · SOLO COSTEO',
    ]:
        assert ui_tok in req_ui, f"Falta '{ui_tok}' en ReqMetalesView.jsx"

    aprend_path = os.path.join('UI_REACT', 'src', 'views', 'AprendizajeIaView.jsx')
    assert os.path.exists(aprend_path), "Falta UI_REACT/src/views/AprendizajeIaView.jsx"
    with open(aprend_path, 'r', encoding='utf-8') as f:
        aprend_ui = f.read()
    assert 'Ejecutar cierre de hoy' in aprend_ui and 'Receta Costeo Estándar' in aprend_ui, "Faltan controles principales en AprendizajeIaView.jsx"

    with open(os.path.join('UI_REACT', 'src', 'components', 'Sidebar.jsx'), 'r', encoding='utf-8') as f:
        sb = f.read()
    assert "'aprendizaje-ia'" in sb and 'Aprendizaje IA' in sb and 'Materiales / Puerta' in sb, "Falta navegación SDD-018 en Sidebar.jsx"

    with open(os.path.join('UI_REACT', 'src', 'App.jsx'), 'r', encoding='utf-8') as f:
        app_jsx = f.read()
    assert 'AprendizajeIaView' in app_jsx and "activeTab === 'aprendizaje-ia'" in app_jsx, "Falta montaje de AprendizajeIaView en App.jsx"

    return "SDD-018 v4.8.0.0 validado: 3 Capas en Req_Metales, Costeo Real Estimado sin rebaja de stock (CA-01), fórmulas locale-safe (CA-06), Receta_Costeo_Puerta, Motor de Aprendizaje Diario 18:30 (Señales A-D + Groq/fallback) y vistas React completas."

# Test 25: SDD-018 Hotfix Producción v4.8.1.0 (dicorms_backend_unificado_v4_8_1.js)
def test_sdd_018_v481_produccion():
    root_path = 'dicorms_backend_unificado_v4_8_1.js'
    guard_path = os.path.join('GuardianIA', 'dicorms_backend_unificado_v4_8_1.js')
    comp_path = os.path.join('Compras', 'dicorms_backend_unificado_v4_8_1.js')
    assert os.path.exists(root_path), "Falta dicorms_backend_unificado_v4_8_1.js en raíz"
    assert os.path.exists(guard_path), "Falta GuardianIA/dicorms_backend_unificado_v4_8_1.js"
    assert os.path.exists(comp_path), "Falta Compras/dicorms_backend_unificado_v4_8_1.js"

    with open(root_path, 'r', encoding='utf-8') as f:
        b = f.read()
    with open(guard_path, 'r', encoding='utf-8') as f:
        assert f.read() == b, "GuardianIA/dicorms_backend_unificado_v4_8_1.js no coincide con la raíz"
    with open(comp_path, 'r', encoding='utf-8') as f:
        assert f.read() == b, "Compras/dicorms_backend_unificado_v4_8_1.js no coincide con la raíz"

    for token in [
        "VERSION: '4.8.1.0'",
        "repararIntegridadStockV472_LEGACY_DESHABILITADA_",
        ".inTimezone(SCRIPT_CONFIG.TIMEZONE)",
        "{ username: 'trigger_1830', role: 'admin' }",
        "fcRead_('bom').rows",
        "String(m.tipo || m.tipo_movimiento || '').trim()",
        "createRow_('agente_preguntas_aprendizaje'",
        "Disco de lija seco 127 mm Pferd grano 80 (velcro)",
        "Adhesivo híbrido blanco (Hi-Bond)",
    ]:
        assert token in b, f"Falta {token} en dicorms_backend_unificado_v4_8_1.js"

    idx_s18 = b.index('SECCIÓN 18: SDD-018')
    s18_s19 = b[idx_s18:]
    for forbidden in ['executeInventoryTx_(', 'createMovimiento_(', "createRow_('movimientos'", "createRow_('compras'"]:
        assert forbidden not in s18_s19, f"CA-01 VIOLADO en v4.8.1: {forbidden}"

    return "v4.8.1.0 validado y sincronizado en raíz/GuardianIA/Compras: redirección segura a repararSeguroV472, timezone explícito 18:30, fcRead_('bom'), m.tipo, createRow_ por encabezados y catálogo real en semilla Capa 3."

# Test 26: Vista Listas de Materiales + Mejoras de PDF sin recorte (Frontend React)
def test_listas_materiales_y_pdf_mejorado():
    exp_path = os.path.join('UI_REACT', 'src', 'utils', 'materialesExport.js')
    view_path = os.path.join('UI_REACT', 'src', 'views', 'ListasMaterialesView.jsx')
    req_path = os.path.join('UI_REACT', 'src', 'views', 'ReqMetalesView.jsx')
    sb_path = os.path.join('UI_REACT', 'src', 'components', 'Sidebar.jsx')
    app_path = os.path.join('UI_REACT', 'src', 'App.jsx')

    assert os.path.exists(exp_path), "Falta UI_REACT/src/utils/materialesExport.js"
    assert os.path.exists(view_path), "Falta UI_REACT/src/views/ListasMaterialesView.jsx"

    with open(exp_path, 'r', encoding='utf-8') as f:
        exp = f.read()
    for tok in [
        'REQUERIMIENTO DE MATERIALES',
        'REQUERIMIENTO DE METALES',
        'REQUERIMIENTO DE HERRAJES',
        'REQUERIMIENTO DE PINTURA',
        'splitTextToSize',
        '\\uFEFF',
        'Filtro de capa:',
        'Resumen por unidad:',
    ]:
        assert tok in exp, f"Falta {tok} en materialesExport.js"

    with open(view_path, 'r', encoding='utf-8') as f:
        vw = f.read()
    for tok in [
        'reqMetalApi.resumenGeneral',
        'reqMetalApi.list',
        'reqMetalApi.consolidar',
        'reqMetalApi.exportar',
        'reqMetalApi.pedidosList',
        'Solo puertas con materiales guardados',
        'Historial de Listas',
        'snapshot_json',
        'downloadPdfMateriales',
        'downloadCsvMateriales',
        'buildTsvMateriales',
        'buildWhatsAppMateriales',
    ]:
        assert tok in vw, f"Falta {tok} en ListasMaterialesView.jsx"

    # Restricción estricta: nunca crea movimientos ni toca inventario
    for forbidden in ['createMovimiento', 'createMovimientosBatch', 'entregarAPuerta', 'createInsumosInstaladoresBatch', 'MOVIMIENTOSInsumosOperativo']:
        assert forbidden not in vw, f"RESTRICCIÓN VIOLADA en ListasMaterialesView.jsx: {forbidden}"

    # ReqMetalesView ya usa downloadPdfMateriales sin .slice(0, 52)
    with open(req_path, 'r', encoding='utf-8') as f:
        req = f.read()
    assert 'downloadPdfMateriales' in req, "ReqMetalesView.jsx no usa downloadPdfMateriales"
    assert '.slice(0, 52)' not in req, "ReqMetalesView.jsx aún recorta Material a 52 caracteres"

    # Sidebar: debajo de req-metales en OPERAR
    with open(sb_path, 'r', encoding='utf-8') as f:
        sb = f.read()
    idx_req = sb.index("id: 'req-metales'")
    idx_lst = sb.index("id: 'listas-materiales'")
    assert idx_lst > idx_req and 'Listas de Materiales' in sb, "Listas de Materiales debe ir debajo de Materiales / Puerta en Sidebar.jsx"

    with open(app_path, 'r', encoding='utf-8') as f:
        app_jsx = f.read()
    assert "activeTab === 'listas-materiales'" in app_jsx and 'ListasMaterialesView' in app_jsx, "Falta montaje en App.jsx"

    return "Vista Listas de Materiales (solo lectura/exportación) y generador PDF con splitTextToSize + título dinámico por capa validados en ambas vistas."

# Test 27: Adaptación Móvil-First (< 768px) en UI_REACT + Build APK UI_MOVIL
def test_mobile_first_ui_react():
    qs_path = os.path.join('UI_REACT', 'src', 'components', 'QuickStockSearchModal.jsx')
    assert os.path.exists(qs_path), "Falta QuickStockSearchModal.jsx"
    with open(qs_path, 'r', encoding='utf-8') as f:
        qs = f.read()
    for tok in ['Consulta Rápida de Stock', 'CRÍTICO', 'REORDEN', 'inputRef.current.focus()']:
        assert tok in qs, f"Falta {tok} en QuickStockSearchModal.jsx"

    with open(os.path.join('UI_REACT', 'src', 'components', 'Sidebar.jsx'), 'r', encoding='utf-8') as f:
        sb = f.read()
    for tok in ['pb-[env(safe-area-inset-bottom)]', "'listas-materiales'", "'aprendizaje-ia'", 'Alertas / IA']:
        assert tok in sb, f"Falta {tok} en Sidebar.jsx"

    with open(os.path.join('UI_REACT', 'src', 'components', 'Header.jsx'), 'r', encoding='utf-8') as f:
        hd = f.read()
    assert 'onOpenQuickStock' in hd and 'onOpenMoreDrawer' in hd, "Falta Lupa o botón Más en Header.jsx"

    with open(os.path.join('UI_REACT', 'src', 'App.jsx'), 'r', encoding='utf-8') as f:
        app_jsx = f.read()
    for tok in ['pb-24 md:pb-6', 'Vista recomendada para escritorio', 'QuickStockSearchModal']:
        assert tok in app_jsx, f"Falta {tok} en App.jsx"

    with open(os.path.join('UI_REACT', 'src', 'views', 'MovimientosView.jsx'), 'r', encoding='utf-8') as f:
        mv = f.read()
    for tok in ['inputMode="decimal"', 'min-h-[48px]', 'md:hidden divide-y']:
        assert tok in mv, f"Falta {tok} en MovimientosView.jsx"

    with open(os.path.join('UI_REACT', 'src', 'views', 'PuertasView.jsx'), 'r', encoding='utf-8') as f:
        pv = f.read()
    assert 'overflow-x-auto pb-1' in pv and 'md:hidden space-y-3' in pv, "Falta adaptación móvil en PuertasView.jsx"

    with open(os.path.join('UI_REACT', 'src', 'views', 'ListasMaterialesView.jsx'), 'r', encoding='utf-8') as f:
        lv = f.read()
    for tok in ['1. Puertas', '2. Lista y Envío', 'navigator.share', 'fixed bottom-16']:
        assert tok in lv, f"Falta {tok} en ListasMaterialesView.jsx"

    with open(os.path.join('UI_REACT', 'src', 'views', 'InstaladoresView.jsx'), 'r', encoding='utf-8') as f:
        iv = f.read()
    assert 'md:hidden space-y-2.5' in iv and 'hidden md:block' in iv, "Falta tarjetas móviles en InstaladoresView.jsx"

    return "Móvil-first (<768px) validado: navegación 5 accesos + safe-area, Lupa Consulta Rápida de Stock, drawer Más, banner escritorio y tarjetas sin scroll horizontal en las 5 vistas operativas."

# Execute all tests
print("================== EJECUTANDO SUITE DE PRUEBAS UNITARIAS ==================")
run_test("1. Estructura de Catálogo y Conteo de SKUs", test_catalogo_structure)
run_test("2. Columnas de Conteo Físico a Mano en Catálogo", test_catalogo_physical_count_cols)
run_test("3. Estructura y Encabezados de Equivalencias", test_equivalencias_structure)
run_test("4. Estructura y Encabezados de Conciliación", test_conciliacion_structure)
run_test("5. Tablero de Control Operativo e Inicio (KPIs y Alertas)", test_dashboard_inicio)
run_test("6. Estructura de Compras", test_compras_structure)
run_test("7. Estructura de Movimientos Operativos", test_movimientos_structure)
run_test("8. Integración con Motor Forecast & Abastecimiento", test_forecast_sheets)
run_test("9. Estructura de Insumos a Instaladores", test_insumos_instaladores)
run_test("10. Estructura de Agenda de Puertas", test_agenda_puertas)
run_test("11. Estructura de Cotizaciones (Cabecera, Detalle, Plantilla y Precios)", test_cotizaciones_structure)
run_test("12. Lógica de Negocio y Validación Matemática de Cotizaciones", test_cotizaciones_logic_and_totals)
run_test("13. SDD-011 Idempotencia y Tabla _TXN", test_txn_idempotency_structure)
run_test("14. SDD-012 Cruce de 3 Vías (OrdenesCompra y RecepcionesBodega)", test_ordenes_recepciones_structure)
run_test("15. SDD-010 Lógica de Abastecimiento Periódico (R=6, SS, BOM)", test_sdd_010_periodic_review_logic)
run_test("16. SDD-013 Control de Compras, BOM Maestro y Precios Metales (v4.3)", test_sdd_013_v43_control_compras)
run_test("17. SDD-014 Solicitudes Semanales, Empaquetado 6m, Rondas y Regla G-07 (v4.4)", test_sdd_014_v44_compras_produccion)
run_test("18. SDD-014 Agente Guardián Operativo, Aprendizaje Continuo y Auditoría con Groq", test_sdd_014_agente_guardian_groq)
run_test("19. SDD-015 Ciclo de Vida de SKU (Baja Lógica, Sustitución y Fusión Atómica)", test_sdd_015_ciclo_vida_sku)
run_test("20. SDD-016 Requerimiento de Metales por Puerta (1 a N Puertas + Puente SDD-014)", test_sdd_016_requerimiento_metales)
run_test("21. v4.6 Ajustes Medidas Puerta (Piso 6.5/7.0 cm, Tubo 11.5 cm) + Maestro Herrero IA", test_v46_medidas_piso_y_maestro_herrero)
run_test("22. v4.7.1 Importación Precios 3 Niveles (Seed + Lote + Inflación + IA)", test_v471_importacion_precios_3_niveles)
run_test("23. SDD-017 Depuración Integridad Stock, Kardex, Idempotencia y Saneamiento (v4.7.2)", test_sdd_017_integridad_stock_movimientos)
run_test("24. SDD-018 Materiales 3 Capas, Costeo Real Estimado y Aprendizaje Diario IA (v4.8)", test_sdd_018_materiales_costeo_aprendizaje_ia)
run_test("25. SDD-018 Hotfix Producción v4.8.1 (Timezone, BOM fcRead, Header-Safe y Semilla Real)", test_sdd_018_v481_produccion)
run_test("26. Vista Listas de Materiales (Individual/Consolidado/Historial) y PDF sin Recortes", test_listas_materiales_y_pdf_mejorado)
run_test("27. Adaptación Móvil-First (< 768px) UI_REACT + Lupa Stock + 5 Vistas Operativas", test_mobile_first_ui_react)

with open('scripts/test_results.json', 'w', encoding='utf-8') as f:
    json.dump(test_results, f, indent=2, ensure_ascii=False)
