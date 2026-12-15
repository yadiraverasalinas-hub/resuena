# Módulo de Lengua de Señas Peruana

## Alcance actual

La sección **Conocimiento LSP** permite activar una vista previa de la cámara frontal y, tras una acción aparte, detectar puntos clave con MediaPipe Holistic. El permiso se solicita solo tras pulsar el botón; no se captura audio, no se guarda video ni landmarks y no se envía contenido de cámara al servidor. Al salir de la sección, se liberan las pistas de cámara.

La primera detección descarga el modelo Holistic de aproximadamente 13 MB y los recursos WebAssembly desde Google y jsDelivr; requiere conexión a internet. Los fotogramas se procesan en el navegador, a un máximo aproximado de 10 por segundo, y el overlay muestra rostro, pose y manos. El navegador debe soportar cámara y WebGL para el delegate GPU utilizado.

La detección de landmarks no reconoce ni traduce señas. Hay un clasificador piloto offline de siete glosas, pero aún no está integrado a la cámara: su exactitud en DGI156 es 43,1 % y no es suficiente para mostrar predicciones en vivo. El motor de traducción tampoco está integrado.

La vista frontal se refleja para que se sienta como un espejo. MediaPipe recibe el fotograma original sin reflejar; el overlay transforma sus coordenadas una sola vez para alinearlas con la vista reflejada. El contenedor adopta la proporción real del video para evitar desalineación por recorte en cámaras de laptop.

## Datasets LSP identificados

| Dataset | Contenido publicado | Licencia y acceso | Uso recomendado |
| --- | --- | --- | --- |
| [Aprendo En Casa 2020 / PeruSIL](https://datos.pucp.edu.pe/dataset.xhtml?persistentId=hdl:20.500.12534/HDOAGH) | Dos grabaciones de intérpretes, clips segmentados, índice de glosas, subtítulos y landmarks. | CC0 1.0; copia local en `datasets/`. | Datos usados para la primera prueba de entrenamiento. |
| [PUCP-DGI156 / PeruSIL](https://datos.pucp.edu.pe/dataset.xhtml?persistentId=hdl:20.500.12534/OJYYYS) | Videos originales y segmentados, subtítulos SRT, keypoints de 27 puntos y metadatos de videos/participantes. El portal lista `Videos.tar` (~1.0 GB), `Keypoints.tar` (~690 MB) y `SRT.tar` (~192 KB). | CC0 1.0; archivos públicos. | Candidato para un piloto de investigación. Primero revisar el esquema de los 27 puntos, el alineamiento temporal y las etiquetas. No asumir que esos puntos son equivalentes a la salida actual de Holistic (553 landmarks). |
| [PUCP 305 glosas](https://datos.pucp.edu.pe/dataset.xhtml?persistentId=hdl:20.500.12534/JU4OLG) | Videos y anotaciones ELAN de glosas LSP y oraciones de ejemplo. Archivo ZIP de ~2.88 GB. | CC BY-NC 4.0; el registro indica solo investigación y actualmente solicita acceso. | No usar ni redistribuir sin solicitar acceso y validar que el propósito y los derivados cumplan las condiciones no comerciales. |
| [VideoLSP10](https://github.com/videoLSP/VideoLSP10) | 600 videos de 10 frases cotidianas, 25 participantes; RGB, profundidad y esqueletos capturados con Kinect v1. | CC BY-NC 4.0; descarga publicada por el repositorio. | Referencia académica; sensor y esquema de 10 puntos difieren de la webcam y Holistic actuales. |

Las anotaciones de Aprendo En Casa fueron producidas por voluntarios con conocimiento intermedio de LSP, guiados por el audio. El estudio plantea revisarlas con signantes nativos. [Artículo de PeruSIL](https://aclanthology.org/2022.signlang-1.1/)

### Inventario de la copia local

La copia local disponible al revisar el workspace contiene un índice de 506 glosas y 2,311 instancias; el soporte por glosa va de 1 a 72 instancias y 240 glosas tienen una sola. El archivo comprimido de keypoints contiene 2,281 archivos `.pkl`: 2,281 referencias del índice coinciden por nombre, mientras que 30 no tienen un archivo correspondiente en ese archivo comprimido. Los subtítulos incluyen pistas de oración, seña y puntuación de voz.

Se verificó que el índice, los videos, los subtítulos y el comprimido de landmarks coinciden con los MD5 de **Aprendo En Casa 2020**. Los landmarks de esos clips tienen 33 puntos de pose, 21 por mano y 468 de rostro, en coordenadas X/Y. El índice usa `signer_id=-1` en todos los clips, por lo que la unidad de evaluación disponible es la grabación fuente.

### Primer entrenamiento

Ejecutar desde la raíz del repositorio con Python 3, NumPy y el `tar` de libarchive (el incluido en Windows 11). Si falta NumPy, instalarlo con `python -m pip install numpy`.

```powershell
python -X utf8 ml/lsp/train.py
```

El script lee el archivo RAR sin extraer archivos a disco. Limita los opcodes de pickle a contenedores y datos básicos y bloquea la resolución de objetos y funciones. El modelo usa siete puntos de pose y las dos manos a lo largo de 12 fotogramas remuestreados. Las coordenadas se normalizan con los hombros y una máscara indica qué puntos estaban visibles.

El vocabulario inicial es **bien, cómo, no, sí, tú, ver, yo**. Las 30 referencias faltantes quedan fuera de esas siete glosas. De 264 clips seleccionados, 263 pasaron los controles de calidad. La evaluación entrenó con una grabación y probó con la otra en ambos sentidos. Obtuvo **17,1 % de exactitud** y **0,156 de F1 macro**. El modelo guardado se ajustó con los 263 clips después de calcular esas métricas.

- `datasets/lsp-baseline/model.json` contiene los parámetros del clasificador y el esquema de entrada.
- `datasets/lsp-baseline/report.json` contiene las métricas por grabación y glosa, y las matrices de confusión.

### Entrenamiento con PUCP-DGI156

Se añadieron `SRT.tar`, `Keypoints.tar` y `recordings.tab` en `datasets/pucp-dgi156/`. Los dos TAR coinciden con los MD5 publicados. La tabla relaciona 27 grabaciones con 17 identificadores de participante. Los subtítulos tienen 4.092 anotaciones. Para las siete glosas del piloto, los recuentos de clips de landmarks coinciden con 229 anotaciones por grabación y etiqueta completa. De esos clips, 225 pasaron los controles de calidad. El emparejamiento se basa en los nombres y recuentos del corpus. La verificación lingüística de cada clip y sus variantes sigue pendiente. [PUCP-DGI156](https://datos.pucp.edu.pe/dataset.xhtml?persistentId=hdl:20.500.12534/OJYYYS)

```powershell
python -X utf8 ml/lsp/train.py --dgi datasets/pucp-dgi156
```

La evaluación usa los mismos 225 clips de DGI156 en ambos casos. El entrenamiento combinado reserva a un participante completo de DGI156 por turno y usa Aprendo En Casa más los demás participantes para ajustar el modelo.

| Datos de entrenamiento | Exactitud en DGI156 | F1 macro |
| --- | ---: | ---: |
| Aprendo En Casa | 35,1 % | 0,273 |
| Aprendo En Casa + DGI156 | 43,1 % | 0,339 |

El modelo combinado queda en `datasets/lsp-pilot/model.json` y su reporte en `datasets/lsp-pilot/report.json`. El artefacto final se ajustó con los 488 clips después de calcular las métricas.

Antes de usar la cámara para reconocer señas, hay que usar el mismo extractor de landmarks en entrenamiento y en vivo, y probar pausas, movimientos fuera del vocabulario y señas sin recortar. Los datos originales y las salidas del entrenamiento permanecen en `datasets/`, que Git ignora.

## Arquitectura objetivo

1. Capturar video en vivo en el navegador con permiso explícito.
2. Ejecutar MediaPipe Holistic para extraer landmarks de cara, pose y ambas manos. La implementación actual usa el paquete `@mediapipe/tasks-vision` y el modelo Holistic oficial.
3. Normalizar secuencias de landmarks y alimentar un modelo temporal (por ejemplo, GRU, LSTM o TCN) entrenado para vocabulario LSP.
4. Convertir las etiquetas/glosas predichas a frases en español. La síntesis de voz puede añadirse después como opción activada por la persona.

Los landmarks reducen la necesidad de entrenar un detector visual desde cero, pero no resuelven el reconocimiento de señas: hace falta recopilar datos representativos, definir las etiquetas y validar un modelo temporal. Consulta la [guía Web oficial de Holistic Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/holistic_landmarker/web_js).

## Dataset: controles de preparación y evaluación

- Definir primero un vocabulario acotado y útil; cada clase debe tener una etiqueta/glosa LSP y una traducción española revisada por personas con conocimiento de LSP.
- Grabar varias repeticiones por seña y por persona, incluyendo variación natural de velocidad, orientación, distancia, iluminación y lateralidad. Incorporar pausas y transiciones para medir falsos positivos.
- Para nuevas muestras, obtener consentimiento informado para grabar, procesar y usar los datos. Rostro y manos pueden identificar a las personas; especificar acceso, retención, eliminación y si se conservará video o solo landmarks.
- Anotar inicio y fin de cada seña, clase, variante y condiciones relevantes. Mantener metadatos separados de los archivos identificables.
- Separar entrenamiento, validación y prueba por persona signante, no por clips aleatorios, para medir generalización a personas no vistas. Registrar métricas por clase y confusiones.
- Revisar vocabulario y variación regional con participantes de la comunidad sorda peruana. No asumir que una traducción palabra por palabra produce una frase natural en español.

No mezclar corpus de otras lenguas de señas como si fueran intercambiables. Un resultado experimental con vocabulario acotado no debe describirse como traducción general de LSP.
