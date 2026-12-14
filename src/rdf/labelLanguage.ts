/**
 * Chooses which of several language-tagged literals to show, e.g. between
 * `rdfs:label "Component"@en, "部品"@ja`.
 *
 * With a preferred language (such as "en", "ja" or "en-gb"), candidates rank:
 * the exact tag, then the same primary subtag ("en-GB" for "en-US"), then an
 * untagged literal, then English, then anything else. Without one, the last
 * candidate wins, which is how the viewer always behaved, so a document
 * without language tags renders exactly as before. Ties also go to the last
 * candidate, for the same reason.
 */
import type { Locale } from "../locale";

export interface LanguageTagged {
  language?: string;
}

const RANK_EXACT = 4;
const RANK_SAME_PRIMARY = 3;
const RANK_UNTAGGED = 2;
const RANK_ENGLISH = 1;
const RANK_OTHER = 0;

function primarySubtag(tag: string): string {
  return tag.split("-")[0];
}

function rank(language: string | undefined, preferred: string): number {
  if (!language) return RANK_UNTAGGED;
  const tag = language.toLowerCase();
  if (tag === preferred) return RANK_EXACT;
  if (primarySubtag(tag) === primarySubtag(preferred)) return RANK_SAME_PRIMARY;
  return primarySubtag(tag) === "en" ? RANK_ENGLISH : RANK_OTHER;
}

export function pickByLanguage<T extends LanguageTagged>(
  candidates: readonly T[],
  preferredLanguage?: string,
): T | undefined {
  if (candidates.length === 0) return undefined;
  if (!preferredLanguage) return candidates[candidates.length - 1];
  const preferred = preferredLanguage.toLowerCase();
  let best = candidates[0];
  let bestRank = rank(best.language, preferred);
  for (const candidate of candidates.slice(1)) {
    const candidateRank = rank(candidate.language, preferred);
    if (candidateRank >= bestRank) {
      best = candidate;
      bestRank = candidateRank;
    }
  }
  return best;
}

/**
 * The language labels are picked in. An explicit locale wins; `auto` uses the
 * browser's full language tag rather than the UI's en/ja, so a page read in
 * German still prefers `@de` labels even though the toolbar is in English.
 */
export function labelLanguageFor(locale: Locale, browserLanguage: string | undefined): string {
  if (locale === "en" || locale === "ja") return locale;
  return browserLanguage ? browserLanguage.toLowerCase() : "en";
}
