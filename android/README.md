# APK DADINI SaaS (nueva)

Aplicación Android nueva e independiente de la APK de preventa anterior. Muestra
**exactamente la misma interfaz y estructura del SaaS** dentro de un WebView
seguro que carga https://dadini-saas.onrender.com.

- Paquete: `bo.dadini.saas.app`
- Versión: `21.0.9` (versionCode 10, cámara con EXTRA_OUTPUT, deep links y zoom en tablet)
- Android mínimo: 7.0 (API 24)
- Ícono y pantalla de inicio: logo DADINI sin marca de agua.
- Salida: `backend/assets/apk/DADINI-SaaS-21.0.9.apk`
- Permisos solicitados al abrir: ubicación, cámara y galería (imágenes). Ya no se pide contactos.

## Compilar

```powershell
$env:DADINI_APK_PASSWORD = 'TU_PASSWORD_DEL_KEYSTORE'
powershell -ExecutionPolicy Bypass -File .\dadini-saas\android\build-dadini-apk.ps1
```

El script detecta el Android SDK y el JDK (usa el JBR de Android Studio),
compila recursos y Java, alinea, firma y verifica el APK.

La firma se guarda en `dadini-app/signing/dadini-saas-release.keystore`
(ignorado por Git). Consérvala para publicar actualizaciones: sin ella no se
puede sobrescribir la app instalada. La contraseña **debe** suministrarse en
`DADINI_APK_PASSWORD` (el script ya no tiene un valor por defecto). El keystore
actual se usa desde la versión 21.0.9. El script NO genera uno nuevo de forma
silenciosa: si se pierde, hay que restaurarlo desde backup o pasar
`-PermitirNuevoKeystore` de forma explícita y avisar a los usuarios que deben
desinstalar la app antes de instalar la nueva firma.

## Probar en un teléfono con Android Studio / adb

1. Activa **Depuración USB** en el teléfono y conéctalo por cable.
2. Verifica: `adb devices` (debe aparecer el equipo como `device`).
3. Instala: `adb install -r backend/assets/apk/DADINI-SaaS-21.0.9.apk`.
4. Abre la app desde el teléfono o con:
   `adb shell monkey -p bo.dadini.saas.app -c android.intent.category.LAUNCHER 1`.
5. Ver logs: `adb logcat` y filtra por `bo.dadini.saas.app` o `DADINI_WV`.

## Publicar una actualización

1. Sube `versionCode`/`versionName` en `AndroidManifest.xml` y en el script.
2. Ejecuta el build (genera un APK con nombre de versión nuevo).
3. Actualiza `ARCHIVO_POR_DEFECTO` y `VERSION_POR_DEFECTO` en
   `backend/src/apk.js` si cambias el nombre del archivo.
4. Commit, push y espera el deploy de Render. Desde **Marca y APK** se podrá
   descargar o compartir por WhatsApp.
