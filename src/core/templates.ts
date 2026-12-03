// The bundled phrasebank. The first 120 entries were carried over
// from the Argument Library project (the owner's own content, reused
// here on his word, 2026-11-30); the rest were authored for Reword
// on 2026-12-02, when the library was reorganized onto the
// rhetorical taxonomy of a research paper (introduction through
// acknowledgements) and expanded to 860 entries. A template is a
// model sentence with bracketed placeholders the writer fills with
// their own wording; the guidance line says when to use it and is
// never inserted.

export interface TemplatePlaceholder {
	token: string;
	label: string;
	help?: string;
}

export interface TemplateEntry {
	id: string;
	title: string;
	section: string;
	purposes: string[];
	aliases: string[];
	body: string;
	placeholders: TemplatePlaceholder[];
	guidance: string;
	subgroup?: string;
}

export interface TemplateSection {
	id: string;
	name: string;
}

export interface TemplatePurpose {
	id: string;
	name: string;
}

export const TEMPLATE_SECTIONS: TemplateSection[] = [
	{ id: 'introduction', name: 'Introduction' },
	{ id: 'problem-solution', name: 'Problem, solution and difficulties' },
	{ id: 'literature-review', name: 'Literature review' },
	{ id: 'previous-evidence', name: 'Previous evidence and findings' },
	{ id: 'research-gap', name: 'Research gap' },
	{ id: 'your-work', name: 'Your work' },
	{ id: 'section-scope', name: 'Section introduction and scope' },
	{ id: 'methods', name: 'Materials and methods' },
	{ id: 'measurements', name: 'Measurements and calculations' },
	{ id: 'technical-statements', name: 'Technical statements' },
	{ id: 'data-collection', name: 'Data collection and processing' },
	{ id: 'data-analysis', name: 'Data analysis and presentation' },
	{ id: 'statistics', name: 'Statistics' },
	{ id: 'errors-discrepancies', name: 'Errors and discrepancies' },
	{ id: 'results', name: 'Results' },
	{ id: 'discussion', name: 'Discussion and conclusions' },
	{ id: 'acknowledgements', name: 'Acknowledgements' },
	{ id: 'transitions', name: 'Transitions' },
];

export const TEMPLATE_PURPOSES: TemplatePurpose[] = [
	{ id: 'position', name: 'Position' },
	{ id: 'background', name: 'Background' },
	{ id: 'opening', name: 'Opening' },
	{ id: 'synthesis', name: 'Synthesis' },
	{ id: 'key-work', name: 'Key work' },
	{ id: 'disagreement', name: 'Disagreement' },
	{ id: 'agreement', name: 'Agreement' },
	{ id: 'significance', name: 'Significance' },
	{ id: 'limitations', name: 'Limitations' },
	{ id: 'interpretation', name: 'Interpretation' },
	{ id: 'conclusion', name: 'Conclusion' },
	{ id: 'connecting', name: 'Connecting' },
	{ id: 'importance', name: 'Importance' },
	{ id: 'aim', name: 'Aim' },
	{ id: 'definition', name: 'Definition' },
	{ id: 'outline', name: 'Outline' },
	{ id: 'overview', name: 'Overview' },
	{ id: 'findings', name: 'Findings' },
	{ id: 'support', name: 'Support' },
	{ id: 'contradiction', name: 'Contradiction' },
	{ id: 'trends', name: 'Trends' },
	{ id: 'problem', name: 'Problem' },
	{ id: 'difficulty', name: 'Difficulty' },
	{ id: 'solution', name: 'Solution' },
	{ id: 'evaluation', name: 'Evaluation' },
	{ id: 'gap', name: 'Gap' },
	{ id: 'limitation-of-prior', name: 'Limitation of prior' },
	{ id: 'unanswered', name: 'Unanswered' },
	{ id: 'justification', name: 'Justification' },
	{ id: 'contribution', name: 'Contribution' },
	{ id: 'approach', name: 'Approach' },
	{ id: 'novelty', name: 'Novelty' },
	{ id: 'scope', name: 'Scope' },
	{ id: 'roadmap', name: 'Roadmap' },
	{ id: 'design', name: 'Design' },
	{ id: 'participants', name: 'Participants' },
	{ id: 'ethics', name: 'Ethics' },
	{ id: 'procedure', name: 'Procedure' },
	{ id: 'materials', name: 'Materials' },
	{ id: 'measures', name: 'Measures' },
	{ id: 'calculation', name: 'Calculation' },
	{ id: 'instruments', name: 'Instruments' },
	{ id: 'variables', name: 'Variables' },
	{ id: 'description', name: 'Description' },
	{ id: 'classification', name: 'Classification' },
	{ id: 'process', name: 'Process' },
	{ id: 'collection', name: 'Collection' },
	{ id: 'sampling', name: 'Sampling' },
	{ id: 'timing', name: 'Timing' },
	{ id: 'recording', name: 'Recording' },
	{ id: 'analysis', name: 'Analysis' },
	{ id: 'comparison', name: 'Comparison' },
	{ id: 'presentation', name: 'Presentation' },
	{ id: 'software', name: 'Software' },
	{ id: 'reporting', name: 'Reporting' },
	{ id: 'correlation', name: 'Correlation' },
	{ id: 'effect', name: 'Effect' },
	{ id: 'error', name: 'Error' },
	{ id: 'handling', name: 'Handling' },
	{ id: 'discrepancy', name: 'Discrepancy' },
	{ id: 'anomaly', name: 'Anomaly' },
	{ id: 'concession', name: 'Concession' },
	{ id: 'addition', name: 'Addition' },
	{ id: 'contrast', name: 'Contrast' },
	{ id: 'cause-effect', name: 'Cause effect' },
	{ id: 'presenting', name: 'Presenting' },
	{ id: 'key-finding', name: 'Key finding' },
	{ id: 'surprise', name: 'Surprise' },
	{ id: 'implications', name: 'Implications' },
	{ id: 'future-work', name: 'Future work' },
	{ id: 'thanks', name: 'Thanks' },
	{ id: 'funding', name: 'Funding' },
];

export interface TemplateFilter {
	section: string | null;
	purpose: string | null;
	query: string;
	favoritesOnly: boolean;
	favorites: ReadonlySet<string>;
}

function matchesQuery(entry: TemplateEntry, query: string): boolean {
	const haystack = [
		entry.title,
		entry.body,
		entry.guidance,
		...entry.aliases,
	]
		.join(' ')
		.toLowerCase();
	return query
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.every((word) => haystack.includes(word));
}

/** The templates matching every active filter, in library order. */
export function filterTemplates(
	entries: TemplateEntry[],
	filter: TemplateFilter,
): TemplateEntry[] {
	return entries.filter((entry) => {
		if (filter.section && entry.section !== filter.section) return false;
		if (filter.purpose && !entry.purposes.includes(filter.purpose)) {
			return false;
		}
		if (filter.favoritesOnly && !filter.favorites.has(entry.id)) {
			return false;
		}
		if (filter.query.trim() && !matchesQuery(entry, filter.query)) {
			return false;
		}
		return true;
	});
}

/**
 * The text an insert writes: each placeholder token is replaced by the
 * writer's value for it, everywhere it occurs. A placeholder left blank
 * keeps its bracketed token, so the writer can fill it in the note.
 */
export function fillTemplate(
	entry: TemplateEntry,
	values: ReadonlyMap<string, string>,
): string {
	let out = entry.body;
	for (const placeholder of entry.placeholders) {
		const value = values.get(placeholder.token)?.trim();
		if (value) out = out.split(placeholder.token).join(value);
	}
	return out;
}

/** The first bracketed placeholder still standing in a filled text. */
export function firstOpenPlaceholder(text: string): { start: number; end: number } | null {
	const start = text.search(/\[[^\]]+\]/);
	if (start === -1) return null;
	const close = text.indexOf(']', start);
	if (close === -1) return null;
	return { start, end: close + 1 };
}
