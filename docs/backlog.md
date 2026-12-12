# Tareas priorizadas del MVP

| Prioridad | Tarea | Responsable | Criterio de aceptación |
| --- | --- | --- | --- |
| P0 | Configurar una clave y modelo con audio | 2 y 3 | Primera respuesta real de `POST /api/classify` desde la captura. |
| P0 | Medir alcance y latencia del clasificador | 2 | Probar muestras consentidas de alarma, timbre, bocina, voz, golpes y sonido ambiental, además de silencio. Registrar aciertos, confusiones y demoras observadas. |
| P0 | Ensayar el flujo de usuario | 1 y 3 | Teclado, pantalla estrecha, etiquetas de prioridad, historial tras recargar, rechazo de permiso, detención y pérdida de conexión. |
| P0 | Verificar el equipo de presentación | 3 | Instalación limpia, compilación, permisos de micrófono y ensayo de modo real y modo prueba. Confirmar vibración en un dispositivo compatible si está disponible. |
| P1 | Evaluar la transcripción | 2 y 3 | Probar conversaciones consentidas, comprobar cómo aparecen los cambios de voz y medir el impacto de los fragmentos omitidos. |
| P1 | Refinar accesibilidad visual | 1 | Verificar lector de pantalla, zoom al 200 % y movimiento reducido. Ajustar según el resultado. |

## Plan de nueve horas

- **Hora 0 a 1**. Revisar contrato y catálogo. Repartir ramas y comprobar que cada integrante puede arrancar el modo prueba.
- **Horas 1 a 4**. Trabajar en paralelo. Validar el modelo temprano, ensayar la interfaz y comprobar errores del backend.
- **Horas 4 a 7**. Integrar los PR, probar el micrófono con las cuatro categorías y ajustar los problemas que bloqueen la demo.
- **Horas 7 a 9**. Estabilizar `main`, preparar el equipo de presentación y hacer un ensayo completo con ambos modos.
