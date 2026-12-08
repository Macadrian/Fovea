# Fovea

**Calcula la cámara de una foto para modelar encima en Blender.**
Alinea unas guías con las aristas de la foto, comprueba el resultado, mide en unidades reales y envía cámara, imagen y medidas a Blender con un clic.

### [⬇ Descargar Fovea para Windows](https://github.com/Macadrian/Fovea/releases/latest/download/Fovea-Setup.exe)

Windows 10 u 11 · gratuito y de código abierto · [todas las versiones](https://github.com/Macadrian/Fovea/releases)

---

## Instalar

1. Descarga y abre `Fovea-Setup.exe`.
2. Sigue el asistente. No necesita permisos de administrador.
3. Si tienes Blender (2.93 o posterior), deja marcada la opción **Instalar el complemento de Blender**.

Si Windows muestra «Windows protegió su PC», pulsa **Más información › Ejecutar de todas formas**. Pasa con los programas que aún no están firmados.

Fovea se actualiza sola: cuando hay una versión nueva aparece un aviso en la barra de estado.

## Primeros pasos

1. **Abre una foto** (o arrástrala a la ventana). También abre proyectos `.fspy`.
2. **Calibra (V):** coloca cada pareja de guías sobre dos aristas paralelas de una misma dirección; por ejemplo, una pareja a lo largo de una mesa y la otra a lo ancho. **Detectar perspectiva** lo intenta automáticamente.
3. **Comprueba (L):** traza otras aristas; en verde están bien alineadas.
4. **Da escala:** en *Escala de escena*, indica una longitud conocida para trabajar en metros o centímetros.
5. **Mide (M)** distancias y alturas sobre la foto, si te hace falta.
6. **Envía a Blender (Ctrl+B):** a un archivo nuevo o a un Blender abierto. Llegan la cámara, la foto de fondo, la guía y las medidas.

Pulsa **F1** para ver todos los atajos. Con **Mayús** mueves los puntos con precisión y aparece una lupa.

## Más información

| | |
|---|---|
| [Guía de uso](docs/GUIA.md) | Todas las herramientas, Enviar a Blender, ajustes e idiomas |
| [Novedades](docs/NOVEDADES.md) | Qué cambia respecto a fSpy y en cada versión |
| [Desarrollo](docs/DESARROLLO.md) | Compilar, probar y publicar versiones |
| [Distribución](docs/DISTRIBUCION.md) | Plataformas (Windows, Linux, macOS) y actualizaciones |

## Créditos y licencia

Fovea es un proyecto independiente basado en [fSpy](https://fspy.io) de Per Gantelius ([código](https://github.com/stuffmatic/fSpy)). Sus proyectos `.fspy` siguen siendo compatibles con fSpy. La foto de la pantalla de carga es la del proyecto de ejemplo de fSpy.

Software libre bajo la licencia [GNU GPL v3](LICENSE).
