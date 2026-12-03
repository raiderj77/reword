# Reword

An Obsidian panel for rewording academic writing without leaving your note. Everything runs on your device.

## The panel

The panel is titled **Academic Writing** and opens in the right sidebar. It carries three tools and nothing else.

**Paraphrase.** Select text in your note and press **Use selection** to load it into the working box, then **Paraphrase**. A short selection is matched against the bundled library (204 academic phrases, each with at least three rewordings); pick a rewording and it replaces just the matched phrase, keeping your own names, terms, and findings in place. Select a full sentence or more, or any longer selection the library does not cover, and the whole passage is reworked at once: library phrases and word bank swaps throughout, shown in the box as an inline preview with each original struck through and its replacement in green. Tap a swapped word and a dropdown lists its alternatives, plus the original word; picking one updates that word everywhere it appears in the passage. **Another version** regenerates the passage with different choices, and **Apply** writes the result back over the selection. Before anything is written, the panel checks the note still holds the captured text; if it changed, nothing is written and the panel says so. Words the bank does not cover stay exactly as written.

**Tap words.** Press **Tap words** and the box shows your text with each swappable word tappable. Tap a word, choose from its dropdown, and build the rewording word by word; **Apply** writes the passage when you are done.

**Three options, always.** Every paraphrase produces exactly three complete options: **Light** (grammar, punctuation, and small clarity fixes; your wording and structure stay), **Moderate** (sentence restructuring, repetition reduction, and cohesion work), and **Substantial** (the heaviest safe revision: voice flips, clause moves, combining and splitting). The paraphraser works structure first, not thesaurus first, and word replacements come last, only where they fit. Each option is verified against your original before it is shown: numbers, dates, statistics, citations, quotations, DOIs, headings, and certainty words (may, suggests, likely, appears) must survive exactly, and no option may invent a number. An option that fails verification is replaced by the safer one below it, and when the substantial revision cannot be made safely the panel says so: "No substantial revision is recommended. The original wording is already clear." Each option lists its changes with a confidence level (grammar and punctuation high, restructuring medium, vocabulary low) and has its own **Copy** button; **Apply** writes the selected option, and **Restore original** undoes it.

**Professor mode.** Reword's presiding voice is a professor of English whose instinct, on seeing writing, is to reach for synonyms and teach with them. With **Professor mode** on (the default), word choices are offered at every level instead of held back, the Substantial option leans formal as a register lesson (or plainer, if that Tone is chosen), and the panel adds **Professor's notes** under the options: each changed word with the replacement used, the other alternatives the bank offers, the register, and the usage note where one exists, so you learn how the words differ instead of just receiving a swap. Facts, citations, quotations, and terms of art are never vocabulary; they stay exactly as written in every mode.

**Your controls.** **Preserve my voice** keeps your own word choices in the Light and Moderate options (Professor mode overrides it, since synonyms are the lesson). **More concise** drops swaps that make the text longer. **Minimal change** applies grammar, punctuation, and obvious clarity corrections only. The **Tone** picker (Neutral, More formal, More natural, Simpler wording) biases which alternatives are offered first. The **Do not change** list takes any words or phrases that must remain exactly as written (theory names, variables, headings, abbreviations); terminology is otherwise kept consistent, so a term you use is never randomly varied. All of these preferences are stored only in the plugin's data on your device.

**Synonyms.** Select a word and press **Synonyms for selection**. The word bank (1,519 headwords, 7,881 alternatives, covering academic writing first and general writing alongside it) lists every alternative for that word in a dropdown, with register and usage notes where they matter. If the selected word is itself a listed alternative, the panel shows the headwords it belongs to. Picking an alternative swaps it into the text, leaving any punctuation around the word untouched.

**Templates.** The 120 bundled sentence templates from Argument Library live here too: thesis statements, introduction starters, topic sentences, paragraph frameworks, conclusions, and transitions. Filter by section or by purpose (stating a position, presenting evidence, conceding a point, and twelve more), or search. Open a template, fill its bracketed blanks, and press **Insert into note**; blanks you leave empty stay bracketed in the note and the first one is selected so you can type straight into it. Star the templates you reach for and filter to favorites only.

**Import your writing.** One button imports your own documents (TXT, MD, and DOCX) with the file picker or by dropping files onto the panel. Imported text is stored in the plugin's data on this device. PDF is not yet supported, and the panel says so when a PDF is offered rather than pretending.

## Placement

The panel opens in the right sidebar by default. Use the toggle at the top of the panel, or **Settings → Reword → Panel placement**, to move it to a bottom split instead. The choice is remembered across restarts.

## Commands

- **Reword: Open panel**
- **Reword: Paraphrase selection**
- **Reword: Synonyms for selection**
- **Reword: Insert template**

## Privacy

Reword works fully offline. It makes no network requests, collects no telemetry, and sends nothing anywhere. Imported documents stay in the plugin's data file on your device.

## Installation

From the Obsidian community plugin browser, search for "Reword" and install. For a manual install, download `main.js`, `manifest.json`, and `styles.css` from the latest GitHub release and place them in `<your vault>/.obsidian/plugins/reword/`, then enable Reword under **Settings → Community plugins**.
