// Shared data shapes for Reword. No platform imports live in core modules.

export interface ParaphraseEntry {
	id: string;
	base: string;
	category: string;
	keys: string[];
	rewordings: string[];
}

export interface ParaphraseFile {
	version: number;
	categories: string[];
	entries: ParaphraseEntry[];
}

export interface BankEntry {
	headword: string;
	register: string;
	group: string;
	alternatives: string[];
	note?: string;
}

export interface BankFile {
	version: number;
	entries: BankEntry[];
}

export interface Passage {
	id: string;
	text: string;
}

export interface ImportedDocument {
	id: string;
	title: string;
	fileName: string;
	importedAt: number;
	passages: Passage[];
}

export interface Library {
	id: string;
	name: string;
	documents: ImportedDocument[];
}

export type PanelPlacement = 'right' | 'bottom';

export interface ParaphrasePrefsData {
	minimalChange: boolean;
	preserveVoice: boolean;
	concise: boolean;
	tone: 'neutral' | 'formal' | 'natural' | 'simpler';
	professorMode: boolean;
}

export interface RewordData {
	placement: PanelPlacement;
	libraries: Library[];
	activeLibraryId: string | null;
	/** Ids of bundled templates the writer has starred. */
	templateFavorites: string[];
	/** The writer's Do Not Change list, one entry per line. Local only. */
	doNotChange: string;
	/** Document-level paraphrase preferences. Local only. */
	paraphrasePrefs: ParaphrasePrefsData;
}

export const DEFAULT_DATA: RewordData = {
	placement: 'right',
	libraries: [],
	activeLibraryId: null,
	templateFavorites: [],
	doNotChange: '',
	paraphrasePrefs: {
		minimalChange: false,
		preserveVoice: true,
		concise: false,
		tone: 'neutral',
		professorMode: true,
	},
};
