# Fovea 1.0.0

Fovea es un proyecto independiente basado en [fSpy](https://fspy.io) de Per Gantelius (GPL-3.0). Abre y guarda proyectos `.fspy`, compatibles con fSpy.
La foto de la pantalla de carga y del instalador es la del proyecto de ejemplo de fSpy. `base/resources/app.asar` es la compilación original de fSpy 1.0.4 sobre la que se aplican los parches; su código está en [stuffmatic/fSpy](https://github.com/stuffmatic/fSpy). Licencia: GPL-3.0 (`LICENSE`).

Ajuste de cámara a partir de una foto para artistas 3D, basado en fSpy 1.0.4 (GPL-3.0). Calibras la perspectiva sobre la referencia, compruebas el resultado, mides y llevas cámara, guía y unidades a Blender.

## Entregables
- `..\Fovea-Setup.exe`: asistente de instalación por usuario (por defecto en `%LOCALAPPDATA%\Programs\Fovea`; actualiza en su sitio una instalación anterior) y crea el acceso Fovea en Inicio. Si encuentra Blender 2.93 o posterior, ofrece instalar y activar el complemento en cada versión (Blender se abre un momento en segundo plano). Sin ventana: `/silent` (añade `/blender` o `/noblender`; si no, repite lo elegido la última vez en el asistente). Lleva su propio runtime.
- `Fovea-Blender-1.0.0.zip`: complemento de Blender. Se genera junto al instalador en la carpeta `build-*` y va dentro de la app (Ayuda > Complemento de Blender abre su carpeta). En Blender 4.2 o posterior: Edit > Preferences > Add-ons > Install from Disk. Funciona también como add-on clásico desde Blender 2.93.

## Flujo de trabajo
1. **Abrir** una imagen o un proyecto `.fspy` (menú, arrastrando al lienzo o desde **Recientes** en la pantalla de inicio). Cada documento abre su propia pestaña, con el nombre del archivo.
2. **Recortar (C)** (opcional): como el recorte de un editor de imágenes. Arrastra los tiradores o el marco, o dibuja uno nuevo por fuera; elige una proporción (libre, original, 1:1, 4:3, 3:2, 16:9 y verticales). Intro recorta, Esc restablece el marco. La parte recortada sustituye a la referencia: calibración, detección, medidas y Blender solo ven lo que queda, y todos los puntos, marcas y medidas se mueven con ella. Se conservan el centro óptico (el punto principal pasa a Manual) y el sensor de la foto completa, así que la cámara no cambia; en Blender recibe un desplazamiento de objetivo. La foto completa se guarda en memoria durante la sesión: al volver a Recortar se ve alrededor para ampliar el recorte, y **Restaurar foto completa** o Ctrl+Z deshacen. El proyecto guardado contiene solo la imagen recortada.
3. **Calibrar (V)**: alinea las dos familias de guías con aristas paralelas. **Detectar perspectiva** propone las guías automáticamente, con nivel de confianza y vista previa; Aplicar, Intercambiar o Descartar.
4. **Comprobar (L)**: traza aristas independientes y mira su desviación en grados y píxeles. El color indica si están dentro de la tolerancia definida en Ajustes.
5. **Escala de escena**: indica una longitud conocida sobre un eje para trabajar en unidades reales.
6. **Guía (W)**: caja o rejilla XY/YZ/ZX en coordenadas del mundo. Las rejillas solo tienen tiradores en su plano. Al invertir o cambiar un eje, las guías no se mueven en la foto.
7. **Medir (M)**: distancias sobre el suelo o las paredes que pasan por el origen, y alturas (clic en la base sobre el suelo y luego arriba). Los clics a menos de 8 px del extremo de otra medida se ajustan a él (para medir ancho, fondo y alto desde la misma esquina; Mayús lo evita). Arrastra un extremo de una medida para ajustarlo (un clic sin arrastrar empieza una medida nueva desde él). Las medidas se guardan en el proyecto y se recalculan si cambias la calibración.
8. **Cámara (I)**: campos de visión horizontal, vertical y diagonal; distancia focal en mm según el sensor; equivalente 35 mm (no depende del sensor) con el objetivo estándar más cercano; altura de la cámara, distancia al origen, inclinación y alabeo; selector de cámara con la base de datos ampliada; datos EXIF de la foto. Al abrir una foto nueva con EXIF se aplica su cámara, y la ficha compara la focal de la foto con la resuelta sobre el mismo sensor.
9. **Enviar a Blender** (Archivo › Enviar a Blender, Ctrl+B, o el botón Blender de la barra superior): a un archivo nuevo de Blender o a un Blender abierto, en una escena existente o en una escena nueva de ese archivo. También se puede **exportar** el .fspy e importarlo con el complemento: cámara con objetivo en mm, imagen de fondo, guía, medidas, unidades y Recargar desde el panel lateral Fovea. **Vista > Guardar vista como imagen** guarda un PNG del lienzo con guías y medidas para compartirlo.

Ayudas de lectura:
- **Líneas de fuga (P)**: líneas desde el cursor hacia los tres puntos de fuga, más la línea del horizonte.
- **Brillo** de la referencia (barra superior, doble clic para volver al 100 %). Solo afecta a la vista; ayuda con fotos oscuras.
- **Copiar** las medidas como texto tabulado para notas u hojas de cálculo.
- **Zoom** con la rueda del ratón (o con + y −) y **desplazamiento** con el botón central o con Espacio + arrastrar. Ctrl+0 vuelve a ajustar la imagen. El zoom no marca el documento como modificado.
- **Deshacer y rehacer** con Ctrl+Z y Ctrl+Y (también en el menú Edición). Un arrastre cuenta como un solo paso.
- **Mayús** activa la precisión y la lupa en cualquier herramienta que mueve o coloca puntos: guías de calibración, origen, punto principal, aristas de comprobación, guía 3D, ancla y tiradores de escala, medidas y marco de recorte. La velocidad se elige en Ajustes › Lienzo. **Alt** redimensiona la guía desde el centro.
- **F1** muestra todos los atajos.

## Novedades de la 1.0.0
- **Recortar (C)** sustituye a Reencuadrar: recorta la referencia de verdad, conservando la cámara (ver Flujo de trabajo).
- **Precisión con Mayús** en todas las herramientas que mueven puntos, con la velocidad de Ajustes y la lupa.
- **Medir:** los extremos de una medida se pueden arrastrar para ajustarlos.
- **Rendimiento:** al mover puntos, el cálculo de la cámara se agrupa y solo resuelve el modo en uso. Los paneles solo se redibujan si cambian y la traducción de la interfaz es incremental: cada movimiento pasa de unos 31 ms a unos 20 ms. Las imágenes de pestañas cerradas o sustituidas se liberan de memoria. Pantalla de carga más larga, que acompaña a su animación, y fondo de inicio sin escalonado.
- **Barra de opciones:** sliders con el nombre y el valor encima y la pista iluminada hasta el valor; Líneas de validación y Líneas de fuga son botones de activar con icono.
- **Idiomas:** siete (ver «Idiomas»). El menú Vista agrupa los idiomas en un submenú.
- **Ajustes por secciones:** General, Lienzo, Calibración, Detección y Blender (ver «Ajustes»).
- **Ventana:** sin marco, con barra de título oscura propia (menús Archivo, Edición, Vista y Ayuda, más los botones de ventana). Los atajos nativos del menú siguen funcionando.
- **Guía (W):** una sola herramienta para mover y redimensionar. Las flechas de los ejes y el rombo central mueven la guía, y los cuadrados de las caras cambian su tamaño (Alt: desde el centro). Las flechas salen por fuera de una cara cuando coincidirían con su cuadrado, y en una guía muy pequeña en pantalla los cuadrados se separan del centro.
  - Al invertir o intercambiar los ejes de los puntos de fuga, la guía se conserva en el espacio de la cámara. El centro y el tamaño se transforman, y una rejilla cambia al plano equivalente. La cámara nueva se guarda en el mismo paso, así que la guía no da un salto de un fotograma.
  - Al cambiar la referencia de escala (eje, distancia, unidad o tiradores), la guía se escala con el mundo y se queda en los mismos píxeles, igual que las medidas y las líneas.
  - Las rejillas solo muestran tiradores en su plano y desactivan la dimensión normal.
  - Los tiradores de las caras ocultas de la caja se dibujan huecos y tienen menos prioridad al hacer clic.
- **Base de datos de cámaras** (`cameras.js`): 99 entradas en lugar de 26.
- **Escala de la escena con ancla libre:** el ancla amarilla ya no va pegada al origen (fSpy la tenía como función sin terminar y desactivada). Se lee sobre el suelo (plano XY que pasa por el origen) para cualquier eje de referencia, así que la arista conocida puede empezar donde quieras sin mover el origen.
  - Con Medir (M) activa, el ancla y los dos tiradores se arrastran directamente; con Calibrar (V) el origen queda por encima del ancla cuando coinciden.
  - Los tiradores se limitan a la foto y a antes del punto de fuga, así que ya no pueden quedarse fuera de la escena.
  - Proyectos antiguos: el ancla empieza en el origen y el resultado es el mismo que antes.
  - Limitación: una arista que no esté a la altura del suelo se mide mejor con el eje Z, o moviendo el origen a su altura.
- **Inspector de Calibración:** el modo del punto principal (centro de la imagen, manual o desde un tercer punto de fuga) y la focal en mm del modo de un punto de fuga ya no están escondidos en el panel avanzado.
- **Barra lateral:** Enviar a Blender está al final de las herramientas, separado por una línea.
- **Paneles originales** (avanzado y parámetros): desplegables y botones con el tema oscuro.
- **Revisión frente a fSpy 1.0.4:** están todas las funciones del original (1 y 2 puntos de fuga, horizonte, punto principal manual y desde un tercer punto, modo rectángulo, guías 3D, presets de cámara, panel de parámetros con copia, exportar JSON e imagen, recientes, arrastrar y soltar y la línea de comandos).
  - Formatos genéricos, full frame, APS-C, Micro Four Thirds, formato medio, compactas, cine (ARRI, RED, Sony Venice, Blackmagic), móviles, drones, cámaras de acción y película.
  - Conserva los identificadores originales, así que los proyectos antiguos siguen funcionando.
  - Corrige Micro Four Thirds: 17,3 × 13 mm; el original decía × 14.
  - Las entradas de móviles y algunos drones son aproximadas (≈). Se calculan con la focal real y la focal equivalente de 35 mm.
  - Las expresiones regulares de modelo EXIF permiten reconocer la cámara de la foto.
- **EXIF:** lee de las JPEG la marca, el modelo, el objetivo, la focal, la focal equivalente y la resolución del plano focal, que da el tamaño del sensor.
  - Propone la cámara de la base de datos o un sensor a medida.
  - En modo 1 punto de fuga puede aplicar la focal de la foto.
- **Herramientas nuevas:** Medir (con copia de medidas), Líneas de fuga, zoom y desplazamiento, brillo de la referencia, Deshacer/Rehacer, Guardar vista como imagen, posición de la cámara y panel de atajos.
- **Pestañas** con el nombre del archivo de la imagen abierta. Arrastrar una imagen abre una pestaña nueva en vez de sustituir la del documento actual.
- **Recientes** en la pantalla de inicio (el menú Recientes de fSpy solo existía en macOS).
- **Fotos giradas:** si la foto está guardada girada con una marca de orientación EXIF (móviles en vertical), Fovea avisa de que la muestra tal como está guardada.
- **Complemento de Blender 1.0.0:**
  - Objetivo en mm con el sensor del proyecto, con el mismo campo de visión que la solución. Se ha comprobado en Blender 4.4.3 y 5.1.2.
  - Corrige el campo de visión de las imágenes verticales.
  - Importa la caja o cualquiera de las tres rejillas.
  - Importa las medidas como aristas con su longitud en el nombre (visible en la vista 3D), útiles para modelar a escala.
  - Escala de escena opcional y resolución opcional.
  - Panel lateral Fovea con datos de la cámara, controles de la referencia (mostrar, opacidad y delante o detrás del modelo), botón Recargar y botón para mostrar u ocultar la guía y las medidas.
  - Incluye manifiesto de extensión: el zip se instala como extensión (comprobado en Blender 5.1) y como add-on clásico (comprobado en 4.4). Las rutas del zip usan barras normales para que también funcione en macOS y Linux.

## Enviar a Blender
- **Archivo nuevo:** Fovea busca Blender (Archivos de programa, Steam o el programa asociado a .blend; también se puede elegir blender.exe en el diálogo) y lo abre con un script que carga el complemento que lleva Fovea e importa el proyecto en la escena inicial. Con la casilla *Instalar el complemento en Blender* (activa por defecto) lo instala como extensión (4.2+) o add-on clásico, para tener el panel, Recargar y el enlace en siguientes sesiones.
- **Blender abierto:** el complemento escucha solo en 127.0.0.1 (puertos 47310-47319, uno por cada Blender abierto). El diálogo lista cada archivo con su versión y sus escenas; se elige una escena o *Escena nueva en este archivo* con un nombre. Reenviar a la misma escena actualiza su cámara, guía y medidas en lugar de duplicarlas. Un Blender con una versión anterior del complemento no aparece: hay que actualizar el complemento.
- **Qué se envía:** el .fspy guardado si no tiene cambios pendientes; si no, una copia en `%APPDATA%\Fovea\Blender\<nombre>.fspy` (una por documento, así Recargar en Blender lee el último envío).
- Comprobado: archivo nuevo con Blender 4.4 (instala la extensión e importa) y Blender 5.1 abierto (escena nueva, escena existente y reenvío). Test sin interfaz del enlace en 4.4 y 5.1.

## Ajustes (engranaje en la barra superior, Ctrl+,)
Ventana centrada con una barra lateral de secciones, como las preferencias de Blender. Se guardan en el `localStorage` de la app (`fspy.prefs`). «Restaurar valores» vuelve a los predeterminados (menos el idioma).
- **General:** idioma, escala de la interfaz (90–150 %), color de acento, letras de atajo en los iconos de herramientas (desactivadas por defecto; la tecla siempre aparece en el texto al pasar el ratón) y confirmación al cerrar pestañas sin guardar.
- **Lienzo:** fondo (oscuro, gris o claro), líneas de fuga (P), velocidad del zoom, zoom de rueda invertido, precisión con Mayús, lupa y su aumento (2×, 4×, 8×).
- **Calibración:** valores para las fotos nuevas (puntos de fuga, guía 3D y unidad de escala; los proyectos guardan los suyos) y tolerancia de comprobación.
- **Detección:** activarla, analizar al abrir una imagen y sensibilidad.
- **Blender:** el Blender para archivos nuevos (automático o elegido), instalar el complemento, y qué se importa al enviar: fondo de cámara, guía, lente en mm, resolución de render, unidades y medidas.

## Idiomas
Inglés, español, francés, alemán, portugués (Brasil), japonés y chino simplificado. Se eligen en Ajustes › General o en Vista › Idioma. La primera vez se usa el idioma del sistema si está disponible.
- `i18n.js` es el catálogo: el texto en inglés es la clave y cada entrada lleva los demás idiomas. Lo usan la ventana y el menú nativo.
- En el código, `loc('inglés','español')` muestra el idioma actual; el texto fijo de la página se traduce buscando su clave en cualquier idioma.
- `node i18n-check.js` falla si algún texto de `desk.js` o `menu3.js` no tiene todos los idiomas o si una traducción pierde un `{1}`. `--extract` saca los textos para traducir y `--merge` vuelve a montar el catálogo.

## Detección de perspectiva
`detect.js` hace lo siguiente:
- extrae segmentos al estilo LSD (gradiente, crecimiento de regiones y ajuste de rectángulo) sobre la imagen reducida a 720 px;
- busca los puntos de fuga con RANSAC ponderado por longitud;
- exige un par ortogonal con un campo horizontal plausible.

Z se trata como eje vertical y se comprueba que +Z apunte hacia arriba.

Resultados:

| Detector | Escenas sintéticas (40) | Foto de ejemplo |
|---|---|---|
| Original | 1 correcta | ninguna propuesta |
| Nuevo | 28 correctas, mediana 0,86° | Balanced: 50° (real 46,4°); Thorough: 48° |

## Código
- `desk.js`: controlador del espacio de trabajo. Incluye herramientas, inspector, traducción, ajustes, detección, cámara/EXIF, medición, deshacer, zoom, barra de título y la superficie de pruebas UX.
- `shell.html` y `desk.css`: interfaz con la paleta gris neutra y el acento azul `#2d8ceb`.
- `space.js`: proyección, geometría de guías, encuadre y conservación de la guía al cambiar el origen o los ejes.
- `cameras.js`: base de datos de cámaras, que sustituye `cameraPresets` del solver.
- `detect.js`: detector. `fit.js`: ajuste con marcas adicionales.
- `tabs.js`: pestañas. `menu3.js`: menú nativo, que la barra de título dibuja en HTML.
- `uxbridge.js` y `fspy-ux-mcp.js`: MCP de pruebas.
- `build.js`: parchea el `app.asar` original 1.0.4, verificado por SHA-256, que está en `base/resources`.
- `Setup.cs`: el instalador.
- `blender/fspy_workbench`: el complemento (`link.py`: enlace local de Enviar a Blender).

**Compilación:** ejecuta `build-release.ps1` con Node y Python disponibles y con el instalador anterior en la carpeta superior. El script:
1. extrae el runtime;
2. dibuja el icono;
3. empaqueta el complemento;
4. parchea la app;
5. ejecuta `verify.js` y `verify-ui.js`;
6. genera `build-<id>\Fovea-Setup.exe`.

**Pruebas:**
- `verify-space.js` se ejecuta desde la carpeta superior.
- `test_blender.py` se ejecuta con `blender -b --factory-startup --python test_blender.py` y regenera los fixtures de la carpeta superior.

## MCP local para pruebas de UX
`fspy-ux-mcp.js` es un servidor MCP por stdio sin dependencias.
- Se ejecuta con el propio `Fovea.exe` instalado y `ELECTRON_RUN_AS_NODE=1`.
- Abre una ventana de prueba aparte (`--ux-test`) con su propia configuración.
- Trabaja siempre sobre copias temporales de los proyectos.

Herramientas:
- **Proyectos y estado** (proyectos .fspy e imágenes .jpg/.png): `fspy_list_test_projects`, `fspy_open_test_project`, `fspy_get_state`, `fspy_screenshot`.
- **Herramientas y guía:** `fspy_set_tool` (incluye `measure`), `fspy_set_guide` (centro, tamaño y tipo de guía).
- **Pestañas:** `fspy_switch_tab`, `fspy_close_tab`.
- **Detección y ajustes:** `fspy_detect_perspective`, `fspy_set_setting`, `fspy_show_settings`.
- **Interacción:** `fspy_measure`, `fspy_set_view`, `fspy_press_key`, `fspy_save_view_image`, `fspy_drag` (arrastre con el ratón real, en coordenadas relativas a la foto), `fspy_scale_state`.
- **Paneles y calibración:** `fspy_show_panel`, `fspy_set_calibration`.
- **Blender:** `fspy_list_blenders`, `fspy_send_to_blender`, `fspy_show_send_to_blender`.
- **Ventana:** `fspy_set_window_size`, `fspy_close_test_instance`.

`.mcp.json` lo registra para Claude Code. Mientras haya una sesión con el MCP abierta, `Fovea.exe` queda bloqueado y el instalador falla (y revierte). Ciérrala antes de actualizar.

## Pendiente
- Probar la detección y la lectura EXIF con más referencias reales (submarino, interiores, móviles).
- Elegir la herramienta Guía sin guía activa crea una caja y marca el documento con cambios. Es necesario para mostrar los tiradores.
- La distorsión de lente no se corrige. Las fotos con gran angular muy distorsionado darán un ajuste menos preciso.
