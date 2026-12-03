// Plain node test harness for Reword's platform-free core.
// Bundled and run by tests/build-and-run.mjs (npm test).
import { deflateRawSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import {
	appliedChangeCount,
	buildThreeOptions,
	DEFAULT_PREFS,
	professorNotes,
} from '../src/core/options';
import { grammarFixes, verifyPreservation } from '../src/core/protect';
import {
	applyRewording,
	buildReplacement,
	findParaphraseMatch,
	replaceSpan,
} from '../src/core/paraphrase';
import {
	allAlternatives,
	lookupWord,
	normalizeLookupWord,
} from '../src/core/bank';
import { deferDropdownClose } from '../src/core/dropdown';
import { checkApplyTarget, resolveTarget } from '../src/core/target';
import { chunkText } from '../src/core/chunk';
import { searchPassages } from '../src/core/search';
import type { SearchablePassage } from '../src/core/search';
import {
	docxXmlToText,
	extractText,
	isSupportedFile,
} from '../src/core/extract';
import { PARAPHRASES } from '../src/data';
import { BANK } from '../src/data';
import type { ParaphraseEntry } from '../src/core/types';
import {
	clearChoices,
	cycleSwap,
	isPassageSelection,
	paraphrasePassage,
	renderPassage,
	revertSwap,
	setSwapChoice,
	shouldUsePassage,
} from '../src/core/passage';
import type { PassageSwap } from '../src/core/passage';
import {
	analyzeSentence,
	fluencyIssues,
	paragraphCheck,
	structuralAlternatives,
} from '../src/core/structure';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail?: string): void {
	if (condition) {
		passed += 1;
		console.log(`ok - ${name}`);
	} else {
		failed += 1;
		console.error(`FAIL - ${name}${detail ? ` :: ${detail}` : ''}`);
	}
}

function eq(name: string, actual: unknown, expected: unknown): void {
	check(
		name,
		JSON.stringify(actual) === JSON.stringify(expected),
		`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
	);
}

// ---- paraphrase matching ---------------------------------------------------

const synthetic: ParaphraseEntry[] = [
	{
		id: 't1',
		base: '[source] says that [X] is true.',
		category: 'Test',
		keys: ['[source] says [X] is true.'],
		rewordings: ['According to [source], [X].', '[source] states that [X].'],
	},
];

const exact = findParaphraseMatch(
	'Smith says that the effect is true.',
	synthetic,
);
check('paraphrase exact base matches', exact !== null);
eq('paraphrase exact captures', exact?.captures, ['Smith', 'the effect']);
eq(
	'paraphrase rewording fills by name',
	exact ? applyRewording(exact, 'According to [source], [X].') : '',
	'According to Smith, the effect.',
);

const variant = findParaphraseMatch('Smith says the effect is true.', synthetic);
check('paraphrase variant key matches', variant !== null);
eq('paraphrase variant entry', variant?.entry.id, 't1');

const containedText =
	'Earlier work matters here. Smith says that the effect is true. We build on it.';
const contained = findParaphraseMatch(containedText, synthetic);
check('paraphrase contained matches', contained !== null);
if (contained) {
	eq(
		'paraphrase contained span text',
		containedText.slice(contained.start, contained.end),
		'Smith says that the effect is true.',
	);
	const swapped = replaceSpan(
		containedText,
		contained.start,
		contained.end,
		buildReplacement(contained, 'According to [source], [X].'),
	);
	eq(
		'paraphrase contained swap',
		swapped,
		'Earlier work matters here. According to Smith, the effect. We build on it.',
	);
}

const miss = findParaphraseMatch(
	'The cat sat on the mat yesterday afternoon.',
	synthetic,
);
eq('paraphrase honest miss', miss, null);

// Real shipped data: the free-standing example phrase from the library.
const realHit = findParaphraseMatch(
	'Most researchers agree that the treatment works.',
	PARAPHRASES,
);
check('paraphrase real data hit', realHit !== null);
check(
	'paraphrase real data category',
	(realHit?.entry.rewordings.length ?? 0) >= 3,
);

// ---- shipped data integrity ---------------------------------------------------

eq('paraphrase library size', PARAPHRASES.length, 204);
check(
	'paraphrase entries all have 3+ rewordings',
	PARAPHRASES.every((e) => e.rewordings.length >= 3),
);
eq('word bank entries', BANK.length, 1566);
eq(
	'word bank alternatives',
	BANK.reduce((sum, e) => sum + e.alternatives.length, 0),
	7881,
);
check(
	'word bank distinct headwords',
	new Set(BANK.map((e) => e.headword.toLowerCase())).size >= 1519,
);
check(
	'word bank entries all carry a register and group',
	BANK.every((e) => e.register.length > 0 && e.group.length > 0),
);

// ---- synonyms ------------------------------------------------------------------

const head = lookupWord('affect', BANK);
eq('synonyms headword kind', head.kind, 'headword');
check(
	'synonyms headword alternatives include influence',
	allAlternatives(head).some((a) => a.alternative === 'influence'),
);
eq('synonyms lookup is case-insensitive', lookupWord('Affect', BANK).kind, 'headword');

const reverse = lookupWord('bear on', BANK);
eq('synonyms reverse kind', reverse.kind, 'reverse');
check(
	'synonyms reverse finds affect',
	reverse.matches.some((e) => e.headword === 'affect'),
);
eq('synonyms no-hit', lookupWord('xylophone', BANK).kind, 'none');

// Bank v3 spot lookups: new academic and general material.
const acadVerb = lookupWord('hypothesize', BANK);
eq('synonyms academic verb kind', acadVerb.kind, 'headword');
check(
	'synonyms academic verb alternatives include postulate',
	allAlternatives(acadVerb).some((a) => a.alternative === 'postulate'),
);
check(
	'synonyms academic verb register is Academic',
	acadVerb.matches.every((e) => e.register === 'Academic'),
);
const acadNoun = lookupWord('framework', BANK);
check(
	'synonyms academic noun alternatives include scaffold',
	allAlternatives(acadNoun).some((a) => a.alternative === 'scaffold'),
);
const acadAdj = lookupWord('empirical', BANK);
check(
	'synonyms academic adjective alternatives include observational',
	allAlternatives(acadAdj).some((a) => a.alternative === 'observational'),
);
const generalVerb = lookupWord('break', BANK);
eq('synonyms general verb kind', generalVerb.kind, 'headword');
check(
	'synonyms general verb register is General',
	generalVerb.matches.some((e) => e.register === 'General'),
);
const newReverse = lookupWord('scrutinize', BANK);
eq('synonyms new reverse kind', newReverse.kind, 'reverse');
check(
	'synonyms new reverse finds examine',
	newReverse.matches.some((e) => e.headword === 'examine'),
);

// Bank v4 spot lookups: academic deepening material.
const v4Methods = lookupWord('methodology', BANK);
eq('synonyms v4 methodology kind', v4Methods.kind, 'headword');
check(
	'synonyms v4 methodology alternatives include research design',
	allAlternatives(v4Methods).some((a) => a.alternative === 'research design'),
);
check(
	'synonyms v4 methodology register is Academic',
	v4Methods.matches.every((e) => e.register === 'Academic'),
);
const v4Adverb = lookupWord('arguably', BANK);
eq('synonyms v4 arguably kind', v4Adverb.kind, 'headword');
check(
	'synonyms v4 arguably alternatives include plausibly',
	allAlternatives(v4Adverb).some((a) => a.alternative === 'plausibly'),
);
check(
	'synonyms v4 arguably group is Academic adverbs',
	v4Adverb.matches.some((e) => e.group === 'Academic adverbs'),
);
const v4Cohort = lookupWord('cohort', BANK);
check(
	'synonyms v4 cohort alternatives include study group',
	allAlternatives(v4Cohort).some((a) => a.alternative === 'study group'),
);
const v4Rebuttal = lookupWord('rebuttal', BANK);
check(
	'synonyms v4 rebuttal alternatives include counterargument',
	allAlternatives(v4Rebuttal).some((a) => a.alternative === 'counterargument'),
);

// ---- chunking --------------------------------------------------------------------

const passages = chunkText(
	'First paragraph has several words in it.\n\nSecond paragraph follows here.\n\n\nThird one closes it out.',
	'doc1',
);
eq('chunking paragraph count', passages.length, 3);
eq('chunking stable ids', passages[1]?.id, 'doc1-p1');

const longSentence = 'This sentence is here to fill space in a paragraph. ';
const longPassages = chunkText(longSentence.repeat(30), 'doc2');
check(
	'chunking splits long paragraphs',
	longPassages.length > 1 &&
		longPassages.every((p) => p.text.length <= 750),
	`got ${longPassages.length} passages`,
);

// ---- search ------------------------------------------------------------------------

const searchable: SearchablePassage[] = [
	{
		passage: { id: 'a-p0', text: 'The treatment reduced symptoms over time.' },
		documentTitle: 'Paper A',
		documentId: 'a',
		libraryName: 'Lib',
	},
	{
		passage: {
			id: 'b-p0',
			text: 'Symptoms were recorded weekly. The treatment group improved and the treatment effect held.',
		},
		documentTitle: 'Paper B',
		documentId: 'b',
		libraryName: 'Lib',
	},
	{
		passage: { id: 'c-p0', text: 'Nothing relevant appears in this passage.' },
		documentTitle: 'Paper C',
		documentId: 'c',
		libraryName: 'Lib',
	},
];
const results = searchPassages(searchable, 'treatment');
eq('search finds matching passages only', results.length, 2);
eq('search ranks frequency first', results[0]?.documentId, 'b');
const phraseResults = searchPassages(searchable, 'treatment effect held');
eq('search phrase match ranks first', phraseResults[0]?.documentId, 'b');
eq('search empty query', searchPassages(searchable, '  ').length, 0);

// ---- extraction ----------------------------------------------------------------------

eq(
	'extract supports docx',
	isSupportedFile('paper.docx') && isSupportedFile('notes.md'),
	true,
);
eq('extract rejects pdf', isSupportedFile('paper.pdf'), false);

const txt = await extractText(
	'notes.txt',
	new TextEncoder().encode('Plain text body.').buffer,
);
eq('extract txt', txt, 'Plain text body.');

eq(
	'docx xml to text keeps paragraphs',
	docxXmlToText(
		'<w:p><w:r><w:t>First para.</w:t></w:r></w:p><w:p><w:r><w:t>Second &amp; last.</w:t></w:r></w:p>',
	),
	'First para.\n\nSecond & last.',
);

// Build a tiny .docx (zip) in memory: one stored and one deflated entry.
function buildZip(entries: { name: string; data: Uint8Array; deflate: boolean }[]): ArrayBuffer {
	const encoder = new TextEncoder();
	const chunks: Uint8Array[] = [];
	const central: Uint8Array[] = [];
	let offset = 0;
	for (const entry of entries) {
		const nameBytes = encoder.encode(entry.name);
		const stored = entry.deflate ? deflateRawSync(entry.data) : entry.data;
		const method = entry.deflate ? 8 : 0;
		const local = new Uint8Array(30 + nameBytes.length);
		const lv = new DataView(local.buffer);
		lv.setUint32(0, 0x04034b50, true);
		lv.setUint16(8, method, true);
		lv.setUint32(18, stored.length, true);
		lv.setUint32(22, entry.data.length, true);
		lv.setUint16(26, nameBytes.length, true);
		local.set(nameBytes, 30);
		chunks.push(local, stored);

		const cd = new Uint8Array(46 + nameBytes.length);
		const cv = new DataView(cd.buffer);
		cv.setUint32(0, 0x02014b50, true);
		cv.setUint16(10, method, true);
		cv.setUint32(20, stored.length, true);
		cv.setUint32(24, entry.data.length, true);
		cv.setUint16(28, nameBytes.length, true);
		cv.setUint32(42, offset, true);
		cd.set(nameBytes, 46);
		central.push(cd);
		offset += local.length + stored.length;
	}
	const centralStart = offset;
	let centralSize = 0;
	for (const cd of central) centralSize += cd.length;
	const eocd = new Uint8Array(22);
	const ev = new DataView(eocd.buffer);
	ev.setUint32(0, 0x06054b50, true);
	ev.setUint16(10, entries.length, true);
	ev.setUint32(12, centralSize, true);
	ev.setUint32(16, centralStart, true);
	const all = [...chunks, ...central, eocd];
	const total = all.reduce((sum, c) => sum + c.length, 0);
	const out = new Uint8Array(total);
	let pos = 0;
	for (const chunk of all) {
		out.set(chunk, pos);
		pos += chunk.length;
	}
	return out.buffer;
}

const documentXml =
	'<w:document><w:body><w:p><w:r><w:t>Docx paragraph one.</w:t></w:r></w:p><w:p><w:r><w:t>Docx paragraph two.</w:t></w:r></w:p></w:body></w:document>';
for (const deflate of [false, true]) {
	const docx = buildZip([
		{
			name: 'word/document.xml',
			data: new TextEncoder().encode(documentXml),
			deflate,
		},
	]);
	const extracted = await extractText('paper.docx', docx);
	eq(
		`extract docx (${deflate ? 'deflated' : 'stored'})`,
		extracted,
		'Docx paragraph one.\n\nDocx paragraph two.',
	);
}

let threw = false;
try {
	await extractText('paper.pdf', new ArrayBuffer(4));
} catch {
	threw = true;
}
check('extract pdf throws honestly', threw);

// ---- whole-passage paraphrase -------------------------------------------------

function passageSwaps(text: string, version = 1): PassageSwap[] {
	const result = paraphrasePassage(text, PARAPHRASES, BANK, version);
	return result.segments.flatMap((segment) =>
		segment.type === 'swap' ? [segment.swap] : [],
	);
}

const passageText =
	'The research team used interviews to examine how teachers help students in the classroom. Teachers value the approach because it is important for their daily practice.';
const passageResult = paraphrasePassage(passageText, PARAPHRASES, BANK, 1);
const passageRender = renderPassage(passageResult);
check('passage produces swaps', passageSwaps(passageText).length >= 6);
check(
	'passage word swap lands: used becomes applied',
	passageRender.includes('applied'),
	passageRender,
);
check(
	'passage word swap lands: examine becomes study',
	passageRender.includes('to study how'),
	passageRender,
);
check(
	'passage word swap lands: help becomes assist',
	passageRender.includes('teachers assist students'),
	passageRender,
);
check(
	'passage word swap lands: important becomes central',
	passageRender.includes('is central'),
	passageRender,
);
check(
	'passage word swap lands: because becomes owing to the fact that',
	passageRender.includes('owing to the fact that it is central'),
	passageRender,
);
check(
	'passage uncovered words survive: teachers',
	passageRender.includes('teachers'),
	passageRender,
);
check(
	'passage uncovered words survive: students',
	passageRender.includes('students'),
	passageRender,
);
check(
	'passage render keeps the rest of the passage intact',
	passageRender.includes('in the classroom.') &&
		passageRender.includes('for their daily'),
	passageRender,
);

// Bank v4 headwords swap inside a whole passage: methodology and cohort
// are v4-only entries.
const v4PassageText =
	'The methodology guided the cohort through each phase of the study.';
const v4PassageResult = paraphrasePassage(v4PassageText, PARAPHRASES, BANK, 1);
const v4PassageRender = renderPassage(v4PassageResult);
const v4PassageSwaps = v4PassageResult.segments.flatMap((segment) =>
	segment.type === 'swap' ? [segment.swap] : [],
);
// Spec 2026-11-30 supersedes the v4 swap here: "methodology" is on the
// protected terminology list, so it is no longer swapped to "method"
// (methodology and method do not mean the same thing). Cohort still swaps.
check(
	'passage v4 protected term stays: methodology is not swapped',
	!v4PassageSwaps.some((swap) => swap.original === 'methodology') &&
		v4PassageRender.includes('The methodology guided'),
	v4PassageRender,
);
check(
	'passage v4 word swap lands: cohort becomes group',
	v4PassageSwaps.some((swap) => swap.original === 'cohort') &&
		v4PassageRender.includes('guided the group'),
	v4PassageRender,
);
const v4RebuttalRender = renderPassage(
	paraphrasePassage(
		'The rebuttal answered the critics of the new study design.',
		PARAPHRASES,
		BANK,
		1,
	),
);
check(
	'passage v4 word swap lands: rebuttal becomes counterargument',
	v4RebuttalRender.includes('The counterargument answered'),
	v4RebuttalRender,
);

// Phrase swap wins over a word swap inside the same span.
const phraseText =
	'The groups differed at the start. As a result, the second group improved.';
const phraseResult = paraphrasePassage(phraseText, PARAPHRASES, BANK, 1);
const phraseRender = renderPassage(phraseResult);
const phraseSwaps = phraseResult.segments.flatMap((segment) =>
	segment.type === 'swap' ? [segment.swap] : [],
);
check(
	'passage phrase swap lands: as a result becomes in consequence',
	phraseRender.includes('In consequence,'),
	phraseRender,
);
check(
	'passage phrase span is a single swap',
	phraseSwaps.some((swap) => swap.original === 'As a result'),
);
check(
	'passage word inside a phrase span is not swapped separately',
	!phraseSwaps.some((swap) => swap.original === 'result'),
);

// A library sentence pattern swaps as a phrase inside a longer passage.
const libraryText =
	'Most researchers agree that the treatment works. The treatment helps patients in the trial.';
const libraryResult = paraphrasePassage(libraryText, PARAPHRASES, BANK, 1);
const librarySwaps = libraryResult.segments.flatMap((segment) =>
	segment.type === 'swap' ? [segment.swap] : [],
);
check(
	'passage library pattern swaps as one phrase',
	librarySwaps.some((swap) => swap.groupKey.startsWith('phrase:')),
	JSON.stringify(librarySwaps.map((s) => s.groupKey)),
);
check(
	'passage library render differs from the original sentence',
	renderPassage(libraryResult) !== libraryText,
	renderPassage(libraryResult),
);

// A library phrase swap covers the whole sentence, not a fragment.
check(
	'passage library swap original is the whole sentence',
	librarySwaps.some(
		(swap) =>
			swap.original ===
			'Most researchers agree that the treatment works.',
	),
	JSON.stringify(librarySwaps.map((s) => s.original)),
);

// Connective entries never swap as bare words: the ordinal "first" and
// its kin are ordinary words too often to risk.
const firstText =
	'The first case study used family knowledge to help other recipients.';
check(
	'passage connective word is left alone',
	!passageSwaps(firstText).some((swap) => swap.original === 'first'),
);

// Plural inflection never doubles an s: funds and means stay whole.
const resourceSwaps = passageSwaps('The resources grew over time.').filter(
	(swap) => swap.original === 'resources',
);
check(
	'passage plural options keep s-final stems whole',
	resourceSwaps.length === 1 &&
		resourceSwaps[0]!.options.includes('funds') &&
		resourceSwaps[0]!.options.includes('means') &&
		!resourceSwaps[0]!.options.some((option) => option.includes('ses')),
	JSON.stringify(resourceSwaps[0]?.options),
);

// Capitalization is preserved on a swapped word.
const capText = 'Used well, the method helps teachers.';
const capRender = renderPassage(
	paraphrasePassage(capText, PARAPHRASES, BANK, 1),
);
check(
	'passage capitalization kept on swap',
	capRender.startsWith('Applied well,'),
	capRender,
);

// Version 2 picks different alternatives where they exist.
const versionText = 'The team used the method in two schools.';
const version1 = renderPassage(
	paraphrasePassage(versionText, PARAPHRASES, BANK, 1),
);
const version2 = renderPassage(
	paraphrasePassage(versionText, PARAPHRASES, BANK, 2),
);
check('passage version 1 uses first alternatives', version1.includes('applied'), version1);
check('passage version 2 uses next alternatives', version2.includes('employed'), version2);
check('passage versions differ', version1 !== version2, `${version1} vs ${version2}`);

// The same source word takes the same replacement within one version.
const consistencyText = 'Teachers use records when they use them in class.';
const consistencyRender = renderPassage(
	paraphrasePassage(consistencyText, PARAPHRASES, BANK, 1),
);
eq(
	'passage same word same replacement',
	(consistencyRender.match(/\bapply\b/g) ?? []).length,
	2,
);
check(
	'passage same word not split across alternatives',
	!consistencyRender.includes('employ'),
	consistencyRender,
);

// Per-word cycle walks the alternatives, then restores the original.
const cycleResult = paraphrasePassage(versionText, PARAPHRASES, BANK, 1);
const usedSwap = cycleResult.segments.flatMap((segment) =>
	segment.type === 'swap' ? [segment.swap] : [],
).find((swap) => swap.original === 'used');
check('passage cycle target swap exists', usedSwap !== undefined);
if (usedSwap) {
	cycleSwap(cycleResult, usedSwap.id);
	check(
		'passage cycle moves to the next alternative',
		renderPassage(cycleResult).includes('employed'),
		renderPassage(cycleResult),
	);
	// The bank v4 pool for "use" has more than two alternatives, so walk
	// the cycle until it wraps back to the original wording.
	let restored = false;
	for (let i = 0; i < 10 && !restored; i += 1) {
		cycleSwap(cycleResult, usedSwap.id);
		const rendered = renderPassage(cycleResult);
		restored =
			rendered.includes('used the method') ||
			rendered.includes('used the approach');
	}
	check(
		'passage cycle past the last alternative restores the original',
		restored,
		renderPassage(cycleResult),
	);
}

// Revert restores one word without touching the others.
const revertResult = paraphrasePassage(versionText, PARAPHRASES, BANK, 1);
const methodSwap = revertResult.segments.flatMap((segment) =>
	segment.type === 'swap' ? [segment.swap] : [],
).find((swap) => swap.original === 'method');
check('passage revert target swap exists', methodSwap !== undefined);
if (methodSwap) {
	revertSwap(revertResult, methodSwap.id);
	const reverted = renderPassage(revertResult);
	check(
		'passage revert restores the original word only',
		reverted.includes('used the method') === false &&
			reverted.includes('applied the method'),
		reverted,
	);
}

// Applying replaces exactly the selected span and nothing around it.
const noteText = `Intro line.\n\n${versionText}\n\nClosing line.`;
const noteStart = noteText.indexOf(versionText);
const applied = replaceSpan(
	noteText,
	noteStart,
	noteStart + versionText.length,
	renderPassage(paraphrasePassage(versionText, PARAPHRASES, BANK, 1)),
);
check(
	'passage apply replaces exactly the selected span',
	applied.startsWith('Intro line.\n\n') &&
		applied.endsWith('\n\nClosing line.') &&
		applied.includes('applied the approach'),
	applied,
);

// Deterministic: the same input and version give the same output twice.
eq(
	'passage engine is deterministic',
	renderPassage(paraphrasePassage(passageText, PARAPHRASES, BANK, 1)),
	passageRender,
);

// Selection routing: short selections stay with the library flow.
eq(
	'routing short library sentence stays short',
	isPassageSelection('Smith says that the effect is true.'),
	false,
);
eq('routing fragment stays short', isPassageSelection('the effect is true'), false);
eq(
	'routing a full sentence is a passage',
	isPassageSelection(
		'This study examined how recipients use their own personal experiences and strengths to navigate systems.',
	),
	true,
);
eq('routing the DACA paragraph is a passage', isPassageSelection(passageText), true);

// ---- the DACA paragraph from Jose's screenshots, verbatim -----------------

const dacaText =
	'This study examined how DACA recipients use their own personal experiences and strengths to navigate systems, use community knowledge, and share this knowledge with other undocumented immigrants. The authors found that the DACA recipient in the first case study used family knowledge to help other DACA recipients navigate healthcare and career opportunities; the recipient in the second case study drew on her personal experiences to connect clients with specific health resources; and the recipient in the third case study used his own identity to build trust with other undocumented immigrants. These case studies contribute to my own research because the case studies provide insight into employment barriers, professional licensure barriers, and concerns related to delayed work permits. This information will inform my research questions and current knowledge about DACA recipients.';
const dacaResult = paraphrasePassage(dacaText, PARAPHRASES, BANK, 1);
const dacaRender = renderPassage(dacaResult);
const dacaSwaps = dacaResult.segments.flatMap((segment) =>
	segment.type === 'swap' ? [segment.swap] : [],
);
check(
	'daca signature swap: use becomes apply, the same both times',
	(dacaRender.match(/\bapply\b/g) ?? []).length === 2 &&
		dacaRender.includes('recipients apply their own'),
	dacaRender,
);
check(
	'daca signature swap: help becomes assist',
	dacaRender.includes('to assist other DACA recipients'),
	dacaRender,
);
check(
	'daca signature swap: because becomes owing to the fact that',
	dacaRender.includes('owing to the fact that the case analyses'),
	dacaRender,
);
const dacaBecause = dacaSwaps.find((swap) => swap.original === 'because');
check(
	'daca because swap offers the multi-word alternative',
	dacaBecause?.options.includes('owing to the fact that') ?? false,
	JSON.stringify(dacaBecause?.options),
);
check(
	'daca protected compound: work permits is never split',
	dacaRender.includes('delayed work permits') &&
		!dacaSwaps.some(
			(swap) => swap.original === 'work' || swap.original === 'permits',
		),
	dacaRender,
);
check(
	'daca plural term swaps as one phrase: case studies',
	dacaSwaps.some(
		(swap) =>
			swap.original === 'case studies' &&
			swap.options.includes('case analyses'),
	),
	JSON.stringify(dacaSwaps.map((s) => s.original)),
);
const dacaContribute = dacaSwaps.find(
	(swap) => swap.original === 'contribute',
);
eq(
	'daca contribute pool holds only the safe alternative',
	dacaContribute?.options,
	['add'],
);
const dacaInsight = dacaSwaps.find((swap) => swap.original === 'insight');
check(
	'daca insight pool excludes perception',
	!(dacaInsight?.options.includes('perception') ?? true),
	JSON.stringify(dacaInsight?.options),
);
const dacaV2Render = renderPassage(
	paraphrasePassage(dacaText, PARAPHRASES, BANK, 2),
);
check(
	'daca version 2 differs and keeps the guards',
	dacaV2Render !== dacaRender &&
		dacaV2Render.includes('delayed work permits') &&
		!dacaV2Render.includes('donate') &&
		!dacaV2Render.includes('perception'),
	dacaV2Render,
);

// Connectives offer their multi-word alternatives through the phrase layer.
const thereforeSwaps = passageSwaps(
	'Therefore, the effect held across both schools in the study.',
);
check(
	'connective therefore offers multi-word alternatives',
	thereforeSwaps.some(
		(swap) =>
			swap.original === 'Therefore' &&
			swap.options.includes('As a result'),
	),
	JSON.stringify(thereforeSwaps.map((s) => s.original)),
);

// ---- routing: multi-word library misses paraphrase instead of dead-ending ---

const fragment14 =
	'These case studies contribute to my own research because the case studies provide insight';
eq(
	'routing a 14-word library-miss fragment uses the passage flow',
	shouldUsePassage(fragment14, PARAPHRASES),
	true,
);
eq(
	'routing a library sentence stays with the library',
	shouldUsePassage(
		'Most researchers agree that the treatment works.',
		PARAPHRASES,
	),
	false,
);
eq(
	'routing a single word stays with the library flow',
	shouldUsePassage('use', PARAPHRASES),
	false,
);
eq(
	'routing the full DACA paragraph uses the passage flow',
	shouldUsePassage(dacaText, PARAPHRASES),
	true,
);
check(
	'routing fragment paraphrases with swaps',
	paraphrasePassage(fragment14, PARAPHRASES, BANK, 1).swapCount > 0,
);

// ---- synonyms normalization and the stale-capture regression -----------------

eq('synonyms normalize strips a trailing comma', normalizeLookupWord('use,'), 'use');
eq('synonyms normalize strips quotes', normalizeLookupWord('"help"'), 'help');
eq('synonyms normalize trims whitespace', normalizeLookupWord('  use  '), 'use');
eq('synonyms normalize rejects a paragraph', normalizeLookupWord(dacaText), null);
eq('synonyms normalize rejects two words', normalizeLookupWord('case study'), null);
eq('synonyms normalize rejects empty', normalizeLookupWord('   '), null);

// The reported failure, replayed at the level the decisions are made: a
// paragraph sat in the capture cache, the writer then selected a bank
// word, and Synonyms answered for the paragraph. The live selection
// must win, and the lookup must act on the normalized word.
const cachedParagraphTarget = { text: dacaText };
const liveWordTarget = { text: 'use,' };
const resolvedSynonymTarget = resolveTarget(
	{ kind: 'found', target: liveWordTarget },
	cachedParagraphTarget,
);
eq(
	'synonyms stale capture: the live selection wins',
	resolvedSynonymTarget?.text,
	'use,',
);
const resolvedSynonymWord = resolvedSynonymTarget
	? normalizeLookupWord(resolvedSynonymTarget.text)
	: null;
eq('synonyms stale capture: resolves to the bank word', resolvedSynonymWord, 'use');
check(
	'synonyms stale capture: the word has a bank entry',
	resolvedSynonymWord !== null &&
		lookupWord(resolvedSynonymWord, BANK).kind === 'headword',
);
eq(
	'target resolve: a confirmed empty read clears the cache',
	resolveTarget({ kind: 'empty' }, cachedParagraphTarget),
	null,
);
eq(
	'target resolve: an unavailable read keeps the cache',
	resolveTarget({ kind: 'unavailable' }, cachedParagraphTarget)?.text,
	dacaText,
);

// ---- apply safety --------------------------------------------------------------

eq(
	'apply check: same file and range passes',
	checkApplyTarget({
		capturedFilePath: 'note.md',
		currentFilePath: 'note.md',
		capturedText: 'some text',
		currentRangeText: 'some text',
	}),
	{ ok: true, reason: null },
);
eq(
	'apply check: an edited range is refused',
	checkApplyTarget({
		capturedFilePath: 'note.md',
		currentFilePath: 'note.md',
		capturedText: 'some text',
		currentRangeText: 'changed text',
	}).reason,
	'range-changed',
);
eq(
	'apply check: a switched file is refused',
	checkApplyTarget({
		capturedFilePath: 'note.md',
		currentFilePath: 'other.md',
		capturedText: 'some text',
		currentRangeText: 'some text',
	}).reason,
	'file-changed',
);

// ---- dropdown choice: pick from the list, every occurrence follows --------------

const dropdownResult = paraphrasePassage(
	consistencyText,
	PARAPHRASES,
	BANK,
	1,
);
const dropdownSwap = dropdownResult.segments
	.flatMap((segment) => (segment.type === 'swap' ? [segment.swap] : []))
	.find((swap) => swap.original === 'use');
check('dropdown target swap exists', dropdownSwap !== undefined);
if (dropdownSwap) {
	const employAt = dropdownSwap.options.indexOf('employ');
	check('dropdown lists employ among the alternatives', employAt !== -1);
	setSwapChoice(
		dropdownResult,
		dropdownSwap.id,
		dropdownSwap.optionIds[employAt] ?? -1,
	);
	const picked = renderPassage(dropdownResult);
	check(
		'dropdown pick updates every occurrence at once',
		(picked.match(/\bemploy\b/g) ?? []).length === 2 &&
			!picked.includes('apply'),
		picked,
	);
	setSwapChoice(dropdownResult, dropdownSwap.id, -1);
	const restoredRender = renderPassage(dropdownResult);
	check(
		'dropdown pick of the original restores every occurrence',
		restoredRender.includes('Teachers use') &&
			restoredRender.includes('they use them') &&
			!restoredRender.includes('employ'),
		restoredRender,
	);
}

// ---- tap words: start from the writer's text, build the rewording by hand -------

const tapResult = paraphrasePassage(dacaText, PARAPHRASES, BANK, 1);
clearChoices(tapResult);
eq(
	'tap words starts from the writer text untouched',
	renderPassage(tapResult),
	dacaText,
);
const tapHelpSwap = tapResult.segments
	.flatMap((segment) => (segment.type === 'swap' ? [segment.swap] : []))
	.find((swap) => swap.original === 'help');
check('tap words target swap exists', tapHelpSwap !== undefined);
if (tapHelpSwap) {
	const assistAt = tapHelpSwap.options.indexOf('assist');
	setSwapChoice(
		tapResult,
		tapHelpSwap.id,
		tapHelpSwap.optionIds[assistAt] ?? -1,
	);
	const tapRender = renderPassage(tapResult);
	check(
		'tap words pick updates that word and leaves the rest original',
		tapRender.includes('to assist other DACA recipients') &&
			tapRender.includes('recipients use their own'),
		tapRender,
	);
}

// ---- dropdown close timing ---------------------------------------------------
//
// Regression (1.4.1): a swap dropdown's blur closed it synchronously,
// re-rendering the working box on mousedown and moving the panel's
// buttons out from under the in-flight click, so "Another version"
// silently did nothing at the bottom placement. Even a one-tick
// deferral loses, because the tick lands between mousedown and
// mouseup. The close must wait for the next mouseup plus a tick,
// which is after the click has been delivered.

{
	let mouseUpRun: (() => void) | null = null;
	let tickRun: (() => void) | null = null;
	let closes = 0;
	deferDropdownClose(
		() => {
			closes += 1;
		},
		{
			onNextMouseUp: (run) => {
				mouseUpRun = run;
			},
			onNextTick: (run) => {
				tickRun = run;
			},
		},
	);
	check(
		'dropdown close is not run synchronously on blur',
		closes === 0 && mouseUpRun !== null && tickRun === null,
	);
	if (mouseUpRun) {
		const run: () => void = mouseUpRun;
		run();
	}
	check(
		'dropdown close still waits for the tick after mouseup',
		closes === 0 && tickRun !== null,
	);
	if (tickRun) {
		const run: () => void = tickRun;
		run();
	}
	check('dropdown close runs once after mouseup and tick', closes === 1);
}

// ---- structure-first paraphrasing (spec 2026-11-30) -------------------------

function firstAlt(sentence: string): string {
	return structuralAlternatives(sentence, 'moderate')[0]?.text ?? '';
}

eq(
	'structure: passive to active (spec example)',
	firstAlt('The error was corrected by the AI.'),
	'The AI corrected the error.',
);
eq(
	'structure: clause move with pronoun trade (spec example)',
	firstAlt('Because the article was relevant, I included it.'),
	'I included the article because it was relevant.',
);
eq(
	'structure: cleft reduction (spec example)',
	firstAlt('What I found interesting was that the AI identified a connection.'),
	'I found it interesting that the AI identified a connection.',
);
eq(
	'structure: nominal phrase to verb (spec example)',
	firstAlt('I made a correction to the reference.'),
	'I corrected the reference.',
);
check(
	'structure: active to passive offered (spec example)',
	structuralAlternatives('The AI identified the incorrect year.', 'substantial')
		.some((alt) => alt.text === 'The incorrect year was identified by the AI.'),
	structuralAlternatives('The AI identified the incorrect year.', 'substantial')
		.map((a) => a.text)
		.join(' | '),
);
check(
	'structure: verb to nominal phrase offered (spec example)',
	structuralAlternatives('The AI suggested revising the section.', 'substantial')
		.some(
			(alt) =>
				alt.text === 'The AI provided a suggestion for revising the section.',
		),
);
eq(
	'structure: light strength offers no restructuring',
	structuralAlternatives('The error was corrected by the AI.', 'light').length,
	0,
);

const analysis = analyzeSentence('The error was corrected by the AI.');
eq('analysis: passive voice detected', analysis.voice, 'passive');
eq('analysis: passive subject', analysis.subject, 'The error');
eq(
	'analysis: dependent clause found',
	analyzeSentence('Because the article was relevant, I included it.')
		.dependentClauses.length,
	1,
);

eq(
	'fluency: clean rewrite passes',
	fluencyIssues(
		'The error was corrected by the AI.',
		'The AI corrected the error.',
	).length,
	0,
);
check(
	'fluency: repeated word rejected',
	fluencyIssues('The study examined the results carefully over time.', 'The the study examined results.')
		.includes('repeated word'),
);

const protectedResult = paraphrasePassage(
	'The literature review examined the methodology in detail and the studies used a clear approach to explore the research question fully.',
	PARAPHRASES,
	BANK,
	1,
	{ strength: 'moderate' },
);
const protectedRender = renderPassage(protectedResult);
check(
	'protected terms survive a passage paraphrase',
	protectedRender.includes('literature review') &&
		protectedRender.includes('methodology') &&
		protectedRender.includes('research question'),
	protectedRender,
);
check(
	'paragraph check flags protected term loss',
	paragraphCheck(
		'The literature review was thorough.',
		'The survey of prior work was thorough.',
	).warnings.some((w) => w.includes('literature review')),
);
check(
	'paragraph check flags excessive passive',
	paragraphCheck(
		'',
		'The data were collected by the team. The results were analysed by the team. The paper was written by the team.',
	).warnings.includes('excessive passive voice'),
);

const structuredResult = paraphrasePassage(
	'The error was corrected by the AI.',
	PARAPHRASES,
	BANK,
	1,
	{ strength: 'moderate' },
);
eq(
	'engine: structural swap is the rendered default',
	renderPassage(structuredResult),
	'The AI corrected the error.',
);
check(
	'engine: structural swap carries its reason label',
	structuredResult.segments.some(
		(s) => s.type === 'swap' && s.swap.reason === 'Sentence restructured',
	),
);
const lightResult = paraphrasePassage(
	'The error was corrected by the AI.',
	PARAPHRASES,
	BANK,
	1,
	{ strength: 'light' },
);
check(
	'engine: light strength does not restructure',
	renderPassage(lightResult) === 'The error was corrected by the AI.' ||
		!renderPassage(lightResult).startsWith('The AI corrected'),
	renderPassage(lightResult),
);

// ---- templates (Jason, 2026-11-30: the Argument Library templates
// belong in Reword) ----------------------------------------------------

import {
	TEMPLATE_PURPOSES,
	TEMPLATE_SECTIONS,
	fillTemplate,
	filterTemplates,
	firstOpenPlaceholder,
} from '../src/core/templates';
import { AWL_SUBLISTS, TEMPLATES } from '../src/data';
import {
	awlSublist,
	awlTierLabel,
	frequencyTierLabel,
} from '../src/core/frequency';
import { classifyStatement } from '../src/core/ideas';

check('awl: 570 families ship', Object.keys(AWL_SUBLISTS).length === 570);
eq('awl: analyse is sublist 1', awlSublist('analyse', AWL_SUBLISTS), 1);
eq(
	'awl: american spelling analyze still matches',
	awlSublist('analyze', AWL_SUBLISTS),
	1,
);
eq(
	'awl: investigation matches its family',
	awlSublist('investigation', AWL_SUBLISTS),
	4,
);
eq(
	'awl: analysis matches analyse family',
	awlSublist('analysis', AWL_SUBLISTS),
	1,
);
eq('awl: unlisted word has no tier', awlSublist('banana', AWL_SUBLISTS), null);
eq(
	'awl: sublist 1 reads as core academic',
	awlTierLabel(1),
	'core academic word',
);
eq(
	'awl: tier label resolves through a word',
	frequencyTierLabel('significant', AWL_SUBLISTS),
	'core academic word',
);
check(
	'ideas: gap sentence routes to research gap',
	classifyStatement(
		'Little is known about the long-term effects of the treatment.',
	).some((r) => r.section === 'research-gap' && r.purpose === 'gap'),
);
check(
	'ideas: methods sentence routes to methods',
	classifyStatement(
		'Participants were randomly assigned to two groups.',
	).some((r) => r.section === 'methods'),
);
check(
	'ideas: results sentence routes to results',
	classifyStatement(
		'The results showed a significant increase in scores.',
	).some((r) => r.section === 'results'),
);
check(
	'ideas: aim sentence routes to your work',
	classifyStatement(
		'The aim of this study is to examine the effect.',
	).some((r) => r.section === 'your-work' && r.purpose === 'aim'),
);
check(
	'ideas: plain sentence routes nowhere',
	classifyStatement('The cat sat on the mat.').length === 0,
);

check('templates: 860 phrasebank entries ship', TEMPLATES.length === 860);
check(
	'templates: every section of the taxonomy has entries',
	TEMPLATE_SECTIONS.every((s) =>
		TEMPLATES.some((t) => t.section === s.id),
	),
);
check(
	'templates: placeholders cover exactly the body tokens',
	TEMPLATES.every((t) => {
		const tokens = new Set(t.body.match(/\[[^\]]+\]/g) ?? []);
		const listed = new Set(t.placeholders.map((p) => p.token));
		return (
			tokens.size === listed.size &&
			[...tokens].every((token) => listed.has(token))
		);
	}),
);
check(
	'templates: every entry carries guidance',
	TEMPLATES.every((t) => t.guidance.trim().length > 0),
);
check(
	'templates: every entry sits in a known section',
	TEMPLATES.every((t) =>
		TEMPLATE_SECTIONS.some((s) => s.id === t.section),
	),
);
check(
	'templates: every purpose is a known purpose',
	TEMPLATES.every((t) =>
		t.purposes.every((p) => TEMPLATE_PURPOSES.some((x) => x.id === p)),
	),
);
check(
	'templates: every placeholder token stands in its body',
	TEMPLATES.every((t) =>
		t.placeholders.every((p) => t.body.includes(p.token)),
	),
);
const noFilter = {
	section: null,
	purpose: null,
	query: '',
	favoritesOnly: false,
	favorites: new Set<string>(),
};
eq(
	'templates: no filter returns all',
	filterTemplates(TEMPLATES, noFilter).length,
	860,
);
eq(
	'templates: section filter counts methods entries',
	filterTemplates(TEMPLATES, { ...noFilter, section: 'methods' }).length,
	55,
);
check(
	'templates: purpose filter keeps only matching entries',
	filterTemplates(TEMPLATES, { ...noFilter, purpose: 'position' }).every(
		(t) => t.purposes.includes('position'),
	),
);
check(
	'templates: search finds by alias wording',
	filterTemplates(TEMPLATES, { ...noFilter, query: 'central claim' })
		.length >= 1,
);
eq(
	'templates: favorites only returns starred entries',
	filterTemplates(TEMPLATES, {
		...noFilter,
		favoritesOnly: true,
		favorites: new Set(['bundled:thesis:01']),
	}).map((t) => t.id),
	['bundled:thesis:01'],
);
const thesisOne = TEMPLATES.find((t) => t.id === 'bundled:thesis:01');
check('templates: thesis fixture exists', thesisOne !== undefined);
if (thesisOne) {
	eq(
		'templates: fill replaces every filled placeholder',
		fillTemplate(
			thesisOne,
			new Map([
				['[your claim]', 'the method works'],
				['[reason one]', 'it is faster'],
				['[reason two]', 'it is cheaper'],
			]),
		),
		'I argue that the method works because it is faster and it is cheaper.',
	);
	const partial = fillTemplate(
		thesisOne,
		new Map([['[your claim]', 'the method works']]),
	);
	check(
		'templates: unfilled placeholders keep their token',
		partial.includes('[reason one]') && !partial.includes('[your claim]'),
		partial,
	);
	const open = firstOpenPlaceholder(partial);
	check(
		'templates: first open placeholder is located',
		open !== null &&
			partial.slice(open.start, open.end) === '[reason one]',
		JSON.stringify(open),
	);
}

// ---- the three-option pipeline (editor spec battery, 2026-12-01) -----------
{
	const battery: { name: string; text: string }[] = [
		{ name: 'one clear sentence', text: 'The committee approved the budget after a lengthy debate.' },
		{ name: 'grammar errors', text: 'the the results was clear ,and i agreed with them' },
		{ name: 'one long sentence', text: 'Although the initial results were promising and the participants who completed the full program reported substantial gains in confidence, the researchers cautioned that the small sample and the short follow-up period limited what could be concluded from the data.' },
		{ name: 'several short sentences', text: 'The sample was small. The survey was brief. The response rate was low.' },
		{ name: 'repetition paragraph', text: 'The study examined the effect. The study found the effect was strong. The study concluded the effect mattered.' },
		{ name: 'literature review', text: 'Several studies have examined online learning (Chen, 2019; Patel, 2021). Chen (2019) found that engagement increased, while Patel (2021) reported mixed outcomes.' },
		{ name: 'methods paragraph', text: 'Participants completed a 20-item questionnaire. Responses were recorded on a 5-point scale and analyzed with SPSS version 29.' },
		{ name: 'results paragraph', text: 'The treatment group improved by 18.5% (p = .04), while the control group changed by 2.1% between January 2020 and March 2021.' },
		{ name: 'theoretical paragraph', text: 'Within a sociocultural framework, learning is understood as a mediated process. The theoretical framework guides the analysis of classroom interaction.' },
		{ name: 'reflective paragraph', text: 'I was uncertain about the observation protocol at first. Over the semester, I noticed that my field notes became more detailed.' },
		{ name: 'citations and a quotation', text: 'According to Alvarez (2018), families "learn the system by watching one another" in clinic waiting rooms.' },
		{ name: 'technical terms', text: 'DACA recipients described renewing their work permit every two years. The work permit shaped their employment choices.' },
		{ name: 'numbers and dates', text: 'Enrollment rose from 1,250 in fall 2019 to 1,480 in fall 2021, a gain of 18.4%.' },
		{ name: 'cautious language', text: 'The findings may suggest that the intervention could improve retention, although the effect appears modest.' },
		{ name: 'quotations', text: '"We just figure it out as we go," one parent explained. Several parents described the same approach.' },
		{ name: 'headings and paragraphs', text: '# Methods\n\nWe interviewed 12 nurses in 2023.\n\n# Results\n\nMost nurses described heavy caseloads.' },
		{ name: 'a list', text: 'The protocol has three steps:\n- Recruit participants\n- Conduct interviews\n- Code the transcripts' },
		{ name: 'physics', text: 'The pendulum period depends on length, not on the mass of the bob.' },
		{ name: 'economics', text: 'When demand rises and supply stays fixed, prices tend to increase.' },
		{ name: 'mostly unchanged', text: 'Water boils at 100 degrees Celsius at sea level.' },
		{ name: 'no safe substantial revision', text: '"To be, or not to be" (Shakespeare, 1603).' },
	];
	for (const item of battery) {
		const { options } = buildThreeOptions(item.text, PARAPHRASES, BANK);
		eq(`battery ${item.name}: exactly three options`, options.length, 3);
		eq(
			`battery ${item.name}: labels in order`,
			options.map((o) => o.label).join(','),
			'Light,Moderate,Substantial',
		);
		for (const option of options) {
			check(
				`battery ${item.name}: ${option.label} preserves protected content`,
				verifyPreservation(item.text, option.text).ok,
				JSON.stringify(verifyPreservation(item.text, option.text)),
			);
			check(
				`battery ${item.name}: ${option.label} is complete text`,
				option.text.trim().length > 0,
			);
		}
	}

	const byName = (name: string) =>
		battery.find((item) => item.name === name) as { name: string; text: string };

	const grammar = buildThreeOptions(byName('grammar errors').text, PARAPHRASES, BANK, {
		...DEFAULT_PREFS,
		professorMode: false,
	});
	check(
		'pipeline: light fixes doubled words, spacing, and capitalization',
		grammar.options[0].text.startsWith('The results was clear, and I agreed'),
		grammar.options[0].text,
	);
	check(
		'pipeline: a missing space after a comma is restored',
		grammarFixes('Results improved ,and retention rose').text ===
			'Results improved, and retention rose',
		grammarFixes('Results improved ,and retention rose').text,
	);
	check(
		'pipeline: grammar fixes carry a high-confidence explanation',
		grammar.options[0].changes.some(
			(line) => line.label === 'Grammar correction' && line.confidence === 'high',
		),
		JSON.stringify(grammar.options[0].changes),
	);

	const repetition = buildThreeOptions(byName('repetition paragraph').text, PARAPHRASES, BANK);
	// Revision weight, not raw swap count: a substantial combine is one
	// swap whose original spans whole sentences, so it must weigh more
	// than the word swaps it replaces.
	const changedWeight = (result: (typeof repetition.options)[0]['result']): number => {
		let weight = 0;
		for (const segment of result.segments) {
			if (segment.type !== 'swap') continue;
			const group = result.groups.get(segment.swap.groupKey);
			if (group && group.choice >= 0) weight += segment.swap.original.length;
		}
		return weight;
	};
	check(
		'pipeline: revision weight grows light to substantial',
		changedWeight(repetition.options[0].result) <=
			changedWeight(repetition.options[1].result) &&
			changedWeight(repetition.options[1].result) <=
				changedWeight(repetition.options[2].result),
		`${changedWeight(repetition.options[0].result)}/${changedWeight(repetition.options[1].result)}/${changedWeight(repetition.options[2].result)}`,
	);

	const lit = buildThreeOptions(byName('literature review').text, PARAPHRASES, BANK);
	check(
		'pipeline: citations survive every option verbatim',
		lit.options.every(
			(o) => o.text.includes('(Chen, 2019; Patel, 2021)') && o.text.includes('Chen (2019)'),
		),
		lit.options.map((o) => o.text).join(' | '),
	);

	const cautious = buildThreeOptions(byName('cautious language').text, PARAPHRASES, BANK);
	check(
		'pipeline: hedges are never strengthened',
		cautious.options.every(
			(o) =>
				o.text.includes('may suggest') &&
				o.text.includes('could') &&
				o.text.includes('appears') &&
				!/\bprove[sd]?\b|\bproven\b/.test(o.text),
		),
		cautious.options.map((o) => o.text).join(' | '),
	);

	const quoted = buildThreeOptions(byName('quotations').text, PARAPHRASES, BANK);
	check(
		'pipeline: quotations survive verbatim',
		quoted.options.every((o) =>
			o.text.includes('"We just figure it out as we go,"'),
		),
	);

	const headed = buildThreeOptions(byName('headings and paragraphs').text, PARAPHRASES, BANK);
	check(
		'pipeline: headings and paragraph structure survive',
		headed.options.every(
			(o) =>
				o.text.includes('# Methods') &&
				o.text.includes('# Results') &&
				o.text.split('\n\n').length === 4,
		),
		headed.options[2].text,
	);

	const listed = buildThreeOptions(byName('a list').text, PARAPHRASES, BANK);
	check(
		'pipeline: list items survive',
		listed.options.every(
			(o) =>
				o.text.includes('- Recruit participants') &&
				o.text.includes('- Conduct interviews') &&
				o.text.includes('- Code the transcripts'),
		),
		listed.options[2].text,
	);

	const dnc = buildThreeOptions(byName('technical terms').text, PARAPHRASES, BANK, {
		...DEFAULT_PREFS,
		doNotChange: ['DACA recipients'],
	});
	check(
		'pipeline: the Do Not Change list holds in every option',
		dnc.options.every(
			(o) => o.text.includes('DACA recipients') && !o.text.includes('beneficiaries'),
		),
		dnc.options.map((o) => o.text).join(' | '),
	);

	const minimal = buildThreeOptions(
		'The results demonstrate a significant improvement in student performance.',
		PARAPHRASES,
		BANK,
		{ ...DEFAULT_PREFS, minimalChange: true },
	);
	check(
		'pipeline: minimal change returns the grammar-fixed original at every level',
		minimal.options.every((o) => o.text === minimal.baseText),
		minimal.options.map((o) => o.text).join(' | '),
	);

	const voiceOn = buildThreeOptions(
		'The results demonstrate a significant improvement in student performance.',
		PARAPHRASES,
		BANK,
		{ ...DEFAULT_PREFS, preserveVoice: true, professorMode: false },
	);
	const voiceOff = buildThreeOptions(
		'The results demonstrate a significant improvement in student performance.',
		PARAPHRASES,
		BANK,
		{ ...DEFAULT_PREFS, preserveVoice: false, professorMode: false },
	);
	check(
		'pipeline: preserve my voice never adds word swaps to moderate',
		appliedChangeCount(voiceOn.options[1].result) <=
			appliedChangeCount(voiceOff.options[1].result),
	);

	const clear = buildThreeOptions(byName('mostly unchanged').text, PARAPHRASES, BANK, {
		...DEFAULT_PREFS,
		professorMode: false,
	});
	check(
		'pipeline: clear writing is left alone at light and moderate (voice preserved)',
		clear.options[0].unchanged && clear.options[1].unchanged,
		clear.options.map((o) => o.text).join(' | '),
	);
	check(
		'pipeline: measures stay protected at every level',
		clear.options.every((o) => o.text.includes('100 degrees Celsius')),
		clear.options.map((o) => o.text).join(' | '),
	);
	const locked = buildThreeOptions(byName('no safe substantial revision').text, PARAPHRASES, BANK);
	check(
		'pipeline: protected-only text stays exactly as written',
		locked.options.every((o) => o.text === byName('no safe substantial revision').text),
		locked.options.map((o) => o.text).join(' | '),
	);

	check(
		'verify: a lost quotation fails',
		!verifyPreservation('"Stay here," she said in 2020.', 'She said it in 2020.').ok,
	);
	check(
		'verify: an invented number fails',
		!verifyPreservation('Scores improved.', 'Scores improved by 40 points.').ok,
	);
	check(
		'verify: a weakened hedge fails',
		!verifyPreservation(
			'The findings may suggest a link.',
			'The findings prove a link.',
		).ok,
	);
	check(
		'verify: identical text passes',
		verifyPreservation(
			'In 2020, 40% agreed (Lee, 2020).',
			'In 2020, 40% agreed (Lee, 2020).',
		).ok,
	);

	check(
		'professor: mode is on by default',
		DEFAULT_PREFS.professorMode === true,
	);
	const profOn = buildThreeOptions(
		'The results demonstrate a significant improvement in student performance.',
		PARAPHRASES,
		BANK,
		{ ...DEFAULT_PREFS, preserveVoice: true, professorMode: true },
	);
	const profOff = buildThreeOptions(
		'The results demonstrate a significant improvement in student performance.',
		PARAPHRASES,
		BANK,
		{ ...DEFAULT_PREFS, preserveVoice: true, professorMode: false },
	);
	check(
		'professor: synonyms lead at moderate even with voice preserved',
		appliedChangeCount(profOn.options[1].result) >
			appliedChangeCount(profOff.options[1].result),
		`${appliedChangeCount(profOn.options[1].result)} vs ${appliedChangeCount(profOff.options[1].result)}`,
	);
	const notes = professorNotes(profOn.options[1].result, BANK);
	check(
		'professor: notes teach the swaps the option makes',
		notes.length > 0 &&
			notes.every((n) => n.chosen !== n.original) &&
			notes.some((n) => n.alternatives.length > 0),
		JSON.stringify(notes).slice(0, 300),
	);
	const guarded = buildThreeOptions(
		'The methodology demonstrates a significant improvement.',
		PARAPHRASES,
		BANK,
		{ ...DEFAULT_PREFS, professorMode: true },
	);
	check(
		'professor: protected terms get no synonym note and no swap',
		professorNotes(guarded.options[2].result, BANK).every(
			(n) => n.original.toLowerCase() !== 'methodology',
		) && guarded.options.every((o) => o.text.includes('methodology')),
		guarded.options.map((o) => o.text).join(' | '),
	);

	// Part-of-speech guard: a plural noun must never be offered a verb.
	const laneSentence =
		'The findings show a clear pattern, and regular feedback may improve the final draft because it helps writers address weak claims.';
	const guardedOptions = buildThreeOptions(laneSentence, PARAPHRASES, BANK);
	check(
		'pos guard: "weak claims" never becomes "weak argues"',
		guardedOptions.options.every((o) => !o.text.includes('argues')),
		guardedOptions.options.map((o) => o.text).join(' | '),
	);
	const verbUse = buildThreeOptions(
		'He claims that the treatment works well.',
		PARAPHRASES,
		BANK,
	);
	check(
		'pos guard: verb use of claims still swaps to a verb',
		/He (states|asserts|argues|contends|maintains|alleges) that/.test(
			verbUse.options[2].text,
		),
		verbUse.options[2].text,
	);
	const nounUse = buildThreeOptions(
		'The study was published in March.',
		PARAPHRASES,
		BANK,
	);
	check(
		'pos guard: determiner-led study never becomes a verb form',
		nounUse.options.every(
			(o) => !/The (examines|investigates|examined|investigated)/.test(o.text),
		),
		nounUse.options.map((o) => o.text).join(' | '),
	);

	for (const file of ['src/core/options.ts', 'src/core/protect.ts', 'src/core/passage.ts', 'src/core/structure.ts', 'src/core/frequency.ts', 'src/core/ideas.ts']) {
		const source = readFileSync(file, 'utf8');
		check(
			`offline: ${file} makes no network calls`,
			!source.includes('fetch(') &&
				!source.includes('XMLHttpRequest') &&
				!source.includes('WebSocket') &&
				!source.includes('navigator.sendBeacon'),
		);
	}
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
