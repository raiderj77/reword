// The bundled sentence templates, carried over from the Argument
// Library project (the owner's own content, reused here on his word,
// 2026-11-30). A template is a model sentence with bracketed
// placeholders the writer fills with their own wording; the guidance
// line says when to use it and is never inserted.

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
	{ id: 'thesis', name: 'Thesis and main-argument statements' },
	{ id: 'introduction', name: 'Introduction starters' },
	{ id: 'topic-sentences', name: 'Body paragraph topic sentences' },
	{ id: 'frameworks', name: 'Body paragraph frameworks' },
	{ id: 'conclusions', name: 'Conclusions' },
	{ id: 'transitions', name: 'Transitions' },
];

export const TEMPLATE_PURPOSES: TemplatePurpose[] = [
	{ id: 'context', name: 'Setting context' },
	{ id: 'summarizing', name: 'Summarizing another view' },
	{ id: 'quotation', name: 'Introducing a quotation or paraphrase' },
	{ id: 'position', name: 'Stating a position' },
	{ id: 'agreement', name: 'Agreement and extension' },
	{ id: 'disagreement', name: 'Disagreement' },
	{ id: 'concession', name: 'Concession and qualification' },
	{ id: 'evidence', name: 'Presenting evidence' },
	{ id: 'interpretation', name: 'Interpretation' },
	{ id: 'synthesis', name: 'Source synthesis' },
	{ id: 'objections', name: 'Objections and responses' },
	{ id: 'limitations', name: 'Limitations' },
	{ id: 'significance', name: 'Significance' },
	{ id: 'connecting', name: 'Connecting ideas' },
	{ id: 'example', name: 'Giving an example' },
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
