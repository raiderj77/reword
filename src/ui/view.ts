import {
	Editor,
	EditorPosition,
	ItemView,
	MarkdownView,
	Notice,
	WorkspaceLeaf,
} from 'obsidian';
import type RewordPlugin from '../main';
import { AWL_SUBLISTS, BANK, PARAPHRASES, TEMPLATES } from '../data';
import { classifyStatement } from '../core/ideas';
import type { IdeaRoute } from '../core/ideas';
import { frequencyTierLabel } from '../core/frequency';
import {
	TEMPLATE_PURPOSES,
	TEMPLATE_SECTIONS,
	fillTemplate,
	filterTemplates,
	firstOpenPlaceholder,
} from '../core/templates';
import type { TemplateEntry } from '../core/templates';
import {
	buildReplacement,
	findParaphraseMatch,
} from '../core/paraphrase';
import { lookupWord, normalizeLookupWord } from '../core/bank';
import {
	clearChoices,
	currentReplacement,
	paraphrasePassage,
	renderPassage,
	setSwapChoice,
	shouldUsePassage,
} from '../core/passage';
import type {
	ParaphraseStrength,
	PassageResult,
	PassageSwap,
} from '../core/passage';
import {
	buildThreeOptions,
	buildVerifiedLevel,
	professorNotes,
	summarizeChanges,
} from '../core/options';
import type { RewordOption, RewordPrefs } from '../core/options';
import { deferDropdownClose } from '../core/dropdown';
import { checkApplyTarget, resolveTarget } from '../core/target';
import type { LiveTarget } from '../core/target';
import { chunkText } from '../core/chunk';
import { extractText, fileExtension, isSupportedFile } from '../core/extract';
import { addDocument, ensureLibrary, uniqueId } from '../store';
import type { ImportedDocument } from '../core/types';

export const VIEW_TYPE = 'reword-panel';

interface CapturedTarget {
	editor: Editor;
	from: EditorPosition;
	to: EditorPosition;
	text: string;
	/** Path of the file the editor showed at capture time, if known. */
	filePath: string | null;
}

function matchCase(original: string, replacement: string): string {
	if (!original || !replacement) return replacement;
	const first = original.charAt(0);
	if (first === first.toUpperCase() && first !== first.toLowerCase()) {
		return replacement.charAt(0).toUpperCase() + replacement.slice(1);
	}
	return replacement;
}

interface PassageState {
	result: PassageResult;
	version: number;
	target: CapturedTarget;
}

interface TapState {
	result: PassageResult;
	target: CapturedTarget;
}

export class RewordView extends ItemView {
	plugin: RewordPlugin;
	private target: CapturedTarget | null = null;
	private passage: PassageState | null = null;
	private tap: TapState | null = null;
	private openDropdown: { result: PassageResult; swapId: number } | null =
		null;
	private threeOptions: {
		options: RewordOption[];
		baseText: string;
		originalText: string;
		selected: ParaphraseStrength;
		states: Map<ParaphraseStrength, PassageState>;
		target: CapturedTarget;
		professor: boolean;
	} | null = null;
	private lastAppliedOriginal: CapturedTarget | null = null;
	private statusEl!: HTMLDivElement;
	private workingBoxEl!: HTMLDivElement;
	private paraphraseResultsEl!: HTMLDivElement;
	private synonymResultsEl!: HTMLDivElement;
	private fileInputEl!: HTMLInputElement;
	private templateResultsEl!: HTMLDivElement;
	private templateSection: string | null = null;
	private templatePurpose: string | null = null;
	private templateQuery = '';
	private ideasResultsEl!: HTMLDivElement;
	private templateSectionSelect!: HTMLSelectElement;
	private templatePurposeSelect!: HTMLSelectElement;
	private templateFavoritesOnly = false;
	private openTemplateId: string | null = null;
	private templateValues = new Map<string, string>();

	constructor(leaf: WorkspaceLeaf, plugin: RewordPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE;
	}

	getDisplayText(): string {
		return 'Reword';
	}

	getIcon(): string {
		return 'replace';
	}

	async onOpen(): Promise<void> {
		const container = this.containerEl.children[1];
		if (!(container instanceof HTMLElement)) return;
		container.empty();
		container.addClass('reword-panel');
		this.buildHeader(container);
		this.buildParaphraseSection(container);
		this.buildSynonymsSection(container);
		this.buildTemplatesSection(container);
		this.buildImportSection(container);
		this.registerCaptureListeners();
		this.renderWorkingBox();
	}

	// ---- layout -----------------------------------------------------------

	private buildHeader(container: HTMLElement): void {
		const header = container.createDiv({ cls: 'reword-header' });
		header.createSpan({ text: 'Academic Writing', cls: 'reword-title' });
		const toggle = header.createEl('button', {
			text:
				this.plugin.data.placement === 'right'
					? 'Move to bottom'
					: 'Move to side',
			cls: 'reword-toggle-button',
		});
		toggle.addEventListener('click', () => {
			void this.plugin.setPlacement(
				this.plugin.data.placement === 'right' ? 'bottom' : 'right',
			);
		});
		this.statusEl = container.createDiv({ cls: 'reword-status' });
	}

	private buildParaphraseSection(container: HTMLElement): void {
		const section = container.createDiv({ cls: 'reword-section' });
		this.workingBoxEl = section.createDiv({ cls: 'reword-working-box' });

		const captureRow = section.createDiv({ cls: 'reword-button-row' });
		const useSelection = captureRow.createEl('button', {
			text: 'Use selection',
			cls: 'reword-dark-button',
		});
		useSelection.addEventListener('click', () => this.useSelection());
		const tapWords = captureRow.createEl('button', {
			text: 'Tap words',
			cls: 'reword-dark-button',
		});
		tapWords.addEventListener('click', () => this.startTapWords());

		const actionRow = section.createDiv({ cls: 'reword-button-row' });
		const paraphrase = actionRow.createEl('button', {
			text: 'Paraphrase',
			cls: 'reword-dark-button',
		});
		paraphrase.addEventListener('click', () =>
			this.runLeadAction('paraphrase'),
		);
		const another = actionRow.createEl('button', {
			text: 'Another version',
			cls: 'reword-dark-button',
		});
		another.addEventListener('click', () => this.anotherVersion());
		const ideas = actionRow.createEl('button', {
			text: 'Paraphrasing ideas',
			cls: 'reword-dark-button',
		});
		ideas.addEventListener('click', () => this.renderIdeas());

		this.buildParaphraseControls(section);

		this.paraphraseResultsEl = section.createDiv({
			cls: 'reword-results',
		});
		this.ideasResultsEl = section.createDiv({
			cls: 'reword-results',
		});
	}

	/**
	 * Paraphrasing ideas: read the current text as a statement in a
	 * paper, name what it is doing, and route to the phrasebank
	 * templates written for that job.
	 */
	private renderIdeas(): void {
		const el = this.ideasResultsEl;
		el.empty();
		const text =
			this.threeOptions?.originalText ??
			this.passage?.target.text ??
			this.target?.text ??
			'';
		if (!text.trim()) {
			el.createDiv({
				cls: 'reword-note',
				text: 'Select a sentence or paraphrase something first, then ask for ideas for it.',
			});
			return;
		}
		const routes = classifyStatement(text);
		if (routes.length === 0) {
			el.createDiv({
				cls: 'reword-note',
				text: 'No clear statement type spotted in that text. Browse the Phrasebank by section instead.',
			});
			return;
		}
		const sectionName = (id: string) =>
			TEMPLATE_SECTIONS.find((s) => s.id === id)?.name ?? id;
		const purposeName = (id: string) =>
			TEMPLATE_PURPOSES.find((p) => p.id === id)?.name ?? id;
		const [top] = routes;
		if (!top) return;
		el.createDiv({
			cls: 'reword-match-line',
			text: `This reads as: ${sectionName(top.section)} · ${purposeName(top.purpose)}`,
		});
		for (const route of routes) {
			this.renderIdeaRoute(el, route, sectionName, purposeName);
		}
	}

	private renderIdeaRoute(
		el: HTMLElement,
		route: IdeaRoute,
		sectionName: (id: string) => string,
		purposeName: (id: string) => string,
	): void {
		const matches = filterTemplates(TEMPLATES, {
			section: route.section,
			purpose: route.purpose,
			query: '',
			favoritesOnly: false,
			favorites: new Set(),
		});
		const row = el.createDiv({ cls: 'reword-row' });
		row.createSpan({
			cls: 'reword-match-line',
			text: `${sectionName(route.section)} · ${purposeName(route.purpose)} (${matches.length})`,
		});
		const show = row.createEl('button', {
			text: 'Show in Phrasebank',
			cls: 'reword-small-button',
		});
		show.addEventListener('click', () => {
			this.templateSection = route.section;
			this.templatePurpose = route.purpose;
			this.templateSectionSelect.value = route.section;
			this.templatePurposeSelect.value = route.purpose;
			this.renderTemplates();
			this.showTemplates();
		});
		for (const entry of matches.slice(0, 3)) {
			el.createDiv({ cls: 'reword-note', text: entry.body });
		}
	}

	/** The editor-spec controls: voice and tone preferences plus the
	 * Do Not Change list. Everything is stored in the plugin's local
	 * data on this device only, and every change saves at once. */
	private buildParaphraseControls(section: HTMLElement): void {
		const prefs = this.plugin.data.paraphrasePrefs;
		const toggles = section.createDiv({ cls: 'reword-button-row' });
		const addToggle = (
			label: string,
			checked: boolean,
			onChange: (value: boolean) => void,
		): void => {
			const wrap = toggles.createEl('label', {
				cls: 'reword-template-toggle',
			});
			const box = wrap.createEl('input');
			box.type = 'checkbox';
			box.checked = checked;
			wrap.createSpan({ text: ` ${label}` });
			box.addEventListener('change', () => {
				onChange(box.checked);
				void this.plugin.savePluginData();
			});
		};
		addToggle('Professor mode', prefs.professorMode, (value) => {
			this.plugin.data.paraphrasePrefs.professorMode = value;
		});
		addToggle('Preserve my voice', prefs.preserveVoice, (value) => {
			this.plugin.data.paraphrasePrefs.preserveVoice = value;
		});
		addToggle('More concise', prefs.concise, (value) => {
			this.plugin.data.paraphrasePrefs.concise = value;
		});
		addToggle('Minimal change', prefs.minimalChange, (value) => {
			this.plugin.data.paraphrasePrefs.minimalChange = value;
		});

		const toneRow = section.createDiv({ cls: 'reword-button-row' });
		toneRow.createSpan({ text: 'Tone', cls: 'reword-note' });
		const toneSelect = toneRow.createEl('select', {
			cls: 'reword-strength-select',
		});
		const tones: { value: RewordPrefs['tone']; label: string }[] = [
			{ value: 'neutral', label: 'Neutral' },
			{ value: 'formal', label: 'More formal' },
			{ value: 'natural', label: 'More natural' },
			{ value: 'simpler', label: 'Simpler wording' },
		];
		for (const tone of tones) {
			const option = toneSelect.createEl('option', { text: tone.label });
			option.value = tone.value;
			if (tone.value === prefs.tone) option.selected = true;
		}
		toneSelect.addEventListener('change', () => {
			this.plugin.data.paraphrasePrefs.tone =
				toneSelect.value as RewordPrefs['tone'];
			void this.plugin.savePluginData();
		});

		section.createDiv({
			cls: 'reword-note',
			text: 'Do not change (one word or phrase per line). These stay exactly as written in every option.',
		});
		const dnc = section.createEl('textarea', {
			cls: 'reword-dnc-input',
			attr: { rows: '2', placeholder: 'One protected term per line' },
		});
		dnc.value = this.plugin.data.doNotChange;
		dnc.addEventListener('change', () => {
			this.plugin.data.doNotChange = dnc.value;
			void this.plugin.savePluginData();
		});
	}

	private currentPrefs(): RewordPrefs {
		const stored = this.plugin.data.paraphrasePrefs;
		return {
			doNotChange: this.plugin.data.doNotChange
				.split(/\n|,/)
				.map((entry) => entry.trim())
				.filter(Boolean),
			minimalChange: stored.minimalChange,
			preserveVoice: stored.preserveVoice,
			concise: stored.concise,
			tone: stored.tone,
			professorMode: stored.professorMode,
		};
	}

	private buildSynonymsSection(container: HTMLElement): void {
		const section = container.createDiv({ cls: 'reword-section' });
		section.createEl('h4', { text: 'Synonyms' });
		const button = section.createEl('button', {
			text: 'Synonyms for selection',
			cls: 'reword-action-button mod-cta',
		});
		button.addEventListener('click', () => this.runLeadAction('synonyms'));
		this.synonymResultsEl = section.createDiv({ cls: 'reword-results' });
	}

	private buildTemplatesSection(container: HTMLElement): void {
		const section = container.createDiv({ cls: 'reword-section' });
		section.createEl('h4', { text: 'Phrasebank' });

		const sectionSelect = section.createEl('select', {
			cls: 'reword-library-select',
		});
		const allSections = sectionSelect.createEl('option', {
			text: 'All sections',
		});
		allSections.value = '';
		for (const item of TEMPLATE_SECTIONS) {
			const option = sectionSelect.createEl('option', {
				text: item.name,
			});
			option.value = item.id;
		}
		this.templateSectionSelect = sectionSelect;
		sectionSelect.addEventListener('change', () => {
			this.templateSection = sectionSelect.value || null;
			this.renderTemplates();
		});

		const purposeSelect = section.createEl('select', {
			cls: 'reword-library-select',
		});
		const allPurposes = purposeSelect.createEl('option', {
			text: 'All purposes',
		});
		allPurposes.value = '';
		for (const item of TEMPLATE_PURPOSES) {
			const option = purposeSelect.createEl('option', {
				text: item.name,
			});
			option.value = item.id;
		}
		this.templatePurposeSelect = purposeSelect;
		purposeSelect.addEventListener('change', () => {
			this.templatePurpose = purposeSelect.value || null;
			this.renderTemplates();
		});

		const search = section.createEl('input', {
			cls: 'reword-search-input',
			attr: { type: 'text', placeholder: 'Search templates' },
		});
		search.addEventListener('input', () => {
			this.templateQuery = search.value;
			this.renderTemplates();
		});

		const favRow = section.createDiv({ cls: 'reword-row' });
		const favToggle = favRow.createEl('input', {
			attr: { type: 'checkbox' },
		});
		favRow.createSpan({ text: 'Favorites only', cls: 'reword-note' });
		favToggle.addEventListener('change', () => {
			this.templateFavoritesOnly = favToggle.checked;
			this.renderTemplates();
		});

		this.templateResultsEl = section.createDiv({ cls: 'reword-results' });
		this.renderTemplates();
	}

	/** Bring the Templates section into view (the Insert template command). */
	showTemplates(): void {
		this.templateResultsEl?.scrollIntoView({ block: 'start' });
	}

	private renderTemplates(): void {
		const el = this.templateResultsEl;
		if (!el) return;
		el.empty();
		const favorites = new Set(this.plugin.data.templateFavorites);
		const matches = filterTemplates(TEMPLATES, {
			section: this.templateSection,
			purpose: this.templatePurpose,
			query: this.templateQuery,
			favoritesOnly: this.templateFavoritesOnly,
			favorites,
		});
		if (matches.length === 0) {
			el.createDiv({
				cls: 'reword-note',
				text: 'No templates match. Try a different section, purpose, or search.',
			});
			return;
		}
		el.createDiv({
			cls: 'reword-note',
			text: `${matches.length} template${matches.length === 1 ? '' : 's'}`,
		});
		for (const entry of matches) {
			this.renderTemplateCard(el, entry, favorites.has(entry.id));
		}
	}

	private renderTemplateCard(
		parent: HTMLElement,
		entry: TemplateEntry,
		isFavorite: boolean,
	): void {
		const card = parent.createDiv({ cls: 'reword-result-card' });
		const titleRow = card.createDiv({ cls: 'reword-row' });
		const title = titleRow.createEl('button', {
			text: entry.title,
			cls: 'reword-template-title',
		});
		title.addEventListener('click', () => {
			this.openTemplateId =
				this.openTemplateId === entry.id ? null : entry.id;
			this.templateValues = new Map();
			this.renderTemplates();
		});
		const star = titleRow.createEl('button', {
			text: isFavorite ? 'Starred' : 'Star',
			cls: 'reword-small-button',
		});
		star.addEventListener('click', () => {
			void this.toggleTemplateFavorite(entry.id);
		});
		if (this.openTemplateId !== entry.id) return;

		card.createDiv({ cls: 'reword-passage', text: entry.body });
		if (entry.guidance) {
			card.createDiv({ cls: 'reword-note', text: entry.guidance });
		}
		for (const placeholder of entry.placeholders) {
			const row = card.createDiv({ cls: 'reword-row' });
			row.createSpan({ text: placeholder.label, cls: 'reword-note' });
			const input = row.createEl('input', {
				cls: 'reword-library-input',
				attr: { type: 'text' },
			});
			input.value = this.templateValues.get(placeholder.token) ?? '';
			input.addEventListener('input', () => {
				this.templateValues.set(placeholder.token, input.value);
			});
		}
		const insert = card.createEl('button', {
			text: 'Insert into note',
			cls: 'reword-action-button mod-cta',
		});
		insert.addEventListener('click', () => this.insertTemplate(entry));
	}

	private async toggleTemplateFavorite(id: string): Promise<void> {
		const favorites = new Set(this.plugin.data.templateFavorites);
		if (favorites.has(id)) favorites.delete(id);
		else favorites.add(id);
		this.plugin.data.templateFavorites = [...favorites];
		await this.plugin.savePluginData();
		this.renderTemplates();
	}

	private insertTemplate(entry: TemplateEntry): void {
		const view =
			this.app.workspace.getActiveViewOfType(MarkdownView) ??
			this.app.workspace
				.getLeavesOfType('markdown')
				.map((leaf) => leaf.view)
				.find((v): v is MarkdownView => v instanceof MarkdownView);
		if (!view) {
			this.setStatus('Open a note first, then insert the template.');
			return;
		}
		const editor = view.editor;
		const text = fillTemplate(entry, this.templateValues);
		const from = editor.getCursor('from');
		const to = editor.getCursor('to');
		const startOffset = editor.posToOffset(from);
		editor.replaceRange(text, from, to);
		const open = firstOpenPlaceholder(text);
		if (open) {
			editor.setSelection(
				editor.offsetToPos(startOffset + open.start),
				editor.offsetToPos(startOffset + open.end),
			);
		} else {
			editor.setCursor(editor.offsetToPos(startOffset + text.length));
		}
		editor.focus();
		this.setStatus(
			open
				? 'Template inserted. The first blank is selected, fill it in.'
				: 'Template inserted.',
		);
	}

	private buildImportSection(container: HTMLElement): void {
		const section = container.createDiv({ cls: 'reword-section' });
		const importButton = section.createEl('button', {
			text: 'Import your writing',
			cls: 'reword-quiet-button',
		});
		importButton.addEventListener('click', () => this.fileInputEl.click());
		this.fileInputEl = section.createEl('input', {
			cls: 'reword-hidden-input',
			attr: {
				type: 'file',
				accept: '.txt,.md,.markdown,.docx',
				multiple: 'multiple',
			},
		});
		this.fileInputEl.addEventListener('change', () => {
			if (this.fileInputEl.files?.length) {
				void this.handleFiles(this.fileInputEl.files);
			}
			this.fileInputEl.value = '';
		});
		this.registerDomEvent(this.containerEl, 'dragover', (evt) => {
			evt.preventDefault();
		});
		this.registerDomEvent(this.containerEl, 'drop', (evt) => {
			evt.preventDefault();
			const files = evt.dataTransfer?.files;
			if (files?.length) void this.handleFiles(files);
		});
	}

	// ---- editor target capture ---------------------------------------------
	//
	// The capture cache alone is not enough: once the panel holds focus,
	// the editor is no longer the active view and a cache built from
	// "the active view" reads nothing. So every action first re-reads
	// the editors live, scanning all open markdown views for a current
	// selection, and the cache only fills the gap when no editor can be
	// read at all.

	private scanLiveTarget(): LiveTarget<CapturedTarget> {
		const views: MarkdownView[] = [];
		const active = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (active) views.push(active);
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			if (
				leaf.view instanceof MarkdownView &&
				!views.includes(leaf.view)
			) {
				views.push(leaf.view);
			}
		}
		if (views.length === 0) return { kind: 'unavailable' };
		for (const view of views) {
			const text = view.editor.getSelection();
			if (text) {
				return {
					kind: 'found',
					target: {
						editor: view.editor,
						from: view.editor.getCursor('from'),
						to: view.editor.getCursor('to'),
						text,
						filePath: view.file?.path ?? null,
					},
				};
			}
		}
		return { kind: 'empty' };
	}

	private registerCaptureListeners(): void {
		const capture = () => {
			const live = this.scanLiveTarget();
			if (live.kind === 'found') {
				this.target = live.target;
				if (!this.passage && !this.tap) this.renderWorkingBox();
			} else if (live.kind === 'empty') {
				// A confirmed deselection: the held target is stale.
				this.target = null;
				if (!this.passage && !this.tap) this.renderWorkingBox();
			}
		};
		this.registerDomEvent(activeDocument, 'mouseup', capture);
		this.registerDomEvent(activeDocument, 'keyup', capture);
		this.registerEvent(
			this.app.workspace.on('active-leaf-change', capture),
		);
	}

	private filePathForEditor(editor: Editor): string | null {
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			if (
				leaf.view instanceof MarkdownView &&
				leaf.view.editor === editor
			) {
				return leaf.view.file?.path ?? null;
			}
		}
		return null;
	}

	private setStatus(text: string): void {
		this.statusEl.setText(text);
	}

	/** Run a lead action. An editor passed by a command wins; otherwise
	 * the live editors are re-read at click time, never just the cache. */
	runLeadAction(kind: 'paraphrase' | 'synonyms', editor?: Editor): void {
		if (editor) {
			const text = editor.getSelection();
			if (!text) {
				new Notice('Select some text first, then run the command.');
				return;
			}
			this.target = {
				editor,
				from: editor.getCursor('from'),
				to: editor.getCursor('to'),
				text,
				filePath: this.filePathForEditor(editor),
			};
		} else {
			this.target = resolveTarget(this.scanLiveTarget(), this.target);
		}
		if (!this.target) {
			this.setStatus(
				'Select some text in your note first, then try again.',
			);
			return;
		}
		if (kind === 'paraphrase') this.runParaphrase();
		else this.runSynonyms();
	}

	private useSelection(): void {
		const live = this.scanLiveTarget();
		if (live.kind === 'found') {
			this.target = live.target;
			this.passage = null;
			this.tap = null;
			this.openDropdown = null;
			this.paraphraseResultsEl.empty();
			this.renderWorkingBox();
			this.setStatus('Selection captured.');
		} else if (live.kind === 'empty') {
			this.target = null;
			this.renderWorkingBox();
			this.setStatus('No text is selected in your note right now.');
		} else {
			this.setStatus('Open a note and select some text first.');
		}
	}

	// ---- paraphrase ----------------------------------------------------------

	private runParaphrase(): void {
		const target = this.target;
		if (!target) return;
		this.tap = null;
		this.openDropdown = null;
		if (shouldUsePassage(target.text, PARAPHRASES)) {
			this.runThreeOptions(target);
			return;
		}
		this.passage = null;
		this.threeOptions = null;
		this.renderWorkingBox();
		this.paraphraseResultsEl.empty();
		const match = findParaphraseMatch(target.text, PARAPHRASES);
		if (!match) {
			this.paraphraseResultsEl.createDiv({
				cls: 'reword-note',
				text: 'That selection is not in the paraphrase library yet.',
			});
			return;
		}
		this.paraphraseResultsEl.createDiv({
			cls: 'reword-match-line',
			text: `In the library: ${match.entry.base}`,
		});
		this.paraphraseResultsEl.createDiv({
			cls: 'reword-note',
			text: match.entry.category,
		});
		for (const rewording of match.entry.rewordings) {
			const replacement = buildReplacement(match, rewording);
			const button = this.paraphraseResultsEl.createEl('button', {
				text: replacement,
				cls: 'reword-choice-button',
			});
			button.addEventListener('click', () => {
				this.applyParaphraseSwap(replacement);
			});
		}
	}

	private anotherVersion(): void {
		const three = this.threeOptions;
		if (!three || !this.passage) {
			this.setStatus(
				'Paraphrase a passage first, then ask for another version.',
			);
			return;
		}
		const level = three.selected;
		const option = three.options.find((o) => o.level === level);
		if (!option) return;
		const version = this.passage.version + 1;
		const levelIndex = three.options.indexOf(option);
		const fallback =
			levelIndex > 0
				? (three.options[levelIndex - 1]?.result ?? null)
				: null;
		const rebuilt = buildVerifiedLevel(
			three.baseText,
			three.originalText,
			PARAPHRASES,
			BANK,
			this.currentPrefs(),
			level,
			version,
			fallback,
		);
		option.result = rebuilt.result;
		option.text = renderPassage(rebuilt.result);
		option.version = version;
		if (rebuilt.fellBack) option.fellBackFrom = level;
		const state: PassageState = {
			result: rebuilt.result,
			version,
			target: three.target,
		};
		three.states.set(level, state);
		this.passage = state;
		this.openDropdown = null;
		this.renderThreeOptions();
	}

	private applyParaphraseSwap(replacement: string): void {
		const target = this.target;
		if (!target) return;
		const match = findParaphraseMatch(target.text, PARAPHRASES);
		if (!match) return;
		if (!this.verifyTarget(target)) return;
		const { editor } = target;
		const selectionStart = editor.posToOffset(target.from);
		const from = editor.offsetToPos(selectionStart + match.start);
		const to = editor.offsetToPos(selectionStart + match.end);
		editor.replaceRange(replacement, from, to);
		// Select the first placeholder left in the replacement, or the whole
		// replacement, so the writer can keep typing or re-run the action.
		const placeholderAt = replacement.search(/\[[^\]]+\]/);
		const endOffset = selectionStart + match.start + replacement.length;
		if (placeholderAt !== -1) {
			const tokenEnd =
				replacement.indexOf(']', placeholderAt) + 1;
			editor.setSelection(
				editor.offsetToPos(
					selectionStart + match.start + placeholderAt,
				),
				editor.offsetToPos(selectionStart + match.start + tokenEnd),
			);
		} else {
			editor.setSelection(from, editor.offsetToPos(endOffset));
		}
		this.target = {
			editor,
			from: editor.getCursor('from'),
			to: editor.getCursor('to'),
			text: replacement,
			filePath: target.filePath,
		};
		editor.focus();
		this.paraphraseResultsEl.empty();
		this.renderWorkingBox();
		this.setStatus('Reworded. The new wording is selected.');
	}

	// ---- the working box -----------------------------------------------------
	//
	// One box holds whatever the paraphrase section is working on: the
	// captured text as plain text, the paraphrase preview as an inline
	// diff, or the Tap words rendering. Tapping a swapped word in either
	// rendering opens a dropdown of that word's alternatives, the same
	// pattern the Synonyms section uses; picking one updates every
	// occurrence of the word at once.

	private renderWorkingBox(): void {
		const box = this.workingBoxEl;
		box.empty();
		if (this.tap) {
			this.renderTapBox(box, this.tap);
			return;
		}
		if (this.passage) {
			this.renderPreviewBox(box, this.passage);
			return;
		}
		if (this.target) {
			box.createDiv({
				cls: 'reword-working-text',
				text: this.target.text,
			});
			return;
		}
		box.createDiv({
			cls: 'reword-note',
			text: 'Select text in your note, then press Use selection.',
		});
	}

	private renderPreviewBox(box: HTMLElement, state: PassageState): void {
		const { result } = state;
		for (const segment of result.segments) {
			if (segment.type === 'text') {
				box.createSpan({ text: segment.text });
				continue;
			}
			const swap = segment.swap;
			if (this.isDropdownOpen(result, swap)) {
				this.renderSwapDropdown(box, result, swap);
				continue;
			}
			const group = result.groups.get(swap.groupKey);
			const reverted = !group || group.choice < 0;
			if (reverted) {
				const original = box.createSpan({
					text: swap.original,
					cls: 'reword-reverted',
					attr: { title: 'Original wording. Tap to choose a swap.' },
				});
				original.addEventListener('click', () => {
					this.openSwapDropdown(result, swap);
				});
				continue;
			}
			const wrap = box.createSpan({ cls: 'reword-swap' });
			wrap.createSpan({ text: swap.original, cls: 'reword-original' });
			wrap.createSpan({ text: ' ' });
			const replacement = wrap.createSpan({
				text: currentReplacement(result, swap),
				cls: 'reword-replacement',
				attr: { title: 'Tap to choose from the alternatives.' },
			});
			replacement.addEventListener('click', () => {
				this.openSwapDropdown(result, swap);
			});
		}
	}

	private renderTapBox(box: HTMLElement, state: TapState): void {
		const { result } = state;
		for (const segment of result.segments) {
			if (segment.type === 'text') {
				box.createSpan({ text: segment.text });
				continue;
			}
			const swap = segment.swap;
			if (this.isDropdownOpen(result, swap)) {
				this.renderSwapDropdown(box, result, swap);
				continue;
			}
			const current = currentReplacement(result, swap);
			const word = box.createSpan({
				text: current,
				cls:
					current === swap.original
						? 'reword-tap-word'
						: 'reword-tap-word reword-tap-swapped',
				attr: { title: 'Tap to choose a replacement.' },
			});
			word.addEventListener('click', () => {
				this.openSwapDropdown(result, swap);
			});
		}
	}

	private isDropdownOpen(result: PassageResult, swap: PassageSwap): boolean {
		return (
			this.openDropdown !== null &&
			this.openDropdown.result === result &&
			this.openDropdown.swapId === swap.id
		);
	}

	private openSwapDropdown(result: PassageResult, swap: PassageSwap): void {
		this.openDropdown = { result, swapId: swap.id };
		this.renderWorkingBox();
	}

	private renderSwapDropdown(
		box: HTMLElement,
		result: PassageResult,
		swap: PassageSwap,
	): void {
		const select = box.createEl('select', {
			cls: 'dropdown reword-swap-select',
		});
		for (let i = 0; i < swap.options.length; i++) {
			select.createEl('option', {
				text: swap.options[i] ?? '',
				attr: { value: String(swap.optionIds[i] ?? -1) },
			});
		}
		select.createEl('option', {
			text: `${swap.original} (original)`,
			attr: { value: '-1' },
		});
		const group = result.groups.get(swap.groupKey);
		const choice = group?.choice ?? -1;
		select.value = swap.optionIds.includes(choice)
			? String(choice)
			: '-1';
		select.addEventListener('change', () => {
			setSwapChoice(result, swap.id, Number(select.value));
			this.openDropdown = null;
			this.renderWorkingBox();
		});
		select.addEventListener('blur', () => {
			// Deferred past the in-flight click: closing re-renders
			// the box and moves the panel buttons mid-click, which
			// eats the click that caused the blur (core/dropdown.ts).
			deferDropdownClose(
				() => {
					if (this.openDropdown?.swapId === swap.id) {
						this.openDropdown = null;
						this.renderWorkingBox();
					}
				},
				{
					onNextMouseUp: (run) => {
						activeDocument.addEventListener('mouseup', run, {
							once: true,
						});
					},
					onNextTick: (run) => {
						window.setTimeout(run, 0);
					},
				},
			);
		});
		window.setTimeout(() => select.focus(), 0);
	}

	// ---- the three options -------------------------------------------------
	//
	// Every passage paraphrase produces exactly three complete options,
	// Light, Moderate, and Substantial, built locally and verified
	// against the original before they are shown. The working box
	// previews the selected option with the usual word dropdowns; the
	// summaries under it carry each option's changes, confidence, and
	// its own Copy button.

	private runThreeOptions(target: CapturedTarget): void {
		const prefs = this.currentPrefs();
		const built = buildThreeOptions(
			target.text,
			PARAPHRASES,
			BANK,
			prefs,
		);
		const states = new Map<ParaphraseStrength, PassageState>();
		for (const option of built.options) {
			states.set(option.level, {
				result: option.result,
				version: option.version,
				target,
			});
		}
		this.threeOptions = {
			options: built.options,
			baseText: built.baseText,
			originalText: target.text,
			selected: 'moderate',
			states,
			target,
			professor: prefs.professorMode,
		};
		this.passage = states.get('moderate') ?? null;
		this.openDropdown = null;
		this.renderThreeOptions();
	}

	private selectOption(level: ParaphraseStrength): void {
		const three = this.threeOptions;
		if (!three) return;
		three.selected = level;
		this.passage = three.states.get(level) ?? null;
		this.openDropdown = null;
		this.renderThreeOptions();
	}

	private renderThreeOptions(): void {
		const three = this.threeOptions;
		if (!three || !this.passage) return;
		this.renderWorkingBox();
		const el = this.paraphraseResultsEl;
		el.empty();
		const tabs = el.createDiv({ cls: 'reword-button-row' });
		for (const option of three.options) {
			const tab = tabs.createEl('button', {
				text: `Option ${three.options.indexOf(option) + 1}: ${option.label}`,
				cls:
					option.level === three.selected
						? 'reword-dark-button mod-cta'
						: 'reword-dark-button',
			});
			tab.addEventListener('click', () =>
				this.selectOption(option.level),
			);
		}
		el.createDiv({
			cls: 'reword-note',
			text: 'Tap a green word to choose from its alternatives, or to put the original back. Confidence: grammar and punctuation are high, restructuring is medium, vocabulary changes are low.',
		});
		const selected = three.options.find(
			(o) => o.level === three.selected,
		);
		if (selected?.fellBackFrom) {
			el.createDiv({
				cls: 'reword-note',
				text: `The ${selected.label.toLowerCase()} revision could not be verified against your original, so this option shows the safer revision instead. Nothing protected was changed.`,
			});
		}
		const substantial = three.options[2];
		if (substantial && renderPassage(substantial.result) === three.baseText) {
			el.createDiv({
				cls: 'reword-match-line',
				text: 'No substantial revision is recommended. The original wording is already clear.',
			});
		}
		for (const option of three.options) {
			const lines = summarizeChanges(option.result, option.fixes);
			const row = el.createDiv({ cls: 'reword-button-row' });
			row.createSpan({
				text:
					`Option ${three.options.indexOf(option) + 1} (${option.label}): ` +
					(lines.length > 0
						? lines
								.map(
									(line) =>
										`${line.label} (${line.count}, ${line.confidence} confidence)`,
								)
								.join(', ')
						: 'no changes'),
				cls: 'reword-note',
			});
			const copy = row.createEl('button', {
				text: 'Copy',
				cls: 'reword-small-button',
			});
			copy.addEventListener('click', () => {
				void navigator.clipboard
					.writeText(renderPassage(option.result))
					.then(() =>
						this.setStatus(
							`Option ${three.options.indexOf(option) + 1} copied.`,
						),
					);
			});
		}
		if (three.professor && selected) {
			const notes = professorNotes(selected.result, BANK, 8);
			if (notes.length > 0) {
				el.createDiv({
					cls: 'reword-match-line',
					text: "Professor's notes",
				});
				for (const entry of notes) {
					const parts = [
						`${entry.original} → ${entry.chosen}`,
					];
					if (entry.alternatives.length > 0)
						parts.push(
							`also: ${entry.alternatives.slice(0, 4).join(', ')}`,
						);
					if (entry.register) parts.push(entry.register);
					const tier = frequencyTierLabel(
						entry.chosen,
						AWL_SUBLISTS,
					);
					if (tier) parts.push(tier);
					if (entry.note) parts.push(entry.note);
					el.createDiv({
						cls: 'reword-note',
						text: parts.join(' · '),
					});
				}
			}
		}
		const state = this.passage;
		this.renderApplyActions(
			() => this.applyPassageResult(state),
			() => {
				this.passage = null;
				this.threeOptions = null;
				this.openDropdown = null;
				this.paraphraseResultsEl.empty();
				this.renderWorkingBox();
				this.setStatus('Paraphrase options discarded.');
			},
		);
	}

	private renderApplyActions(
		onApply: () => void,
		onDiscard: () => void,
	): void {
		const actions = this.paraphraseResultsEl.createDiv({
			cls: 'reword-passage-actions',
		});
		const apply = actions.createEl('button', {
			text: 'Apply',
			cls: 'reword-small-button mod-cta',
		});
		apply.addEventListener('click', onApply);
		const discard = actions.createEl('button', {
			text: 'Discard',
			cls: 'reword-small-button',
		});
		discard.addEventListener('click', onDiscard);
	}

	private startTapWords(): void {
		this.target = resolveTarget(this.scanLiveTarget(), this.target);
		if (!this.target) {
			this.setStatus(
				'Select some text in your note first, then try again.',
			);
			return;
		}
		const result = paraphrasePassage(
			this.target.text,
			PARAPHRASES,
			BANK,
			1,
			{ strength: 'substantial' },
		);
		if (result.swapCount === 0) {
			this.setStatus('No swappable words in that text yet.');
			return;
		}
		clearChoices(result);
		this.passage = null;
		this.threeOptions = null;
		this.openDropdown = null;
		this.tap = { result, target: this.target };
		this.paraphraseResultsEl.empty();
		this.paraphraseResultsEl.createDiv({
			cls: 'reword-note',
			text: 'Tap a word in the box to choose its replacement.',
		});
		this.renderWorkingBox();
		this.renderApplyActions(
			() => {
				if (this.tap) this.applyPassageResult(this.tap);
			},
			() => {
				this.tap = null;
				this.openDropdown = null;
				this.paraphraseResultsEl.empty();
				this.renderWorkingBox();
				this.setStatus('Tap words closed. Nothing was written.');
			},
		);
	}

	// ---- apply safety -----------------------------------------------------------

	/**
	 * A captured target is only written over when the editor still shows
	 * the same file and the captured range still holds the captured
	 * text. On any mismatch nothing is written and the panel says so.
	 */
	private verifyTarget(target: CapturedTarget): boolean {
		let currentRangeText: string | null = null;
		try {
			currentRangeText = target.editor.getRange(
				target.from,
				target.to,
			);
		} catch {
			currentRangeText = null;
		}
		const check = checkApplyTarget({
			capturedFilePath: target.filePath,
			currentFilePath: this.filePathForEditor(target.editor),
			capturedText: target.text,
			currentRangeText: currentRangeText ?? '',
		});
		if (check.ok) return true;
		this.passage = null;
		this.tap = null;
		this.openDropdown = null;
		this.target = null;
		this.paraphraseResultsEl.empty();
		this.renderWorkingBox();
		this.setStatus(
			check.reason === 'file-changed'
				? 'That note has changed since the text was captured. Select the text again and retry. Nothing was written.'
				: 'That text has changed since it was captured. Select it again and retry. Nothing was written.',
		);
		return false;
	}

	private applyPassageResult(state: {
		result: PassageResult;
		target: CapturedTarget;
	}): void {
		if (!this.verifyTarget(state.target)) return;
		const { editor } = state.target;
		const finalText = renderPassage(state.result);
		this.lastAppliedOriginal = state.target;
		editor.replaceRange(finalText, state.target.from, state.target.to);
		const startOffset = editor.posToOffset(state.target.from);
		editor.setSelection(
			state.target.from,
			editor.offsetToPos(startOffset + finalText.length),
		);
		this.target = {
			editor,
			from: editor.getCursor('from'),
			to: editor.getCursor('to'),
			text: finalText,
			filePath: state.target.filePath,
		};
		this.passage = null;
		this.threeOptions = null;
		this.tap = null;
		this.openDropdown = null;
		this.paraphraseResultsEl.empty();
		const restore = this.paraphraseResultsEl.createEl('button', {
			text: 'Restore original',
			cls: 'reword-small-button',
		});
		restore.addEventListener('click', () => this.restoreOriginal());
		this.renderWorkingBox();
		editor.focus();
		this.setStatus('Paraphrase applied.');
	}

	/** Undo the last apply: write the captured original back over the
	 * applied text, with the same target verification as any apply. */
	private restoreOriginal(): void {
		const applied = this.target;
		const original = this.lastAppliedOriginal;
		if (!applied || !original) return;
		if (!this.verifyTarget(applied)) return;
		const { editor } = applied;
		editor.replaceRange(original.text, applied.from, applied.to);
		const startOffset = editor.posToOffset(applied.from);
		editor.setSelection(
			applied.from,
			editor.offsetToPos(startOffset + original.text.length),
		);
		this.target = {
			editor,
			from: editor.getCursor('from'),
			to: editor.getCursor('to'),
			text: original.text,
			filePath: applied.filePath,
		};
		this.lastAppliedOriginal = null;
		this.paraphraseResultsEl.empty();
		this.renderWorkingBox();
		editor.focus();
		this.setStatus('Original restored.');
	}

	// ---- synonyms ------------------------------------------------------------

	private runSynonyms(): void {
		const target = this.target;
		this.synonymResultsEl.empty();
		if (!target) return;
		// The lookup acts on the normalized current selection: a single
		// word, punctuation stripped. Anything longer gets a plain
		// message, never a "no entry" report naming the whole string.
		const word = normalizeLookupWord(target.text);
		if (word === null) {
			const wordCount = target.text
				.trim()
				.split(/\s+/)
				.filter(Boolean).length;
			this.synonymResultsEl.createDiv({
				cls: 'reword-note',
				text:
					wordCount > 1
						? 'Synonyms works on one word at a time. Select a single word and try again.'
						: 'Select a word first, then try again.',
			});
			return;
		}
		const lookup = lookupWord(word, BANK);
		if (lookup.kind === 'none') {
			this.synonymResultsEl.createDiv({
				cls: 'reword-note',
				text: `No word bank entry for "${word}" yet.`,
			});
			return;
		}
		if (lookup.kind === 'reverse') {
			this.synonymResultsEl.createDiv({
				cls: 'reword-match-line',
				text: `"${word}" is listed as an alternative for:`,
			});
		}
		for (const entry of lookup.matches) {
			const block = this.synonymResultsEl.createDiv({
				cls: 'reword-bank-block',
			});
			block.createDiv({
				cls: 'reword-match-line',
				text: `${entry.headword} · ${entry.register} · ${entry.group}`,
			});
			if (entry.note) {
				block.createDiv({ cls: 'reword-note', text: entry.note });
			}
			const select = block.createEl('select', {
				cls: 'dropdown reword-synonym-select',
			});
			select.createEl('option', {
				text: 'Choose a replacement',
				attr: { value: '' },
			});
			const options: string[] =
				lookup.kind === 'reverse'
					? [entry.headword, ...entry.alternatives]
					: [...entry.alternatives];
			for (const option of options) {
				const tier = frequencyTierLabel(option, AWL_SUBLISTS);
				select.createEl('option', {
					text: tier ? `${option} · ${tier}` : option,
					attr: { value: option },
				});
			}
			select.addEventListener('change', () => {
				if (select.value) {
					this.applySynonymSwap(select.value, word);
				}
			});
		}
	}

	private applySynonymSwap(alternative: string, word: string): void {
		const target = this.target;
		if (!target) return;
		if (!this.verifyTarget(target)) return;
		const { editor } = target;
		// Replace only the word inside the captured range, so any
		// punctuation the selection carried (a trailing comma, quotes)
		// stays exactly where it was.
		const wordAt = target.text.indexOf(word);
		const startOffset = editor.posToOffset(target.from) + wordAt;
		const replacement = matchCase(word, alternative);
		editor.replaceRange(
			replacement,
			editor.offsetToPos(startOffset),
			editor.offsetToPos(startOffset + word.length),
		);
		editor.setCursor(
			editor.offsetToPos(startOffset + replacement.length),
		);
		this.target = null;
		editor.focus();
		this.synonymResultsEl.empty();
		this.renderWorkingBox();
		this.setStatus(`Swapped in "${replacement}".`);
	}

	// ---- import -----------------------------------------------------------------

	private async handleFiles(files: FileList | File[]): Promise<void> {
		const library = ensureLibrary(this.plugin.data);
		let imported = 0;
		for (const file of Array.from(files)) {
			if (!isSupportedFile(file.name)) {
				new Notice(
					fileExtension(file.name) === 'pdf'
						? `Skipped ${file.name}: PDF is not yet supported.`
						: `Skipped ${file.name}: only TXT, MD, and DOCX files can be imported.`,
				);
				continue;
			}
			try {
				const buffer = await file.arrayBuffer();
				const text = await extractText(file.name, buffer);
				if (!text) {
					new Notice(`No readable text found in ${file.name}.`);
					continue;
				}
				const documentId = uniqueId('doc');
				const document: ImportedDocument = {
					id: documentId,
					title: file.name.replace(/\.[^.]+$/, ''),
					fileName: file.name,
					importedAt: Date.now(),
					passages: chunkText(text, documentId),
				};
				addDocument(this.plugin.data, library.id, document);
				imported += 1;
				new Notice(
					`Imported ${file.name} (${document.passages.length} passages).`,
				);
			} catch (err) {
				new Notice(
					`Could not import ${file.name}: ${err instanceof Error ? err.message : 'unknown error'}`,
				);
			}
		}
		if (imported > 0) {
			await this.plugin.savePluginData();
		}
	}
}
