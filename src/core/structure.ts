// Structure-first paraphrasing (spec: docs/paraphraser-spec-2026-11-30.md).
//
// The passage engine used to paraphrase mainly by swapping words. This
// module is the layer above that: it reads a sentence's grammatical
// structure and offers whole-sentence restructurings first (voice flips,
// clause moves, nominalization changes, cleft reduction, combining and
// splitting). Word swaps remain available in the engine, but they are the
// last priority, never the primary method.
//
// Every transform is conservative: it fires only on a sentence shape it
// can parse with confidence, and otherwise leaves the sentence exactly as
// written. Preserving the original always beats a doubtful rewrite.

export type ParaphraseStrength = 'light' | 'moderate' | 'substantial';

export type ChangeReason =
	| 'Sentence restructured'
	| 'Grammar improvement'
	| 'Clarity improvement'
	| 'Concision'
	| 'Academic tone'
	| 'Repetition removed'
	| 'Word choice improved'
	| 'Meaning-preserving phrase change'
	| 'No change recommended';

/** How safe a class of change is, per the editor spec: grammar and
 * punctuation are high, restructuring and repetition removal are
 * medium, vocabulary changes are low and stay out of the light option
 * beyond the bank's first alternative. */
export type Confidence = 'high' | 'medium' | 'low';

export function confidenceForReason(reason: ChangeReason): Confidence {
	switch (reason) {
		case 'Grammar improvement':
			return 'high';
		case 'Sentence restructured':
		case 'Repetition removed':
		case 'Concision':
		case 'Clarity improvement':
			return 'medium';
		default:
			return 'low';
	}
}

/** The change-explanation labels the panel shows, mapped from the
 * engine's internal reasons. */
export function specLabelForReason(reason: ChangeReason): string {
	switch (reason) {
		case 'Grammar improvement':
			return 'Grammar correction';
		case 'Sentence restructured':
			return 'Sentence restructuring';
		case 'Repetition removed':
			return 'Repetition removed';
		case 'Concision':
		case 'Clarity improvement':
			return 'Clarity improved';
		case 'Academic tone':
		case 'Word choice improved':
		case 'Meaning-preserving phrase change':
			return 'Vocabulary improved';
		case 'No change recommended':
			return 'No change recommended';
	}
}

export interface StructuralAlternative {
	text: string;
	reason: ChangeReason;
}

export interface SentenceAnalysis {
	subject: string;
	verb: string;
	object: string;
	complement: string;
	dependentClauses: string[];
	prepositionalPhrases: string[];
	voice: 'active' | 'passive' | 'unknown';
}

// ---- protected terminology ---------------------------------------------------

/**
 * Established academic terms and fixed compounds that no layer may swap
 * inside. The list is data, not code paths: callers may pass extra terms
 * (the panel's protected list setting) and they merge with these.
 */
export const PROTECTED_PHRASES: string[] = [
	'research question',
	'annotated bibliography',
	'citation',
	'reference',
	'publication year',
	'methodology',
	'theoretical framework',
	'literature review',
	'work permit',
];

export function mergeProtectedPhrases(extra?: string[]): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const term of [...PROTECTED_PHRASES, ...(extra ?? [])]) {
		const norm = term.trim().toLowerCase();
		if (!norm || seen.has(norm)) continue;
		seen.add(norm);
		out.push(norm);
	}
	return out;
}

// ---- small language helpers ----------------------------------------------------

const IRREGULAR_VERBS: Record<string, { past: string; participle: string }> = {
	make: { past: 'made', participle: 'made' },
	take: { past: 'took', participle: 'taken' },
	write: { past: 'wrote', participle: 'written' },
	give: { past: 'gave', participle: 'given' },
	show: { past: 'showed', participle: 'shown' },
	find: { past: 'found', participle: 'found' },
	build: { past: 'built', participle: 'built' },
	send: { past: 'sent', participle: 'sent' },
	choose: { past: 'chose', participle: 'chosen' },
	read: { past: 'read', participle: 'read' },
	set: { past: 'set', participle: 'set' },
	put: { past: 'put', participle: 'put' },
	draw: { past: 'drew', participle: 'drawn' },
	grow: { past: 'grew', participle: 'grown' },
	know: { past: 'knew', participle: 'known' },
	hold: { past: 'held', participle: 'held' },
	keep: { past: 'kept', participle: 'kept' },
	bring: { past: 'brought', participle: 'brought' },
};

function needsDoubling(stem: string): boolean {
	const vowelGroups = stem.match(/[aeiou]+/g)?.length ?? 0;
	return vowelGroups === 1 && /[^aeiou][aeiou][^aeiouwxy]$/.test(stem);
}

export function pastOf(stem: string): string {
	const irregular = IRREGULAR_VERBS[stem];
	if (irregular) return irregular.past;
	if (stem.endsWith('e')) return stem + 'd';
	if (/[^aeiou]y$/.test(stem)) return stem.slice(0, -1) + 'ied';
	if (needsDoubling(stem)) return stem + stem.charAt(stem.length - 1) + 'ed';
	return stem + 'ed';
}

export function participleOf(stem: string): string {
	const irregular = IRREGULAR_VERBS[stem];
	if (irregular) return irregular.participle;
	return pastOf(stem);
}

/** Recover a verb stem from a past-tense or participle form. */
export function stemOfPast(form: string): string | null {
	for (const [stem, forms] of Object.entries(IRREGULAR_VERBS)) {
		if (forms.past === form || forms.participle === form) return stem;
	}
	if (form.endsWith('ied') && form.length > 4) return form.slice(0, -3) + 'y';
	if (form.endsWith('ed') && form.length > 3) {
		const stem = form.slice(0, -2);
		if (
			stem.length >= 2 &&
			stem.charAt(stem.length - 1) === stem.charAt(stem.length - 2) &&
			needsDoubling(stem.slice(0, -1))
		) {
			return stem.slice(0, -1);
		}
		if (/[a-z]e$/.test(form.slice(0, -1))) return form.slice(0, -1);
		return stem;
	}
	if (form.endsWith('en') && form.length > 3) return form.slice(0, -2);
	return null;
}

function thirdPerson(stem: string): string {
	if (/(?:ss|x|z|ch|sh)$/.test(stem)) return stem + 'es';
	if (/[^aeiou]y$/.test(stem)) return stem.slice(0, -1) + 'ies';
	return stem + 's';
}

function capitalize(text: string): string {
	return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** Lowercase a noun phrase moved away from sentence start, keeping "I",
 * acronyms, and proper-looking names intact. Articles always lower. */
function decapitalizeNP(np: string): string {
	const first = np.split(/\s+/)[0] ?? '';
	if (/^(the|a|an|this|that|these|those|my|his|her|their|our|your|its)$/i.test(first)) {
		return first.toLowerCase() + np.slice(first.length);
	}
	if (first === 'I' || (first.length > 1 && first === first.toUpperCase())) {
		return np;
	}
	// A sentence-initial capital on an ordinary word lowers; a name keeps
	// its capital only when it also appears capitalized mid-sentence,
	// which a single sentence cannot show, so common nouns lower and the
	// common academic subjects (researchers, the study handled above) are
	// the article cases. Names are the accepted miss.
	return first.charAt(0).toLowerCase() + first.slice(1) + np.slice(first.length);
}

function isPluralNP(np: string): boolean {
	const words = np.trim().split(/\s+/);
	const last = (words[words.length - 1] ?? '').toLowerCase();
	if (/(?:analyses|theses|data|criteria|phenomena)$/.test(last)) return true;
	if (last === 'i' || last === 'we' || last === 'they') return true;
	return /s$/.test(last) && !/(?:ss|us|is)$/.test(last);
}

// ---- sentence analysis -----------------------------------------------------------

const AUXILIARY = new Set([
	'was', 'were', 'is', 'are', 'been', 'be', 'has', 'have', 'had',
	'will', 'would', 'can', 'could', 'may', 'might', 'shall', 'should',
	'do', 'does', 'did',
]);

const SUBORDINATORS = [
	'because', 'although', 'though', 'when', 'while', 'if', 'since',
	'unless', 'until', 'after', 'before', 'whereas',
];

/**
 * A heuristic read of one sentence: subject, main verb, object, and the
 * clause and phrase inventory the spec asks for. Fields it cannot place
 * with confidence come back empty rather than guessed.
 */
export function analyzeSentence(sentence: string): SentenceAnalysis {
	const text = sentence.trim().replace(/[.!?]+$/, '');
	const words = text.split(/\s+/).filter(Boolean);
	const analysis: SentenceAnalysis = {
		subject: '',
		verb: '',
		object: '',
		complement: '',
		dependentClauses: [],
		prepositionalPhrases: [],
		voice: 'unknown',
	};

	for (const match of text.matchAll(
		/\b(?:in|on|at|by|for|with|from|to|of|about|between|through|during|under|over|against|within|across)\s+[a-z][a-z\s]*?(?=[,.;]|$|\s+(?:in|on|at|by|for|with|from|to|of|about)\s)/gi,
	)) {
		analysis.prepositionalPhrases.push(match[0].trim());
	}
	for (const sub of SUBORDINATORS) {
		const fronted = new RegExp(`^${sub}\\s+(.+?),`, 'i').exec(text);
		if (fronted) analysis.dependentClauses.push(`${sub} ${fronted[1]}`);
		const trailed = new RegExp(`\\b${sub}\\s+([^,]+)$`, 'i').exec(text);
		if (trailed && !fronted) {
			analysis.dependentClauses.push(`${sub} ${trailed[1]}`);
		}
	}

	// Passive: NP + be-aux + participle (+ by NP).
	const passive = /^(.+?)\s+(was|were|is|are|been|be)\s+([a-z]+(?:ed|en))\b\s*(.*)$/i.exec(text);
	if (passive) {
		analysis.subject = (passive[1] ?? '').trim();
		analysis.verb = (passive[3] ?? '').trim();
		analysis.voice = 'passive';
		const by = /^by\s+(.+)$/i.exec((passive[4] ?? '').trim());
		if (by) analysis.complement = (by[1] ?? '').trim();
		else analysis.object = (passive[4] ?? '').trim();
		return analysis;
	}

	// Active: the first word that looks like a main verb (past form, third
	// person, or a known light verb) splits subject from the rest.
	for (let i = 1; i < Math.min(words.length - 1, 7); i++) {
		const word = (words[i] ?? '').toLowerCase().replace(/[^a-z]/g, '');
		if (AUXILIARY.has(word)) continue;
		if (/(?:ed|s)$/.test(word) && word.length >= 3) {
			analysis.subject = words.slice(0, i).join(' ');
			analysis.verb = words[i] ?? '';
			analysis.object = words.slice(i + 1).join(' ');
			analysis.voice = 'active';
			return analysis;
		}
	}
	if (words.length >= 2) {
		analysis.subject = words[0] ?? '';
	}
	return analysis;
}

// ---- structural transforms ---------------------------------------------------------

interface CoreSentence {
	/** Sentence text without its terminal punctuation. */
	body: string;
	punct: string;
}

function splitPunct(sentence: string): CoreSentence {
	const trimmed = sentence.trim();
	const match = /[.!?]+["'”’)\]]*$/.exec(trimmed);
	if (!match) return { body: trimmed, punct: '.' };
	return {
		body: trimmed.slice(0, trimmed.length - match[0].length).trim(),
		punct: match[0],
	};
}

const NON_TRANSITIVE = new Set([
	'seem', 'seems', 'seemed', 'appear', 'appears', 'appeared', 'occur',
	'occurs', 'occurred', 'happen', 'happens', 'happened', 'exist', 'exists',
	'existed', 'belong', 'belongs', 'belonged', 'consist', 'consists',
	'consisted', 'remain', 'remains', 'remained', 'become', 'becomes',
	'became', 'arrive', 'arrives', 'arrived',
]);

/** Active -> passive, on a simple transitive sentence only. */
function activeToPassive(body: string, punct: string): string | null {
	if (/[,;:]/.test(body)) return null;
	const match = /^([A-Za-z][A-Za-z\s'’-]{0,40}?)\s+([a-z]+(?:ed|s))\s+(.+)$/.exec(body);
	if (!match) return null;
	const subject = (match[1] ?? '').trim();
	const verbForm = (match[2] ?? '').toLowerCase();
	const object = (match[3] ?? '').trim();
	if (subject.split(/\s+/).length > 5 || object.split(/\s+/).length > 8) return null;
	// An object carrying its own prepositional phrase ("the method in two
	// schools") passivizes into broken agreement; leave it active.
	if (/\s(?:in|on|at|for|with|from|to|of|through|between)\s/i.test(object)) return null;
	if (/^(i|we|you|he|she|it|they|this|that)$/i.test(subject)) return null;
	if (NON_TRANSITIVE.has(verbForm)) return null;
	if (/\b(?:because|although|when|while|if|since|that|which|who)\b/i.test(body)) return null;
	let stem: string | null;
	let aux: string;
	let participle: string;
	if (verbForm.endsWith('ed')) {
		stem = stemOfPast(verbForm);
		if (!stem) return null;
		participle = participleOf(stem);
		aux = isPluralNP(object) ? 'were' : 'was';
	} else {
		// Present third person: identifies -> identify.
		stem = verbForm.endsWith('ies')
			? verbForm.slice(0, -3) + 'y'
			: verbForm.endsWith('es') && /(?:ss|x|z|ch|sh)es$/.test(verbForm)
				? verbForm.slice(0, -2)
				: verbForm.slice(0, -1);
		participle = participleOf(stem);
		aux = isPluralNP(object) ? 'are' : 'is';
	}
	return `${capitalize(object)} ${aux} ${participle} by ${decapitalizeNP(subject)}${punct}`;
}

/** Passive -> active, when the by-agent is named. */
function passiveToActive(body: string, punct: string): string | null {
	if (/[,;:]/.test(body)) return null;
	const match = /^(.+?)\s+(was|were|is|are)\s+([a-z]+(?:ed|en))\s+by\s+(.+)$/i.exec(body);
	if (!match) return null;
	const patient = (match[1] ?? '').trim();
	const aux = (match[2] ?? '').toLowerCase();
	const participle = (match[3] ?? '').toLowerCase();
	const agent = (match[4] ?? '').trim();
	if (patient.split(/\s+/).length > 8 || agent.split(/\s+/).length > 5) return null;
	const stem = stemOfPast(participle);
	if (!stem) return null;
	let verb: string;
	if (aux === 'was' || aux === 'were') verb = pastOf(stem);
	else verb = isPluralNP(agent) ? stem : thirdPerson(stem);
	return `${capitalize(agent)} ${verb} ${decapitalizeNP(patient)}${punct}`;
}

/** Fronted dependent clause moves behind the main clause. */
function moveClauseBack(body: string, punct: string): string | null {
	const fronted = new RegExp(
		`^(${SUBORDINATORS.join('|')})\\s+(.+?),\\s+(.+)$`,
		'i',
	).exec(body);
	if (fronted) {
		const conjunction = (fronted[1] ?? '').toLowerCase();
		const clause = (fronted[2] ?? '').trim();
		let main = (fronted[3] ?? '').trim();
		// The spec's own example swaps a pronoun: "Because the article was
		// relevant, I included it" reads naturally as "I included the
		// article because it was relevant". When the main clause ends in
		// the pronoun "it" and the dependent clause opens with a noun
		// phrase subject, trade them.
		if (/\bit$/i.test(main)) {
			const clauseSubject = /^((?:the|a|an|this|that)\s+[a-z]+(?:\s+[a-z]+)?)\s+(?:was|were|is|are|has|have|had)\b/i.exec(clause);
			if (clauseSubject) {
				const np = clauseSubject[1] ?? '';
				main = main.replace(/\bit$/i, np.toLowerCase());
				const rest = clause.slice(np.length).trim();
				return `${capitalize(main)} ${conjunction} it ${rest}${punct}`;
			}
		}
		return `${capitalize(main)} ${conjunction} ${clause.charAt(0).toLowerCase() + clause.slice(1)}${punct}`;
	}
	return null;
}

/** A trailing dependent clause moves to the front (substantial only:
 * fronting a clause is a bigger reshaping than the reverse). */
function moveClauseFront(body: string, punct: string): string | null {
	const trailed = new RegExp(
		`^(.+?)\\s+(${SUBORDINATORS.join('|')})\\s+(.+)$`,
		'i',
	).exec(body);
	if (trailed && !/,/.test(body)) {
		const main = (trailed[1] ?? '').trim();
		const conjunction = (trailed[2] ?? '').toLowerCase();
		const clause = (trailed[3] ?? '').trim();
		return `${capitalize(conjunction)} ${clause}, ${decapitalizeNP(main)}${punct}`;
	}
	return null;
}

/** Cleft reduction: "What I found interesting was that..." unwraps. */
function reduceCleft(body: string, punct: string): string | null {
	const match = /^What\s+(.+?)\s+(found|consider|considered|regard|regarded)\s+(interesting|important|surprising|notable|significant)\s+was\s+that\s+(.+)$/i.exec(body);
	if (!match) return null;
	const subject = (match[1] ?? '').trim();
	const verb = (match[2] ?? '').toLowerCase();
	const quality = (match[3] ?? '').toLowerCase();
	const clause = (match[4] ?? '').trim();
	return `${capitalize(subject)} ${verb} it ${quality} that ${clause}${punct}`;
}

const NOUN_TO_VERB: Record<string, string> = {
	correction: 'correct',
	suggestion: 'suggest',
	revision: 'revise',
	decision: 'decide',
	analysis: 'analyse',
	description: 'describe',
	explanation: 'explain',
	investigation: 'investigate',
	assessment: 'assess',
	evaluation: 'evaluate',
	comparison: 'compare',
	discussion: 'discuss',
	examination: 'examine',
	conclusion: 'conclude',
	introduction: 'introduce',
	improvement: 'improve',
	development: 'develop',
	selection: 'select',
	identification: 'identify',
	application: 'apply',
};

/** "I made a correction to the reference" -> "I corrected the reference". */
function nominalToVerb(body: string, punct: string): string | null {
	const match = /^(.+?)\s+(made|makes|make|making|did|does|gave|gives|provided|provides|performed|performs|conducted|conducts)\s+(?:a|an)\s+([a-z]+)\s+(?:to|of|on|for|into|in)\s+(.+)$/i.exec(body);
	if (!match) return null;
	const subject = (match[1] ?? '').trim();
	const light = (match[2] ?? '').toLowerCase();
	const noun = (match[3] ?? '').toLowerCase();
	const rest = (match[4] ?? '').trim();
	const stem = NOUN_TO_VERB[noun];
	if (!stem) return null;
	let verb: string;
	if (['made', 'did', 'gave', 'provided', 'performed', 'conducted'].includes(light)) {
		verb = pastOf(stem);
	} else if (light === 'making') {
		verb = stem.endsWith('e') && !/(?:ee|ye|oe)$/.test(stem)
			? stem.slice(0, -1) + 'ing'
			: stem + 'ing';
	} else {
		verb = thirdPerson(stem);
	}
	return `${capitalize(subject)} ${verb} ${rest}${punct}`;
}

/** "The AI suggested revising the section" -> "...provided a suggestion
 * for revising the section". Offered as an alternative, never the default
 * direction: the verb form is usually the clearer one. */
function verbToNominal(body: string, punct: string): string | null {
	const match = /^(.+?)\s+(suggested|recommended)\s+([a-z]+ing\b.+)$/i.exec(body);
	if (!match) return null;
	const subject = (match[1] ?? '').trim();
	const verb = (match[2] ?? '').toLowerCase();
	const gerund = (match[3] ?? '').trim();
	const noun = verb === 'suggested' ? 'suggestion' : 'recommendation';
	return `${capitalize(subject)} provided a ${noun} for ${gerund}${punct}`;
}

/**
 * Every structural alternative for one sentence at a strength, best
 * first. Light returns none: light means minimal changes and the
 * original structure stays.
 */
export function structuralAlternatives(
	sentence: string,
	strength: ParaphraseStrength,
): StructuralAlternative[] {
	if (strength === 'light') return [];
	const { body, punct } = splitPunct(sentence);
	if (!body || body.split(/\s+/).length < 3) return [];
	const out: StructuralAlternative[] = [];
	const push = (text: string | null, reason: ChangeReason) => {
		if (!text) return;
		if (text.replace(/[.!?]+$/, '') === body) return;
		if (out.some((alt) => alt.text === text)) return;
		if (fluencyIssues(sentence, text).length > 0) return;
		out.push({ text, reason });
	};
	push(reduceCleft(body, punct), 'Sentence restructured');
	push(nominalToVerb(body, punct), 'Concision');
	push(moveClauseBack(body, punct), 'Sentence restructured');
	push(passiveToActive(body, punct), 'Sentence restructured');
	if (strength === 'substantial') {
		// Turning an active sentence passive, fronting a trailing clause,
		// and nominalizing a verb all make the sentence heavier; they are
		// offered only at substantial strength, never as a moderate default.
		push(activeToPassive(body, punct), 'Sentence restructured');
		push(moveClauseFront(body, punct), 'Sentence restructured');
		push(verbToNominal(body, punct), 'Sentence restructured');
	}
	return out;
}

/** Split a long sentence at a coordinating break (substantial only). */
export function splitAlternative(
	sentence: string,
	strength: ParaphraseStrength,
): StructuralAlternative | null {
	if (strength !== 'substantial') return null;
	const { body, punct } = splitPunct(sentence);
	if (body.split(/\s+/).length < 24) return null;
	const semi = body.indexOf('; ');
	if (semi > 0) {
		const first = body.slice(0, semi).trim();
		const second = body.slice(semi + 2).trim();
		return {
			text: `${capitalize(first)}. ${capitalize(second)}${punct}`,
			reason: 'Clarity improvement',
		};
	}
	const andAt = body.indexOf(', and ');
	if (andAt > 0) {
		const first = body.slice(0, andAt).trim();
		const second = body.slice(andAt + 6).trim();
		if (first.split(/\s+/).length >= 6 && second.split(/\s+/).length >= 4) {
			return {
				text: `${capitalize(first)}. ${capitalize(second)}${punct}`,
				reason: 'Clarity improvement',
			};
		}
	}
	return null;
}

/** Combine two short neighbouring sentences (substantial only). */
export function combineAlternative(
	first: string,
	second: string,
	strength: ParaphraseStrength,
): StructuralAlternative | null {
	if (strength !== 'substantial') return null;
	const a = splitPunct(first);
	const b = splitPunct(second);
	if (a.body.split(/\s+/).length > 10 || b.body.split(/\s+/).length > 12) {
		return null;
	}
	const secondBody = /^[A-Z]/.test(b.body) && !/^(I|The|A|An)\b/.test(b.body)
		? b.body
		: b.body.charAt(0).toLowerCase() + b.body.slice(1);
	return {
		text: `${a.body}, and ${secondBody}${b.punct}`,
		reason: 'Sentence restructured',
	};
}

// ---- fluency and paragraph checks ---------------------------------------------------

/**
 * The post-paraphrase fluency gate. Any issue here rejects a structural
 * alternative outright, and the panel can surface the same checks on a
 * finished rewrite. Low confidence means keep the original.
 */
export function fluencyIssues(original: string, rewritten: string): string[] {
	const issues: string[] = [];
	if (/\s{2,}/.test(rewritten)) issues.push('double spacing');
	if (/\b([a-z]+)\s+\1\b/i.test(rewritten)) issues.push('repeated word');
	if (/\[[^\]]+\]/.test(rewritten)) issues.push('unfilled placeholder');
	if (!/^[A-Z0-9"“'(]/.test(rewritten.trim())) issues.push('starts lowercase');
	if (!/[.!?]["'”’)\]]*$/.test(rewritten.trim())) {
		issues.push('missing terminal punctuation');
	}
	const originalWords = original.split(/\s+/).filter(Boolean).length;
	const rewrittenWords = rewritten.split(/\s+/).filter(Boolean).length;
	if (
		originalWords >= 6 &&
		(rewrittenWords < originalWords * 0.55 ||
			rewrittenWords > originalWords * 1.6)
	) {
		issues.push('length changed enough to risk meaning');
	}
	return issues;
}

export interface ParagraphReport {
	passiveCount: number;
	sentenceCount: number;
	warnings: string[];
}

/** The final paragraph-level context check from the spec. */
export function paragraphCheck(
	original: string,
	rewritten: string,
	protectedPhrases: string[] = PROTECTED_PHRASES,
): ParagraphReport {
	const warnings: string[] = [];
	// Split on sentence boundaries without a regex lookbehind (lookbehinds
	// are banned on older iOS, and this plugin runs on mobile).
	const sentences: string[] = [];
	{
		const boundary = /[.!?]+["'”’)\]]*(?=\s|$)/g;
		let start = 0;
		for (const match of rewritten.matchAll(boundary)) {
			sentences.push(rewritten.slice(start, match.index + match[0].length));
			start = match.index + match[0].length;
		}
		if (start < rewritten.length) sentences.push(rewritten.slice(start));
	}
	const trimmedSentences = sentences
		.map((s) => s.trim())
		.filter(Boolean);
	let passiveCount = 0;
	for (const sentence of trimmedSentences) {
		if (analyzeSentence(sentence).voice === 'passive') passiveCount++;
	}
	if (trimmedSentences.length >= 2 && passiveCount / trimmedSentences.length > 0.5) {
		warnings.push('excessive passive voice');
	}
	const lowered = rewritten.toLowerCase();
	const triples = new Map<string, number>();
	for (const match of lowered.matchAll(/\b([a-z]+\s+[a-z]+\s+[a-z]+)\b/g)) {
		const key = match[1] ?? '';
		triples.set(key, (triples.get(key) ?? 0) + 1);
	}
	for (const [phrase, count] of triples) {
		if (count >= 3) warnings.push(`repeated wording: "${phrase}"`);
	}
	for (const term of protectedPhrases) {
		if (
			original.toLowerCase().includes(term) &&
			!lowered.includes(term)
		) {
			warnings.push(`protected term changed: "${term}"`);
		}
	}
	return { passiveCount, sentenceCount: trimmedSentences.length, warnings };
}
