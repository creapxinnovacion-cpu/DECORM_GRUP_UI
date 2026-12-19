# DICORMS Móvil — App Nativa Android en Flutter (Bodega, Talleres e Instaladores)
## GRUPO DECORM · Versión `4.8.1+8` (APK Release Nativo)

Aplicación móvil nativa desarrollada en **Flutter (Dart)** para dispositivos Android de operarios de bodega, supervisores de taller y cuadrillas de instaladores de **GRUPO DECORM**. Se conecta directamente a la misma Web App unificada de Google Apps Script (`dicorms_backend_unificado_v4_8_1.js`) que el portal web, garantizando trazabilidad en tiempo real sobre el mismo libro de Google Sheets.

> **APK compilado listo para instalar:**  
> `UI_MOVIL/build/app/outputs/flutter-apk/app-release.apk` (**47.8 MB**, release `v4.8.1+8`).

---

## 📱 Pantallas Nativas Implementadas (`lib/screens/`)

La app cuenta con **11 pantallas nativas** diseñadas 100% para operación táctil en teléfono Android con tema oscuro industrial (`DecormTheme`):

| Pantalla (`lib/screens/`) | Qué hace | Conexión Backend (`v4.8.1.0`) |
| :--- | :--- | :--- |
| **`login_screen.dart`** | Inicio de sesión con usuario y PIN contra `_USERS` (SHA-256 + token HMAC persistido en `SharedPreferences`). | `auth.login`, `auth.me` |
| **`home_screen.dart`** | Panel principal con perfil/rol, resumen rápido (SKUs activos, préstamos pendientes, puertas, compras), pull-to-refresh y accesos directos a todos los módulos operativos. | `catalogo.list`, `puertas.list`, `prestamos.list`, `compras.list` |
| **`salidas_screen.dart`** | Registro de salidas a taller, devoluciones y ajustes de inventario con selector táctil de SKU (`sku_picker_dialog.dart`), talleres canónicos y validación de **Regla G-07** / Guardián IA. | `movimientos.create`, `movimientos.list`, `agente.validar` |
| **`entrega_puerta_screen.dart`** | Despacho directo de materiales vinculados a una puerta específica de producción (`puerta_sku`). | `movimientos.entregarAPuerta` |
| **`puertas_screen.dart`** | Consulta y actualización de estado de puertas de `AgendaDePuertas` (medidas, color, vidrio, platina, cerradura, taller y entrega). | `puertas.list`, `puertas.update` |
| **`instaladores_screen.dart`** | Despacho multi-insumo por lote a cuadrillas de instaladores con Check de verificación y descuento atómico de inventario (`ref_tipo='INSTALADOR'`). | `instaladores.list`, `instaladores.createBatch`, `instaladores.update` |
| **`prestamos_screen.dart`** | Control de préstamos de equipos y herramientas (`EQU-*`): salida con responsable y devolución parcial o total. | `prestamos.list`, `prestamos.create`, `prestamos.devolver` |
| **`conteo_fisico_screen.dart`** | Toma de inventario físico en anaquel (`INS-001` a `INS-021`) y actualización del último conteo en `Catalogo`. | `seguimiento.list`, `seguimiento.upsert` |
| **`consulta_catalogo_screen.dart`** | Buscador nativo de catálogo con consulta rápida de stock actual, unidad, mínimo y estado por SKU. | `catalogo.list` |
| **`compras_screen.dart`** | Consulta y registro rápido de compras en campo/bodega vinculadas al libro maestro. | `compras.list`, `compras.create` |
| **`cotizaciones_screen.dart`** | Consulta y seguimiento móvil de cotizaciones generadas en el sistema. | `cotizaciones.list`, `cotizaciones.get` |

---

## 🧭 Nivel de Adaptación: App Nativa (`UI_MOVIL`) vs. Web Móvil (`UI_REACT < 768px`)

Ambas opciones comparten la **misma base de datos (Google Sheets)** y el **mismo backend `v4.8.1.0`**, pero cubren roles complementarios:

| Capacidad | App Nativa APK (`UI_MOVIL`) | Web Móvil (`UI_REACT` en navegador `< 768px`) |
| :--- | :---: | :---: |
| **Instalación en Android (icono APK)** | **Sí (APK nativo 47.8 MB)** | Acceso directo desde navegador (Vercel) |
| **Salidas / Movimientos / Préstamos / Conteo Físico** | **100% Nativo (enfoque bodega/campo)** | **100% Móvil-First** (stepper `−/+`, chips, tarjetas) |
| **Despacho a Instaladores (lotes + Check)** | **100% Nativo** | **100% Móvil-First** (tarjetas táctiles) |
| **Agenda de Puertas (consulta y cambio de estado)** | **100% Nativo** | **100% Móvil-First** (filtros scrollables + tarjetas) |
| **Consulta Rápida de Stock** | **100% Nativo** (`consulta_catalogo_screen`) | **100% Móvil-First** (Lupa en header) |
| **Listas de Materiales (Individual / Consolidado / PDF / WhatsApp / Historial)** | No incluido en Flutter (usar Web Móvil) | **100% Móvil-First** (2 pasos + barra fija WhatsApp/PDF) |
| **Costeo 3 Capas (`SDD-018`) y Aprendizaje Diario IA (18:30)** | No incluido en Flutter (usar Web Móvil) | **100% Móvil-First** (tab **Alertas / IA** con badge) |
| **Administración avanzada (BOM, Solicitudes 6m, Precios 3 niveles, Reglas IA)** | No incluido en Flutter | Disponible en Web (recomendado escritorio `>= 768px`) |

---

## 🏗️ Estructura del Proyecto (`UI_MOVIL/`)

```text
UI_MOVIL/
├── lib/
│   ├── main.dart                     # Punto de entrada, Providers y DecormTheme
│   ├── config/
│   │   ├── api_config.dart           # URL del backend GAS unificado v4.8.1.0 y timeout
│   │   ├── constants.dart            # Talleres canónicos, categorías, unidades, operadores y familias SKU
│   │   └── theme.dart                # Paleta oscura industrial Grupo Decorm (ámbar / slate)
│   ├── models/                       # Modelos tipados (Articulo, Movimiento, Puerta, Prestamo, Seguimiento, User)
│   ├── providers/
│   │   ├── auth_provider.dart        # Sesión persistente y control de roles RBAC
│   │   └── bodega_provider.dart      # Estado reactivo de catálogo, movimientos, puertas, préstamos y compras
│   ├── services/
│   │   └── api_service.dart          # Cliente HTTP con soporte redirección 302 GAS y fallback POST/GET
│   ├── widgets/
│   │   └── sku_picker_dialog.dart    # Buscador modal táctil de SKUs
│   └── screens/                      # 11 pantallas nativas operativas
├── android/                          # Configuración Gradle / Android SDK
└── build/app/outputs/flutter-apk/
    └── app-release.apk               # APK Release compilado (v4.8.1+8)
```

---

## 🌐 Configuración del Backend Unificado (`v4.8.1.0`)

Definida en [`lib/config/api_config.dart`](lib/config/api_config.dart):

```dart
class ApiConfig {
  static const String baseUrl =
      'https://script.google.com/macros/s/AKfycbz3zXre-hAND34mQdYScaFIcYv6mQ59GWF0OGPUHOQPywPOQXvAipK-pyOghKvUxn2G/exec';
  static const Duration timeout = Duration(seconds: 25);
}
```

- Manejo transparente de redirecciones `302` de Google Apps Script.
- Fallback automático `POST` → `GET` para redes móviles inestables.
- Compatibilidad completa con `_TXN` (idempotencia SDD-011), saneamiento de tipos SDD-017 y backend `v4.8.1.0`.

---

## 🚀 Compilación y Ejecución

### Requisitos Previos
- **Flutter SDK** `>= 3.19` (en este equipo: `C:\Users\ale_d\Documents\Creapx\flutter\bin\flutter.bat`).
- **Android SDK** (`C:\Users\ale_d\AppData\Local\Android\Sdk`) con Build-Tools 34+ y Java 17+.

### Desarrollo y Depuración
```bash
cd UI_MOVIL
flutter pub get
flutter run
```

### Generar APK Release de Producción
```bash
cd UI_MOVIL
flutter build apk --release
```

Artefacto generado:
```text
UI_MOVIL/build/app/outputs/flutter-apk/app-release.apk
```
