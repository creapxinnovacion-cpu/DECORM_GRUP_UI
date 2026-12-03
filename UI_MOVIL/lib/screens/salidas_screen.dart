import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:intl/intl.dart';
import '../providers/bodega_provider.dart';
import '../models/articulo_model.dart';
import '../models/movimiento_model.dart';
import '../config/theme.dart';
import '../config/constants.dart';
import '../widgets/sku_picker_dialog.dart';

class SalidasScreen extends StatefulWidget {
  const SalidasScreen({super.key});

  @override
  State<SalidasScreen> createState() => _SalidasScreenState();
}

class _SalidasScreenState extends State<SalidasScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final _formKey = GlobalKey<FormState>();
  String? _selectedSku;
  String _tipoMovimiento = 'Salida';
  String _tallerDestino = 'Santa Ana';
  String _puertaSku = '';
  final _cantidadController = TextEditingController(text: '1');
  final _entregadoAController = TextEditingController();
  final _observacionesController = TextEditingController();
  bool _isSaving = false;

  bool _isMaterialNoble(String? sku) {
    if (sku == null || sku.isEmpty) return false;
    final up = sku.trim().toUpperCase();
    return up.startsWith('MET-') ||
        up.startsWith('HER-') ||
        up.startsWith('VID-');
  }

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    _cantidadController.dispose();
    _entregadoAController.dispose();
    _observacionesController.dispose();
    super.dispose();
  }

  int _resolveRowNumber(MovimientoModel m) {
    if (m.rowNumber != null && m.rowNumber! >= 2) return m.rowNumber!;
    if (m.id != null && m.id!.startsWith('MOV-')) {
      return (int.tryParse(m.id!.replaceFirst('MOV-', '')) ?? 1) + 1;
    }
    return 2;
  }

  void _mostrarDialogoEditarMovimiento(BuildContext context, MovimientoModel m) {
    final bodega = Provider.of<BodegaProvider>(context, listen: false);
    final cantController = TextEditingController(text: '${m.cantidad}');
    final personaController = TextEditingController(text: m.entregadoA ?? '');
    final tallerController = TextEditingController(text: m.tallerDestino);
    final obsController = TextEditingController(text: m.observaciones ?? '');
    bool isSaving = false;

    showDialog(
      context: context,
      builder: (ctx) {
        return StatefulBuilder(builder: (context, setDialogState) {
          return AlertDialog(
            backgroundColor: DecormTheme.cardDark,
            title: Text(
              'Editar Movimiento — ${m.id ?? m.sku}',
              style: const TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: DecormTheme.primaryAmber,
              ),
            ),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'SKU: ${m.sku} (${m.fecha})',
                    style: const TextStyle(
                        fontWeight: FontWeight.bold, fontSize: 13),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: cantController,
                    keyboardType:
                        const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(labelText: 'Cantidad'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: tallerController,
                    decoration:
                        const InputDecoration(labelText: 'Taller / Destino'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: personaController,
                    decoration: const InputDecoration(labelText: 'Entregado a'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: obsController,
                    decoration:
                        const InputDecoration(labelText: 'Observaciones'),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('CANCELAR',
                    style: TextStyle(color: DecormTheme.textSecondary)),
              ),
              ElevatedButton(
                onPressed: isSaving
                    ? null
                    : () async {
                        final n = num.tryParse(cantController.text.trim());
                        if (n == null || n <= 0) return;
                        setDialogState(() => isSaving = true);
                        try {
                          final rowNum = _resolveRowNumber(m);
                          await bodega.updateMovimiento(rowNum, {
                            'cantidad': n,
                            'taller_destino': tallerController.text.trim(),
                            'entregado_a': personaController.text.trim(),
                            'observaciones': obsController.text.trim(),
                          });
                          if (ctx.mounted) Navigator.pop(ctx);
                        } catch (e) {
                          if (context.mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                content: Text('Error: ${e.toString()}'),
                                backgroundColor: DecormTheme.statusDanger,
                              ),
                            );
                          }
                        } finally {
                          setDialogState(() => isSaving = false);
                        }
                      },
                child: Text(isSaving ? 'GUARDANDO...' : 'ACTUALIZAR'),
              ),
            ],
          );
        });
      },
    );
  }

  void _anularMovimiento(BuildContext context, MovimientoModel m) async {
    final bodega = Provider.of<BodegaProvider>(context, listen: false);
    final rowNum = _resolveRowNumber(m);

    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: DecormTheme.cardDark,
        title: const Text('¿Anular / Limpiar Movimiento?',
            style: TextStyle(color: DecormTheme.statusDanger)),
        content: Text(
            'Se limpiará la fila R$rowNum de ${m.sku} (${m.cantidad} u.) en Sheets.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('CANCELAR')),
          ElevatedButton(
              style: ElevatedButton.styleFrom(
                  backgroundColor: DecormTheme.statusDanger),
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('ANULAR FILA')),
        ],
      ),
    );

    if (confirm == true) {
      await bodega.clearMovimiento(rowNum);
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
              content: Text('Fila de movimiento limpiada en Sheets.')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final bodega = Provider.of<BodegaProvider>(context);
    final isSalida = _tipoMovimiento == 'Salida';

    // SDD-015: En salidas permitir activos + descontinuados/inactivos con saldo remanente
    final articulosDisponibles = bodega.catalogo.where((a) {
      if (a.isActivo) return true;
      if (isSalida && a.isLegacyStockOut) return true;
      return false;
    }).toList();

    final movimientos = bodega.movimientos;
    final puertas = bodega.puertas;

    ArticuloModel? selectedArticulo;
    if (_selectedSku != null) {
      try {
        selectedArticulo =
            bodega.catalogo.firstWhere((a) => a.sku == _selectedSku);
      } catch (_) {}
    }

    final requierePuertaG07 = isSalida && _isMaterialNoble(_selectedSku);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Movimientos & Salidas'),
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: DecormTheme.primaryAmber,
          labelColor: DecormTheme.primaryAmber,
          unselectedLabelColor: DecormTheme.textSecondary,
          tabs: const [
            Tab(text: 'REGISTRAR', icon: Icon(Icons.swap_horiz, size: 18)),
            Tab(text: 'HISTORIAL CRUD', icon: Icon(Icons.history, size: 18)),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          // Tab 1: Formulario Nuevo Movimiento (Salida / Devolución / Ajuste)
          SingleChildScrollView(
            padding: const EdgeInsets.all(16.0),
            child: Form(
              key: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  DropdownButtonFormField<String>(
                    initialValue: _tipoMovimiento,
                    dropdownColor: DecormTheme.cardDark,
                    decoration: const InputDecoration(
                      labelText: 'Tipo de Movimiento',
                      prefixIcon: Icon(Icons.sync_alt,
                          color: DecormTheme.primaryAmber),
                    ),
                    items: const [
                      DropdownMenuItem(
                          value: 'Salida',
                          child: Text('Salida (Entrega a Taller)')),
                      DropdownMenuItem(
                          value: 'Devolución',
                          child: Text('Devolución (Reingreso a Bodega)')),
                      DropdownMenuItem(
                          value: 'Ajuste (+)',
                          child: Text('Ajuste (+) Sobrante')),
                      DropdownMenuItem(
                          value: 'Ajuste (-)',
                          child: Text('Ajuste (-) Merma / Pérdida')),
                    ],
                    onChanged: (val) =>
                        setState(() => _tipoMovimiento = val ?? 'Salida'),
                  ),
                  const SizedBox(height: 14),

                  const Text(
                    'Seleccione el Insumo (Catálogo DataGrid)',
                    style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.bold,
                        color: DecormTheme.textSecondary),
                  ),
                  const SizedBox(height: 6),
                  InkWell(
                    onTap: () async {
                      final picked = await SkuPickerDialog.show(
                        context,
                        articulos: articulosDisponibles,
                        initialSku: _selectedSku,
                        title: isSalida
                            ? 'Seleccionar Insumo para Salida'
                            : 'Seleccionar Insumo Activo',
                      );
                      if (picked != null) {
                        setState(() => _selectedSku = picked.sku);
                      }
                    },
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 14),
                      decoration: BoxDecoration(
                        color: DecormTheme.cardDark,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: _selectedSku != null
                              ? DecormTheme.primaryAmber
                              : DecormTheme.cardBorder,
                        ),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.search,
                              color: DecormTheme.primaryAmber, size: 20),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              selectedArticulo != null
                                  ? '${selectedArticulo.sku} — ${selectedArticulo.descripcion}'
                                  : 'Toca para buscar por SKU, tubo o palabra clave...',
                              style: TextStyle(
                                color: selectedArticulo != null
                                    ? Colors.white
                                    : Colors.white38,
                                fontSize: 13,
                                fontWeight: selectedArticulo != null
                                    ? FontWeight.w600
                                    : FontWeight.normal,
                              ),
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          const Icon(Icons.arrow_drop_down,
                              color: Colors.white54),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),

                  // SDD-015: Aviso de SKU Descontinuado / Inactivo con saldo remanente
                  if (selectedArticulo != null && !selectedArticulo.isActivo)
                    Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: DecormTheme.primaryAmber.withOpacity(0.12),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                            color: DecormTheme.primaryAmber.withOpacity(0.5)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              const Icon(Icons.warning_amber_rounded,
                                  color: DecormTheme.primaryAmber, size: 18),
                              const SizedBox(width: 6),
                              Expanded(
                                child: Text(
                                  'SKU ${selectedArticulo.estadoCiclo}${selectedArticulo.sustituidoPor.isNotEmpty ? ' → Sustituido por ${selectedArticulo.sustituidoPor}' : ''}',
                                  style: const TextStyle(
                                    color: DecormTheme.primaryAmber,
                                    fontWeight: FontWeight.bold,
                                    fontSize: 12,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Quedan ${selectedArticulo.stockActual} ${selectedArticulo.unidad}. Consumir existencia restante primero (compras bloqueadas).',
                            style: const TextStyle(
                                color: Colors.white70, fontSize: 11),
                          ),
                          if (selectedArticulo.sustituidoPor.isNotEmpty) ...[
                            const SizedBox(height: 8),
                            OutlinedButton.icon(
                              style: OutlinedButton.styleFrom(
                                foregroundColor: DecormTheme.statusInfo,
                                side: const BorderSide(
                                    color: DecormTheme.statusInfo),
                                visualDensity: VisualDensity.compact,
                              ),
                              onPressed: () {
                                setState(() => _selectedSku =
                                    selectedArticulo!.sustituidoPor);
                              },
                              icon: const Icon(Icons.swap_horiz, size: 16),
                              label: Text(
                                  'Cambiar al sucesor ${selectedArticulo.sustituidoPor}'),
                            ),
                          ],
                        ],
                      ),
                    ),

                  if (selectedArticulo != null)
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: DecormTheme.cardDark,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: DecormTheme.cardBorder),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  selectedArticulo.categoria,
                                  style: const TextStyle(
                                      fontSize: 10,
                                      color: DecormTheme.textSecondary),
                                ),
                                Text(
                                  'Unidad: ${selectedArticulo.unidad}${selectedArticulo.pmp > 0 ? ' · PMP \$${selectedArticulo.pmp.toStringAsFixed(2)}' : ''}',
                                  style: const TextStyle(fontSize: 11),
                                ),
                              ],
                            ),
                          ),
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              const Text(
                                'Stock Actual:',
                                style: TextStyle(
                                    fontSize: 10,
                                    color: DecormTheme.textSecondary),
                              ),
                              Text(
                                '${selectedArticulo.stockActual} ${selectedArticulo.unidad}',
                                style: TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w900,
                                  color: selectedArticulo.stockActual > 0
                                      ? DecormTheme.statusSuccess
                                      : DecormTheme.statusDanger,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  const SizedBox(height: 14),

                  // Regla G-07: Puerta de Agenda (Obligatorio para MET-, HER-, VID- en Salida)
                  if (isSalida) ...[
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: requierePuertaG07
                            ? DecormTheme.primaryAmber.withOpacity(0.1)
                            : DecormTheme.cardDark,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: requierePuertaG07
                              ? DecormTheme.primaryAmber
                              : DecormTheme.cardBorder,
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              const Icon(Icons.meeting_room_outlined,
                                  size: 16, color: DecormTheme.primaryAmber),
                              const SizedBox(width: 6),
                              Expanded(
                                child: Text(
                                  requierePuertaG07
                                      ? 'Puerta de Agenda (Obligatorio · Regla G-07)'
                                      : 'Puerta de Agenda (Opcional)',
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.bold,
                                    color: requierePuertaG07
                                        ? DecormTheme.primaryAmber
                                        : DecormTheme.textSecondary,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          DropdownButtonFormField<String>(
                            initialValue: _puertaSku,
                            isExpanded: true,
                            dropdownColor: DecormTheme.cardDark,
                            decoration: const InputDecoration(
                              contentPadding: EdgeInsets.symmetric(
                                  horizontal: 12, vertical: 10),
                            ),
                            items: [
                              DropdownMenuItem(
                                value: '',
                                child: Text(
                                  requierePuertaG07
                                      ? '-- Seleccionar Puerta Requerida --'
                                      : '-- Sin vincular a puerta --',
                                  style: const TextStyle(
                                      fontSize: 12, color: Colors.white54),
                                ),
                              ),
                              ...puertas.map((p) {
                                return DropdownMenuItem(
                                  value: p.skuPuerta,
                                  child: Text(
                                    '${p.skuPuerta} — ${p.cliente} (${p.modelo})',
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 12),
                                  ),
                                );
                              }),
                            ],
                            onChanged: (val) =>
                                setState(() => _puertaSku = val ?? ''),
                            validator: (val) {
                              if (requierePuertaG07 &&
                                  (val == null || val.trim().isEmpty)) {
                                return 'G-07: Metales, herrajes y vidrio exigen puerta';
                              }
                              return null;
                            },
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                  ],

                  TextFormField(
                    controller: _cantidadController,
                    keyboardType:
                        const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(
                      labelText: 'Cantidad',
                      prefixIcon: Icon(Icons.numbers,
                          color: DecormTheme.primaryAmber),
                    ),
                    validator: (val) {
                      final n = num.tryParse(val ?? '');
                      if (n == null || n <= 0) {
                        return 'Ingrese una cantidad válida';
                      }
                      return null;
                    },
                  ),
                  const SizedBox(height: 14),

                  DropdownButtonFormField<String>(
                    initialValue: _tallerDestino,
                    dropdownColor: DecormTheme.cardDark,
                    decoration: const InputDecoration(
                      labelText: 'Taller / Destino',
                      prefixIcon: Icon(Icons.location_on_outlined,
                          color: DecormTheme.primaryAmber),
                    ),
                    items: AppConstants.talleres
                        .where((t) => t != 'Sin asignar')
                        .map((t) {
                      return DropdownMenuItem(value: t, child: Text(t));
                    }).toList(),
                    onChanged: (val) => setState(() => _tallerDestino = val!),
                  ),
                  const SizedBox(height: 14),

                  TextFormField(
                    controller: _entregadoAController,
                    decoration: const InputDecoration(
                      labelText: 'Entregado a (Operario / Responsable)',
                      prefixIcon: Icon(Icons.person_outline,
                          color: DecormTheme.primaryAmber),
                      hintText: 'Nombre o toca un chip abajo',
                    ),
                    validator: (val) =>
                        val == null || val.trim().isEmpty ? 'Requerido' : null,
                  ),
                  const SizedBox(height: 8),

                  // Chips rápidos de Operadores
                  SizedBox(
                    height: 34,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      itemCount: AppConstants.operadores.length,
                      separatorBuilder: (_, __) => const SizedBox(width: 6),
                      itemBuilder: (ctx, i) {
                        final op = AppConstants.operadores[i];
                        return ActionChip(
                          label: Text(op, style: const TextStyle(fontSize: 11)),
                          backgroundColor: DecormTheme.cardDark,
                          side: const BorderSide(color: DecormTheme.cardBorder),
                          onPressed: () {
                            setState(() => _entregadoAController.text = op);
                          },
                        );
                      },
                    ),
                  ),
                  const SizedBox(height: 14),

                  TextFormField(
                    controller: _observacionesController,
                    decoration: const InputDecoration(
                      labelText: 'Observaciones (Opcional)',
                      prefixIcon: Icon(Icons.notes_outlined,
                          color: DecormTheme.primaryAmber),
                    ),
                  ),
                  const SizedBox(height: 22),

                  ElevatedButton.icon(
                    onPressed: _isSaving ? null : _guardarSalida,
                    icon: _isSaving
                        ? const SizedBox(
                            height: 16,
                            width: 16,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Color(0xFF0F172A),
                            ),
                          )
                        : const Icon(Icons.check_circle_outline),
                    label: Text(_isSaving
                        ? 'GUARDANDO EN SHEETS...'
                        : 'REGISTRAR ${_tipoMovimiento.toUpperCase()}'),
                  ),
                ],
              ),
            ),
          ),

          // Tab 2: Historial con botones de Editar y Anular
          movimientos.isEmpty
              ? const Center(
                  child: Text(
                    'No hay movimientos registrados.',
                    style: TextStyle(color: DecormTheme.textSecondary),
                  ),
                )
              : ListView.separated(
                  padding: const EdgeInsets.all(16),
                  itemCount: movimientos.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 10),
                  itemBuilder: (context, index) {
                    final m = movimientos[index];
                    final isSal = m.tipo.toLowerCase().contains('salida') ||
                        m.tipo.contains('(-)');
                    return Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: DecormTheme.cardDark,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: DecormTheme.cardBorder),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(
                                m.id ?? 'MOV-${index + 1}',
                                style: const TextStyle(
                                  fontFamily: 'monospace',
                                  fontWeight: FontWeight.bold,
                                  color: DecormTheme.textSecondary,
                                  fontSize: 11,
                                ),
                              ),
                              Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 8, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: isSal
                                          ? DecormTheme.statusWarning
                                              .withOpacity(0.15)
                                          : DecormTheme.statusSuccess
                                              .withOpacity(0.15),
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                    child: Text(
                                      m.tipo,
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.bold,
                                        color: isSal
                                            ? DecormTheme.statusWarning
                                            : DecormTheme.statusSuccess,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  IconButton(
                                    constraints: const BoxConstraints(),
                                    padding: EdgeInsets.zero,
                                    icon: const Icon(Icons.edit_outlined,
                                        size: 18,
                                        color: DecormTheme.primaryAmber),
                                    onPressed: () =>
                                        _mostrarDialogoEditarMovimiento(
                                            context, m),
                                  ),
                                  const SizedBox(width: 8),
                                  IconButton(
                                    constraints: const BoxConstraints(),
                                    padding: EdgeInsets.zero,
                                    icon: const Icon(Icons.delete_outline,
                                        size: 18,
                                        color: DecormTheme.statusDanger),
                                    onPressed: () =>
                                        _anularMovimiento(context, m),
                                  ),
                                ],
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            '${m.sku} — ${m.descripcion ?? ""}',
                            style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 13,
                              color: DecormTheme.primaryAmber,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(
                                'Cant: ${isSal ? '-' : '+'}${m.cantidad} u. · ${m.tallerDestino}',
                                style: const TextStyle(
                                    fontSize: 12, fontWeight: FontWeight.bold),
                              ),
                              Text(
                                m.fecha,
                                style: const TextStyle(
                                    fontSize: 11,
                                    fontFamily: 'monospace',
                                    color: DecormTheme.textSecondary),
                              ),
                            ],
                          ),
                          if (m.puertaSku != null && m.puertaSku!.isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(top: 4),
                              child: Text(
                                'Puerta / Ref: ${m.puertaSku}',
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontFamily: 'monospace',
                                  color: DecormTheme.statusInfo,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                          if (m.entregadoA != null && m.entregadoA!.isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(top: 2),
                              child: Text(
                                'Responsable: ${m.entregadoA}',
                                style: const TextStyle(
                                    fontSize: 11,
                                    color: DecormTheme.textSecondary),
                              ),
                            ),
                        ],
                      ),
                    );
                  },
                ),
        ],
      ),
    );
  }

  void _guardarSalida() async {
    if (_selectedSku == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Por favor seleccione un insumo.'),
          backgroundColor: DecormTheme.statusDanger,
        ),
      );
      return;
    }
    if (!_formKey.currentState!.validate()) return;
    setState(() => _isSaving = true);

    final mov = MovimientoModel(
      fecha: DateFormat('yyyy-MM-dd').format(DateTime.now()),
      tipo: _tipoMovimiento,
      sku: _selectedSku!,
      cantidad: num.parse(_cantidadController.text.trim()),
      tallerDestino: _tallerDestino,
      entregadoA: _entregadoAController.text.trim(),
      observaciones: _observacionesController.text.trim(),
      puertaSku: _puertaSku.isNotEmpty ? _puertaSku : null,
    );

    try {
      final bodega = Provider.of<BodegaProvider>(context, listen: false);
      await bodega.registrarSalida(mov);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('¡$_tipoMovimiento registrada con éxito en Sheets!'),
            backgroundColor: DecormTheme.statusSuccess,
          ),
        );
        _cantidadController.text = '1';
        _entregadoAController.clear();
        _observacionesController.clear();
        setState(() => _puertaSku = '');
        _tabController.animateTo(1);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Error: ${e.toString()}'),
            backgroundColor: DecormTheme.statusDanger,
            duration: const Duration(seconds: 5),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }
}
