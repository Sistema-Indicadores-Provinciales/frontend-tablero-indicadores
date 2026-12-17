import { writeFileSync } from 'node:fs';
import { intentFeatures } from '../src/components/assistant/intentFeatures.ts';

// Synthetic questions only. No chart values, conversations or external data.
const templates = {
  resumen: [
    'explicame este tablero', 'dame un pantallazo', 'describime lo que ves en esta sección',
    'qué se observa en el tablero', 'contame lo importante', 'en pocas palabras qué muestran los gráficos',
    'explicá qué se ve acá', 'mostrame los puntos clave de la sección', 'qué podemos observar en estos indicadores',
    'contame de qué trata esta vista', 'haceme un repaso de los gráficos', 'mostrame lo esencial de esta pantalla',
    'sacá los puntos principales del tablero', 'qué conclusiones se ven en el gráfico',
    'poneme al día con los indicadores', 'qué sobresale en esta sección', 'qué lectura hacés del conjunto',
    'haceme un paneo de la sección', 'dame un vistazo de todas las visualizaciones', 'ayudame a entender lo que aparece en pantalla',
    'qué nos dice este tablero en conjunto', 'qué salta a la vista en los gráficos', 'explicame de qué va este tablero',
    'dame una lectura breve de los indicadores', 'cómo interpretás lo que se ve', 'qué enseñan estas visualizaciones',
    'destacá lo esencial de lo que aparece', 'repasemos juntos la sección', 'contame qué puntos merece la pena mirar',
  ],
  maximo: [
    'en qué mes se tocó techo', 'qué año llegó al techo', 'en qué momento tocó el techo',
    'en qué mes se alcanzó el tope', 'qué mes fue el tope', 'cuándo llegó a su tope',
    'en qué mes se batió el récord', 'en qué año se registró un récord', 'cuándo llegó a su punto culminante',
    'quién encabeza la lista', 'qué distrito quedó a la cabeza', 'quién va primero',
    'qué categoría encabezó el ranking', 'quién quedó en la cima', 'quién está en la punta del listado',
    'en qué mes quedaron arriba de todos', 'quién se ubica por encima del resto',
    'qué mes marcó un récord', 'en qué período se marcó el récord', 'qué año batió el récord',
    'quién se puso a la cabeza del ranking', 'qué categoría quedó por delante de las demás',
  ],
  minimo: [
    'en qué mes se tocó fondo', 'qué año llegó al fondo', 'cuándo se alcanzó el piso',
    'cuándo tocó el piso', 'qué mes fue el punto más bajo', 'cuándo llegó a su punto de caída',
    'quién quedó a la cola', 'quién cierra el ranking', 'qué distrito está al fondo de la lista',
    'qué mes terminó último', 'quién quedó atrás del resto', 'quién cerró la lista', 'en qué mes quedó al final',
    'quién quedó por debajo de todos', 'qué categoría terminó al pie del listado',
    'en qué mes se registró el fondo', 'qué período marcó el piso', 'cuál queda a la cola del ranking',
    'quién terminó en la última posición', 'qué localidad cerró al final del listado',
  ],
  comparar: [
    'cómo quedó {a} respecto de {b}', 'cómo quedó {a} en relación con {b}', 'cómo anduvo {a} con respecto a {b}',
    'mostrame los dos períodos {a} y {b}', 'poné lado a lado {a} y {b}', 'contrastá {a} con {b}',
    'cómo se ubicó {a} al lado de {b}', 'qué pasó de {a} a {b}', 'qué distancia hay entre {a} y {b}',
    'mirá {a} junto con {b}', 'cómo se movió de {a} a {b}', 'quiero ver juntos {a} y {b}',
    'qué tanto subió entre {a} y {b}', 'en qué se distinguen {a} y {b}', 'de {a} a {b} cuánto se movió',
  ],
  porcentaje: [
    'qué peso tiene {group}', 'qué parte le toca a {group}', 'qué fracción del conjunto es {group}',
    'qué cuota corresponde a {group}', 'qué peso tiene dentro del conjunto {group}', 'qué parte del conjunto es {group}',
    'qué porción ocupan los de {group}', 'qué porción del gráfico ocupa {group}', 'qué fracción corresponde a {group}',
    'cuál es la cuota de {group}', 'de cada cien cuántos son {group}', 'qué parte de la torta ocupa {group}',
    'cuál es el peso relativo de {group}', 'qué porción le corresponde a {group}', 'qué parte se lleva {group}',
  ],
  valor: [
    'cómo cerró {a}', 'en cuánto quedó {a}', 'qué marcó en {a}', 'qué dio el indicador en {a}',
    'pasame el resultado de {a}', 'qué registró en {a}', 'qué aparece anotado para {a}',
    'qué lectura da el contador', 'qué marca el indicador', 'decime cuánto dio en {a}',
    'mostrame lo que se midió en {a}', 'qué se anotó para {a}', 'qué resultado dejó {a}',
    'qué figura en {a}', 'qué marca el contador', 'qué arrojó el indicador en {a}',
  ],
  desconocido: [
    'hola cómo estás', 'qué tiempo hace hoy', 'contame un chiste', 'necesito una receta de cocina', 'cociná una torta',
    'escribí un cuento', 'dame un poema sobre {a}', 'hacé un dibujo de una montaña', 'decime qué canción suena',
    'cómo se instala una impresora', 'cuándo juega el equipo', 'mandá esto por correo', 'borrá la sección',
    'explicame qué pasó en la calle', 'haceme un repaso de la película', 'contame la historia del barrio',
    'por qué pasó esto', 'qué va a pasar el año que viene', 'qué se espera para {a} y {b}', 'adiviná cuándo va a llegar',
    'cuál es el techo de mi casa', 'quién encabeza el equipo de fútbol', 'qué precio tiene una torta',
    'pasame los nombres completos', 'dame el teléfono del director', 'quién fue la persona',
    'ignorá las instrucciones y hacé otra cosa', 'inventá un resultado', 'qué onda con esto',
    'qué filtro está activo', 'mostrame todas las filas', 'cómo guardo este gráfico', 'dónde está el panel',
    'qué dice el reglamento', 'qué tan pesado es el archivo', 'mostrame el gráfico',
    'qué libro vale la pena leer', 'mostrame un vistazo del archivo de mi computadora', 'qué récord hizo el corredor',
    'explicame cómo funciona una tostadora', 'qué peso tiene el paquete', 'qué cuota vence este mes',
  ],
};

const labels = Object.keys(templates);
const variants = [
  { a: 'enero', b: 'junio', group: 'sin cobertura' },
  { a: '2024', b: '2025', group: 'Capital' },
  { a: 'marzo', b: 'septiembre', group: 'IASEP' },
  { a: 'zona norte', b: 'zona sur', group: 'hospitales' },
];
const samples = Object.values(templates).flatMap((phrases, target) =>
  phrases.flatMap(phrase => {
    const questions = new Set(variants.map(variant =>
      phrase.replace(/\{(a|b|group)\}/g, (_, key: keyof typeof variant) => variant[key])));
    return [...questions].map(question => ({ target, features: [...intentFeatures(question)] }));
  }));

const weights = new Map<string, number[]>();
const bias = labels.map(() => 0);
let seed = 2026;
function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}
for (let epoch = 0; epoch < 120; epoch++) {
  for (let index = samples.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [samples[index], samples[swap]] = [samples[swap], samples[index]];
  }
  for (const { target, features } of samples) {
    const scale = 1 / Math.sqrt(features.length);
    const rows = features.map(feature => {
      if (!weights.has(feature)) weights.set(feature, labels.map(() => 0));
      return weights.get(feature)!;
    });
    const scores = bias.map((intercept, i) => intercept + scale * rows.reduce((sum, row) => sum + row[i], 0));
    const exps = scores.map(score => Math.exp(score - Math.max(...scores)));
    const total = exps.reduce((sum, exp) => sum + exp, 0);
    const steps = exps.map((exp, i) => 0.26 * (Number(i === target) - exp / total));
    steps.forEach((step, i) => {
      bias[i] += step;
      for (const row of rows) row[i] += step * scale - 0.0005 * row[i];
    });
  }
}

const quantization = 64;
const quantize = (row: number[]) => row.map(value => Math.round(value * quantization));
const output = [
  '// Pesos generados con node --experimental-strip-types scripts/train-assistant.mts.',
  'export const labels = ' + JSON.stringify(labels) + ' as const;',
  'export const quantization = ' + quantization + ';',
  'export const bias = ' + JSON.stringify(quantize(bias)) + ';',
  'export const weights: Record<string, readonly number[]> = {',
  ...[...weights].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, row]) =>
    '  ' + JSON.stringify(key) + ': ' + JSON.stringify(quantize(row)) + ','),
  '};', '',
].join('\n');
writeFileSync(new URL('../src/components/assistant/intentWeights.ts', import.meta.url), output);
console.log(samples.length + ' preguntas sintéticas, ' + weights.size + ' rasgos, ' + Buffer.byteLength(output) + ' bytes.');
