# Flujo de trabajo del equipo

| Integrante | Rama inicial | Archivos y responsabilidades |
| --- | --- | --- |
| 1 · Frontend | `feat/frontend-alertas` | `frontend/src/App.jsx`, `components/` y `styles.css`. Interfaz, historial, estados visibles y accesibilidad. Usa el modo prueba durante el desarrollo. |
| 2 · Audio e IA | `feat/audio-gemini` | `frontend/public/audio-capture.js`, `frontend/src/audio/microphone.js` y `backend/src/gemini.js`. Captura, WAV, prompt y clasificación con muestras. |
| 3 · Integración | `feat/integracion` | `frontend/src/audio/useListening.js`, `detections.js`, `backend/src/server.js`, `vite.config.js` y `docs/`. HTTP, ciclo de escucha, errores, pruebas y documentación. Coordina alertas y vibración con el integrante 1. |

El contrato y el catálogo compartido se acuerdan al inicio. Si hay que cambiar sus campos o categorías, el integrante 3 coordina un PR con los cambios en todos los consumidores.

## Ramas y Pull Requests

1. Publica la base en `main` y crea cada rama desde allí con `git switch -c feat/<tarea>`.
2. Haz commits pequeños y abre un PR hacia `main` con lo que cambia, los pasos para reproducir la prueba y una captura si cambia la interfaz.
3. Pide revisión cruzada a quien consuma el módulo. Ejecuta `npm run build` y repite las pruebas afectadas. Revisa que el PR incluya el archivo de bloqueo cuando cambien dependencias y que no incluya archivos `.env` con claves.
4. Fusiona primero los ajustes de contrato acordados y después los PR de cada módulo a medida que pasen revisión. Tras cada fusión, actualiza las ramas desde `main` y repite la prueba de integración.
5. Mantén `main` ejecutable desde un checkout limpio con `npm ci`. Para la demo, ensaya desde `main` en el equipo que presentará.
