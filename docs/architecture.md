# Arquitectura del MVP

React y Vite gestionan la interfaz, la sesión de escucha y el historial local. Express valida solicitudes, protege la clave y adapta la respuesta de Gemini al contrato de Resuena. El modo prueba produce el mismo formato de alerta desde el navegador. Un workspace de npm permite instalar todo desde la raíz con un solo archivo de bloqueo.

```text
Modo prueba ──────────────────────────────────────→ Alertas e historial
Micrófono → AudioWorklet → WAV → POST /api/classify → Express → Gemini
                                  { detection } ←── Express ← tipo
                                       └──────────→ Alertas e historial
```

## Captura y clasificación

- El navegador pide permiso al activar el modo micrófono. Web Audio API acumula fragmentos de 3 segundos y los codifica como WAV PCM mono de 16 bits. El audio del micrófono no se reproduce en los altavoces.
- El cliente mantiene una clasificación en curso y descarta nuevos fragmentos si aún espera la anterior. Así evita acumular una cola atrasada. Detener la escucha cancela la solicitud en curso y libera el micrófono. Audio que ya llegó a Gemini se pudo procesar antes de la cancelación.
- Express limita el tamaño del JSON, valida el WAV y aplica un tiempo máximo de 12 segundos a la consulta. El modelo elige una categoría o `none`. Express crea el identificador, la fecha y la prioridad a partir del catálogo compartido.
- Si un fragmento no contiene un sonido reconocible, la API responde con `detection: null` y el historial permanece igual. Ante un error de captura o API se detiene la escucha y se muestra el mensaje.
- El frontend guarda como máximo 30 alertas en `localStorage`. Las alertas reales de prioridad alta intentan vibrar cuando el navegador y el dispositivo lo permiten. El aviso visual siempre está disponible en la interfaz.

## API

Los esquemas del [contrato JSON](contract.json) están en `$defs`. Vite envía las solicitudes `/api` al backend. Express sirve la interfaz compilada desde el mismo origen.

| Método y ruta | Solicitud | Resultado |
| --- | --- | --- |
| `GET /api/health` | Sin cuerpo | `200` con `status` y `geminiConfigured`. Indica presencia de clave, no su validez. |
| `POST /api/classify` | JSON `ClassifyRequest`. Base64 sin prefijo de URL de datos. | `200` con `ClassifyResponse`. El esquema acepta alertas simuladas para su uso en React. La API emite `source: "gemini"`. |

```json
{
  "detection": {
    "id": "d29150ab-32b1-4f42-8ec4-f3e643065531",
    "type": "doorbell",
    "label": "Timbre de puerta",
    "priority": "medium",
    "detectedAt": "2026-12-12T02:00:00.000Z",
    "source": "gemini"
  }
}
```

Cada detección incluye tipo, etiqueta, prioridad, fecha UTC y origen. El cliente convierte la fecha a la hora del dispositivo. El adaptador de Gemini consume únicamente un objeto con `type` y acepta también `none`.

| Código HTTP | Error |
| --- | --- |
| 400 | `INVALID_JSON` o `INVALID_AUDIO` |
| 413 | `PAYLOAD_TOO_LARGE` |
| 415 | `INVALID_CONTENT_TYPE` |
| 502 | `CLASSIFICATION_FAILED` |
| 503 | `GEMINI_NOT_CONFIGURED` |
| 504 | `CLASSIFICATION_TIMEOUT` |

La clave se lee de `.env` en Express y se envía mediante cabecera al proveedor. Resuena no guarda, registra ni transcribe el audio. El proceso escucha en localhost para la demo. Si se publica el clasificador, proteger el acceso y limitar el consumo de cuota son tareas previas a la exposición.

El modelo predeterminado es Gemini 3.5 Flash-Lite. [Ficha del modelo](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite).

Referencias de integración. [Audio en Gemini](https://ai.google.dev/gemini-api/docs/audio), [salida estructurada en Gemini](https://ai.google.dev/gemini-api/docs/structured-output).
