# Languages

The site can hold any number of languages. Ten, two of them written from right to left, are built and checked by the tests with made-up texts. English keeps its addresses. Every other language lives below its own prefix, for example `/ja/manifesto`.

Each paragraph has one ID in all languages. `/manifesto#p14-16` and `/ja/manifesto#p14-16` are the same place, and the link that changes the language leads there.

## Where a language lives

`locales/registry.json` names the default language and the languages that a release contains, in the order of the list on the page. A folder that is not under `published` never reaches a release: no page, file, link, word or script of it.

| File in `locales/<tag>/` | What it holds |
| --- | --- |
| `language.json` | Tag, own name, prefix, direction, fonts, file names, signature, licences of its files |
| `interface.json`, `prompts.json`, `messages.json`, `documents.json`, `book.json`, `evolution.json` | Every word of the site, under the same keys as in `locales/en/` |
| `manifesto.json` | The imported book. The import writes it |
| `questions.json` | The open questions: `id`, `text`, `context`. Paragraphs and discussions come from `questions/questions.json` |
| `documents/` | Translations of the documents that the site shows as pages |
| `evolution/` | The released editions of this language, their snapshots and the records told in it. Appears with the first release. See [evolution/README.md](evolution/README.md) |
| `release.json` | Approvals, the release date and the edition it corresponds to |
| `social-card.png`, `fonts/` | The picture for links, and fonts that no package provides |

Shared by all languages: paragraph IDs, discussions, outside addresses, support addresses and QR codes.

A missing text stops the build and is named by its path, such as `locales/ja: the text "home.copy_prompt" is missing`. Nothing falls back to English in silence.

## Add a language

The third and the tenth are added in the same way.

1. Copy `locales/en/` to `locales/<tag>/`. The folder has the name of the tag in its usual spelling: `ja`, `pt-BR`, `zh-Hant-TW`.
2. In `language.json` set `tag`, `name` (what the language calls itself), `short`, `prefix`, `dir`, `numbers`, `signature`, `downloads` and `availability: "local"`. If search engines should see a broader tag than the page, add `hreflang`, such as `es` for `es-419`. Paths are now relative to the folder of the language. Point `book` to `manifesto.json`, `questions` to `questions.json`, `release` to `release.json` and `documents` to `documents/…`.
3. Translate the six dictionaries. Keep every key and every place in braces, such as `{edition}`. Under `units` give each form that the language has for numbers. The build asks for those that are missing.
4. Translate the questions and the documents. Keep the number and the level of the headings: the anchors are taken from the source, so that addresses match.
5. Set `import` in `language.json`: the words of the contents and of the link back, the names of the months, the pattern of the date. Then import the book:

   ```sh
   npm run import -- path/to/book.html --lang ja --edition beta-1.0 --after path/to/questions-after.json --map path/to/map.json
   ```

   `--map` is optional. It is a list of every paragraph with the SHA-256 of its text, and the import stops at the first difference.
6. Put the file name of the download into `vercel.json`, and the address of the full book for both files. Search engines then count the files as copies of `/ja/manifesto`. The build names a rule that is missing:

   ```json
   { "source": "/ja/downloads/manifesto.html", "headers": [{ "key": "Content-Disposition", "value": "attachment; filename=\"manifesto-ja.html\"" }, { "key": "Link", "value": "<https://manifesto-human.ai/ja/manifesto>; rel=\"canonical\"" }] },
   { "source": "/ja/manifesto.md", "headers": [{ "key": "Link", "value": "<https://manifesto-human.ai/ja/manifesto>; rel=\"canonical\"" }] }
   ```
7. List the files of the language under `licences` in `language.json`. A test fails if a file is in no list.
8. Run `npm run languages`, `npm run build:local` and `npm run serve:local`. Look at every page.

With up to three languages the page shows them side by side. With more it shows a list with their own names. Nothing has to be changed for that.

### Japanese, Chinese, Korean

- Set `word_count` to `segments` for languages without spaces between words. Words are then counted by the rules of the language.
- Say which script is meant where it matters: `zh-Hans`, `zh-Hant-TW`. Browsers choose the shapes of characters by this tag.
- A font for these languages weighs megabytes. Leave `fonts` empty to use the one on the reader's device.

### From right to left

Set `dir` to `rtl`. The layout, the quotes, the lists and the arrows turn by themselves. Paragraph IDs, addresses and code stay from left to right. Check mixed lines by eye.

### A region

A regional language can take its texts from its own base: `"extends": "pt"` in `pt-BR`. Only what differs is then written down. It cannot extend another language. It still needs its own book, approvals and prefix.

### Fonts

Each entry of `fonts` names the `family` it completes, the characters in `range`, and a `file` in the folder or in a `package` of `package.json`. `weight` and `style` have to be the same as those of the family in `src/fonts.css`, or browsers ignore the addition. Add the licence of the font.

## Approve a version and its rights

Only the owner fills in `release.json`. `npm run languages` prints the fingerprint of the content, which covers every letter, ID and heading of the book.

| Field | Meaning |
| --- | --- |
| `text.approved`, `text.edition`, `text.sha256` | This text may be released |
| `rights.confirmed`, `rights.edition`, `rights.sha256` | The rights to this text and to this translation are checked |
| `questions.edition`, `questions.sha256` | Someone has read each question against its paragraph in this language |
| `released_at` | The date of the release of this language |

Each approval names one edition and one fingerprint. If a letter changes later, the approval no longer counts, and the release stops. The approval of one language says nothing about another.

## Rehearse a release

`node tests/rehearsal.mjs ja ../rehearsal` copies the project into a new folder and fills in test approvals for that language there, with the date 2099-01-02, and a record of this rehearsed release. In the folder run the same commands as for a release: `npm test`, `npm run build:release`, `npm run test:browser`. They have to pass there and here. The project itself does not change, and a hosting service refuses to build a rehearsal. Delete the folder afterwards.

## Release one language

1. `npm run languages` shows `[x]` for the text, the rights and the release date.
2. Set `availability` to `approved` in `language.json`, and add the tag to `published` in `locales/registry.json`.
3. Run `npm run evolution -- snapshot <tag>`. It keeps the text of this edition, so that links to its words still work after the next one. Then run `npm run evolution -- links`.
4. Run `npm run docs`, `npm test` and `npm run build:release`.
5. Compare the new `dist/` with the last release. The book in the other languages has to be the same byte for byte. Their pages change in the links between languages.

A build that fails leaves the previous `dist/` as it was.

## Chapters, search engines and the visit counter

`scripts/seo.mjs` runs once, after the pages of all languages. It alone writes the chapter pages, `robots.txt`, `sitemap.xml` and the links between languages (`canonical`, `hreflang`). Their words are in `chapter_page` in `interface.json`.

- A language that is not published is absent from all of them. If one of its files got into a release, the build stops.
- In `npm run build:local` such a language has its chapters too. The pages are closed to search engines, have no canonical address and count no visits.
- Each published page carries the Vercel Web Analytics script once. The page "not found", the saved books and every build that is not a release carry none.

## Take one language back

Remove the tag from `published`, run `npm run docs` and build again. The other languages keep their addresses, texts and approvals. The folder can stay: it no longer reaches a release. Addresses of the language then lead to the page "not found", so for a longer time add a redirect to the default language.

Never rename a prefix after a release. Links to paragraphs would break.

## Checks

| Command | What it does |
| --- | --- |
| `npm run languages` | Lists the languages and what each still needs |
| `npm run build:local` | Builds all languages into `dist-local/`. Those not yet published carry a notice and are closed to search engines. A hosting service refuses this build |
| `npm run serve:local` | Serves `dist-local/` on http://127.0.0.1:4173 |
| `node --test tests/languages.test.mjs` | Ten languages, refusals, damaged files |
| `node tests/browser-languages.mjs` | The same ten in a browser |
