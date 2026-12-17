# Resuena

**Que cada sonido importante llegue a ti.**

Resuena facilita conversaciones entre personas sordas y oyentes, y ofrece herramientas para quienes se comunican sin habla oral. También convierte sonidos del entorno en alertas visuales y ofrece una primera lección de Lengua de Señas Peruana. El proyecto comenzó como un MVP para DevFest Lima 2026.

Clasifica alarmas de emergencia, timbres, bocinas, voces, golpes fuertes y sonidos ambientales. La detección puede fallar. Mantén activas tus alertas habituales.

## Estado actual

- **Conversar.** Escribe o elige una frase rápida y muéstrala en grande. También puedes leerla en voz alta si tu navegador admite síntesis de voz. **Leer lo que dicen** abre una sesión de transcripción con micrófono.
- **Sonidos.** Escucha con cuatro niveles de prioridad y contexto probable cuando hay indicios. El modo atención mantiene las alertas normales, altas y críticas pendientes hasta pulsar **Entendido**. El historial se abre desde esta sección.
- **Aprender LSP.** Practica saludos con un video de la PUCP y guarda tu avance en el navegador. La cámara experimental con MediaPipe Holistic está en una pantalla propia. Consulta [la evaluación y la preparación de datos](docs/lsp.md).
- **Ajustes.** Elige sonidos y avisos. Incluye accesos rápidos **Todos los sonidos** y **Solo esenciales**, persistencia, pantalla completa, vibración y acceso a la cuenta.
- **Pendiente de validar con el proveedor y un dispositivo físico:** clasificación y transcripción con una clave real, muestras consentidas y vibración en un equipo compatible.

## Ejecutar en la computadora de cada integrante

Requisitos: Node.js 22.12+ dentro de la rama 22, o Node.js 24+, y npm.

Cada integrante necesita una copia del proyecto. Si el repositorio es privado, primero debe tener acceso en GitHub. En Windows (PowerShell), macOS o Linux, abre una terminal y ejecuta:

```bash
git clone https://github.com/yadiraverasalinas-hub/resuena.git
cd resuena
npm ci
npm run dev
```

Si ya tienes el proyecto, abre la terminal en la carpeta que contiene `package.json` y empieza con `npm ci`. Si PowerShell bloquea `npm.ps1`, usa `npm.cmd ci` y `npm.cmd run dev`.

Mantén abierta la terminal y abre [Resuena en localhost](http://localhost:5173/resuena/) en esa misma computadora. Puedes empezar en **Conversar** sin micrófono ni cuenta. Para probar una alerta, abre **Sonidos**, deja seleccionado **Modo prueba** y pulsa **Activar escucha**. La primera alerta aparece en aproximadamente un segundo. Cada computadora tiene su propio servidor local y cada navegador guarda su historial.

Si la página no abre, revisa que Vite siga en ejecución y que el puerto 5173 esté libre. Para detener el servidor, pulsa `Ctrl+C` en su terminal.

## Probar con el micrófono

1. Copia `.env.example` a `.env` en la raíz. En PowerShell usa `Copy-Item .env.example .env`. En Bash usa `cp .env.example .env`.
2. Completa `GEMINI_API_KEY` en `.env`. Puedes ajustar `GEMINI_MODEL` a un modelo habilitado en tu proyecto que admita audio y salida JSON.
3. Deja Vite abierto. En una **segunda terminal**, desde la misma carpeta del proyecto, ejecuta `npm run dev:backend` (`npm.cmd run dev:backend` si PowerShell bloquea el script). El backend usa el puerto 3001 por defecto. Si cambias `PORT`, reinicia ambos procesos. Comprueba [el estado de la API](http://localhost:5173/api/health). `geminiConfigured: true` indica que el backend leyó una clave. La primera clasificación confirma si la clave y el modelo funcionan.
4. Selecciona **Micrófono**, pulsa **Activar escucha** y concede permiso. Usa localhost o HTTPS para la captura. Durante la escucha se envían fragmentos de 3 segundos a Gemini a través del backend. Usa sonidos de prueba y evita conversaciones privadas.
5. Pulsa **Detener escucha** para liberar el micrófono. El historial guarda hasta 100 detecciones en este navegador. Resuena guarda metadatos de las alertas y no almacena los fragmentos.

### Ensayar la demostración

1. En **Conversar**, elige una frase rápida, pulsa **Mostrar en grande** y vuelve al editor.
2. En **Sonidos**, activa **Modo atención** y pulsa **Activar escucha** con **Modo prueba** seleccionado. Espera el timbre simulado y deja la alerta pendiente.
3. Abre **Historial de sonidos**. Verifica que la alerta sigue pendiente y que aparece en el resumen. Pulsa **Entendido**.
4. Abre **Ajustes** y prueba **Solo esenciales** o **Aviso a pantalla completa**. Si minimizas el aviso, puedes revisarlo desde la sección **Por revisar**.

Para probar la transcripción, detén la escucha, abre **Conversar** y pulsa **Iniciar transcripción** con permiso de las personas presentes. Whisper Base se descarga la primera vez y transcribe en el dispositivo; no requiere backend ni clave. La captura usa procesamiento de voz del navegador y fragmentos de cinco segundos. El texto se mantiene en memoria durante la sesión de la pestaña. El navegador puede limitar la captura si se suspende la pestaña o se bloquea la pantalla.

Para ejecutar la compilación con Express en un solo proceso:

```bash
npm run build
npm start
```

Abre [la aplicación compilada](http://localhost:3001). Express escucha en localhost. Vite redirige las rutas `/api` durante el desarrollo.

## Estructura

```text
frontend/           React, interfaz, modo prueba y captura
backend/            Express y adaptador de Gemini
shared/             Catálogo JSON usado por frontend y backend
docs/
  architecture.md   Arquitectura y rutas de la API
  contract.json     Esquema JSON de solicitudes y respuestas
  team-workflow.md  Responsables, ramas y PR
  backlog.md        Tareas por prioridad y plan de nueve horas
.env.example        Variables del backend
```

## Trabajar en equipo

El frontend puede avanzar con el modo prueba. Quienes trabajan en audio, IA e integración pueden arrancar también el backend con su propio `.env` local. Git ignora ese archivo. Consulta las ramas y el proceso de revisión en [el flujo de trabajo](docs/team-workflow.md).
