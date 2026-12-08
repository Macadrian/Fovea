# Guía de uso de Fovea

[← Volver al inicio](../README.md)

- [Herramientas](#herramientas)
- [Ayudas para trabajar](#ayudas-para-trabajar)
- [Enviar a Blender](#enviar-a-blender)
- [Complemento de Blender](#complemento-de-blender)
- [Ajustes](#ajustes)
- [Idiomas](#idiomas)
- [Actualizaciones](#actualizaciones)

## Herramientas

Cada herramienta tiene su tecla, entre paréntesis. El orden es el de un trabajo normal.

### Abrir
Abre una imagen o un proyecto `.fspy` desde el menú, arrastrándolo a la ventana o desde **Recientes** en la pantalla de inicio. Cada documento se abre en su propia pestaña.

### Recortar (C) · opcional
Funciona como el recorte de un editor de imágenes:
- Arrastra los tiradores o el marco, o dibuja un marco nuevo por fuera.
- Elige una proporción: libre, original, 1:1, 4:3, 3:2, 16:9 o sus versiones verticales.
- **Intro** recorta y **Esc** restablece el marco.

Lo que queda fuera desaparece para todo lo demás (calibración, detección, medidas y Blender), y puntos y medidas se mueven con la imagen. La cámara no cambia: en Blender llega con un desplazamiento de objetivo. Mientras la sesión siga abierta puedes volver a Recortar para ampliar el recorte, o deshacerlo con Ctrl+Z. El proyecto guardado solo contiene la parte recortada.

### Calibrar (V)
Alinea las dos familias de guías con aristas paralelas de la foto.
- **Detectar perspectiva** propone las guías automáticamente, con un nivel de confianza y una vista previa. Puedes aplicarlas, intercambiarlas o descartarlas.
- El inspector permite elegir uno o dos puntos de fuga, los ejes y el punto principal (centro de la imagen, manual o desde un tercer punto de fuga).

### Comprobar (L)
Traza otras aristas de la foto y mira cuánto se desvían, en grados y en píxeles. En verde están dentro de la tolerancia (se cambia en Ajustes).

### Escala de escena
Indica una longitud conocida sobre un eje para trabajar en unidades reales. El ancla amarilla se puede colocar donde empiece esa arista, sin mover el origen. Para aristas que no están a la altura del suelo, usa el eje Z o mueve el origen a su altura.

### Guía (W)
Una caja o una rejilla (planos XY, YZ o ZX) para ver el espacio de la foto.
- Las flechas y el rombo central la mueven; los cuadrados de las caras cambian su tamaño (**Alt**: desde el centro).
- Al invertir o cambiar un eje, la guía no se mueve en la foto.

### Medir (M)
Mide distancias sobre el suelo o las paredes que pasan por el origen, y alturas (clic en la base y luego arriba).
- Un clic cerca del extremo de otra medida se engancha a él, para medir ancho, fondo y alto desde la misma esquina (**Mayús** lo evita).
- Arrastra un extremo para ajustarlo.
- Las medidas se guardan en el proyecto, se recalculan si cambias la calibración y se pueden **copiar** como texto para una hoja de cálculo.

### Cámara (I)
Muestra lo que se ha calculado:
- campos de visión, focal en mm según el sensor y equivalente de 35 mm;
- altura de la cámara, distancia al origen, inclinación y alabeo;
- un selector con 99 cámaras y los datos EXIF de la foto. Si la foto tiene EXIF, al abrirla se aplica su cámara.

### Enviar a Blender (Ctrl+B)
Ver [Enviar a Blender](#enviar-a-blender).

## Ayudas para trabajar

| Acción | Cómo |
|---|---|
| Precisión y lupa | Mantén **Mayús** mientras mueves cualquier punto |
| Zoom | Rueda del ratón, o + y − |
| Desplazar la vista | Botón central, o Espacio + arrastrar |
| Ajustar la imagen a la ventana | Ctrl+0 |
| Deshacer / rehacer | Ctrl+Z / Ctrl+Y (un arrastre cuenta como un paso) |
| Líneas de fuga y horizonte | P |
| Brillo de la foto | Barra superior (doble clic vuelve al 100 %); solo afecta a la vista |
| Guardar la vista como imagen | Vista › Guardar vista como imagen (PNG con guías y medidas) |
| Ver todos los atajos | F1 |

Si una foto de móvil está guardada girada (marca de orientación EXIF), Fovea te avisa de que la muestra tal como está guardada.

## Enviar a Blender

Desde **Archivo › Enviar a Blender**, **Ctrl+B** o el botón Blender de la barra superior.

- **A un archivo nuevo:** Fovea busca Blender (Archivos de programa, Steam o el programa asociado a `.blend`; también puedes elegir `blender.exe`), lo abre e importa el proyecto.
- **A un Blender abierto:** elige el archivo y una escena existente o una escena nueva. Reenviar a la misma escena actualiza la cámara, la guía y las medidas en lugar de duplicarlas.

Llegan la cámara con su objetivo en mm, la foto como fondo de cámara, la guía, las medidas, las unidades y la resolución (en Ajustes › Blender eliges qué se envía).

Si el proyecto tiene cambios sin guardar, se envía una copia que se guarda en `%APPDATA%\Fovea\Blender`.

Un Blender abierto con una versión anterior del complemento no aparece en la lista: actualiza el complemento.

## Complemento de Blender

El instalador lo puede instalar por ti. Si no, está en **Ayuda › Complemento de Blender**:
- **Blender 4.2 o posterior:** Edit › Preferences › Add-ons › Install from Disk, y elige el `.zip`.
- **Blender 2.93 a 4.1:** instálalo como add-on clásico desde el mismo menú.

En Blender tienes un panel **Fovea** en la barra lateral de la vista 3D, con los datos de la cámara, el control de la imagen de fondo (mostrar, opacidad, delante o detrás), **Recargar** y mostrar u ocultar la guía y las medidas. También importa proyectos desde **File › Import › Fovea project (.fspy)**.

## Ajustes

Con el engranaje de la barra superior o **Ctrl+,**. «Restaurar valores» vuelve a los predeterminados.

| Sección | Qué cambia |
|---|---|
| General | Idioma, escala de la interfaz, color de acento, letras de atajo en las herramientas, confirmar al cerrar pestañas sin guardar, buscar actualizaciones |
| Lienzo | Fondo, líneas de fuga, velocidad e inversión del zoom, precisión con Mayús, lupa y su aumento |
| Calibración | Valores para fotos nuevas (puntos de fuga, guía, unidad) y tolerancia de comprobación |
| Detección | Activar la detección automática, analizar al abrir una imagen y sensibilidad |
| Blender | Qué Blender usar, instalar el complemento y qué se envía |

Los ajustes se guardan en `%APPDATA%\Fovea`.

## Idiomas

Inglés, español, francés, alemán, portugués (Brasil), japonés y chino simplificado. Se cambia en Ajustes › General o en Vista › Idioma. La primera vez se usa el idioma del sistema.

## Actualizaciones

Fovea comprueba una vez al día si hay una versión nueva en [GitHub](https://github.com/Macadrian/Fovea/releases) (se puede desactivar en Ajustes › General) y **Ayuda › Buscar actualizaciones** lo hace en el momento. Si la hay, aparece en la barra de estado: **Instalar y reiniciar** la descarga, comprueba que no está dañada, cierra Fovea, la instala y lo vuelve a abrir. No se envía nada sobre ti ni sobre tus proyectos.
