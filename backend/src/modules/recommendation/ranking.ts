// Fit smooth inverse document frequencies on the visible catalog for this request.
const tokens = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
export function vectorizer(documents: string[]) {
  const df = new Map<string, number>();
  for (const text of documents)
    for (const word of new Set(tokens(text))) df.set(word, (df.get(word) ?? 0) + 1);
  return (text: string) => {
    const weights = new Map<string, number>();
    for (const word of tokens(text))
      if (df.has(word)) weights.set(word, (weights.get(word) ?? 0) + 1);
    let squares = 0;
    for (const [word, count] of weights) {
      const idf = 1 + Math.log((1 + documents.length) / (1 + df.get(word)!));
      const weight = (1 + Math.log(count)) * idf;
      squares += weight * weight;
      weights.set(word, weight);
    }
    for (const [word, weight] of weights) weights.set(word, weight / Math.sqrt(squares));
    return weights;
  };
}

export function cosine(a: Map<string, number>, b: Map<string, number>) {
  let dot = 0;
  for (const [word, weight] of a) dot += weight * (b.get(word) ?? 0);
  return Math.min(1, dot);
}

export function score(signals: {
  content?: number; history?: number; city?: number; budget?: number; rating: number;
}) {
  const weights = { content: 60, history: 15, city: 10, budget: 5, rating: 10 };
  let sum = 0, total = 0;
  for (const key of Object.keys(weights) as (keyof typeof weights)[]) {
    const value = signals[key];
    if (value === undefined) continue;
    total += weights[key];
    sum += weights[key] * value;
  }
  return Math.round(10000 * sum / total) / 100;
}
