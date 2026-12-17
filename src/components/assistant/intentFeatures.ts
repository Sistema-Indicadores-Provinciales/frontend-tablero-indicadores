const periods = /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|(?:19|20)\d{2})\b/g;

export function intentFeatures(question: string) {
  const words = question.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(periods, 'periodo').replace(/[^a-z0-9]+/g, ' ').trim().split(/ +/).filter(Boolean);
  const features = new Set<string>();
  words.forEach((word, index) => {
    features.add('w:' + word);
    if (index) features.add('b:' + words[index - 1] + ' ' + word);
    if (word.length < 4) return;
    const padded = '^' + word + '$';
    for (let i = 0; i <= padded.length - 3; i++) features.add('c:' + padded.slice(i, i + 3));
  });
  return features;
}
