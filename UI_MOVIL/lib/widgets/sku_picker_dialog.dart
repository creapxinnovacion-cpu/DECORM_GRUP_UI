import 'package:flutter/material.dart';
import '../models/articulo_model.dart';
import '../config/theme.dart';

class SkuPickerDialog extends StatefulWidget {
  final List<ArticuloModel> articulos;
  final String? initialSku;
  final String title;

  const SkuPickerDialog({
    super.key,
    required this.articulos,
    this.initialSku,
    this.title = 'Catálogo Maestro (Selector SKU)',
  });

  static Future<ArticuloModel?> show(
    BuildContext context, {
    required List<ArticuloModel> articulos,
    String? initialSku,
    String title = 'Catálogo Maestro (Selector SKU)',
  }) {
    return showModalBottomSheet<ArticuloModel>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => SkuPickerDialog(
        articulos: articulos,
        initialSku: initialSku,
        title: title,
      ),
    );
  }

  @override
  State<SkuPickerDialog> createState() => _SkuPickerDialogState();
}

class _SkuPickerDialogState extends State<SkuPickerDialog> {
  final TextEditingController _searchCtrl = TextEditingController();
  String _filter = '';
  String _selectedCategory = 'Todas';

  @override
  void initState() {
    super.initState();
    _searchCtrl.addListener(() {
      setState(() {
        _filter = _searchCtrl.text.trim().toLowerCase();
      });
    });
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final categories = <String>{'Todas'};
    for (final a in widget.articulos) {
      if (a.categoria.trim().isNotEmpty) {
        categories.add(a.categoria.trim());
      }
    }
    final catList = categories.toList();

    final filtered = widget.articulos.where((a) {
      if (_selectedCategory != 'Todas' &&
          a.categoria.trim() != _selectedCategory) {
        return false;
      }
      if (_filter.isEmpty) return true;
      return a.sku.toLowerCase().contains(_filter) ||
          a.descripcion.toLowerCase().contains(_filter) ||
          a.categoria.toLowerCase().contains(_filter) ||
          a.skuAnterior.toLowerCase().contains(_filter) ||
          a.proveedorPref.toLowerCase().contains(_filter);
    }).toList();

    return Container(
      height: MediaQuery.of(context).size.height * 0.88,
      decoration: const BoxDecoration(
        color: DecormTheme.cardDark,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      child: Column(
        children: [
          // Drag handle
          Center(
            child: Container(
              margin: const EdgeInsets.only(top: 10, bottom: 6),
              width: 44,
              height: 4,
              decoration: BoxDecoration(
                color: Colors.white24,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),

          // Header
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 6),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Text(
                    widget.title,
                    style: const TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.bold,
                      color: Colors.white,
                    ),
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close, color: Colors.white54),
                  onPressed: () => Navigator.pop(context),
                ),
              ],
            ),
          ),

          // Search Field
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
            child: TextField(
              controller: _searchCtrl,
              autofocus: true,
              style: const TextStyle(color: Colors.white, fontSize: 14),
              decoration: InputDecoration(
                hintText: 'Buscar SKU, tubo, medida, alias o proveedor...',
                hintStyle: const TextStyle(color: Colors.white38, fontSize: 13),
                prefixIcon:
                    const Icon(Icons.search, color: DecormTheme.primaryAmber),
                suffixIcon: _filter.isNotEmpty
                    ? IconButton(
                        icon: const Icon(Icons.clear,
                            color: Colors.white54, size: 18),
                        onPressed: () => _searchCtrl.clear(),
                      )
                    : null,
                filled: true,
                fillColor: DecormTheme.backgroundDark,
                contentPadding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(14),
                  borderSide: const BorderSide(color: DecormTheme.cardBorder),
                ),
                focusedBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(14),
                  borderSide: const BorderSide(color: DecormTheme.primaryAmber),
                ),
              ),
            ),
          ),

          // Category chips
          if (catList.length > 2)
            SizedBox(
              height: 36,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                itemCount: catList.length,
                separatorBuilder: (_, __) => const SizedBox(width: 6),
                itemBuilder: (ctx, i) {
                  final cat = catList[i];
                  final sel = _selectedCategory == cat;
                  return ChoiceChip(
                    label: Text(
                      cat,
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.bold,
                        color: sel ? const Color(0xFF0F172A) : Colors.white70,
                      ),
                    ),
                    selected: sel,
                    selectedColor: DecormTheme.primaryAmber,
                    backgroundColor: DecormTheme.backgroundDark,
                    side: BorderSide(
                      color: sel
                          ? DecormTheme.primaryAmber
                          : DecormTheme.cardBorder,
                    ),
                    onSelected: (_) => setState(() => _selectedCategory = cat),
                  );
                },
              ),
            ),

          // Count
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 4),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Text(
                'Mostrando ${filtered.length} de ${widget.articulos.length} artículos',
                style: const TextStyle(color: Colors.white54, fontSize: 11),
              ),
            ),
          ),

          const Divider(color: DecormTheme.cardBorder, height: 12),

          // Grid / Table-like List with full readable description
          Expanded(
            child: filtered.isEmpty
                ? const Center(
                    child: Text(
                      'No se encontraron artículos coincidentes.',
                      style: TextStyle(color: Colors.white38),
                    ),
                  )
                : ListView.separated(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                    itemCount: filtered.length,
                    separatorBuilder: (_, __) =>
                        const Divider(color: Colors.white10, height: 1),
                    itemBuilder: (context, index) {
                      final item = filtered[index];
                      final isSelected = item.sku == widget.initialSku;
                      final inStock = item.stockActual > 0;

                      return InkWell(
                        onTap: () => Navigator.pop(context, item),
                        borderRadius: BorderRadius.circular(12),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 10),
                          decoration: BoxDecoration(
                            color: isSelected
                                ? const Color(0x22F59E0B)
                                : Colors.transparent,
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 8, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: const Color(0x2AF59E0B),
                                      borderRadius: BorderRadius.circular(6),
                                      border: Border.all(
                                          color: const Color(0x66F59E0B)),
                                    ),
                                    child: Text(
                                      item.sku,
                                      style: const TextStyle(
                                        color: DecormTheme.primaryAmber,
                                        fontWeight: FontWeight.bold,
                                        fontSize: 12,
                                        fontFamily: 'monospace',
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      item.categoria,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        color: Colors.white54,
                                        fontSize: 11,
                                      ),
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 8, vertical: 3),
                                    decoration: BoxDecoration(
                                      color: inStock
                                          ? const Color(0x2A10B981)
                                          : const Color(0x2AF43F5E),
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Text(
                                      '${item.stockActual} ${item.unidad}',
                                      style: TextStyle(
                                        color: inStock
                                            ? DecormTheme.statusSuccess
                                            : DecormTheme.statusDanger,
                                        fontSize: 11,
                                        fontWeight: FontWeight.bold,
                                        fontFamily: 'monospace',
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              Text(
                                item.descripcion,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 13,
                                  fontWeight: FontWeight.w600,
                                  height: 1.25,
                                ),
                              ),
                              if (item.pmp > 0 ||
                                  item.isLegacyStockOut ||
                                  item.skuAnterior.isNotEmpty)
                                Padding(
                                  padding: const EdgeInsets.only(top: 5),
                                  child: Wrap(
                                    spacing: 8,
                                    runSpacing: 4,
                                    children: [
                                      if (item.pmp > 0)
                                        Text(
                                          'PMP: \$${item.pmp.toStringAsFixed(2)}',
                                          style: const TextStyle(
                                            color: DecormTheme.statusInfo,
                                            fontSize: 11,
                                            fontFamily: 'monospace',
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      if (item.skuAnterior.isNotEmpty)
                                        Text(
                                          'Alias: ${item.skuAnterior}',
                                          style: const TextStyle(
                                            color: Colors.white38,
                                            fontSize: 10,
                                            fontFamily: 'monospace',
                                          ),
                                        ),
                                      if (item.isLegacyStockOut)
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                              horizontal: 6, vertical: 2),
                                          decoration: BoxDecoration(
                                            color: const Color(0x2AF59E0B),
                                            borderRadius:
                                                BorderRadius.circular(6),
                                            border: Border.all(
                                                color: const Color(0x66F59E0B)),
                                          ),
                                          child: Text(
                                            '${item.estadoCiclo} · Consumir saldo${item.sustituidoPor.isNotEmpty ? ' → ${item.sustituidoPor}' : ''}',
                                            style: const TextStyle(
                                              color: DecormTheme.primaryAmber,
                                              fontSize: 10,
                                              fontWeight: FontWeight.bold,
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}
