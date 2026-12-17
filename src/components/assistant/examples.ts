import type { Intent } from './analysis';

// Nearest neighbours over character trigrams. The training set is static and synthetic.
// Never add user questions, dashboard values or previous answers to this index.
const examples: Partial<Record<Intent, string[]>> = {
  resumen: [
    'dame un pantallazo', 'pantallazo de la sección', 'contame lo más destacado',
    'contame lo importante', 'qué se observa', 'qué se ve en el tablero',
    'explicame el tablero', 'explicame esta sección', 'en pocas palabras',
    'haceme un balance', 'qué dicen los gráficos', 'visión general',
  ],
  maximo: [
    'cuándo se tocó techo', 'cuál llegó al techo', 'quién encabeza la lista',
    'qué mes quedó a la cabeza', 'qué mes va primero', 'qué categoría quedó primera',
    'quién ocupa el primer lugar', 'cuál está a la cabeza', 'en qué mes hubo un récord',
    'qué mes fue el tope', 'cuándo se alcanzó el tope', 'récord mensual',
  ],
  minimo: [
    'cuándo se tocó fondo', 'cuál quedó al final de la lista', 'qué mes quedó último',
    'quién ocupa el último lugar', 'qué categoría quedó última', 'cuál está a la cola',
    'cuál fue el piso', 'en qué mes se alcanzó el piso', 'piso mensual',
  ],
  porcentaje: ['qué fracción supone', 'qué peso tiene', 'cuál es la cuota'],
  valor: ['qué registró', 'cuál es el resultado', 'qué marca el contador'],
};

function features(text: string) {
  const words = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/);
  const terms = words.filter(word => word.length > 2 && !/^(que|cual|como|una|del|las|los|por|para|con|mes|ano|fue|hubo|grafico|datos|seccion|tablero)$/.test(word));
  const result = new Set<string>();
  for (const term of terms) {
    const padded = '^' + term + '$';
    for (let i = 0; i + 2 < padded.length; i++) result.add(padded.slice(i, i + 3));
  }
  return result;
}

const training = Object.entries(examples).flatMap(([intent, phrases]) =>
  phrases.map(phrase => ({ intent: intent as Intent, terms: features(phrase) })));

export function classifyExamples(question: string): Intent {
  const terms = features(question);
  if (terms.size < 4) return 'desconocido';
  const neighbours = training.map(({ intent, terms: sample }) => {
    let common = 0;
    for (const term of sample) if (terms.has(term)) common++;
    return { intent, similarity: common / Math.sqrt(terms.size * sample.size) };
  }).sort((a, b) => b.similarity - a.similarity);
  const best = neighbours[0];
  const other = neighbours.find(n => n.intent !== best.intent);
  // Avoid guesses for distant examples or similarly ranked but contradictory intents.
  if (best.similarity < 0.69 || other && best.similarity - other.similarity < 0.14) return 'desconocido';
  return best.intent;
}
