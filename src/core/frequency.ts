// Frequency tiers from the Academic Word List (Coxhead, 2000): the
// 570 word families that occur most often across academic texts,
// published in 10 sublists ordered by frequency (sublist 1 is the
// most frequent). Word suggestions carry their tier so a writer can
// see at a glance whether a word is core academic vocabulary or a
// rarer choice, the way Ref-n-Write ranks suggestions by their
// frequency in published journals. Matching is by word family: a
// word matches when it is a headword, a spelling variant, or an
// inflected/derived form of one. Words outside the list get no
// tier; the list deliberately excludes the 2,000 most common words
// of English, so no tier never means a bad word.

export type AwlMap = Readonly<Record<string, number>>;

/** Candidate family forms of a word, most exact first. */
function familyCandidates(word: string): string[] {
	const w = word.toLowerCase().replace(/[^a-z-]/g, '');
	if (!w) return [];
	const out: string[] = [w];
	// British/American spelling variants (the published list uses
	// British spellings).
	if (w.includes('ize')) out.push(w.replace(/ize/g, 'ise'));
	if (w.includes('yze')) out.push(w.replace(/yze/g, 'yse'));
	if (w.includes('ization'))
		out.push(w.replace(/ization/g, 'isation'));
	// Inflections and common derivations, stripped one step at a
	// time, with the silent-e restored where English drops it.
	const strips: Array<[RegExp, string[]]> = [
		[/ies$/, ['y']],
		[/ation$/, ['ate', '']],
		[/ing$/, ['', 'e']],
		[/ed$/, ['', 'e']],
		[/es$/, ['']],
		[/s$/, ['']],
		[/ity$/, ['']],
		[/ists$/, ['']],
		[/ist$/, ['']],
		[/ism$/, ['']],
		[/sis$/, ['se']],
		[/ness$/, ['']],
		[/ment$/, ['']],
	];
	for (const [pattern, endings] of strips) {
		if (!pattern.test(w)) continue;
		const base = w.replace(pattern, '');
		for (const ending of endings) {
			const candidate = base + ending;
			if (candidate.length >= 3 && !out.includes(candidate)) {
				out.push(candidate);
			}
		}
	}
	return out;
}

/** The AWL sublist (1-10) of a word's family, or null. */
export function awlSublist(word: string, awl: AwlMap): number | null {
	for (const candidate of familyCandidates(word)) {
		const sublist = awl[candidate];
		if (sublist !== undefined) return sublist;
	}
	return null;
}

/** A short display label for a sublist, or null when unlisted. */
export function awlTierLabel(sublist: number | null): string | null {
	if (sublist === null) return null;
	if (sublist <= 3) return 'core academic word';
	if (sublist <= 7) return 'common academic word';
	return 'less common academic word';
}

/** The tier label for a word, or null when it is not in the AWL. */
export function frequencyTierLabel(
	word: string,
	awl: AwlMap,
): string | null {
	return awlTierLabel(awlSublist(word, awl));
}
