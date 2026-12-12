# Resuena

**Que cada sonido importante llegue a ti.**

Resuena convierte sonidos del entorno en alertas visuales. Su nombre viene de «resonar» y expresa dos ideas: que el sonido pueda llegar a ti aunque no lo escuches y que el proyecto tenga eco en la comunidad. MVP para DevFest Lima 2026.

Detecta cuatro categorías: alarma de emergencia, timbre de puerta, bocina de vehículo y voz o llamado. La detección puede fallar. Mantén activas tus alertas habituales.

## Inicio rápido

Requisitos: Node.js 22.12+ dentro de la rama 22, o Node.js 24+, y npm.

```bash
npm ci
npm run dev
```

Abre [Resuena en localhost](http://localhost:5173), deja seleccionado **Modo prueba** y pulsa **Activar escucha**. La primera alerta aparece en aproximadamente un segundo. El modo prueba funciona con el frontend solo, sin micrófono ni clave.

## Probar con el micrófono

1. Copia `.env.example` a `.env` en la raíz. En PowerShell usa `Copy-Item .env.example .env`. En Bash usa `cp .env.example .env`.
2. Completa `GEMINI_API_KEY` en `.env`. Puedes ajustar `GEMINI_MODEL` a un modelo habilitado en tu proyecto que admita audio y salida JSON.
3. Con Vite en una terminal, ejecuta `npm run dev:backend` en otra. El backend usa el puerto 3001 por defecto. Si cambias `PORT`, reinicia ambos procesos. Comprueba [el estado de la API](http://localhost:5173/api/health).
4. Selecciona **Micrófono**, pulsa **Activar escucha** y concede permiso. Usa localhost o HTTPS para la captura. Durante la escucha se envían fragmentos de 3 segundos a Gemini a través del backend. Usa sonidos de prueba y evita conversaciones privadas.
5. Pulsa **Detener escucha** para liberar el micrófono. El historial guarda en este navegador hasta 30 detecciones, con su origen y hora. Resuena guarda metadatos de las alertas y no almacena los fragmentos.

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

## Publicar en GitHub

Crea un repositorio vacío llamado `resuena` en GitHub. Desde esta carpeta, después de comprobar `git status --short`, ejecuta los siguientes comandos. Sustituye `TU-USUARIO` por el usuario u organización del repositorio.

```bash
git status --short --ignored
git add .
git diff --cached --stat
git commit -m "Crea la base del MVP Resuena"
git remote add origin https://github.com/TU-USUARIO/resuena.git
git push -u origin main
```

Si copiaste `.env.example`, comprueba que `.env` figura como ignorado antes del commit. La configuración de GitHub y las ramas del equipo están en [el flujo de trabajo](docs/team-workflow.md).
