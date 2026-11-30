# DICORMS Móvil — App Móvil Flutter (Bodega, Talleres e Instaladores)
## GRUPO DECORM · Versión 4.5.0.0 (Clean Code Architecture)

Aplicación móvil multiplataforma desarrollada en **Flutter** para operarios de bodega, supervisores de taller y cuadrillas de instaladores de **GRUPO DECORM**. Se conecta directamente al backend maestro unificado en Google Apps Script (`dicorms_backend_unificado_v4_5.js`), asegurando actualización en tiempo real de inventarios, agenda de puertas, préstamos de herramientas, paquetes a instaladores y validación inteligente con el **Agente Guardián Operativo (Groq)**.

---

### 📱 Módulos y Funcionalidades Principales (v4.5)

1. **Autenticación con Roles (RBAC) y Seguridad Tokenizada**:
   - Inicio de sesión con hash seguro contra la hoja `_USERS` y tokens de sesión con TTL de 12 horas.
   - Roles canónicos: `ADMIN`, `SUPERVISOR`, `BODEGUERO`, `OPERARIO_TALLER`, `INSTALADOR`.
   - Credencial predeterminada: `cristian` / PIN: `123456`.

2. **Salida y Traslado de Insumos entre Talleres**:
   - Descuento atómico de existencias en el catálogo de 128 SKUs y movimientos en `MOVIMIENTOSInsumosOperativo`.
   - Normalización de talleres canónicos (R-35): **Santa Ana**, **Sonsonate**, **Taller Central**, **Instaladores**, **Bodega**.
   - Concurrencia optimista y prevención de inconsistencias con tokens de transacción `_TXN` (SDD-011).

3. **Agenda de Puertas y Trazabilidad de Producción**:
   - Consulta y despacho directo contra pedidos de `AgendaDePuertas`.
   - Soporte para especificaciones de herrería: medidas, color, **vidrio** (Nevado, Oscuro, Claro, etc.), **platina** (1", 1 1/2", 2", decorativa, etc.), cerradura y chambrana.
   - Sincronización de estados de producción: *Por fabricar*, *En proceso*, *En armado*, *En pintura*, *Listo para entrega*, *Entregada*.
   - Modo Sprint de Entregas (estilo Trello) para archivar órdenes entregadas y abrir nuevos ciclos de taller sin perder el histórico.

4. **Agente Guardián Operativo en Vivo (SDD-014 / Groq)**:
   - Intercepción de salidas operativas antes de persistir en Sheets.
   - Validación automática de la **Regla G-07**: Los insumos nobles (`MET-`, `HER-`, `VID-`, `LIV-`) exigen vincular el SKU de la puerta en fabricación.
   - Alertas explicativas y registro de eventos dinámicos en `Log_Agente_Eventos` con fallback determinista si no hay conexión a internet.

5. **Lotes de Insumos para Instaladores (R-32)**:
   - Registro masivo de insumos por cuadrilla o contratista en `InsumosInstaladores`.
   - Descuento atómico automático en inventario con `ref_tipo='INSTALADOR'`, trazabilidad `mov_uid` y taller `Instaladores`.

6. **Control de Préstamos de Equipos y Herramientas (`EQU-*`)**:
   - Salida controlada con firma digital o responsable asignado.
   - Devolución parcial o total en un solo paso.
   - Historial auditable en la hoja `PrestamosEquipos`.

7. **Toma de Inventario Físico en Anaquel y Conciliación**:
   - Captura de conteo físico para insumos de conteo manual (`INS-001` a `INS-021`).
   - Sincronización directa con el motor de conciliación y control de mermas de almacén.

---

### 🚀 Cómo Ejecutar y Compilar la App

#### Requisitos Previos
- [Flutter SDK](https://flutter.dev/docs/get-started/install) (versión 3.19.0 o superior).
- [Android Studio / Android SDK](https://developer.android.com/studio) con SDK Build-Tools 34+.
- Dispositivo Android conectado por USB con depuración activada o Emulador AVD.

#### Pasos de Ejecución en Desarrollo
```bash
cd UI_MOVIL

# Obtener dependencias de pubspec.yaml
flutter pub get

# Ejecutar en el dispositivo conectado o emulador
flutter run
```

#### Compilación de APK de Producción
```bash
# Compilar APK Release optimizado
flutter build apk --release

# O generar App Bundle (AAB) para despliegue
flutter build appbundle --release
```

El archivo APK compilado queda generado en:
```
build/app/outputs/flutter-apk/app-release.apk
```

---

### 🌐 Configuración del Backend Unificado (GAS)

La app se comunica con el backend unificado desplegado en Google Apps Script (`dicorms_backend_unificado_v4_5.js`). La URL del endpoint Web App se configura en:

`lib/config/api_config.dart`
```dart
class ApiConfig {
  static const String baseUrl =
      'https://script.google.com/macros/s/AKfycbzGraoRcFGLcR4PEVXAJLH16xM_vI5G1YxhDZaRAmiu0DIhCqrIPOj_Rr2xbhs-obDE/exec';
}
```

* **Características de Conectividad**:
  - Manejo transparente de redirecciones 302 de Google Apps Script.
  - Fallback automático entre `POST` (application/json) y `GET` (query params).
  - Smart Polling con `touchVersion` y `getVersions` para actualizaciones instantáneas con mínimo consumo de datos.
  - Manejo de cuotas y modo offline con almacenamiento local seguro.
