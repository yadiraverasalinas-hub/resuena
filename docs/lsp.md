# Módulo de Lengua de Señas Peruana

## Alcance actual

La sección **Conocimiento LSP** permite activar una vista previa de la cámara frontal y, tras una acción aparte, detectar puntos clave con MediaPipe Holistic. El permiso se solicita solo tras pulsar el botón; no se captura audio, no se guarda video ni landmarks y no se envía contenido de cámara al servidor. Al salir de la sección, se liberan las pistas de cámara.

La primera detección descarga el modelo Holistic de aproximadamente 13 MB y los recursos WebAssembly desde Google y jsDelivr; requiere conexión a internet. Los fotogramas se procesan en el navegador, a un máximo aproximado de 10 por segundo, y el overlay muestra rostro, pose y manos. El navegador debe soportar cámara y WebGL para el delegate GPU utilizado.

La detección de landmarks no reconoce ni traduce señas. El modelo temporal LSP y el motor de traducción todavía no están integrados. La interfaz mantiene esas etapas como pendientes para no presentar una predicción simulada como resultado real.

## Datasets LSP identificados

| Dataset | Contenido publicado | Licencia y acceso | Uso recomendado |
| --- | --- | --- | --- |
| [PUCP-DGI156 / PeruSIL](https://datos.pucp.edu.pe/dataset.xhtml?persistentId=hdl:20.500.12534/OJYYYS) | Videos originales y segmentados, subtítulos SRT, keypoints de 27 puntos y metadatos de videos/participantes. El portal lista `Videos.tar` (~1.0 GB), `Keypoints.tar` (~690 MB) y `SRT.tar` (~192 KB). | CC0 1.0; archivos públicos. | Candidato para un piloto de investigación. Primero revisar el esquema de los 27 puntos, el alineamiento temporal y las etiquetas. No asumir que esos puntos son equivalentes a la salida actual de Holistic (553 landmarks). |
| [PUCP 305 glosas](https://datos.pucp.edu.pe/dataset.xhtml?persistentId=hdl:20.500.12534/JU4OLG) | Videos y anotaciones ELAN de glosas LSP y oraciones de ejemplo. Archivo ZIP de ~2.88 GB. | CC BY-NC 4.0; el registro indica solo investigación y actualmente solicita acceso. | No usar ni redistribuir sin solicitar acceso y validar que el propósito y los derivados cumplan las condiciones no comerciales. |
| [VideoLSP10](https://github.com/videoLSP/VideoLSP10) | 600 videos de 10 frases cotidianas, 25 participantes; RGB, profundidad y esqueletos capturados con Kinect v1. | CC BY-NC 4.0; descarga publicada por el repositorio. | Referencia académica; sensor y esquema de 10 puntos difieren de la webcam y Holistic actuales. |

El primer candidato elegido para estudiar la compatibilidad es PUCP-DGI156 por su licencia CC0 y porque publica videos segmentados, subtítulos y landmarks. Hay una copia local, pero no se integró a la app ni se entrenó un modelo con ella. La licencia abierta tampoco sustituye revisar la procedencia de las muestras, el consentimiento aplicable y la calidad de las anotaciones.

El siguiente trabajo para ese piloto es resolver las 30 referencias de landmarks faltantes, inspeccionar las anotaciones/segmentación y documentar el formato de keypoints antes de decidir un adaptador. No poner videos, keypoints ni datos de participantes en Git; mantener el corpus local y separado del cliente web. Si el esquema de 27 puntos no puede alinearse de forma defendible con la entrada en vivo, extraer landmarks consistentes de los segmentos de video bajo las condiciones de uso del dataset.

El artículo asociado de [PeruSIL](https://aclanthology.org/2022.signlang-1.1/) explica que la primera versión de anotaciones fue producida por voluntarios oyentes con conocimiento intermedio, guiados por el audio, y señala que debería revisarse con signantes nativos. Por eso las etiquetas deben validarse con personas usuarias competentes de LSP antes de evaluar o publicar resultados de traducción.

### Inventario de la copia local

La copia local disponible al revisar el workspace contiene un índice de 506 glosas y 2,311 instancias; el soporte por glosa va de 1 a 72 instancias y 240 glosas tienen una sola. El archivo comprimido de keypoints contiene 2,281 archivos `.pkl`: 2,281 referencias del índice coinciden por nombre, mientras que 30 no tienen un archivo correspondiente en ese archivo comprimido. Los subtítulos incluyen pistas de oración, seña y puntuación de voz.

Esto no respalda todavía un clasificador fiable de 506 glosas. Para un piloto se debe elegir un vocabulario pequeño con suficientes ejemplos y signantes, resolver las referencias faltantes, e informar el rendimiento por glosa y por persona. No se extrajeron videos ni keypoints y no se entrenó un modelo. Los archivos `.pkl` son serialización ejecutable de Python: no se deben abrir con `pickle.load` desde fuentes externas sin validación y aislamiento. La carpeta local `datasets/` queda ignorada por Git para evitar subir por accidente el corpus o los datos de participantes.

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
