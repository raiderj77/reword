// Paraphrasing ideas: classify what a sentence is DOING in a paper
// (stating an aim, reporting a finding, conceding a limitation) and
// route the writer to the phrasebank templates written for that
// job. This is the retrieval half of the Ref-n-Write model: their
// Writing Ideas tool identifies the statement type and offers model
// phrases for it, instead of only spinning the words. The cues are
// ordinary academic phrasings, matched on the normalized text; the
// result is a ranked set of (section, purpose) routes, never a
// verdict, and the writer picks.

export interface IdeaRoute {
	section: string;
	purpose: string;
	score: number;
}

interface Cue {
	pattern: RegExp;
	section: string;
	purpose: string;
	weight: number;
}

const CUES: Cue[] = [
	// Aims and your own work
	{ pattern: /\bthe aim of this (study|paper|research|work)\b/, section: 'your-work', purpose: 'aim', weight: 3 },
	{ pattern: /\bthis (study|paper|research) aims to\b/, section: 'your-work', purpose: 'aim', weight: 3 },
	{ pattern: /\bthe purpose of this (study|paper|research)\b/, section: 'introduction', purpose: 'aim', weight: 2 },
	{ pattern: /\bthis study contributes\b/, section: 'your-work', purpose: 'contribution', weight: 3 },
	{ pattern: /\bthe contribution of this\b/, section: 'your-work', purpose: 'contribution', weight: 3 },
	{ pattern: /\bthis paper (presents|examines|investigates|explores)\b/, section: 'your-work', purpose: 'approach', weight: 2 },
	// Background and importance
	{ pattern: /\bin recent years\b/, section: 'introduction', purpose: 'background', weight: 2 },
	{ pattern: /\bhas become (increasingly|an important)\b/, section: 'introduction', purpose: 'background', weight: 2 },
	{ pattern: /\bplays a (key|crucial|central|vital|major) role\b/, section: 'introduction', purpose: 'importance', weight: 3 },
	{ pattern: /\bis essential (for|to|in)\b/, section: 'introduction', purpose: 'importance', weight: 2 },
	{ pattern: /\bis widely (used|recognized|recognised|accepted)\b/, section: 'introduction', purpose: 'background', weight: 2 },
	// Definitions
	{ pattern: /\bis defined as\b/, section: 'technical-statements', purpose: 'definition', weight: 3 },
	{ pattern: /\brefers to (the|a|an)\b/, section: 'introduction', purpose: 'definition', weight: 2 },
	{ pattern: /\bis known as\b/, section: 'technical-statements', purpose: 'definition', weight: 2 },
	// Literature and previous evidence
	{ pattern: /\bprevious (research|studies|work) (has|have|on)\b/, section: 'literature-review', purpose: 'overview', weight: 3 },
	{ pattern: /\ba number of studies have\b/, section: 'literature-review', purpose: 'overview', weight: 3 },
	{ pattern: /\bresearchers have (shown|found|argued|demonstrated)\b/, section: 'literature-review', purpose: 'overview', weight: 2 },
	{ pattern: /\b(et al\.|\(\d{4}\))[^.]*\b(found|showed|reported|argued|demonstrated) that\b/, section: 'previous-evidence', purpose: 'findings', weight: 3 },
	{ pattern: /\b(found|showed|reported) that\b[^.]*\b(et al\.|\(\d{4}\))\b/, section: 'previous-evidence', purpose: 'findings', weight: 2 },
	{ pattern: /\bthere is (some|growing|considerable) evidence that\b/, section: 'previous-evidence', purpose: 'support', weight: 2 },
	{ pattern: /\bin contrast,?\s+(other|some|earlier)\b/, section: 'previous-evidence', purpose: 'contradiction', weight: 2 },
	// Research gap
	{ pattern: /\blittle is known about\b/, section: 'research-gap', purpose: 'gap', weight: 3 },
	{ pattern: /\bremains (unclear|unknown|poorly understood|unexplored)\b/, section: 'research-gap', purpose: 'gap', weight: 3 },
	{ pattern: /\bhas not been (studied|examined|investigated|addressed|explored)\b/, section: 'research-gap', purpose: 'gap', weight: 3 },
	{ pattern: /\bno (previous |prior )?studies have\b/, section: 'research-gap', purpose: 'gap', weight: 3 },
	{ pattern: /\black of (research|studies|evidence) (on|into|in)\b/, section: 'research-gap', purpose: 'gap', weight: 2 },
	{ pattern: /\bprevious studies[^.]*\b(small sample|limited to|only)\b/, section: 'research-gap', purpose: 'limitation-of-prior', weight: 2 },
	{ pattern: /\bwhether .{0,60} remains an open question\b/, section: 'research-gap', purpose: 'unanswered', weight: 3 },
	// Problem and solution
	{ pattern: /\ba (major|serious|significant|key) problem (with|in|is)\b/, section: 'problem-solution', purpose: 'problem', weight: 3 },
	{ pattern: /\bthe main difficulty (with|in|is)\b/, section: 'problem-solution', purpose: 'difficulty', weight: 3 },
	{ pattern: /\bto address this (problem|issue|difficulty)\b/, section: 'problem-solution', purpose: 'solution', weight: 3 },
	{ pattern: /\bone (approach|way|solution) is to\b/, section: 'problem-solution', purpose: 'solution', weight: 2 },
	// Section openings
	{ pattern: /\bthis (chapter|section) (describes|presents|examines|discusses|outlines)\b/, section: 'section-scope', purpose: 'roadmap', weight: 3 },
	{ pattern: /\bthe following (section|chapter)\b/, section: 'section-scope', purpose: 'opening', weight: 2 },
	// Methods and data
	{ pattern: /\bparticipants were\b/, section: 'methods', purpose: 'participants', weight: 3 },
	{ pattern: /\bthe sample consisted of\b/, section: 'methods', purpose: 'participants', weight: 3 },
	{ pattern: /\bwere randomly (assigned|selected|allocated)\b/, section: 'methods', purpose: 'design', weight: 3 },
	{ pattern: /\bquestionnaire\b/, section: 'methods', purpose: 'measures', weight: 2 },
	{ pattern: /\binterviews were (conducted|carried out)\b/, section: 'data-collection', purpose: 'collection', weight: 3 },
	{ pattern: /\bdata were collected\b/, section: 'data-collection', purpose: 'collection', weight: 3 },
	{ pattern: /\bdata were (analyzed|analysed|analyzed using)\b/, section: 'data-analysis', purpose: 'analysis', weight: 3 },
	{ pattern: /\b(analysis|analyses) (was|were) (performed|conducted|carried out)\b/, section: 'data-analysis', purpose: 'analysis', weight: 3 },
	{ pattern: /\bwas measured (by|using|with)\b/, section: 'measurements', purpose: 'measures', weight: 3 },
	{ pattern: /\bcalculated (as|by|using)\b/, section: 'measurements', purpose: 'calculation', weight: 2 },
	{ pattern: /\binformed consent\b/, section: 'methods', purpose: 'ethics', weight: 3 },
	// Statistics
	{ pattern: /\bp\s*[<=>]\s*0?\.\d+/, section: 'statistics', purpose: 'reporting', weight: 3 },
	{ pattern: /\bstatistically significant\b/, section: 'statistics', purpose: 'significance', weight: 3 },
	{ pattern: /\bwas (positively|negatively) correlated with\b/, section: 'statistics', purpose: 'correlation', weight: 3 },
	{ pattern: /\bcorrelation between\b/, section: 'statistics', purpose: 'correlation', weight: 2 },
	// Errors and discrepancies
	{ pattern: /\berrors? (occurred|were (found|detected|observed))\b/, section: 'errors-discrepancies', purpose: 'error', weight: 3 },
	{ pattern: /\bdiscrepanc(y|ies)\b/, section: 'errors-discrepancies', purpose: 'discrepancy', weight: 3 },
	{ pattern: /\b(unexpected|anomalous) (result|value|observation)\b/, section: 'errors-discrepancies', purpose: 'anomaly', weight: 2 },
	// Results
	{ pattern: /\bthe results (show|showed|indicate|indicated|suggest|suggested|reveal|revealed)\b/, section: 'results', purpose: 'key-finding', weight: 3 },
	{ pattern: /\bit was found that\b/, section: 'results', purpose: 'key-finding', weight: 3 },
	{ pattern: /\bfigure \d+ (shows|presents|illustrates)\b/, section: 'results', purpose: 'presenting', weight: 3 },
	{ pattern: /\btable \d+ (shows|presents|summarizes|summarises)\b/, section: 'results', purpose: 'presenting', weight: 3 },
	{ pattern: /\bcompared (with|to) (the )?\w+/, section: 'results', purpose: 'comparison', weight: 1 },
	{ pattern: /\bsignificantly (higher|lower|greater|more|less) than\b/, section: 'results', purpose: 'comparison', weight: 2 },
	// Discussion
	{ pattern: /\b(these|the|this) findings? (suggest|indicate|imply) that\b/, section: 'discussion', purpose: 'interpretation', weight: 3 },
	{ pattern: /\bthis (suggests|may be) (that|due to|because)\b/, section: 'discussion', purpose: 'interpretation', weight: 2 },
	{ pattern: /\bcan be attributed to\b/, section: 'discussion', purpose: 'interpretation', weight: 2 },
	{ pattern: /\ba limitation of (this|the present) study\b/, section: 'discussion', purpose: 'limitations', weight: 3 },
	{ pattern: /\bshould be interpreted with caution\b/, section: 'discussion', purpose: 'limitations', weight: 3 },
	{ pattern: /\bfuture research (should|could|might)\b/, section: 'discussion', purpose: 'future-work', weight: 3 },
	{ pattern: /\bfurther (studies|research) (is|are) needed\b/, section: 'discussion', purpose: 'future-work', weight: 3 },
	{ pattern: /\bin conclusion\b/, section: 'discussion', purpose: 'conclusion', weight: 3 },
	{ pattern: /\btaken together,? these\b/, section: 'discussion', purpose: 'conclusion', weight: 2 },
	{ pattern: /\bhas implications for\b/, section: 'discussion', purpose: 'implications', weight: 3 },
	// Acknowledgements
	{ pattern: /\bthe authors? (thank|would like to thank|are grateful)\b/, section: 'acknowledgements', purpose: 'thanks', weight: 3 },
	{ pattern: /\b(this (work|research|study) was )?(funded|supported) by\b/, section: 'acknowledgements', purpose: 'funding', weight: 3 },
	{ pattern: /\bgrant (number|no\.?|#)\b/, section: 'acknowledgements', purpose: 'funding', weight: 2 },
];

/**
 * Rank the phrasebank routes a text belongs to. Returns up to four
 * routes, best first; an empty array when no cue fires.
 */
export function classifyStatement(text: string): IdeaRoute[] {
	const normalized = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `;
	const scores = new Map<string, IdeaRoute>();
	for (const cue of CUES) {
		if (!cue.pattern.test(normalized)) continue;
		const key = `${cue.section}:${cue.purpose}`;
		const route = scores.get(key) ?? {
			section: cue.section,
			purpose: cue.purpose,
			score: 0,
		};
		route.score += cue.weight;
		scores.set(key, route);
	}
	return [...scores.values()]
		.sort((a, b) => b.score - a.score)
		.slice(0, 4);
}
