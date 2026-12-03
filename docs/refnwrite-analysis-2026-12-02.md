# Ref-n-Write analysis, 2026-12-02

Jason's direction, in his words: "Take a hard look at ref-n-write this is what we really want to duplicate. For the paraphrasing."

## What Ref-n-Write is

Academic writing software (UK, Astute Digital Solutions, founder Premkumar Elangovan, a researcher), running since about 2015, 100,000+ users claimed. A Microsoft Word add-in (Windows and Mac) plus a Google Docs add-in. Pricing: 15-day free trial, then about GBP 29.99/year (roughly $37-40) for 2 devices; a lifetime license around GBP 59.99; institutional licenses for universities. Current download version 7.2.

## How its paraphrasing actually works (the part to duplicate)

It is NOT a sentence spinner. The paraphrasing is retrieval from a phrasebank:

1. **The 20,000-phrase Academic Phrasebank is the product.** Phrases were extracted from published journal articles by academic experts, and they are generic sentence frames, so reusing them is not plagiarism. They are organized by the structure of a research paper into 17 sections, each with categories and subcategories of statement types: (1) Introduction; (2) Problem, Solution & Difficulties; (3) Literature Review; (4) Previous Evidence and Findings; (5) Research Gap; (6) Your Work; (7) Section Introduction and Scope; (8) Materials and Methods; (9) Measurements and Calculations; (10) Technical Statements; (11) Data Collection and Processing; (12) Data Analysis & Presentation; (13) Statistics; (14) Errors and Discrepancies; (15) Results; (16) Discussion; (17) Acknowledgements. Browsable as a tree and searchable.
2. **Paraphrasing Tool = paraphrasing ideas.** Select a sentence in Word, click Paraphrasing Tool, and it searches the phrasebank and returns phrase templates relevant to the selected text. The writer borrows the phrasing patterns to reword the sentence. A "more" button next to each returned phrase brings up more similar phrases.
3. **Writing Ideas = statement classification.** Select text, click Writing Ideas, and the tool analyzes what type of statement you are making and routes you to the matching phrasebank categories.
4. **Scientific word suggestions.** Word replacements ranked and color-coded by frequency of occurrence in published scientific journals (done -> conducted/performed, with frequency evidence), not a bare synonym list.
5. **Import and search your own reference materials.** Import PDF, Word, and TXT documents (reference papers and your own previous work), full-text search them while writing, look up how peers phrase things (subject vocabulary lookup), recycle your own text, and check self-plagiarism. A plagiarism/AI checker (Copyleaks partnership) scans against 16,000+ journals.
6. **Newer AI paraphraser.** An online AI paraphrasing tool (small texts free on the web) that returns 3 options per sentence, with grammar checking. This is the layer most similar to Reword's current three-option engine.

## Where Reword stands against it (1.8.0)

Already have: an offline three-option paraphrasing engine (structure, phrase, and word layers with preservation verification and a part-of-speech guard); a 1,566-entry word bank with register labels and usage notes (professor notes); 120 insertable templates in 6 sections; a 204-phrase paraphrase library; document import with passage reuse (from Jose's design); tap-a-word alternatives. Obsidian only; Word and Google Docs shells were already a later phase in the Gate 0 plan.

Gaps, in the order they matter:

1. **Phrasebank scale and taxonomy.** 20,000 phrases in 17 rhetorical sections versus our 120 templates in 6 sections and 204 paraphrase phrases. This is the core of the product and the core of the gap.
2. **Paraphrasing-as-retrieval.** Their paraphrase action returns ideas (templates for your sentence's rhetorical move); ours only rewrites. The retrieval mode is also the safer product: the writer does the final wording, so fit problems like bad synonym swaps cannot be shipped by the tool.
3. **Statement classification.** Writing Ideas routes a selected sentence to phrasebank categories by its function. We have no function classifier; our template sections are browsed manually.
4. **Frequency-ranked word suggestions.** Their word choices carry corpus frequency evidence from journals. Ours carry register and usage notes but no frequency tier. An honest offline version: tier the bank's alternatives using the Academic Word List (Coxhead) and general frequency bands we assign in our own data.
5. **Reference-document search.** Partial parity: our Import covers the user's own documents and passages; theirs also indexes PDFs of published papers for vocabulary lookup. Obsidian-side, imported markdown/text is searchable; PDF import is a gap.

## The line on "duplicate"

Duplicate the mechanics, the taxonomy, and the workflow. Author our own phrase data. Their 20,000 phrases are a compiled commercial corpus; copying the text wholesale would be IP theft and detectable. Generic academic sentence frames are a genre convention (the Manchester Academic Phrasebank is the public model), so a large original bank organized the same way is legitimate and is the real work.

## Proposed build order (Reword 2.0 direction)

- Phase A: reorganize and expand the template/phrasebank data onto the 17-section rhetorical taxonomy with statement-type subcategories, original phrases with placeholders. First milestone: 600-1,000 phrases (from today's 120 templates + 204 paraphrase phrases as seed), growing after.
- Phase B: "Paraphrasing ideas" mode in the panel: classify the selected sentence's rhetorical function from cue patterns, show matching bank templates plus a "more like this" expansion, insert or adapt. Runs alongside the existing three-option rewrite.
- Phase C: frequency tiers on word-bank alternatives, surfaced in Synonyms and the professor's notes (common academic first, color or label coded).
- Phase D (later, already on the Gate 0 roadmap): Word and Google Docs shells on the same core.

Status: analysis only, awaiting Jason's go on scope.
