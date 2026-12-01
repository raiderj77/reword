# Reword paraphraser spec (Jason, 2026-11-30)

Improve the offline paraphraser so that it focuses on preserving meaning,
improving sentence structure, and producing natural academic writing rather
than simply replacing words with synonyms.

## Rules

1. **Preserve the original meaning.** The rewritten sentence must communicate
   the same idea as the original. Do not introduce new claims, remove
   important information, or change the author's intended meaning.
2. **Prioritize sentence restructuring over synonym replacement.** Do not
   paraphrase mainly by replacing individual words. Instead, change the
   grammatical structure of the sentence when appropriate:
   - Active voice to passive voice. Original: "The AI identified the
     incorrect year." Paraphrase: "The incorrect year was identified by
     the AI."
   - Passive voice to active voice. Original: "The error was corrected by
     the AI." Paraphrase: "The AI corrected the error."
   - Change clause structure. Original: "What I found interesting was that
     the AI identified a connection." Paraphrase: "I found it interesting
     that the AI identified a connection."
   - Change noun phrases into verbs. Original: "I made a correction to the
     reference." Paraphrase: "I corrected the reference."
   - Change verbs into noun phrases when the result remains natural.
     Original: "The AI suggested revising the section." Paraphrase: "The AI
     provided a suggestion for revising the section."
   - Move dependent clauses. Original: "Because the article was relevant,
     I included it." Paraphrase: "I included the article because it was
     relevant."
   - Combine short sentences when appropriate. Original: "I entered the
     wrong year. The AI corrected it." Paraphrase: "The AI corrected the
     publication year that I had entered incorrectly."
   - Split long or awkward sentences when doing so improves readability.
3. **Identify the grammatical structure before paraphrasing.** When possible
   identify: subject, main verb, object, complement, independent clause,
   dependent clause, prepositional phrases. Use this to create alternative
   sentence structures while maintaining the original meaning.
4. **Protect important phrases and terminology.** Do not unnecessarily
   replace established academic or technical terms such as: research
   question, annotated bibliography, citation, reference, publication year,
   methodology, theoretical framework, literature review. Allow the system
   to maintain a protected-word and protected-phrase list.
5. **Use synonyms only when they fit the context naturally.** Do not replace
   a word simply because another word appears in a synonym dictionary.
   Bad: "areas" -> "regions" when "areas" refers to parts of a paper rather
   than geographic locations. Bad: "interested" -> "attentioned". Avoid rare,
   unnatural, archaic, or grammatically incorrect substitutions.
6. **Check the part of speech.** Replacements match the grammatical function
   of the original word: noun for noun, verb for verb, adjective for
   adjective, and so forth.
7. **Prefer common and natural English.** When two replacements have similar
   meanings, choose the one more commonly used in modern academic English.
   Do not make the sentence sound more complicated just to make it different.
8. **Allow the original wording to remain unchanged.** If the original word
   or phrase is already clear and natural, keep it. The paraphraser should
   not assume every word needs to be changed. When confidence in a
   replacement is low, preserve the original wording.
9. **Add a fluency check after paraphrasing.** Evaluate whether the rewrite:
   sounds grammatically correct, sounds natural, preserves the original
   meaning, avoids awkward vocabulary, avoids unnecessary repetition,
   maintains appropriate academic tone. Reject or revise a paraphrase that
   fails these checks.
10. **Perform a final context check at the paragraph level.** Check for:
    repeated wording, inconsistent terminology, abrupt transitions, changes
    in meaning, unnatural sentence combinations, excessive use of passive
    voice, excessive synonym replacement.

## Paraphrasing strengths

- **Light:** minimal changes. Improve clarity and grammar while keeping most
  of the original sentence structure.
- **Moderate:** change some sentence structure, phrases, and vocabulary while
  preserving the author's voice and meaning.
- **Substantial:** restructure sentences more noticeably, combine or split
  clauses when useful, and vary syntax while preserving all important
  information.

## Priority order

1. Preserve meaning.
2. Improve sentence structure.
3. Improve clarity and fluency.
4. Change phrases when useful.
5. Replace individual words only when the replacement is clearly appropriate.

Do not use synonym replacement as the primary paraphrasing method.

## Change labels

When displaying tracked changes, label the reason for the change when
possible: Sentence restructured; Grammar improvement; Clarity improvement;
Concision; Academic tone; Repetition removed; Word choice improved;
Meaning-preserving phrase change; No change recommended.

## Goal

The offline paraphraser should behave like a sentence-rewriting tool rather
than a thesaurus. It should produce writing that sounds natural,
grammatically correct, and meaningfully different in structure without
changing what the author intended to say.
