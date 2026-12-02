// Fuzzy matching for the search box: letters in order, not necessarily together.

const SEPARATORS = new Set(["-", "_", " ", ".", "/", "\\", ":"]);

/**
 * Null when `query` isn't a subsequence of `text`. Higher is better: a point
 * per letter, +3 when it follows the previous match, +5 at the start of the
 * text or of a word.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  let score = 0;
  let ti = 0;
  let prev = -2;
  for (const ch of q) {
    if (ch === " ") continue;
    const at = t.indexOf(ch, ti);
    if (at < 0) return null;
    score += 1;
    if (at === prev + 1) score += 3;
    if (at === 0 || SEPARATORS.has(t[at - 1])) score += 5;
    prev = at;
    ti = at + 1;
  }
  return score;
}
