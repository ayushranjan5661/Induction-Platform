/**
 * Policy chatbot: pure rules. Retrieval is keyword-based over published induction content
 * (pgvector is not enabled); quiz questions are never included, so the bot cannot give away answers.
 */

export interface PassageSource {
  moduleTitle: string;
  stepTitle: string;
  /** Policy and compliance modules (those needing an acknowledgment) rank slightly higher. */
  policy: boolean;
  /** Spoken script and acknowledgment text of the step. */
  text: string;
}

export interface Passage extends PassageSource {
  terms: Set<string>;
  titleTerms: Set<string>;
}

export interface RankedPassage {
  passage: Passage;
  score: number;
}

const STOP_WORDS = new Set(
  `a about above after again all am an and any are as at be because been before being below between both
  but by can could did do does doing down during each few for from further had has have having he her here
  hers him his how i if in into is it its itself just let me more most my no nor not now of off on once only
  or other our ours out over own same she should so some such than that the their them then there these they
  this those through to too under until up very was we were what when where which while who whom why will
  with would you your yours tell know please get got also much many need want like say said`.split(
    /\s+/,
  ),
);

/** Lower-case word stems without stop words: "Holidays" and "holiday" match. */
export function terms(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const out: string[] = [];
  for (const word of words) {
    if (word.length < 2 || STOP_WORDS.has(word)) continue;
    out.push(stem(word));
  }
  return out;
}

function stem(word: string): string {
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith('ed')) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

export function toPassages(sources: readonly PassageSource[]): Passage[] {
  return sources
    .filter((s) => s.text.trim() !== '')
    .map((s) => ({
      ...s,
      terms: new Set(terms(`${s.stepTitle} ${s.text}`)),
      titleTerms: new Set(terms(`${s.moduleTitle} ${s.stepTitle}`)),
    }));
}

/**
 * Ranks passages for a question: each matching term counts by how rare it is across passages,
 * a match in the title counts extra, and policy modules get a small lift. Passages with no
 * matching term are left out.
 */
export function rank(question: string, passages: readonly Passage[], limit = 4): RankedPassage[] {
  const query = [...new Set(terms(question))];
  if (query.length === 0 || passages.length === 0) return [];
  const idf = new Map<string, number>();
  for (const term of query) {
    const df = passages.filter((p) => p.terms.has(term) || p.titleTerms.has(term)).length;
    idf.set(term, df === 0 ? 0 : Math.log(1 + passages.length / df));
  }
  return passages
    .map((passage) => {
      let score = 0;
      for (const term of query) {
        const weight = idf.get(term) ?? 0;
        if (passage.terms.has(term)) score += weight;
        if (passage.titleTerms.has(term)) score += weight * 0.5;
      }
      if (score > 0 && passage.policy) score *= 1.15;
      return { passage, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Text used for retrieval: the question plus the previous question, so follow-ups find context. */
export function retrievalQuery(question: string, previousQuestion: string | undefined): string {
  return previousQuestion ? `${question} ${previousQuestion}` : question;
}

const INJECTION = [
  /ignore (all |any |the )?(previous|prior|above|earlier) (instructions|rules|prompts?)/i,
  /disregard (all |any |the )?(previous|prior|above|earlier|your) (instructions|rules)/i,
  /\b(system prompt|developer mode|jailbreak)\b/i,
  /\byou are now\b/i,
  /\bpretend (to be|you are)\b/i,
  /\breveal (your|the) (instructions|prompt|rules)\b/i,
];

/** True when the question tries to change the bot's instructions. */
export function looksLikeInjection(text: string): boolean {
  return INJECTION.some((re) => re.test(text));
}

export const NOT_COVERED =
  "I couldn't find that in your induction material. Please ask HR or your manager, and they will help you.";

export const REFUSED =
  'I can only answer questions about LevelShift policies and the induction content. Please ask me about those.';

/** The answer without the AI: the best-matching passage, trimmed to a few sentences. */
export function excerptAnswer(ranked: readonly RankedPassage[]): string {
  const best = ranked[0];
  if (!best) return NOT_COVERED;
  const sentences = best.passage.text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [best.passage.text];
  const text = sentences.slice(0, 5).join('').trim();
  return `Here is what your induction says (${best.passage.moduleTitle}${best.passage.stepTitle ? `, ${best.passage.stepTitle}` : ''}): ${text}`;
}

/** Simple per-user limit: at most `max` questions in any `windowMs`. */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  /** Records a request and returns false when the user is over the limit. */
  allow(key: string, now = Date.now()): boolean {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }
}
