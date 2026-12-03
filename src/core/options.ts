// The three-option pipeline (editor spec, 2026-12-01).
//
// Every input, whatever it is, produces exactly three complete
// options: Light, Moderate, and Substantial. The pipeline is fully
// local and deterministic: grammar and punctuation fixes first, then
// the structure-first engine at each strength, with protected content
// (numbers, dates, citations, quotations, URLs, headings, hedges, and
// the writer's own Do Not Change list) shielded from every swap. Each
// candidate is verified against the original before it is allowed to
// exist; a candidate that loses protected content is replaced by the
// next safer option, and the safest floor is the grammar-fixed
// original itself. No change beats an unsafe change.

import type { BankEntry, ParaphraseEntry } from './types';
import {
	confidenceForReason,
	currentReplacement,
	paraphrasePassage,
	renderPassage,
	specLabelForReason,
} from './passage';
import { lookupWord } from './bank';
import type { ParaphraseStrength, PassageResult } from './passage';
import {
	grammarFixes,
	protectedPhrasesFor,
	verifyPreservation,
} from './protect';
import type { PreservationReport, TextFix } from './protect';

export type TonePreference = 'neutral' | 'formal' | 'natural' | 'simpler';

export interface RewordPrefs {
	/** Words and phrases the writer says must remain unchanged. */
	doNotChange: string[];
	/** Grammar, punctuation, and obvious clarity corrections only. */
	minimalChange: boolean;
	/** Keep the writer's own word choices in Light and Moderate. */
	preserveVoice: boolean;
	/** Drop swaps that make the text longer. */
	concise: boolean;
	tone: TonePreference;
	/** The professor's posture (Jason, 2026-12-02): synonyms lead at
	 * every level so the writer sees the range of English, each swap
	 * carries a teaching note, and Substantial leans formal unless a
	 * plainer tone was chosen. Overrides the preserve-voice word-swap
	 * filter while on. */
	professorMode: boolean;
}

export const DEFAULT_PREFS: RewordPrefs = {
	doNotChange: [],
	minimalChange: false,
	preserveVoice: true,
	concise: false,
	tone: 'neutral',
	professorMode: true,
};

export interface ChangeSummaryLine {
	label: string;
	confidence: 'high' | 'medium' | 'low';
	count: number;
}

export interface RewordOption {
	level: ParaphraseStrength;
	label: 'Light' | 'Moderate' | 'Substantial';
	result: PassageResult;
	/** The option as plain text, with current choices applied. */
	text: string;
	/** Grammar and punctuation fixes included in every option. */
	fixes: TextFix[];
	/** Explanation lines for the changes this option makes. */
	changes: ChangeSummaryLine[];
	/** Set when verification rejected this level and a safer option
	 * was substituted; names the level actually used. */
	fellBackFrom: ParaphraseStrength | null;
	/** True when the option is the original wording (fixes aside):
	 * the text was already clear at this level. */
	unchanged: boolean;
	version: number;
}

export interface ThreeOptions {
	options: [RewordOption, RewordOption, RewordOption];
	/** The grammar-fixed base text every option started from. */
	baseText: string;
}

const LEVELS: { level: ParaphraseStrength; label: RewordOption['label'] }[] = [
	{ level: 'light', label: 'Light' },
	{ level: 'moderate', label: 'Moderate' },
	{ level: 'substantial', label: 'Substantial' },
];

function emptyResult(text: string): PassageResult {
	return {
		segments: [{ type: 'text', text }],
		groups: new Map(),
		version: 1,
		swapCount: 0,
	};
}

export function cloneResult(result: PassageResult): PassageResult {
	return {
		segments: result.segments.map((segment) =>
			segment.type === 'text'
				? { type: 'text' as const, text: segment.text }
				: { type: 'swap' as const, swap: { ...segment.swap } },
		),
		groups: new Map(
			[...result.groups.entries()].map(([key, group]) => [
				key,
				{ ...group },
			]),
		),
		version: result.version,
		swapCount: result.swapCount,
	};
}

/** How many swaps are currently applied in a result. */
export function appliedChangeCount(result: PassageResult): number {
	let count = 0;
	for (const segment of result.segments) {
		if (segment.type !== 'swap') continue;
		const group = result.groups.get(segment.swap.groupKey);
		if (group && group.choice >= 0) count++;
	}
	return count;
}

export function summarizeChanges(
	result: PassageResult,
	fixes: TextFix[],
): ChangeSummaryLine[] {
	const byLabel = new Map<string, ChangeSummaryLine>();
	for (const fix of fixes) {
		byLabel.set(fix.label, {
			label: fix.label,
			confidence: 'high',
			count: fix.count,
		});
	}
	for (const segment of result.segments) {
		if (segment.type !== 'swap' || !segment.swap.reason) continue;
		const group = result.groups.get(segment.swap.groupKey);
		if (!group || group.choice < 0) continue;
		const label = specLabelForReason(segment.swap.reason);
		const existing = byLabel.get(label);
		if (existing) existing.count++;
		else
			byLabel.set(label, {
				label,
				confidence: confidenceForReason(segment.swap.reason),
				count: 1,
			});
	}
	const order = ['high', 'medium', 'low'];
	return [...byLabel.values()].sort(
		(a, b) => order.indexOf(a.confidence) - order.indexOf(b.confidence),
	);
}

const FORMAL_REGISTERS = ['Academic', 'Formal', 'Professional'];
const PLAIN_REGISTERS = ['General'];

/**
 * Which bank registers should supply the default alternatives for a
 * level. Tone is honored through the bank's own register labels, so
 * "more formal" means alternatives the bank itself marks Academic or
 * Formal come first, and "simpler" means General ones do. Word length
 * is never a proxy for register: the longest alternative is often the
 * worst fit, which is exactly the misfit the professor standard
 * exists to prevent (Jason, 2026-12-02).
 */
function registerPreferenceFor(
	prefs: RewordPrefs,
	level: ParaphraseStrength,
): string[] | undefined {
	if (prefs.tone === 'formal') return FORMAL_REGISTERS;
	if (prefs.tone === 'simpler') return PLAIN_REGISTERS;
	if (prefs.professorMode && level === 'substantial') {
		// The Substantial option is the register lesson: the elevated
		// version of the writer's own words.
		return FORMAL_REGISTERS;
	}
	return undefined;
}

/** Post-choice preference filters, applied per group. */
function applyPreferenceFilters(
	result: PassageResult,
	level: ParaphraseStrength,
	prefs: RewordPrefs,
): void {
	const firstSwapByGroup = new Map<string, { original: string; options: string[]; optionIds: number[]; reason?: string }>();
	for (const segment of result.segments) {
		if (segment.type !== 'swap') continue;
		if (!firstSwapByGroup.has(segment.swap.groupKey))
			firstSwapByGroup.set(segment.swap.groupKey, segment.swap);
	}
	for (const [groupKey, swap] of firstSwapByGroup) {
		const group = result.groups.get(groupKey);
		if (!group || group.choice < 0) continue;
		if (
			prefs.preserveVoice &&
			!prefs.professorMode &&
			level !== 'substantial' &&
			swap.reason === 'Word choice improved'
		) {
			group.choice = -1;
			continue;
		}
		if (prefs.concise) {
			const at = swap.optionIds.indexOf(group.choice);
			const replacement = at === -1 ? swap.original : swap.options[at];
			if ((replacement ?? '').length > swap.original.length + 2)
				group.choice = -1;
		}
	}
}

export interface LevelOutcome {
	result: PassageResult;
	report: PreservationReport;
}

/** Lines whose format is content: headings and list items. */
function structuralLines(text: string): string[] {
	return text
		.split('\n')
		.map((line) => line.trim())
		.filter(
			(line) =>
				/^#{1,6}\s/.test(line) || /^[-*•]\s/.test(line) || /^\d+[.)]\s/.test(line),
		);
}

/**
 * Format preservation, checked alongside meaning: the candidate must
 * keep the same paragraph blocks as the base text, and every heading
 * and list line must survive verbatim on its own line. A revision
 * that merges a heading into a sentence, or rewrites a list item,
 * fails here and falls back to the safer option.
 */
export function structureIntact(baseText: string, candidate: string): boolean {
	if (baseText.split('\n\n').length !== candidate.split('\n\n').length)
		return false;
	const candidateLines = new Set(
		candidate.split('\n').map((line) => line.trim()),
	);
	return structuralLines(baseText).every((line) => candidateLines.has(line));
}

function buildLevel(
	baseText: string,
	originalText: string,
	paraphrases: ParaphraseEntry[],
	bank: BankEntry[],
	prefs: RewordPrefs,
	level: ParaphraseStrength,
	version: number,
	protectedPhrases: string[],
): LevelOutcome {
	if (prefs.minimalChange) {
		return {
			result: emptyResult(baseText),
			report: verifyPreservation(originalText, baseText),
		};
	}
	const result = paraphrasePassage(baseText, paraphrases, bank, version, {
		strength: level,
		protectedPhrases,
		registerPreference: registerPreferenceFor(prefs, level),
	});
	applyPreferenceFilters(result, level, prefs);
	const candidateText = renderPassage(result);
	const report = verifyPreservation(originalText, candidateText);
	if (!structureIntact(baseText, candidateText)) {
		report.ok = false;
		report.missing.push('(paragraph, heading, or list structure)');
	}
	return { result, report };
}

/**
 * Build one level, verifying it and substituting the safer floor when
 * verification fails. Exported for the panel's Another version action,
 * which rebuilds a single level at a new version.
 */
export function buildVerifiedLevel(
	baseText: string,
	originalText: string,
	paraphrases: ParaphraseEntry[],
	bank: BankEntry[],
	prefs: RewordPrefs,
	level: ParaphraseStrength,
	version: number,
	fallback: PassageResult | null,
): { result: PassageResult; fellBack: boolean } {
	const protectedPhrases = [
		...protectedPhrasesFor(originalText),
		...prefs.doNotChange,
	];
	const outcome = buildLevel(
		baseText,
		originalText,
		paraphrases,
		bank,
		prefs,
		level,
		version,
		protectedPhrases,
	);
	if (outcome.report.ok) return { result: outcome.result, fellBack: false };
	if (fallback) return { result: cloneResult(fallback), fellBack: true };
	return { result: emptyResult(baseText), fellBack: true };
}

export interface ProfessorNote {
	/** The writer's original word or phrase. */
	original: string;
	/** The replacement this option currently uses. */
	chosen: string;
	/** Other alternatives the bank offers for the same word. */
	alternatives: string[];
	/** The bank's register label for the word, when known. */
	register: string;
	/** The bank's usage note, when one exists. */
	note?: string;
}

/**
 * The professor's teaching notes for one option: every applied word
 * or phrase swap, with the alternatives that were considered and the
 * bank's register and usage guidance. This is how the writer learns
 * the range of a word instead of just receiving a replacement.
 * Capped so the panel stays readable.
 */
export function professorNotes(
	result: PassageResult,
	bank: BankEntry[],
	limit = 12,
): ProfessorNote[] {
	const notes: ProfessorNote[] = [];
	const seen = new Set<string>();
	for (const segment of result.segments) {
		if (segment.type !== 'swap') continue;
		const swap = segment.swap;
		if (
			swap.reason !== 'Word choice improved' &&
			swap.reason !== 'Meaning-preserving phrase change'
		)
			continue;
		const group = result.groups.get(swap.groupKey);
		if (!group || group.choice < 0) continue;
		if (seen.has(swap.groupKey)) continue;
		seen.add(swap.groupKey);
		const chosen = currentReplacement(result, swap);
		if (chosen === swap.original) continue;
		let alternatives: string[] = [];
		let register = '';
		let note: string | undefined;
		if (swap.groupKey.startsWith('word:')) {
			const headword = swap.groupKey.slice('word:'.length);
			const lookup = lookupWord(headword, bank);
			const pool = new Set<string>();
			for (const entry of lookup.matches) {
				if (!register) register = entry.register;
				if (!note && entry.note) note = entry.note;
				for (const alt of entry.alternatives) pool.add(alt);
			}
			alternatives = [...pool].filter(
				(alt) =>
					alt.toLowerCase() !== chosen.toLowerCase() &&
					alt.toLowerCase() !== swap.original.toLowerCase(),
			);
		} else {
			alternatives = swap.options.filter(
				(option) => option !== chosen && option !== swap.original,
			);
		}
		notes.push({
			original: swap.original,
			chosen,
			alternatives,
			register,
			note,
		});
		if (notes.length >= limit) break;
	}
	return notes;
}

/** The full pipeline: exactly three verified options for any input. */
export function buildThreeOptions(
	text: string,
	paraphrases: ParaphraseEntry[],
	bank: BankEntry[],
	prefs: RewordPrefs = DEFAULT_PREFS,
): ThreeOptions {
	const fixed = grammarFixes(text);
	const baseText = fixed.text;
	const protectedPhrases = [
		...protectedPhrasesFor(text),
		...prefs.doNotChange,
	];
	const built = new Map<ParaphraseStrength, RewordOption>();
	let safer: PassageResult | null = null;
	for (const { level, label } of LEVELS) {
		const outcome = buildLevel(
			baseText,
			text,
			paraphrases,
			bank,
			prefs,
			level,
			1,
			protectedPhrases,
		);
		let result = outcome.result;
		let fellBackFrom: ParaphraseStrength | null = null;
		if (!outcome.report.ok) {
			result = safer ? cloneResult(safer) : emptyResult(baseText);
			fellBackFrom = level;
		}
		safer = result;
		built.set(level, {
			level,
			label,
			result,
			text: renderPassage(result),
			fixes: fixed.fixes,
			changes: summarizeChanges(result, fixed.fixes),
			fellBackFrom,
			unchanged: renderPassage(result) === baseText,
			version: 1,
		});
	}
	return {
		options: [
			built.get('light') as RewordOption,
			built.get('moderate') as RewordOption,
			built.get('substantial') as RewordOption,
		],
		baseText,
	};
}
