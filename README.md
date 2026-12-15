# Resuena

**Que cada sonido importante llegue a ti.**

Resuena convierte sonidos del entorno en alertas visuales. Su nombre viene de «resonar» y expresa dos ideas: que el sonido pueda llegar a ti aunque no lo escuches y que el proyecto tenga eco en la comunidad. MVP para DevFest Lima 2026.

Clasifica alarmas de emergencia, timbres, bocinas, voces, golpes fuertes y sonidos ambientales. La detección puede fallar. Mantén activas tus alertas habituales.

## Estado actual

- **Inicio:** escucha con cuatro niveles de prioridad y contexto probable cuando hay indicios. El modo atención mantiene las alertas normales, altas y críticas pendientes hasta pulsar **Entendido**.
- **Historial:** hora, origen, tipo, prioridad y duración estimada por fragmento. Incluye filtros de periodo y origen y un resumen de las detecciones guardadas.
- **Configuración:** selección de sonidos, accesos rápidos **Todos los sonidos** y **Solo esenciales**, y controles para aviso visual, persistencia, pantalla completa y vibración.
- **Transcripción:** sesión separada con micrófono. Agrupa voces distinguibles dentro de cada fragmento y muestra el texto en la pestaña actual.
- **Conocimiento LSP:** cámara frontal con permiso explícito y detección local de landmarks de rostro, pose y manos con MediaPipe Holistic. El reconocimiento y la traducción aún no están disponibles; requieren un dataset LSP consentido y un modelo temporal validado. Consulta [el alcance y los requisitos del dataset](docs/lsp.md).
- **Interfaz móvil:** navegación por secciones y pantalla de cuenta independiente, con controles táctiles; puede abrirse en computadora para desarrollo y pruebas.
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

Mantén abierta la terminal y abre [Resuena en localhost](http://localhost:5173) en esa misma computadora. Deja seleccionado **Modo prueba** y pulsa **Activar escucha**. La primera alerta aparece en aproximadamente un segundo. El modo prueba funciona con el frontend solo, sin micrófono ni clave. Cada computadora tiene su propio servidor local y cada navegador guarda su propio historial.

Si la página no abre, revisa que Vite siga en ejecución y que el puerto 5173 esté libre. Para detener el servidor, pulsa `Ctrl+C` en su terminal.

## Probar con el micrófono

1. Copia `.env.example` a `.env` en la raíz. En PowerShell usa `Copy-Item .env.example .env`. En Bash usa `cp .env.example .env`.
2. Completa `GEMINI_API_KEY` en `.env`. Puedes ajustar `GEMINI_MODEL` a un modelo habilitado en tu proyecto que admita audio y salida JSON.
3. Deja Vite abierto. En una **segunda terminal**, desde la misma carpeta del proyecto, ejecuta `npm run dev:backend` (`npm.cmd run dev:backend` si PowerShell bloquea el script). El backend usa el puerto 3001 por defecto. Si cambias `PORT`, reinicia ambos procesos. Comprueba [el estado de la API](http://localhost:5173/api/health). `geminiConfigured: true` indica que el backend leyó una clave. La primera clasificación confirma si la clave y el modelo funcionan.
4. Selecciona **Micrófono**, pulsa **Activar escucha** y concede permiso. Usa localhost o HTTPS para la captura. Durante la escucha se envían fragmentos de 3 segundos a Gemini a través del backend. Usa sonidos de prueba y evita conversaciones privadas.
5. Pulsa **Detener escucha** para liberar el micrófono. El historial guarda hasta 100 detecciones en este navegador. Resuena guarda metadatos de las alertas y no almacena los fragmentos.

### Ensayar la demostración

1. En **Inicio**, activa **Modo atención** y pulsa **Activar escucha** con **Modo prueba** seleccionado. Espera el timbre simulado y deja la alerta pendiente.
2. Abre **Historial**. Verifica que la alerta sigue pendiente y que aparece en el resumen. Pulsa **Entendido**.
3. Abre **Configuración** y prueba **Solo esenciales** o **Aviso a pantalla completa**. Si minimizas el aviso, puedes revisarlo desde la sección **Por revisar**.

Para probar **Transcripción**, detén la escucha, abre su pantalla e inicia la sesión con permiso de las personas presentes. Requiere backend y clave. Los números de voz corresponden a cada fragmento y pueden cambiar en el siguiente. El texto se mantiene en memoria durante la sesión de la pestaña. El navegador puede limitar la captura si se suspende la pestaña o se bloquea la pantalla.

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
