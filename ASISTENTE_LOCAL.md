# Piloto del asistente de secciones

## Qué probar primero

En la aplicación, iniciá sesión con un usuario ADMIN y abrí Coparticipación o una sección guardada con gráficos. Usá **Consultar sección** para resumir los resultados, comparar categorías o consultar un valor. Cada pregunta se procesa dentro del navegador, con los datos ya cargados.

Desde la carpeta del frontend, con las dependencias del proyecto instaladas, ejecutar `npm run demo:asistente` y abrir [la demo](http://127.0.0.1:5191/dev/asistente.html). El servidor se limita a la interfaz local. Para detenerlo, usar Ctrl+C en su terminal. La demo incluye seis meses ficticios y no inicia sesión, lee planillas ni necesita MongoDB. La ruta raíz de Vite sigue siendo la aplicación habitual.

1. Abrir **Consultar sección** y elegir **Resumí la sección**. Las referencias llevan a cada gráfico y cierran la conversación.
2. Probar las consultas de la tabla sin filtros. Si hay dos series posibles, elegir una en **Consultar**.
3. Cerrar el panel, filtrar solamente enero y volver a abrirlo. El total debe pasar de 860 a 100. La participación sin cobertura debe pasar de 41,86 % a 40 %.
4. Repetir en modo oscuro y en vista móvil. Probar sin conexión después de cargar la demo.
5. Escribí «¿Cómo quedó enero respecto de marzo?». La respuesta indica que la pregunta se interpretó en el navegador.

| Consulta de prueba | Respuesta esperada |
| --- | --- |
| Dame una mirada general de los indicadores | Resumen de toda la sección con 860 atenciones, aun con el cálculo local y sin activar modelos |
| ¿Qué mes tuvo más atenciones? | Junio, 180 |
| ¿En qué mes se tocó techo? | Junio, 180. La respuesta indica que se interpretó en el navegador. |
| ¿Qué porcentaje de las atenciones corresponde a personas sin cobertura? | 360 de 860, 41,86 % |
| Compará enero y marzo | De 100 a 150, +50 % |
| Compará marzo y enero | De 150 a 100, −33,33 % |
| ¿Cuántas atenciones hubo en diciembre? | Indicar que no figura en la vista |
| ¿Qué mes tuvo más atenciones sin cobertura? | Evitar cruzar dos desgloses sin información conjunta |

## Consultas por año en Mortalidad infantil

Desde **Toda la sección**, probá «Compará marzo y abril». Si el año está en la leyenda, cada serie se compara por separado, en el orden en que pediste los meses. Podés precisar el año en la pregunta o en los filtros. Un mes faltante queda fuera de la comparación. Si el primer valor es cero, se muestran las dos cantidades y se omite la variación relativa.

Para «¿En qué año la tasa fue más alta y cuál fue la causa?», la tasa por mil se toma de **Principales indicadores sanitarios**. La causa más frecuente se busca en la tabla de defunciones infantiles de ese año. Una frecuencia por sí sola no explica el aumento de una tasa. Si varios años empatan, elegí uno en el filtro para ver sus causas. Los filtros de distrito, mes y otros desgloses impiden usar una tasa provincial anual.

Al cargar la vista, el sistema comprueba el rol ADMIN y el acceso a ambas secciones. Solo en ese caso prepara la referencia anual mediante las lecturas habituales de Analytics. Puede hacer una segunda lectura de la misma versión de Mortalidad infantil filtrada al año con mayor tasa. Estas lecturas se preparan independientemente del chat. Las fuentes de Google mantienen su conexión habitual con el sistema. El navegador calcula la respuesta sin enviar el texto de la pregunta ni los resultados a un servicio de IA.

## Modelo integrado en el navegador

El asistente usa un modelo de clasificación entrenado con preguntas ficticias en español. Reconoce pedidos de resumen, máximo, mínimo, comparación, participación y valor. Los pesos cuantizados viajan con el código del panel. Se ejecutan en JavaScript con CPU y el panel queda listo al abrirlo. Las cifras provienen del cálculo sobre los gráficos que ya cargó la sección.

El clasificador minificado ocupa unos 15 KB comprimido con gzip. La prueba en Chrome y Edge desactivó la GPU y bloqueó la conexión durante las consultas. En las copias de Salud se repitieron 51 vistas de 23 secciones, con los 166 elementos iniciales y sus verificaciones de filtros. Se usaron resultados de octubre y noviembre de 2026.

Para regenerar los pesos, ejecutar `node --experimental-strip-types scripts/train-assistant.mts` desde el frontend. El entrenamiento usa frases versionadas en el script y es reproducible. Una consulta ambigua puede requerir elegir el gráfico o reformular la pregunta.

## Coparticipación y secciones del generador

Como administrador, abrí **Economía → Coparticipación → Consultar sección**. Se usan las series que alimentan los tres gráficos en Plotly o ECharts. Al cambiar de biblioteca o de filtros, se descarta la conversación. El asistente sigue los filtros de la sección. Ocultar una traza desde la leyenda o cambiar el zoom no filtra las series de origen.

| Consulta | Qué verificar |
| --- | --- |
| ¿Cuánto fue el CFI en pesos en enero? | La serie CFI en millones de pesos para la provincia y el año elegidos. |
| Compará las transferencias en dólares de enero y marzo | La serie de transferencias totales en miles de USD, en el orden consultado. |
| ¿Qué provincia tuvo la mayor variación en enero? | Comparar solo el mes y tipo de variación visibles, incluso cuando hay empates. |
| Compará la variación de Formosa y Chaco en enero | Mostrar ambas tasas publicadas. Si falta una, indicar que no se puede comparar. |

El año y los meses intervienen en ambas hojas. Provincia y categoría se aplican a los importes. El tipo de variación se aplica al gráfico de provincias. Para comparar provincias, elegí **Toda la sección**. Si una pregunta admite más de una serie, el selector permite elegir la que corresponde. En Plotly se indica también el valor decimal del eje de variación.

La versión de Coparticipación guardada con el generador usa el mismo criterio cuando están presentes los tres gráficos mensuales de importes en pesos, importes en USD y variación por provincia, con una provincia y un tipo de variación elegidos. Los resultados mantienen los formatos de cada gráfico. Si una serie ignora un filtro común como el año, se omite.

En Educación, probá una tasa por año, una tabla de matrícula por nivel y un mapa de calor por curso. El panel conserva las unidades publicadas y distingue cada serie de un mismo gráfico. Las tablas de resumen solo admiten dimensiones habilitadas. Las filas individuales, los mapas de marcadores sin agregación, los histogramas, la dispersión y los diagramas de caja se excluyen del análisis.

### Alcance de la revisión local del 17 de diciembre de 2026

| Origen | Prueba realizada |
| --- | --- |
| Coparticipación | Excel local en la página de Economía. 95 consultas en nueve vistas con cambios de año, mes, categoría, provincia, tipo de variación, biblioteca y restablecimiento. Se cotejaron 136 extremos y 86 puntos de las series de Plotly. |
| Educación y Gobierno | 18 casos de Educación y 6 de Gobierno construidos con archivos locales y el motor de Analytics. 68 elementos iniciales, 70 vistas, 23 cambios de filtro y 23 restablecimientos. Los diseños de prueba no reproducen la configuración de cada sección desplegada. |
| Salud | 51 vistas de las 23 secciones con copias locales. |
| Otros tableros | Se simularon SETIC y seis tableros sin copias locales, incluidos Ciencia y Tecnología, Obras Públicas, Equipamiento Médico, Administración Pública, Pensiones y Medicina Nuclear. Cada caso incluyó un contador, una tabla, dos gráficos y tres vistas (inicial, filtrada y restablecida). Falta contrastarlos con sus configuraciones y datos reales. |

Se bloquearon las salidas externas y se desactivó la red durante las consultas. Las pruebas con archivos locales se hicieron fuera del repositorio. La suite versionada reproduce los escenarios con datos ficticios.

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

Las expresiones directas se resuelven con las reglas existentes. Para las demás, el modelo estima la intención con palabras y fragmentos de texto. Si la confianza es baja, entran las reglas de similitud con ejemplos locales. Si todavía falta precisión, el asistente pide reformular o elegir un gráfico.

- **Vista autorizada.** El botón aparece en Coparticipación y secciones guardadas con resultados cargados, tras verificar el perfil ADMIN de la sesión en la API del sistema. Se siguen aplicando los permisos habituales del tablero. La demo con datos de ejemplo queda restringida al servidor de desarrollo local.
- **Insumos.** El asistente lee el resultado de la sección ya disponible en React. No vuelve a consultar la fuente. Usa indicadores numéricos y series de barras, líneas, áreas, tortas, anillos y mapas de calor. Admite tablas de resumen y el detalle de mapas agrupados solo con dimensiones habilitadas. No usa coordenadas ni marcadores, filas individuales, columnas adicionales fuera de configuración ni texto libre general. Los valores nulos se mantienen separados de los ceros explícitos. Excluye gráficos con errores o filtros ignorados. Las etiquetas de algunas columnas potencialmente personales se omiten por nombre. Esta heurística no garantiza anonimización.
- **Cálculos.** El código compara dos etiquetas de una serie en el orden consultado. Muestra variación relativa cuando la base es positiva y la serie no expresa porcentajes. Un máximo corresponde a las categorías visibles y puede incluir «Otros». Los empates se indican. La participación se calcula sobre las porciones de una torta o sobre un grupo explícito de indicadores de Salud cuyo desglose coincide con el total. Si el total es cero o faltan partes, no calcula esa proporción.
- **Preguntas.** El modo estadístico reconoce un conjunto acotado de preguntas en castellano. Cada consulta es independiente. El resumen se construye con plantillas y muestra las fuentes utilizadas. Ante preguntas ambiguas puede requerir elegir un gráfico. El prototipo no evalúa causas, predice, consulta otras secciones ni puede reconstruir cruces a partir de totales separados. Una interpretación equivocada sigue siendo posible. Verificar la fuente antes de usar un resultado en un informe.
- **Confidencialidad.** Se conservan hasta diez intercambios en memoria. Al cerrar el panel, cambiar de gráfico en el selector, cambiar de sección o actualizar filtros y resultados se descarta el historial. Se ocultan los valores de los filtros cuyo nombre o alias indica que pueden identificar personas. Las preguntas con indicios de documentos, teléfonos, correos o direcciones web se descartan antes de clasificar la consulta. Esta comprobación no detecta todos los datos personales. El chat no guarda preguntas en disco. El asistente procesa preguntas, resultados y filtros en memoria, dentro del navegador. Durante una consulta el asistente no inicia conexiones HTTP. La demo tiene una política que limita conexiones a recursos locales. En la aplicación habitual siguen existiendo las conexiones de autenticación, datos, mapas y demás servicios previos. El piloto no convierte todo el sistema en una aplicación sin conexión. Evitar nombres, documentos y otros datos identificatorios en preguntas. Revisar extensiones, teclado, políticas de navegador y scripts de terceros antes de probar con información reservada.

## Pruebas

Ejecutá `npm run test:browser -- assistant` para verificar las consultas, los filtros y los roles con datos ficticios. La suite incluye consultas con la conexión desactivada y revocación de acceso a una sección guardada simulada.
