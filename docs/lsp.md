# Módulo de Lengua de Señas Peruana

## Alcance actual

La sección **Conocimiento LSP** permite activar y detener una vista previa de la cámara frontal. El permiso se solicita solo tras pulsar el botón; no se captura audio, no se guarda video y no se envía contenido al servidor. Al salir de la sección, se liberan las pistas de cámara.

La vista previa no reconoce ni traduce señas. El detector, el modelo temporal y el motor de traducción todavía no están integrados. La interfaz indica estas etapas como pendientes para no presentar una predicción simulada como resultado real.

## Arquitectura objetivo

1. Capturar video en vivo en el navegador con permiso explícito.
2. Ejecutar MediaPipe Holistic para extraer landmarks de cara, pose y ambas manos. Evaluar la configuración de landmarks faciales refinados según el dispositivo y el nivel de detalle requerido.
3. Normalizar secuencias de landmarks y alimentar un modelo temporal (por ejemplo, GRU, LSTM o TCN) entrenado para vocabulario LSP.
4. Convertir las etiquetas/glosas predichas a frases en español. La síntesis de voz puede añadirse después como opción activada por la persona.

Los landmarks reducen la necesidad de entrenar un detector visual desde cero, pero no resuelven el reconocimiento de señas: hace falta recopilar datos representativos, definir las etiquetas y validar un modelo temporal.

## Dataset: requisitos para empezar

- Definir primero un vocabulario acotado y útil; cada clase debe tener una etiqueta/glosa LSP y una traducción española revisada por personas con conocimiento de LSP.
- Grabar varias repeticiones por seña y por persona, incluyendo variación natural de velocidad, orientación, distancia, iluminación y lateralidad. Incorporar pausas y transiciones para medir falsos positivos.
- Obtener consentimiento informado para grabar, procesar y usar las muestras. Rostro y manos pueden identificar a las personas; especificar acceso, retención, eliminación y si se conservará video o solo landmarks.
- Anotar inicio y fin de cada seña, clase, variante y condiciones relevantes. Mantener metadatos separados de los archivos identificables.
- Separar entrenamiento, validación y prueba por persona signante, no por clips aleatorios, para medir generalización a personas no vistas. Registrar métricas por clase y confusiones.
- Revisar vocabulario y variación regional con participantes de la comunidad sorda peruana. No asumir que una traducción palabra por palabra produce una frase natural en español.

No se ha incorporado ni seleccionado un dataset en esta versión. Antes de entrenar, confirmar sus permisos, calidad de anotaciones y adecuación a LSP; no mezclar corpus de otras lenguas de señas como si fueran intercambiables.
