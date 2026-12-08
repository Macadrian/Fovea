# Distribución de Fovea 1.0.0: plataformas, instaladores y actualizaciones

## Cómo está hecho Fovea (y por qué importa para portarlo)
Fovea es el runtime de **fSpy 1.0.3** (Electron 2.0, Chromium 61, Node 8, de 2018) más nuestro `app.asar`, que es
JavaScript, CSS e imágenes. `build.js` parchea el `app.asar` original y añade nuestros archivos: **nada de eso es
específico de Windows**. fSpy 1.0.3 se publicó para Windows, macOS y Linux, así que en principio basta con poner nuestro
`app.asar` dentro del runtime de cada sistema.

Lo que sí depende de Windows y habría que adaptar:
- **Detección de Blender** (`desk.js`): busca `blender.exe` en Program Files y Steam, y el diálogo solo acepta `.exe`.
  - Linux: `/usr/bin/blender`, snap, flatpak y `~/blender-*/blender`.
  - macOS: `/Applications/Blender.app/Contents/MacOS/Blender`.
- **Ventana sin marco** con los botones propios a la derecha. En macOS lo natural son los semáforos a la izquierda
  (`titleBarStyle: hiddenInset`) y el menú en la barra del sistema.
- **Splash transparente**: en Linux sin compositor la transparencia no funciona y habría que poner un fondo opaco.
- **Instalador y registro de `.fspy`**: cada sistema lo hace a su manera (ver abajo).
- **Herramientas de prueba** (MCP por tubería con nombre de Windows): son internas y no se distribuyen.

## Por sistema

| | Windows | Linux | macOS |
|---|---|---|---|
| Formato | `Fovea-Setup.exe` con asistente (hecho) | AppImage (un archivo) y, opcional, `.deb` | `.dmg` (arrastrar a Aplicaciones) |
| Instalación guiada | Sí: bienvenida, licencia, carpeta, opciones, progreso | No es lo habitual: el AppImage se ejecuta sin instalar | No es lo habitual: arrastrar a Aplicaciones |
| Abrir `.fspy` | Registro por usuario (hecho) | Archivo `.desktop` y tipo MIME `application/x-fspy` | `CFBundleDocumentTypes` en `Info.plist` |
| Permisos | Por usuario, sin administrador | Ninguno | Ninguno |
| Coste | Bajo: hecho; falta firmar | Medio: adaptar Blender y el splash, y probar en 2 o 3 distribuciones | Medio-alto: firma y notarización, adaptar la ventana; Electron 2 solo es Intel |

### Avisos importantes
- **Windows**: sin firma de código, SmartScreen muestra «Windows protegió tu PC» la primera vez. Para distribuir a
  terceros conviene firmar: un certificado de firma de código o Azure Trusted Signing, que es más barato.
- **Linux**: los AppImage de la época de Electron 2 necesitan `libfuse2`, que Ubuntu 22.04 y posteriores ya no
  traen. La alternativa sin FUSE es `--appimage-extract-and-run`, o distribuir también un `.tar.gz` y un `.deb`.
- **macOS**:
  - Sin firma y notarización, Gatekeeper bloquea la app: hay que abrirla con clic derecho > Abrir, o ni eso en las
    versiones recientes. Notarizar requiere el Apple Developer Program (99 USD/año) y firmar en un Mac o en CI con
    macOS.
  - Electron 2 es solo x64: en Apple Silicon funciona con Rosetta 2, que Apple va a retirar en próximas versiones
    de macOS. Es una vía con fecha de caducidad.

## Recomendación
1. **Windows ahora**: el asistente ya está hecho. Antes de publicar, firmar el instalador y `Fovea.exe`.
2. **Linux después**: adaptar la detección de Blender y el splash, y publicar AppImage + `.tar.gz` con el
   `.desktop` y el tipo MIME. Es asumible.
3. **macOS solo con un runtime moderno**. Portar ahora sobre Electron 2 cuesta lo mismo en firma y notarización y
   dura poco. Lo sensato es migrar antes a un Electron actual, compilando fSpy desde su código fuente (GPL v3) y
   llevando nuestros parches al código fuente, en lugar de parchear el JavaScript minificado. Así tendríamos
   binarios universales (Apple Silicon e Intel), arm64 en Windows y Linux, parches de seguridad y un sistema de
   actualizaciones estándar. Es el trabajo grande de la lista y conviene decidirlo antes de comprometer macOS.

## Actualizaciones desde la app
El instalador de Windows ya tiene el modo que necesitan: `Fovea-Setup.exe /silent` actualiza sin ventana en la
carpeta existente y conserva las opciones. El flujo propuesto:
1. **Comprobar**: al arrancar (y desde Ayuda > Buscar actualizaciones), Fovea lee un pequeño JSON publicado junto a
   las versiones, con la versión, la URL de cada sistema y el SHA-256.
2. **Avisar**: si hay versión nueva, Fovea lo muestra en la barra de estado, sin interrumpir, con las novedades.
3. **Instalar**: al aceptar, descarga con progreso y comprueba el SHA-256 (y la firma, cuando la haya).
   - Windows: ejecuta el instalador en modo `/silent` al cerrar y vuelve a abrir Fovea.
   - Linux (AppImage): sustituye el archivo y reinicia.
   - macOS: sustituye el `.app`; exige que esté firmado.

Para esto hace falta decidir **dónde se publican las versiones**: GitHub Releases o un servidor propio, siempre con
HTTPS.
