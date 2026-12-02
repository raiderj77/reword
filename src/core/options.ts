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
	paraphrasePassage,
	renderPassage,
	specLabelForReason,
} from './passage';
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
}

export const DEFAULT_PREFS: RewordPrefs = {
	doNotChange: [],
	minimalChange: false,
	preserveVoice: true,
	concise: false,
	tone: 'neutral',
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

/** Bias a result's group choices toward a tone preference by picking,
 * per group, the alternative that fits: the shortest for simpler
 * wording, the longest for a more formal register. Neutral and
 * natural keep the engine's own ordering. */
function applyToneBias(result: PassageResult, tone: TonePreference): void {
	if (tone !== 'simpler' && tone !== 'formal') return;
	const byGroup = new Map<string, Map<number, string>>();
	for (const segment of result.segments) {
		if (segment.type !== 'swap') continue;
		const swap = segment.swap;
		let options = byGroup.get(swap.groupKey);
		if (!options) {
			options = new Map();
			byGroup.set(swap.groupKey, options);
		}
		swap.options.forEach((option, at) => {
			const id = swap.optionIds[at];
			if (id !== undefined && !options.has(id)) options.set(id, option);
		});
	}
	for (const [groupKey, options] of byGroup) {
		const group = result.groups.get(groupKey);
		if (!group || group.choice < 0 || options.size < 2) continue;
		let bestId = group.choice;
		let bestLength = options.get(group.choice)?.length ?? -1;
		for (const [id, option] of options) {
			const better =
				tone === 'simpler'
					? option.length < bestLength
					: option.length > bestLength;
			if (better) {
				bestId = id;
				bestLength = option.length;
			}
		}
		group.choice = bestId;
	}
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
	});
	applyToneBias(result, prefs.tone);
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
