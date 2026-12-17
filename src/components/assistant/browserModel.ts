import type { Intent } from './analysis';
import { intentFeatures } from './intentFeatures';
import { bias, labels, quantization, weights } from './intentWeights';

// Undefined leaves the decision to the existing heuristics. A confident
// "desconocido" is a learned rejection and should stay unknown.
export function classifyInBrowser(question: string): Intent | undefined {
  const features = intentFeatures(question);
  if (!features.size) return;

  const scores = bias.slice();
  const scale = 1 / Math.sqrt(features.size);
  let matches = 0;
  for (const feature of features) {
    const row = weights[feature];
    if (!row) continue;
    matches++;
    row.forEach((weight, index) => { scores[index] += weight * scale; });
  }

  if (matches < 4 || matches / features.size < 0.45) return;
  const ranked = scores.map((score, index) => ({ label: labels[index], score })).sort((a, b) => b.score - a.score);
  const [best, next] = ranked;
  const confidence = 1 / ranked.reduce((sum, entry) => sum + Math.exp((entry.score - best.score) / quantization), 0);
  if (confidence < 0.62 || best.score - next.score < quantization) return;
  return best.label;
}
