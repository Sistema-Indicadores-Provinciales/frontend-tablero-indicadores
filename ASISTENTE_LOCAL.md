# Piloto del asistente de secciones

## Qué probar primero

La rama local `feat/asistente-ia` parte de `feat/arreglo-componentes` en el frontend y de `feat/arreglo-users` en el backend. El piloto se ejecuta en el frontend. El servidor sigue resolviendo los permisos, los datos y los filtros como antes. No hay migraciones, claves nuevas ni un servicio de IA contratado.

Desde la carpeta del frontend, con las dependencias del proyecto instaladas, ejecutar `npm run demo:asistente` y abrir [la demo](http://127.0.0.1:5191/dev/asistente.html). El servidor se limita a la interfaz local. Para detenerlo, usar Ctrl+C en su terminal. La demo incluye seis meses ficticios y no inicia sesión, lee planillas ni necesita MongoDB. La ruta raíz de Vite sigue siendo la aplicación habitual.

1. Abrir **Consultar sección** y elegir **Resumí la sección**. Las referencias llevan a cada gráfico y cierran la conversación.
2. Probar las consultas de la tabla sin filtros. Si hay dos series posibles, elegir una en **Consultar**.
3. Cerrar el panel, filtrar solamente enero y volver a abrirlo. El total debe pasar de 860 a 100. La participación sin cobertura debe pasar de 41,86 % a 40 %.
4. Repetir en modo oscuro y en vista móvil. Probar sin conexión después de cargar la demo.
5. Para probar un modelo ya instalado en un equipo autorizado, elegir **Activar Ollama** o **Usar Chrome**. Si el modelo no está listo, las funciones estadísticas siguen disponibles.

| Consulta de prueba | Respuesta esperada |
| --- | --- |
| Dame una mirada general de los indicadores | Resumen de toda la sección con 860 atenciones, aun con el cálculo local y sin activar modelos |
| ¿Qué mes tuvo más atenciones? | Junio, 180 |
| ¿En qué mes se tocó techo? | Junio, 180. Con Ollama activo, la respuesta debe indicar que se interpretó con EmbeddingGemma. |
| ¿Qué porcentaje de las atenciones corresponde a personas sin cobertura? | 360 de 860, 41,86 % |
| Compará enero y marzo | De 100 a 150, +50 % |
| Compará marzo y enero | De 150 a 100, −33,33 % |
| ¿Cuántas atenciones hubo en diciembre? | Indicar que no figura en la vista |
| ¿Qué mes tuvo más atenciones sin cobertura? | Evitar cruzar dos desgloses sin información conjunta |

## Probar Ollama en la PC de revisión

1. En la carpeta `sistema`, abrir una terminal de PowerShell y ejecutar `.\Iniciar-Ollama-Local.ps1` si el servicio todavía no está iniciado. Dejarla abierta. La copia portátil, el script y los pesos están fuera de los repositorios. El script no instala programas ni descarga modelos.
2. En otra terminal del frontend ejecutar `npm run demo:asistente` y abrir [la demo con datos ficticios](http://127.0.0.1:5191/dev/asistente.html). Elegir **Consultar sección** y **Activar Ollama**. Esperar a que se lea **Ollama local · EmbeddingGemma**.
3. Escribir «Explicame este tablero» y luego «¿Cómo quedó enero respecto de marzo?». Sin filtros deben aparecer el total de 860 y la comparación de 100 a 150, con un aumento del 50 %. Las consultas directas, como «Dame una mirada general de los indicadores», y los botones rápidos se resuelven sin usar el modelo.
4. **Desactivar IA** vuelve al cálculo integrado. Cerrar el panel descarta las preguntas y la activación. La aplicación no reconecta el modelo por su cuenta.

El piloto usa [EmbeddingGemma de 300 millones de parámetros](https://ollama.com/library/embeddinggemma:300m-qat-q4_0) cuantizado, de unos 239 MB, en CPU. La instalación inicial requiere obtener Ollama y los archivos del modelo. Para reproducir la prueba en otro equipo se necesita una copia autorizada de Ollama con `/api/status`, el mismo modelo y una instancia dedicada con `OLLAMA_HOST=127.0.0.1:11439` y `OLLAMA_NO_CLOUD=1`. En revisión se probó la versión 0.40.22. El modelo y la versión del manifiesto se fijan en `src/components/assistant/ollama.ts`.

Al activar, el navegador envía al servicio de esta PC ejemplos ficticios en español. En las preguntas que requieren interpretación, envía solo el texto de esa pregunta. No adjunta resultados, filas, títulos de gráficos, filtros, credenciales ni historial. Antes de cada envío comprueba el modo sin nube y el identificador SHA-256 del modelo instalado. Rechaza redirecciones. Si falla la verificación o se interrumpe el servicio, el asistente sigue con el cálculo integrado. No deriva consultas a un proveedor externo.

El modelo convierte textos en vectores para reconocer la intención por similitud. No redacta respuestas libres. La aplicación resuelve las operaciones y arma el resumen con cifras de los gráficos accesibles. Una formulación ambigua puede necesitar aclaraciones. El modelo no aprende de las preguntas.

## Prueba interna con Salud

En el entorno de revisión de Salud, abrir la sección con un usuario ADMIN y pulsar **Consultar sección**. Cuando hay más de tres resultados, el resumen presenta primero tres de ellos. Da prioridad al total, a una serie temporal y a otro gráfico de categorías cuando existen. El desplegable permite consultar todas las demás series con sus enlaces. Las acciones de máximo, mínimo y comparación indican qué gráfico se usa.

| Sección | Prueba | Qué verificar |
| --- | --- | --- |
| Principales indicadores sanitarios | Elegir una serie anual y preguntar «¿En qué mes se tocó techo?» y «¿Cuándo se tocó techo?» | La primera consulta debe avisar que falta el desglose mensual. La segunda debe devolver el máximo anual del gráfico elegido. |
| Principales indicadores sanitarios | Excluir un año, preguntar por el valor de ese año y limpiar el filtro | El asistente debe avisar que el período está fuera de la vista. El máximo y el mínimo pueden quedar iguales si el año excluido era intermedio. |
| Causas de mortalidad | Elegir un año y preguntar «¿Qué distrito tuvo más defunciones?» | Debe usar el eje de distrito. Repetir con el número del año filtrado. La referencia debe llevar al mismo gráfico. |
| Derivaciones extraprovinciales | Pulsar **% de IASEP** | Comparar con el total de derivaciones y con el subtotal con obra social. Ambas bases aparecen identificadas si se pueden comprobar. |
| Derivaciones extraprovinciales | Preguntar «¿Qué porcentaje del total corresponde a IASEP?» | Debe mostrar solo el total como base. Repetir con el filtro de un mes. |
| Detalle de prestaciones médicas | Pulsar **% sin cobertura** | Comprobar el cálculo con los indicadores visibles. Si falta una parte del desglose, el acceso rápido se oculta. |
| Detalle de prestaciones médicas | Consultar enero, febrero y ambos meses juntos | Verificar cada total contra su contador y cada porcentaje contra la base de ese mismo período. Al elegir el gráfico por profesional se informan la suma de las porciones y el grupo «Otros», sin identificar personas. |
| Personal de Salud | Preguntar «¿Cuántos médicos y residentes hay?» y «Compará médicos y residentes» | La primera consulta muestra dos contadores con sus referencias. La segunda agrega la diferencia absoluta. |
| Personal de Salud | Elegir solo MÉDICO en Categoría, consultar «¿Cuántos residentes hay?» y limpiar los filtros | El contador de residentes debe indicar cero con ese filtro y recuperar su valor original al limpiarlo. |
| Personal de Salud | Preguntar «¿Cuántos médicos hay en el distrito IX?» | Busca una fila que coincida en distrito y categoría. Cuando falta la fila, evita responder con el total provincial. |

Los porcentajes de contadores se habilitan para desgloses conocidos de prestaciones, derivaciones, camas, mortalidad extendida y tuberculosis. Se verifican las sumas de cada nivel utilizado. Si el denominador es cero, faltan categorías o las sumas difieren, el asistente evita calcular esa participación. Las preguntas sobre cobertura y período requieren un filtro aplicado cuando el gráfico carece de ese cruce.

La prueba permite comparar la respuesta con los datos que ya devolvió Analytics. La fidelidad de una hoja o de una fórmula respecto del informe original se revisa por separado. Una sección que no llega a cargar debe corregirse en su fuente o configuración antes de usar el asistente.

### Tablas, mapas y tarjetas de Salud

En **Consultar**, elegí el título de una tabla o mapa para limitar la consulta a ese elemento. Si hay varias medidas numéricas, elegí también la medida. Podés usar «Resumí este gráfico», «Máximo» o «Mínimo» y abrir la fuente desde el resultado.

| Caso | Qué comprobar |
| --- | --- |
| Diagnósticos de destino | Verificar máximos, mínimos y empates en todas las páginas de la tabla agrupada. |
| Origen y destino de las derivaciones | Cada combinación da un resultado independiente. El orden de los campos distingue ambos sentidos. |
| Mapas de Salud | Consultar el detalle agrupado. Puede haber grupos sin punto en el mapa. Dos grupos que comparten coordenadas se mantienen separados. |
| Positividad | La respuesta conserva los decimales y el signo de porcentaje publicados. |
| Barrios trabajados | Se muestra el texto de la tarjeta habilitada cuando pasa las comprobaciones de confidencialidad. |
| Vacunación de calendario | Consultar Población o Cobertura y elegir una vacuna y una dosis. La tarjeta pasa de explicar la selección pendiente a dar la cifra publicada cuando está disponible. |
| Medicamentos vencidos | Con IASEP como filtro, la tarjeta MDH explica el conflicto. Para ver su cifra hay que cambiar o quitar el filtro de organismo. |

## Diseño y límites

El motor reconoce expresiones directas y cuenta con un clasificador de vecinos cercanos integrado en la aplicación. Compara grupos de tres caracteres con ejemplos ficticios en castellano. Si hay poca similitud o dos intenciones compiten, pide aclaración. El modelo opcional elegido para esa conversación se consulta antes de recurrir al clasificador integrado para las frases que las reglas directas no resuelven.

- **Vista autorizada.** En la aplicación real, el botón está limitado al entorno de desarrollo, direcciones de loopback, usuarios ADMIN y secciones guardadas del generador con resultados cargados. El control de interfaz es una restricción del piloto. Los permisos de lectura siguen dependiendo de Analytics. El código de desarrollo queda fuera de la compilación de producción. La demo solo contiene datos de ejemplo.
- **Insumos.** El asistente lee el resultado de la sección ya disponible en React. No vuelve a consultar la fuente. Usa indicadores numéricos y series de barras, líneas, áreas, tortas y anillos. Admite tablas de resumen y el detalle de mapas agrupados solo con dimensiones habilitadas. No usa coordenadas ni marcadores, filas individuales, columnas adicionales fuera de configuración ni texto libre general. Los valores nulos se mantienen separados de los ceros explícitos. Excluye gráficos con errores o filtros ignorados. Las etiquetas de algunas columnas potencialmente personales se omiten por nombre. Esta heurística no garantiza anonimización.
- **Cálculos.** El código compara dos etiquetas de una serie en el orden consultado. Muestra variación relativa cuando la base es positiva y la serie no expresa porcentajes. Un máximo corresponde a las categorías visibles y puede incluir «Otros». Los empates se indican. La participación se calcula sobre las porciones de una torta o sobre un grupo explícito de indicadores de Salud cuyo desglose coincide con el total. Si el total es cero o faltan partes, no calcula esa proporción.
- **Preguntas.** El modo estadístico reconoce un conjunto acotado de preguntas en castellano. Cada consulta es independiente. El resumen se construye con plantillas y muestra las fuentes utilizadas. Ante preguntas ambiguas puede requerir elegir un gráfico. El prototipo no evalúa causas, predice, consulta otras secciones ni puede reconstruir cruces a partir de totales separados. Una interpretación equivocada sigue siendo posible. Verificar la fuente antes de usar un resultado en un informe.
- **Chrome opcional.** El usuario activa la [Prompt API local de Chrome](https://developer.chrome.com/docs/ai/prompt-api) por conversación. Se comprueba disponibilidad en español y solo se crea una sesión si la respuesta es `available`. No se incluye un modelo en el repositorio ni se programa una descarga. Para preguntas no reconocidas se pasa únicamente la pregunta al modelo local. Solo se acepta una intención de una lista cerrada. Cada sesión del modelo se destruye al terminar.
- **Confidencialidad.** Se conservan hasta diez intercambios en memoria. Al cerrar el panel, cambiar de gráfico en el selector, cambiar de sección o actualizar filtros y resultados se descarta el historial. Se ocultan los valores de los filtros cuyo nombre o alias indica que pueden identificar personas. Las preguntas con indicios de documentos, teléfonos, correos o direcciones web se descartan antes de consultar el modelo. Esta comprobación no detecta todos los datos personales. El chat no guarda preguntas en disco. Su única conexión HTTP es la instancia local de Ollama cuando se activa. La demo tiene una política que limita conexiones a recursos locales. En la aplicación habitual siguen existiendo las conexiones de autenticación, datos, mapas y demás servicios previos. El piloto no convierte todo el sistema en una aplicación sin conexión. Evitar nombres, documentos y otros datos identificatorios en preguntas. Revisar extensiones, teclado, políticas de navegador y scripts de terceros antes de probar con información reservada.

## Validación y pasos para un despliegue futuro

| Etapa | Alcance y condición para avanzar |
| --- | --- |
| 1. Demo local | Comprobar cifras, filtros, fuentes, estados incompletos y funcionamiento offline con datos ficticios. Ejecutar `npm run test:browser -- assistant.spec.ts assistant-analysis.spec.ts assistant-aggregates.spec.ts`, `npm run test:browser` y `npm run build`. |
| 2. Prueba interna | Verificar el modelo local real en un equipo compatible y administrado. Usar una base separada con información de prueba autorizada. Comparar resultados por sección con los gráficos y registrar los casos no resueltos sin guardar consultas reales. |
| 3. Revisión de confidencialidad | Acordar con responsables qué secciones, dimensiones y niveles de agregación pueden habilitarse. Reemplazar la heurística por una lista explícita permitida, probar sesiones vencidas y revisar tráfico y políticas del navegador. Evaluar aislamiento adicional respecto de scripts de terceros. |
| 4. Decisión de publicación | Requiere aprobación expresa. Mantener apagado por defecto, definir el grupo piloto, validar roles y revocaciones y preparar desactivación inmediata. No habilitar la demo ni el servidor de desarrollo en la red institucional. |

Por defecto, los casos de navegador usan datos sintéticos y simulan disponibilidad y respuestas del modelo. Con Ollama iniciado, se puede incluir una prueba de una sección ficticia con el servicio real desde PowerShell en el frontend.

```powershell
$env:RUN_LOCAL_OLLAMA = '1'
npm run test:browser -- assistant.spec.ts assistant-analysis.spec.ts assistant-aggregates.spec.ts
Remove-Item Env:RUN_LOCAL_OLLAMA
```

El resultado de estas pruebas no acredita que el uso institucional esté aprobado.
