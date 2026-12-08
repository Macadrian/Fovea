# Novedades

[← Volver al inicio](../README.md)

## 1.0.1

- **Novedades:** tras actualizar a una versión con cambios importantes, Fovea se abre con un panel que los presenta. Se puede volver a abrir desde Ayuda › Novedades.
- **Actualizaciones más limpias:** actualizar o desinstalar ya no deja una copia de 57 MB del instalador en la carpeta temporal de Windows; las copias de versiones anteriores se borran la próxima vez que se ejecuta el instalador.
- La barra de estado muestra la versión instalada.

## 1.0.0 · primera versión de Fovea

Fovea parte de fSpy 1.0.4 y conserva todas sus funciones: uno y dos puntos de fuga, horizonte, punto principal manual o desde un tercer punto, modo rectángulo, guías 3D, presets de cámara, parámetros con copia, exportar JSON e imagen, recientes, arrastrar y soltar y la línea de comandos. Los proyectos `.fspy` son compatibles en los dos sentidos.

### Herramientas nuevas
- **Recortar (C):** recorta la referencia de verdad, conservando la cámara.
- **Medir (M):** distancias y alturas en unidades reales, con extremos que se enganchan y se pueden arrastrar, y copia como texto.
- **Detectar perspectiva:** propone las guías automáticamente (en escenas de prueba acierta 28 de 40, frente a 1 del detector original).
- **Comprobar (L)** con tolerancia configurable, **líneas de fuga (P)**, **brillo** de la referencia, **zoom y desplazamiento**, **deshacer y rehacer**, **guardar la vista como imagen** y **panel de atajos (F1)**.
- **Precisión con Mayús y lupa** en todas las herramientas que mueven puntos.

### Calibración y escena
- **Guía (W)** en una sola herramienta para mover y redimensionar; se conserva en la foto al invertir o cambiar ejes y al cambiar la escala.
- **Escala de escena con ancla libre:** la arista conocida puede empezar donde quieras, sin mover el origen.
- **Cámara:** altura, distancia, inclinación y alabeo; base de datos de 99 cámaras (antes 26), con cine, móviles y drones; corrige el sensor Micro Four Thirds (17,3 × 13 mm).
- **EXIF:** lee marca, modelo, objetivo y focal de las JPEG y propone la cámara.
- El modo del punto principal y la focal del modo de un punto de fuga ya están a la vista en el inspector.

### Blender
- **Enviar a Blender (Ctrl+B)** a un archivo nuevo o a un Blender abierto, en una escena existente o nueva.
- **Complemento 1.0.0:** objetivo en mm con el sensor del proyecto, campo de visión correcto en fotos verticales, caja o rejillas, medidas como aristas con su longitud, escala y resolución opcionales y panel lateral Fovea con Recargar. Se instala como extensión (Blender 4.2+) o como add-on clásico (desde 2.93).

### Interfaz
- Ventana sin marco con barra de título oscura propia, **pestañas** con el nombre del archivo y **Recientes** en la pantalla de inicio.
- **Siete idiomas:** inglés, español, francés, alemán, portugués (Brasil), japonés y chino simplificado.
- **Ajustes por secciones:** General, Lienzo, Calibración, Detección y Blender.
- Aviso cuando una foto de móvil está guardada girada (EXIF).

### Instalación, actualizaciones y rendimiento
- **Instalador** con asistente: ubicación, accesos directos, abrir los `.fspy` con Fovea e instalar el complemento de Blender. No necesita permisos de administrador.
- **Actualizaciones** desde la propia app, con comprobación de la descarga (SHA-256).
- **Rendimiento:** mover puntos es más fluido (cada movimiento pasa de unos 31 ms a unos 20 ms) y las imágenes de pestañas cerradas se liberan de memoria. Abrir una segunda ventana es mucho más rápido.
