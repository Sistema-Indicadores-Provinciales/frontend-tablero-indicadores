# Revisión visual de contadores de Salud — 11/12/2026

Alcance: presentación de los indicadores existentes; no se modifican fuentes, filtros, fórmulas, permisos ni datos guardados. El estilo común se aplica a los contadores de las 23 secciones importadas y a nuevos contadores.

## Referencias contrastadas

- Derivaciones extraprovinciales: total, con/sin obra social y sus dos desgloses, con conectores.
- Costos por derivaciones y las dos secciones UCPIM: total seguido de dos tarjetas conectadas.
- Camas públicas detallado: total, capital e interior conectados.
- Tuberculosis: total, capital, interior y otros conectados.
- Vacunación dengue (página oculta, inspeccionada en el editor sin modificar el informe): población, dosis y cobertura conectadas, conservando las imágenes.
- Camas generales, Mortalidad infantil, Mortalidad extendida, Indicadores detallados, Efectores, Suplementos, Personal, Prestaciones y Vacunas calendario: tarjetas compactas, encabezados centrados y números de peso normal.
- Informes diarios COVID y Dengue y Vacunación COVID: se conservan los grupos y las ilustraciones del original; se compactan las tarjetas.
- Detalle de prestaciones médicas (14/12): Looker y producción coinciden en 2026. Total de 418.516 atenciones sobre dos filas con IASEP (30.579), Sin cobertura (254.405), Otras obras sociales (103.843) y Sin especificar (29.689). Se adaptó el orden visual sin cambiar las consultas.
- Causas de mortalidad (14/12): contador independiente confirmado en Looker y producción con 3.970 defunciones en 2025, mortalidad general. Tasas generales no tiene contadores en el manifiesto.

## Comportamiento

Registros accesibles desde notas, sin ocupar una fila visible por gráfico. En indicadores las notas se abren con el icono de información. Se omite únicamente el aviso genérico de caché de Google; se mantienen las advertencias específicas. Las jerarquías usan IDs estables de tarjetas existentes, no sumas calculadas en el frontend. Eliminar o renombrar tarjetas no recrea datos ni oculta sus desgloses restantes.

El diseño adapta las referencias a los temas claro/oscuro y al celular, manteniendo los contadores debajo de los filtros. No replica de manera literal la posición absoluta de todos los elementos del lienzo de Looker.
