// Typed access to the bundled data files: our own paraphrase library,
// our own word bank, and our own sentence templates. All three were
// written for the Argument Library project and are reused here as the
// owner's own content.

import paraphraseJson from './data/paraphrases.json';
import bankJson from './data/bank.json';
import templatesJson from './data/templates.json';
import awlJson from './data/awl.json';
import type { BankEntry, ParaphraseEntry } from './core/types';
import type { TemplateEntry } from './core/templates';

interface ParaphraseShape {
	entries: ParaphraseEntry[];
}

interface BankShape {
	entries: BankEntry[];
}

interface TemplatesShape {
	libraryVersion: string;
	entries: TemplateEntry[];
}

const paraphraseData = paraphraseJson as ParaphraseShape;
const bankData = bankJson as BankShape;
const templatesData = templatesJson as TemplatesShape;

interface AwlShape {
	sublists: Record<string, number>;
}

export const PARAPHRASES: ParaphraseEntry[] = paraphraseData.entries;
export const BANK: BankEntry[] = bankData.entries;
export const TEMPLATES: TemplateEntry[] = templatesData.entries;
/** Academic Word List headword -> sublist (1-10), Coxhead (2000). */
export const AWL_SUBLISTS: Record<string, number> = (
	awlJson as AwlShape
).sublists;
