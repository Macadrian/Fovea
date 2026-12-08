# Desarrollo

[← Volver al inicio](../README.md)

- [Cómo está hecho](#cómo-está-hecho)
- [Compilar](#compilar)
- [Pruebas](#pruebas)
- [Instalador](#instalador)
- [Publicar una versión](#publicar-una-versión)
- [Traducciones](#traducciones)
- [Detección de perspectiva](#detección-de-perspectiva)
- [MCP local para pruebas de UX](#mcp-local-para-pruebas-de-ux)
- [Pendiente](#pendiente)

## Cómo está hecho

Fovea no recompila fSpy: parte de la aplicación original de fSpy 1.0.4 (`base/resources/app.asar`, verificada por SHA-256) y `build.js` le aplica parches y añade sus propios archivos. El runtime es el de fSpy (Electron 2).

| Archivo | Qué hace |
|---|---|
| `build.js` | Parchea el `app.asar` original y añade los archivos de Fovea |
| `desk.js` | Controlador del espacio de trabajo: herramientas, inspector, ajustes, detección, cámara y EXIF, medidas, deshacer, zoom, barra de título, actualizaciones y superficie de pruebas UX |
| `shell.html`, `desk.css` | Interfaz (gris neutro, acento azul `#2d8ceb`) |
| `space.js` | Proyección, geometría de las guías y su conservación al cambiar origen o ejes |
| `cameras.js` | Base de datos de cámaras (sustituye `cameraPresets` del solver) |
| `detect.js`, `fit.js` | Detector de perspectiva y ajuste con marcas adicionales |
| `whatsnew.js` | Panel de Novedades que se abre tras actualizar (contenido en `NEWS`) |
| `tabs.js`, `menu3.js` | Pestañas y menú nativo (la barra de título lo dibuja en HTML) |
| `splash.js`, `splash.html` | Pantalla de carga |
| `i18n.js` | Catálogo de traducciones y almacén de ajustes (`fspy-settings.json`) |
| `uxbridge.js`, `fspy-ux-mcp.js` | MCP de pruebas |
| `Setup.cs` | Instalador de Windows |
| `icon.py` | Dibuja el icono y escribe el icono y los datos de versión en `Fovea.exe` |
| `blender/fspy_workbench` | Complemento de Blender (`link.py`: enlace local de Enviar a Blender) |

Los datos del usuario están en `%APPDATA%\Fovea` (antes `Fspy Workbench`; se migran solos al primer arranque).

## Compilar

Necesitas Windows, Node y Python, y el instalador anterior (`Fovea-Setup.exe` o `Fspy-Setup.exe`) en la carpeta superior al repositorio: de él se extrae el runtime.

```powershell
.\build-release.ps1
```

El script extrae el runtime, renombra el ejecutable a `Fovea.exe` y le pone icono y versión, empaqueta el complemento, parchea la app, ejecuta `verify.js` y `verify-ui.js` y genera en `build-<id>\`:
- `Fovea-Setup.exe` y `Fovea-Setup.exe.sha256`
- `Fovea-Blender-1.0.0.zip`

## Pruebas

| Prueba | Cómo |
|---|---|
| Solver y espacio | `node verify.js <carpeta app>`, `node verify-space.js` (desde la carpeta superior) |
| Interfaz | `node verify-ui.js <carpeta app>` |
| Traducciones | `node i18n-check.js` |
| Complemento de Blender | `blender -b --factory-startup --python test_blender.py` (regenera los fixtures de la carpeta superior) |
| MCP | `node verify-mcp.js <Fovea.exe> <capturas> <proyectos>` |

## Instalador

`Fovea-Setup.exe` sin argumentos abre el asistente. Otros modos:

| Argumento | Qué hace |
|---|---|
| `/silent [/dir=RUTA]` | Instala o actualiza sin ventana. Código de salida 0 = bien, 2 = falló el complemento de Blender |
| `/blender`, `/noblender` | Con `/silent`: instalar o no el complemento (por defecto, lo elegido la última vez en el asistente) |
| `/waitpid=PID /relaunch` | Los usa el actualizador: espera a que Fovea se cierre y luego lo vuelve a abrir |
| `/uninstall` | Pregunta y desinstala |
| `/stage RUTA` | Solo extrae el programa (lo usa `build-release.ps1`) |

- Instala por usuario, en `%LOCALAPPDATA%\Programs\Fovea` por defecto, sin permisos de administrador. Una instalación anterior se actualiza en su sitio.
- El complemento se instala abriendo cada Blender encontrado (uno por versión, 2.93 o posterior) en segundo plano.
- **Modo de prueba:** con la variable `FSPY_SETUP_SANDBOX=<carpeta>`, el registro va a `HKCU\Software\FspySetupTest` y los accesos, la carpeta por defecto y los datos de Blender van a esa carpeta.
- No se puede actualizar mientras Fovea esté abierto (tampoco si lo usa el MCP de pruebas).

## Publicar una versión

1. **Sube el número** donde aparece: `FOVEA_VERSION` en `desk.js`, `VERSION` en `splash.js`, «Fovea x.y.z» en `menu3.js`, `Version` en `Setup.cs`, `VERSION` en `icon.py`, `version` en `blender_manifest.toml` y en `bl_info` del complemento, y el nombre `Fovea-Blender-x.y.z.zip` (`desk.js`, `menu3.js`, `build-release.ps1`).
2. **Novedades:** si la versión trae cambios que merezcan contarse, añade su entrada en `NEWS` de `whatsnew.js` (apartados con título, texto en los siete idiomas e icono o imagen). Las correcciones menores no llevan entrada: se actualizan sin abrir el panel. El panel se abre una vez, en el primer arranque tras actualizar, y muestra la entrada más reciente que el usuario no haya visto; también está en Ayuda › Novedades.
3. **Compila** con `build-release.ps1` y prueba el instalador.
4. **Crea la versión en GitHub** con la etiqueta `vx.y.z` (por ejemplo `v1.0.1`), escribe las novedades y adjunta `Fovea-Setup.exe`, `Fovea-Setup.exe.sha256` y `Fovea-Blender-x.y.z.zip`. No la marques como pre-release: el actualizador las ignora.
5. Los usuarios la verán en la barra de estado en el siguiente arranque, o con Ayuda › Buscar actualizaciones.

El enlace de descarga del README (`releases/latest/download/Fovea-Setup.exe`) apunta siempre al instalador de la última versión.

Para probar el actualizador sin publicar nada, `FOVEA_UPDATE_URL` apunta la comprobación a otro feed con el formato de la API de GitHub.

## Traducciones

- `i18n.js` es el catálogo: el texto en inglés es la clave y cada entrada lleva los otros seis idiomas. Lo usan la ventana y el menú nativo.
- En el código, `loc('inglés','español')` muestra el idioma actual; el texto fijo de la página se traduce buscando su clave.
- `node i18n-check.js` falla si un texto de `desk.js` o `menu3.js` no tiene todos los idiomas o si una traducción pierde un `{1}`. `--extract` saca los textos para traducir y `--merge` vuelve a montar el catálogo.

## Detección de perspectiva

`detect.js`:
1. extrae segmentos al estilo LSD (gradiente, crecimiento de regiones y ajuste de rectángulo) sobre la imagen reducida a 720 px;
2. busca los puntos de fuga con RANSAC ponderado por longitud;
3. exige un par ortogonal con un campo horizontal plausible. Z es el eje vertical y se comprueba que +Z apunte hacia arriba.

| Detector | Escenas sintéticas (40) | Foto de ejemplo |
|---|---|---|
| Original | 1 correcta | ninguna propuesta |
| Fovea | 28 correctas, mediana 0,86° | Equilibrada: 50° (real 46,4°); Exhaustiva: 48° |

## MCP local para pruebas de UX

`fspy-ux-mcp.js` es un servidor MCP por stdio sin dependencias. Se ejecuta con el propio `Fovea.exe` y `ELECTRON_RUN_AS_NODE=1`, abre una ventana de prueba aparte (`--ux-test`) con su propia configuración y trabaja siempre sobre copias temporales de los proyectos. `.mcp.json` lo registra para Claude Code.

| Grupo | Herramientas |
|---|---|
| Proyectos y estado | `fspy_list_test_projects`, `fspy_open_test_project`, `fspy_get_state`, `fspy_screenshot` |
| Herramientas y guía | `fspy_set_tool`, `fspy_set_guide` |
| Pestañas | `fspy_switch_tab`, `fspy_close_tab` |
| Detección y ajustes | `fspy_detect_perspective`, `fspy_set_setting`, `fspy_show_settings` |
| Interacción | `fspy_measure`, `fspy_set_view`, `fspy_press_key`, `fspy_save_view_image`, `fspy_drag`, `fspy_scale_state` |
| Paneles y calibración | `fspy_show_panel`, `fspy_set_calibration` |
| Blender | `fspy_list_blenders`, `fspy_send_to_blender`, `fspy_show_send_to_blender` |
| Ventana y rendimiento | `fspy_set_window_size`, `fspy_perf`, `fspy_close_test_instance` |

Mientras una sesión con el MCP esté abierta, `Fovea.exe` queda bloqueado y el instalador no puede actualizar.

## Pendiente

- Probar la detección y la lectura EXIF con más fotos reales (interiores, móviles).
- Elegir la herramienta Guía sin guía activa crea una caja y marca el documento con cambios (hace falta para mostrar los tiradores).
- La distorsión de lente no se corrige: con gran angulares muy distorsionados el ajuste es menos preciso.
- Firmar el instalador (evita el aviso de SmartScreen) y versiones para Linux y macOS: ver [Distribución](DISTRIBUCION.md).
