# Módulo de Lengua de Señas Peruana

## Alcance actual

La sección **Conocimiento LSP** permite activar una vista previa de la cámara frontal y, tras una acción aparte, detectar puntos clave con MediaPipe Holistic. El permiso se solicita solo tras pulsar el botón; no se captura audio, no se guarda video ni landmarks y no se envía contenido de cámara al servidor. Al salir de la sección, se liberan las pistas de cámara.

La primera detección descarga el modelo Holistic de aproximadamente 13 MB y los recursos WebAssembly desde Google y jsDelivr; requiere conexión a internet. Los fotogramas se procesan en el navegador, a un máximo aproximado de 10 por segundo, y el overlay muestra rostro, pose y manos. El navegador debe soportar cámara y WebGL para el delegate GPU utilizado.

La detección de landmarks no reconoce ni traduce señas. El modelo temporal LSP y el motor de traducción todavía no están integrados. La interfaz mantiene esas etapas como pendientes para no presentar una predicción simulada como resultado real.

## Arquitectura objetivo

1. Capturar video en vivo en el navegador con permiso explícito.
2. Ejecutar MediaPipe Holistic para extraer landmarks de cara, pose y ambas manos. La implementación actual usa el paquete `@mediapipe/tasks-vision` y el modelo Holistic oficial.
3. Normalizar secuencias de landmarks y alimentar un modelo temporal (por ejemplo, GRU, LSTM o TCN) entrenado para vocabulario LSP.
4. Convertir las etiquetas/glosas predichas a frases en español. La síntesis de voz puede añadirse después como opción activada por la persona.

Los landmarks reducen la necesidad de entrenar un detector visual desde cero, pero no resuelven el reconocimiento de señas: hace falta recopilar datos representativos, definir las etiquetas y validar un modelo temporal. Consulta la [guía Web oficial de Holistic Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/holistic_landmarker/web_js).

## Dataset: requisitos para empezar

- Definir primero un vocabulario acotado y útil; cada clase debe tener una etiqueta/glosa LSP y una traducción española revisada por personas con conocimiento de LSP.
- Grabar varias repeticiones por seña y por persona, incluyendo variación natural de velocidad, orientación, distancia, iluminación y lateralidad. Incorporar pausas y transiciones para medir falsos positivos.
- Obtener consentimiento informado para grabar, procesar y usar las muestras. Rostro y manos pueden identificar a las personas; especificar acceso, retención, eliminación y si se conservará video o solo landmarks.
- Anotar inicio y fin de cada seña, clase, variante y condiciones relevantes. Mantener metadatos separados de los archivos identificables.
- Separar entrenamiento, validación y prueba por persona signante, no por clips aleatorios, para medir generalización a personas no vistas. Registrar métricas por clase y confusiones.
- Revisar vocabulario y variación regional con participantes de la comunidad sorda peruana. No asumir que una traducción palabra por palabra produce una frase natural en español.

No se ha incorporado ni seleccionado un dataset en esta versión. Antes de entrenar, confirmar sus permisos, calidad de anotaciones y adecuación a LSP; no mezclar corpus de otras lenguas de señas como si fueran intercambiables.
