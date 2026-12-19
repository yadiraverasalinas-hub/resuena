# Arquitectura del MVP

React y Vite gestionan la interfaz, la sesión de escucha y el historial local. Express valida solicitudes, protege la clave y adapta la respuesta de Gemini al contrato de Resuena. El modo prueba produce el mismo formato de alerta desde el navegador. Un workspace de npm permite instalar todo desde la raíz con un solo archivo de bloqueo.

```text
Modo prueba ──────────────────────────────────────→ Alertas e historial
Micrófono → AudioWorklet → WAV → POST /api/classify → Express → Gemini
                                  { detection } ←── Express ← tipo
                                       └──────────→ Alertas e historial
```

## Captura y clasificación

- El navegador pide permiso al activar el modo micrófono. Web Audio API acumula fragmentos de 3 segundos para clasificar y de 5 segundos para transcribir, codificados como WAV PCM mono de 16 bits. En transcripción se activa el procesamiento de voz del navegador. El audio del micrófono no se reproduce en los altavoces.
- El cliente mantiene una solicitud de audio en curso y descarta fragmentos mientras espera. La transcripción local usa Whisper Base cuantizado a 8 bits en WebAssembly y avisa si se omitió algún fragmento; la primera carga descarga el modelo. Detener una sesión cancela el procesamiento en curso y libera el micrófono. Audio que ya llegó a Gemini se pudo procesar antes de la cancelación.
- Express limita el tamaño del JSON, valida el WAV y aplica un tiempo máximo de 12 segundos. En clasificación, el modelo elige una categoría seleccionada o `none`. Express asigna identificador, fecha y prioridad. Valida las interpretaciones contra el catálogo de contextos y limita la estimación de duración a la longitud del fragmento.
- Si un fragmento no contiene un sonido reconocible, la API responde con `detection: null`. Los duplicados inmediatos de una categoría se agrupan. Ante un error de captura o API se detiene la sesión y se muestra el mensaje.
- El navegador guarda preferencias y hasta 100 detecciones en `localStorage`. Cuando corresponde, una alerta queda pendiente hasta que se pulse **Entendido**. Se priorizan primero las críticas y se conserva una pendiente por categoría y origen. El resumen cuenta las detecciones guardadas que coinciden con los filtros.
- La escucha acústica usa fragmentos mono superpuestos de 2.5 segundos, normaliza el audio a 16 kHz y descarta tramos sin nivel suficiente antes de enviarlos a Gemini. Las instrucciones separan claramente alarmas, bocinas, impactos, timbres, voz y ambiente para reducir falsas alertas.
- Las alertas reales críticas y altas pueden vibrar cuando la opción está habilitada y el dispositivo lo permite. La pantalla completa ocupa la ventana de Resuena. La escucha continúa al navegar dentro de la aplicación y depende de que el navegador mantenga activa la pestaña.

## API

Los esquemas del [contrato JSON](contract.json) están en `$defs`. Vite envía las solicitudes `/api` al backend. Express sirve la interfaz compilada desde el mismo origen.

| Método y ruta | Solicitud | Resultado |
| --- | --- | --- |
| `GET /api/health` | Sin cuerpo | `200` con `status` y `geminiConfigured`. Indica presencia de clave, no su validez. |
| `POST /api/classify` | JSON `ClassifyRequest`. Base64 sin prefijo de URL de datos. | `200` con `ClassifyResponse`. El esquema acepta alertas simuladas para su uso en React. La API emite `source: "gemini"`. |
| `POST /api/transcribe` | Mismo WAV en Base64. Se llama desde una sesión explícita de transcripción. | `200` con `TranscriptionResponse`. Devuelve turnos por fragmento y usa voz `0` cuando no puede distinguirla. |

```json
{
  "detection": {
    "id": "d29150ab-32b1-4f42-8ec4-f3e643065531",
    "type": "doorbell",
    "label": "Timbre de puerta",
    "priority": "normal",
    "detectedAt": "2026-12-12T02:00:00.000Z",
    "source": "gemini",
    "durationMs": 900,
    "context": "door_activity",
    "confidence": "medium"
  }
}
```

Cada detección incluye tipo, etiqueta, prioridad, fecha UTC y origen. El cliente convierte la fecha a la hora del dispositivo. El contexto es una inferencia cualitativa y su confianza es una apreciación del modelo. El contexto, la confianza y la duración pueden venir como `null`.

| Código HTTP | Error |
| --- | --- |
| 400 | `INVALID_JSON`, `INVALID_AUDIO` o `INVALID_SOUND_TYPES` |
| 413 | `PAYLOAD_TOO_LARGE` |
| 415 | `INVALID_CONTENT_TYPE` |
| 401 | `AUTH_REQUIRED` cuando falta una sesión válida |
| 429 | `RATE_LIMITED` al superar 30 solicitudes de audio por minuto por cuenta |
| 502 | `CLASSIFICATION_FAILED` |
| 503 | `GEMINI_NOT_CONFIGURED` o `AUTH_NOT_CONFIGURED` |
| 504 | `CLASSIFICATION_TIMEOUT` |

La clave se lee del entorno de Express y se envía mediante cabecera al proveedor. Resuena no guarda ni registra audio. La transcripción requiere una sesión separada de la escucha y el texto queda en memoria de la pestaña.

En local, Express escucha en localhost. En Render escucha en `0.0.0.0` y usa el `PORT` del servicio. `render.yaml` configura un servicio Node desde la raíz y comprueba `/api/health`. En Render, `CORS_ORIGIN` debe ser el origen del sitio de Pages y `FIREBASE_PROJECT_ID` debe coincidir con `VITE_FIREBASE_PROJECT_ID` del frontend. Los endpoints de audio verifican el token de Firebase antes de procesar la solicitud. El límite de 30 solicitudes por minuto por cuenta se mantiene en memoria de cada instancia. El endpoint de estado sigue disponible aunque falte la configuración de IA.

El modelo predeterminado es Gemini 3.5 Flash-Lite. [Ficha del modelo](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite).

Referencias de integración. [Audio en Gemini](https://ai.google.dev/gemini-api/docs/audio), [salida estructurada en Gemini](https://ai.google.dev/gemini-api/docs/structured-output).
