# Módulo de Lengua de Señas Peruana

## Alcance actual

La sección **Conocimiento LSP** permite activar una vista previa de la cámara frontal y, tras una acción aparte, detectar puntos clave con MediaPipe Holistic. El permiso se solicita solo tras pulsar el botón; no se captura audio, no se guarda video ni landmarks y no se envía contenido de cámara al servidor. Al salir de la sección, se liberan las pistas de cámara.

La primera detección descarga el modelo Holistic de aproximadamente 13 MB y los recursos WebAssembly desde Google y jsDelivr; requiere conexión a internet. Los fotogramas se procesan en el navegador, a un máximo aproximado de 10 por segundo, y el overlay muestra rostro, pose y manos. El navegador debe soportar cámara y WebGL para el delegate GPU utilizado.

La app incluye una prueba experimental de siete glosas. Tras iniciar la cámara y la detección, se puede activar **Probar reconocimiento experimental**. El modelo procesa ventanas de 12 fotogramas y muestra una glosa con su palabra en español cuando la predicción supera el margen de decisión y se repite. La primera vez descarga `frontend/public/models/lsp-pilot.json` desde el mismo sitio. El video y los landmarks permanecen en el navegador.

El vocabulario incluye *bien, cómo, no, sí, tú, ver* y *yo*. Si las dos glosas mejor puntuadas quedan demasiado cerca, la app muestra **Sin resultado claro**. Los resultados se midieron en clips presegmentados. La exactitud en cámara, durante pausas y entre señas sigue por medir.

Antes de activar la cámara, elige la fuente en **Cámara de este dispositivo**. La app solicita ese `deviceId` exacto en vez de pedir al navegador una cámara frontal genérica, que podía resolver a una cámara virtual o a otro dispositivo. Si el navegador oculta los nombres, las opciones aparecen numeradas; revisa la vista previa y cambia la selección antes de iniciar la detección.

La vista frontal se refleja para que se sienta como un espejo. MediaPipe recibe el fotograma original sin reflejar; el overlay transforma sus coordenadas una sola vez para alinearlas con la vista reflejada. El contenedor adopta la proporción real del video para evitar desalineación por recorte en cámaras de laptop.

El navegador y el entrenamiento usan siete puntos de pose y 21 por mano, con centro y escala calculados desde los hombros y una máscara de visibilidad. La versión mejorada añade la forma de cada mano relativa a su muñeca y escala de palma. Promedia las características en tres tramos de cuatro fotogramas. La entrada del modelo incluye pose y manos.

## Datasets LSP identificados

El [catálogo TUB](https://github.com/DFKI-SignLanguage/TUB-Sign-Language-Corpus-Collection/tree/main/catalogue) filtrado a Perú está en `datasets/lsp-source-catalogs/tub-lsp.csv`. Las 1.215 entradas enlazan a sus publicaciones originales y 1.212 registran subtítulos. El catálogo carece de intervalos con glosas. Antes de incorporar un recorte al entrenamiento supervisado, hace falta verificar la seña, su intervalo y el permiso de uso del material.

[SignVerse-2M](https://huggingface.co/datasets/SignerX/SignVerse-2M) identifica la LSP como `prl` y ofrece puntos DWPose y subtítulos bajo CC BY-NC 4.0. Para usarlo con el piloto hacen falta recortes con glosas verificadas y una representación compatible con MediaPipe. SIGNO-PERU-ISO ya tiene glosas aisladas, incluida *ver*, y su proveedor requiere un acuerdo firmado para acceder a las muestras.

| Dataset | Contenido publicado | Licencia y acceso | Uso recomendado |
| --- | --- | --- | --- |
| [Aprendo En Casa 2020 / PeruSIL](https://datos.pucp.edu.pe/dataset.xhtml?persistentId=hdl:20.500.12534/HDOAGH) | Dos grabaciones de intérpretes, clips segmentados, índice de glosas, subtítulos y landmarks. | CC0 1.0; copia local en `datasets/`. | Datos usados para la primera prueba de entrenamiento. |
| [PUCP-DGI156 / PeruSIL](https://datos.pucp.edu.pe/dataset.xhtml?persistentId=hdl:20.500.12534/OJYYYS) | Videos originales y segmentados, subtítulos SRT, keypoints de 27 puntos y metadatos de videos/participantes. El portal lista `Videos.tar` (~1.0 GB), `Keypoints.tar` (~690 MB) y `SRT.tar` (~192 KB). | CC0 1.0; archivos públicos. | Candidato para un piloto de investigación. Primero revisar el esquema de los 27 puntos, el alineamiento temporal y las etiquetas. No asumir que esos puntos son equivalentes a la salida actual de Holistic (553 landmarks). |
| [PUCP 305 glosas](https://datos.pucp.edu.pe/dataset.xhtml?persistentId=hdl:20.500.12534/JU4OLG) | Videos de glosas y oraciones con anotaciones ELAN. | El catálogo v1.2 lista el ZIP como público. CC BY-NC 4.0; el registro indica solo investigación. | Revisar glosas y marcas temporales para una evaluación local de investigación. La consulta parcial al ZIP agotó el tiempo de espera y queda pendiente inspeccionar su contenido. |
| [Videos de prueba del Diccionario LSP de la PUCP](https://datos.pucp.edu.pe/dataset.xhtml?persistentId=hdl:20.500.12534/FAHXZY) | 38 videos derivados de PUCP 305. Los cuatro archivos descargados están etiquetados *bien*, *no*, *ver* y *yo*, y duran entre 0,38 y 1,09 segundos. El nombre también indica la oración de origen. | Archivos públicos. CC BY-NC 4.0; solo investigación según el registro. | Experimento local de entrenamiento con recortes breves. Tratar ambos conjuntos como una sola fuente para evitar duplicados. |
| [SIGNO-PERU-ISO](https://zenodo.org/records/24544736) | 18.179 secuencias RGB-D de 137 glosas y 17 signantes, con particiones por persona. El [catálogo de clases](https://github.com/signoperu941/SignoPeru-ISO/blob/main/class_labels.csv) incluye *ver* y *no* como glosas exactas del piloto. | Grabaciones y landmarks con acceso restringido. El proveedor requiere un acuerdo de uso firmado y documentación del proyecto. | Priorizar *ver* para una evaluación externa de investigación y revisar la equivalencia lingüística de la etiqueta antes de incorporarla. |
| [PUCP-305_RE](https://www.mdpi.com/1424-8220/25/17/5217) | Selección de 174 videos de PUCP 305 con anotaciones temporales. El [repositorio del estudio](https://github.com/Roml68/Temporal-segmentation-for-Peruvian-Sign-language) publica etiquetas y características preextraídas. | El artículo indica que los datos del estudio se facilitan previa solicitud. Los videos originales proceden de PUCP 305. | Estudiar límites de señas y transiciones. Comprobar compatibilidad del extractor y evitar duplicar muestras de PUCP 305. |
| [VideoLSP10](https://github.com/videoLSP/VideoLSP10) | 600 videos de 10 frases cotidianas, 25 participantes; RGB, profundidad y esqueletos capturados con Kinect v1. | CC BY-NC 4.0; descarga publicada por el repositorio. | Referencia académica; sensor y esquema de 10 puntos difieren de la webcam y Holistic actuales. |

Las anotaciones de Aprendo En Casa fueron producidas por voluntarios con conocimiento intermedio de LSP, guiados por el audio. El estudio plantea revisarlas con signantes nativos. [Artículo de PeruSIL](https://aclanthology.org/2022.signlang-1.1/)

Los catálogos públicos de los videos de prueba y de SIGNO-PERU-ISO se guardaron en `datasets/lsp-source-catalogs/`. Los cuatro videos del Diccionario se guardaron en `datasets/pucp-dictionary-tests/` con sus sumas MD5 verificadas. La evaluación usa los mismos participantes de DGI156 de la comparación previa. No hay identificadores públicos verificados que permitan cruzar las identidades de los cuatro recortes con DGI156. En los dos catálogos inspeccionados no apareció *cómo* como etiqueta exacta.

### Inventario de la copia local

La copia local disponible al revisar el workspace contiene un índice de 506 glosas y 2,311 instancias; el soporte por glosa va de 1 a 72 instancias y 240 glosas tienen una sola. El archivo comprimido de keypoints contiene 2,281 archivos `.pkl`: 2,281 referencias del índice coinciden por nombre, mientras que 30 no tienen un archivo correspondiente en ese archivo comprimido. Los subtítulos incluyen pistas de oración, seña y puntuación de voz.

Se verificó que el índice, los videos, los subtítulos y el comprimido de landmarks coinciden con los MD5 de **Aprendo En Casa 2020**. Los landmarks de esos clips tienen 33 puntos de pose, 21 por mano y 468 de rostro, en coordenadas X/Y. El índice usa `signer_id=-1` en todos los clips, por lo que la unidad de evaluación disponible es la grabación fuente.

### Primer entrenamiento

Ejecutar desde la raíz del repositorio con Python 3, NumPy y el `tar` de libarchive (el incluido en Windows 11). Si falta NumPy, instalarlo con `python -m pip install numpy`.

```powershell
python -X utf8 ml/lsp/train.py
```

El script lee el archivo RAR sin extraer archivos a disco. Limita los opcodes de pickle a contenedores y datos básicos y bloquea la resolución de objetos y funciones. El modelo usa siete puntos de pose y las dos manos a lo largo de 12 fotogramas remuestreados. Las coordenadas se normalizan con los hombros y una máscara indica qué puntos estaban visibles.

El vocabulario inicial es **bien, cómo, no, sí, tú, ver, yo**. Las 30 referencias faltantes quedan fuera de esas siete glosas. De 264 clips seleccionados, 263 pasaron los controles de calidad. La evaluación entrenó con una grabación y probó con la otra en ambos sentidos. Obtuvo **17,1 % de exactitud** y **0,156 de F1 macro**. El modelo guardado se ajustó con los 263 clips después de calcular esas métricas.

- `datasets/lsp-baseline/model.json` contiene los parámetros del clasificador y el esquema de entrada.
- `datasets/lsp-baseline/report.json` contiene las métricas por grabación y glosa, y las matrices de confusión.

### Entrenamiento con PUCP-DGI156

Se añadieron `SRT.tar`, `Keypoints.tar` y `recordings.tab` en `datasets/pucp-dgi156/`. Los dos TAR coinciden con los MD5 publicados. La tabla relaciona 27 grabaciones con 17 identificadores de participante. Los subtítulos tienen 4.092 anotaciones. Para las siete glosas del piloto, los recuentos de clips de landmarks coinciden con 229 anotaciones por grabación y etiqueta completa. De esos clips, 225 pasaron los controles de calidad. El emparejamiento se basa en los nombres y recuentos del corpus. La verificación lingüística de cada clip y sus variantes sigue pendiente. [PUCP-DGI156](https://datos.pucp.edu.pe/dataset.xhtml?persistentId=hdl:20.500.12534/OJYYYS)

```powershell
python -X utf8 ml/lsp/train.py --dgi datasets/pucp-dgi156
```

La evaluación usa los mismos 225 clips de DGI156 en ambos casos. El entrenamiento combinado reserva a un participante completo de DGI156 por turno y usa Aprendo En Casa más los demás participantes para ajustar el modelo.

| Datos de entrenamiento | Exactitud en DGI156 | F1 macro |
| --- | ---: | ---: |
| Aprendo En Casa | 35,1 % | 0,273 |
| Aprendo En Casa + DGI156 | 43,1 % | 0,339 |

El modelo combinado queda en `datasets/lsp-pilot/model.json` y su reporte en `datasets/lsp-pilot/report.json`. El artefacto final se ajustó con los 488 clips después de calcular las métricas.

### Modelo mejorado

```powershell
python -X utf8 ml/lsp/train.py --dgi datasets/pucp-dgi156 --enhanced
```

En los mismos 225 clips de DGI156, la variante obtuvo **55,1 % de exactitud y 0,477 de F1 macro** al forzar una de las siete glosas. La arquitectura se eligió tras explorar variantes con DGI156. Hace falta una evaluación prospectiva con nuevos participantes para confirmar la mejora.

Con el filtro activo, emitió una glosa en **67 de los 225 clips conocidos** y acertó en **48 de esos 67 (71,6 %)**. También emitió una glosa en **69 de 344 clips de señas fuera del vocabulario (20,1 %)**. Los clips desconocidos se muestrearon de las anotaciones de DGI156. Para cada participante evaluado, el umbral se calculó con predicciones de otros participantes en cuatro grupos de calibración. Estas cifras corresponden a clips individuales. La app también pide que la decisión se repita en las ventanas consecutivas.

El entrenamiento guarda el modelo y el reporte en `datasets/lsp-enhanced/`. El archivo distribuido es una copia de `model.json` en `frontend/public/models/lsp-pilot.json`. Tras actualizarlo, ejecutar `npm test -w frontend` y `npm run build`.

### Experimento con los cuatro recortes del Diccionario

El extractor procesa los MP4 localmente con la misma versión del modelo Holistic de la app y usa el delegado CPU en Chromium sin ventana. Requiere el archivo oficial `holistic_landmarker.task` en `datasets/lsp-source-catalogs/` y las dependencias del frontend instaladas.

```powershell
node ml/lsp/extract-dictionary.mjs 'C:/Program Files/Google/Chrome/Application/chrome.exe'
python -X utf8 ml/lsp/train.py --enhanced --dgi datasets/pucp-dgi156 --dictionary datasets/pucp-dictionary-tests/holistic-frames.json
```

| Evaluación | Piloto | Con cuatro recortes |
| --- | ---: | ---: |
| Acierto al elegir siempre una glosa | 124/225 (55,1 %) | 126/225 (56,0 %) |
| Acierto entre las glosas emitidas con filtro | 48/67 (71,6 %) | 47/68 (69,1 %) |
| Activaciones ante señas fuera del vocabulario | 69/344 (20,1 %) | 69/344 (20,1 %) |

El modelo y el reporte de investigación están en `datasets/lsp-dictionary-experiment/`. La app conserva el piloto por su mayor acierto entre las glosas emitidas. Cuatro recortes no bastan para confirmar una mejora que se mantenga con otras personas o en cámara.

Para la siguiente ronda, grabar ejemplos en cámara con personas que usan LSP y pedirles que revisen las glosas y sus variantes. Priorizar *bien*, *cómo* y *ver*, que tienen entre 9 y 12 clips de evaluación cada una. Como meta inicial de recolección, reunir entre 8 y 12 repeticiones por glosa y participante, con pausas, transiciones y señas fuera del vocabulario. Reservar por adelantado un grupo distinto de participantes para evaluar acierto, cobertura y falsas activaciones en video continuo. Extraer los puntos clave con la misma versión y configuración de Holistic que usa la app.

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
