class ArticuloModel {
  final String sku;
  final String descripcion;
  final String categoria;
  final String unidad;
  final num stockInicial;
  final num stockActual;
  final num stockMinimo;
  final num pmp;
  final num valorInventario;
  final String estado;
  // SDD-015: Ciclo de vida del SKU
  final String activo;
  final String estadoCiclo;
  final String sustituidoPor;
  final String skuAnterior;
  final String proveedorPref;

  ArticuloModel({
    required this.sku,
    required this.descripcion,
    required this.categoria,
    required this.unidad,
    required this.stockInicial,
    required this.stockActual,
    required this.stockMinimo,
    required this.pmp,
    required this.valorInventario,
    required this.estado,
    this.activo = 'SI',
    this.estadoCiclo = 'ACTIVO',
    this.sustituidoPor = '',
    this.skuAnterior = '',
    this.proveedorPref = '',
  });

  bool get isActivo {
    final a = activo.trim().toUpperCase();
    final c = estadoCiclo.trim().toUpperCase();
    if (a == 'NO' || a == 'FALSE' || a == '0') return false;
    return c != 'INACTIVO' && c != 'DESCONTINUADO' && c != 'ARCHIVADO';
  }

  bool get isLegacyStockOut {
    if (isActivo) return false;
    final c = estadoCiclo.trim().toUpperCase();
    return (c == 'DESCONTINUADO' || c == 'INACTIVO') && stockActual > 0;
  }

  factory ArticuloModel.fromJson(Map<String, dynamic> json) {
    final rawActivo = (json['activo']?.toString() ?? 'SI').trim().toUpperCase();
    final rawCiclo = (json['estado_ciclo']?.toString() ?? '').trim().toUpperCase();
    final resolvedCiclo = rawCiclo.isNotEmpty
        ? rawCiclo
        : (rawActivo == 'NO' ? 'INACTIVO' : 'ACTIVO');

    return ArticuloModel(
      sku: json['sku']?.toString() ?? '',
      descripcion: json['descripcion']?.toString() ?? '',
      categoria: json['categoria']?.toString() ?? '',
      unidad: json['unidad']?.toString() ?? 'Unidad',
      stockInicial: num.tryParse(json['stock_inicial']?.toString() ?? '0') ?? 0,
      stockActual: num.tryParse(json['stock_actual']?.toString() ?? '0') ?? 0,
      stockMinimo: num.tryParse(json['stock_minimo']?.toString() ?? '0') ?? 0,
      pmp: num.tryParse(
              (json['pmp'] ?? json['precio_ref_neto'] ?? '0').toString()) ??
          0,
      valorInventario:
          num.tryParse(json['valor_inventario']?.toString() ?? '0') ?? 0,
      estado: json['estado']?.toString() ?? 'NORMAL',
      activo: rawActivo.isEmpty ? 'SI' : rawActivo,
      estadoCiclo: resolvedCiclo,
      sustituidoPor: json['sustituido_por']?.toString().trim() ?? '',
      skuAnterior: json['sku_anterior']?.toString().trim() ?? '',
      proveedorPref: json['proveedor_pref']?.toString().trim() ?? '',
    );
  }
}
