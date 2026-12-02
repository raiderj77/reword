// Protected content and meaning preservation (editor spec, 2026-12-01).
//
// The paraphrase engine may restructure sentences and adjust wording,
// but some parts of a writer's text are not wording: names of facts.
// Numbers, dates, citations, quotations, DOIs, URLs, headings, and the
// words that carry the writer's certainty (may, suggests, likely) must
// survive every option exactly. This module detects those spans, feeds
// them to the engine as protected phrases so no swap lands inside them,
// and afterwards verifies, token by token, that nothing protected was
// lost and no new number was invented. A candidate that fails
// verification is never shown; the pipeline falls back to a safer
// option, and prefers the original wording over an unsafe change.

export type ProtectedKind =
	| 'quotation'
	| 'citation'
	| 'number'
	| 'date'
	| 'url'
	| 'heading';

export interface ProtectedSpan {
	start: number;
	end: number;
	kind: ProtectedKind;
	text: string;
}

/** Certainty and qualification markers. Weakening one of these changes
 * what the writer claimed, so they are protected like facts. */
export const HEDGE_WORDS: string[] = [
	'may',
	'might',
	'could',
	'appears',
	'appears to',
	'appear to',
	'suggests',
	'suggest',
	'likely',
	'possibly',
	'seems',
	'seems to',
	'seem to',
	'tends to',
	'tend to',
	'indicates',
	'indicate',
	'uncertain',
	'may demonstrate',
	'may be associated with',
];

const MONTHS =
	'January|February|March|April|May|June|July|August|September|October|November|December';

function collect(
	text: string,
	finder: RegExp,
	kind: ProtectedKind,
	out: ProtectedSpan[],
): void {
	for (const match of text.matchAll(finder)) {
		out.push({
			start: match.index,
			end: match.index + match[0].length,
			kind,
			text: match[0],
		});
	}
}

/** Every protected span in the text, sorted, overlaps removed (the
 * earliest, then longest, span wins). */
export function detectProtectedSpans(text: string): ProtectedSpan[] {
	const found: ProtectedSpan[] = [];
	collect(text, /"[^"\n]{1,400}"/g, 'quotation', found);
	collect(text, /“[^”\n]{1,400}”/g, 'quotation', found);
	collect(
		text,
		/(?<![A-Za-z])'[^'\n]{3,400}'(?![A-Za-z])/g,
		'quotation',
		found,
	);
	collect(
		text,
		/\([^()\n]{0,140}?\b(?:1[5-9]\d{2}|20\d{2})[a-z]?\b[^()\n]{0,100}?\)/g,
		'citation',
		found,
	);
	collect(text, /\b(?:https?:\/\/|doi:|10\.\d{4,9}\/)\S+/gi, 'url', found);
	collect(
		text,
		new RegExp(
			`\\b(?:${MONTHS})\\s+\\d{1,2}(?:st|nd|rd|th)?,\\s*\\d{4}\\b`,
			'g',
		),
		'date',
		found,
	);
	collect(text, /\b\d{4}-\d{2}-\d{2}\b/g, 'date', found);
	collect(text, /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, 'date', found);
	collect(
		text,
		/\$?\d[\d,]*(?:\.\d+)?(?:\s?(?:%|percent|million|billion|thousand|degrees(?:\s(?:Celsius|Fahrenheit))?|Celsius|Fahrenheit|mg|kg|g|cm|mm|km|ml|Hz|kHz|MHz|kcal))?/g,
		'number',
		found,
	);
	for (const match of text.matchAll(/^#{1,6}\s+.*$/gm)) {
		found.push({
			start: match.index,
			end: match.index + match[0].length,
			kind: 'heading',
			text: match[0],
		});
	}
	found.sort((a, b) => a.start - b.start || b.end - a.end);
	const out: ProtectedSpan[] = [];
	for (const span of found) {
		if (out.some((kept) => span.start < kept.end && span.end > kept.start))
			continue;
		out.push(span);
	}
	return out;
}

/** The strings handed to the engine as extra protected phrases: whole
 * quotations, citations, URLs, numbers, and dates, plus every hedge
 * word, so no swap is placed inside any of them. */
export function protectedPhrasesFor(text: string): string[] {
	const phrases = new Set<string>();
	for (const span of detectProtectedSpans(text)) phrases.add(span.text);
	for (const hedge of HEDGE_WORDS) phrases.add(hedge);
	return [...phrases];
}

function numberTokens(text: string): string[] {
	return (text.match(/\$?\d[\d,]*(?:\.\d+)?/g) ?? []).map((token) =>
		token.replace(/[$,]/g, ''),
	);
}

function exactTokens(text: string, kinds: ProtectedKind[]): string[] {
	return detectProtectedSpans(text)
		.filter((span) => kinds.includes(span.kind))
		.map((span) => span.text);
}

function hedgeCounts(text: string): Map<string, number> {
	const counts = new Map<string, number>();
	const lower = ` ${text.toLowerCase()} `;
	for (const hedge of HEDGE_WORDS) {
		const hits = lower.split(` ${hedge} `).length - 1;
		if (hits > 0) counts.set(hedge, hits);
	}
	return counts;
}

function multisetMissing(
	wanted: string[],
	available: string[],
): string[] {
	const pool = [...available];
	const missing: string[] = [];
	for (const item of wanted) {
		const at = pool.indexOf(item);
		if (at === -1) missing.push(item);
		else pool.splice(at, 1);
	}
	return missing;
}

export interface PreservationReport {
	ok: boolean;
	/** Protected strings present in the original but lost or weakened. */
	missing: string[];
	/** Numbers present in the candidate but not in the original. */
	addedNumbers: string[];
}

/**
 * The meaning-preservation check, run on every option before it is
 * shown: every number, date, citation, quotation, and URL from the
 * original must still be there, the writer's hedges must not be
 * weakened (their counts may not drop), and the candidate may not
 * introduce a number the original never had.
 */
export function verifyPreservation(
	original: string,
	candidate: string,
): PreservationReport {
	const missing: string[] = [];
	missing.push(
		...multisetMissing(
			exactTokens(original, ['quotation', 'citation', 'url']),
			exactTokens(candidate, ['quotation', 'citation', 'url']),
		),
	);
	missing.push(
		...multisetMissing(numberTokens(original), numberTokens(candidate)),
	);
	const candidateHedges = hedgeCounts(candidate);
	for (const [hedge, count] of hedgeCounts(original)) {
		if ((candidateHedges.get(hedge) ?? 0) < count) missing.push(hedge);
	}
	const addedNumbers = multisetMissing(
		numberTokens(candidate),
		numberTokens(original),
	);
	return { ok: missing.length === 0 && addedNumbers.length === 0, missing, addedNumbers };
}

// ---- grammar and punctuation fixes ------------------------------------------

export interface TextFix {
	label: 'Grammar correction' | 'Punctuation correction';
	count: number;
}

export interface GrammarFixResult {
	text: string;
	fixes: TextFix[];
}

const ABBREVIATIONS = new Set([
	'e.g',
	'i.e',
	'etc',
	'al',
	'fig',
	'dr',
	'mr',
	'mrs',
	'ms',
	'vs',
	'approx',
	'st',
	'jr',
	'sr',
	'prof',
	'no',
]);

function wordBefore(text: string, at: number): string {
	const before = text.slice(0, at);
	const match = /([A-Za-z]+(?:\.[A-Za-z]+)?)\.?$/.exec(before);
	return (match?.[1] ?? '').toLowerCase();
}

const DEDUPE_WORDS = new Set([
	'the',
	'a',
	'an',
	'of',
	'to',
	'in',
	'on',
	'at',
	'by',
	'for',
	'with',
	'is',
	'was',
	'are',
	'were',
	'be',
	'been',
	'and',
	'or',
]);

/**
 * High-confidence, deterministic corrections only: doubled function
 * words, the standalone pronoun "i", sentence-start capitalization
 * (abbreviation-aware), spacing around punctuation, and a missing
 * space after a sentence period. Quoted, cited, and URL spans are
 * masked out first and restored untouched: a fix never edits inside
 * protected content.
 */
export function grammarFixes(text: string): GrammarFixResult {
	const masked = detectProtectedSpans(text).filter(
		(span) =>
			span.kind === 'quotation' ||
			span.kind === 'citation' ||
			span.kind === 'url',
	);
	const segments: { text: string; locked: boolean }[] = [];
	let cursor = 0;
	for (const span of masked) {
		if (span.start > cursor)
			segments.push({ text: text.slice(cursor, span.start), locked: false });
		segments.push({ text: span.text, locked: true });
		cursor = span.end;
	}
	if (cursor < text.length)
		segments.push({ text: text.slice(cursor), locked: false });

	let grammar = 0;
	let punctuation = 0;
	const fixSegment = (segment: string, isTextStart: boolean): string => {
		let out = segment;
		out = out.replace(/\b([A-Za-z]+)(\s+)\1\b/gi, (whole, word: string) => {
			if (!DEDUPE_WORDS.has(word.toLowerCase())) return whole;
			grammar++;
			return word;
		});
		out = out.replace(/(?<![A-Za-z])i(?![A-Za-z])/g, () => {
			grammar++;
			return 'I';
		});
		out = out.replace(/([.!?])(\s+)([a-z])/g, (whole, punct, space, letter: string, offset: number, full: string) => {
			if (ABBREVIATIONS.has(wordBefore(full, offset))) return whole;
			grammar++;
			return `${punct}${space}${letter.toUpperCase()}`;
		});
		if (isTextStart) {
			out = out.replace(
				/^(\s*)([a-z])/,
				(whole, lead: string, letter: string) => {
					grammar++;
					return `${lead}${letter.toUpperCase()}`;
				},
			);
		}
		out = out.replace(/\s+([,.;:!?])/g, (_whole, punct: string) => {
			punctuation++;
			return punct;
		});
		out = out.replace(/([,;:])([A-Za-z])/g, (_whole, punct: string, letter: string) => {
			punctuation++;
			return `${punct} ${letter}`;
		});
		out = out.replace(/(\S) {2,}/g, (_whole, ch: string) => {
			punctuation++;
			return `${ch} `;
		});
		out = out.replace(/([a-z])\.([A-Z])/g, (whole, left: string, right: string, offset: number, full: string) => {
			if (ABBREVIATIONS.has(wordBefore(full, offset + 1))) return whole;
			punctuation++;
			return `${left}. ${right}`;
		});
		return out;
	};
	const fixed = segments
		.map((segment, index) =>
			segment.locked ? segment.text : fixSegment(segment.text, index === 0),
		)
		.join('');
	const fixes: TextFix[] = [];
	if (grammar > 0) fixes.push({ label: 'Grammar correction', count: grammar });
	if (punctuation > 0)
		fixes.push({ label: 'Punctuation correction', count: punctuation });
	return { text: fixed, fixes };
}
