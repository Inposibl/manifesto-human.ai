# The English edition

`manifesto.json` is the checked form of the English edition. The import writes it. Don't edit it by hand.

The edition here now has the ID `local-2026-12-31`. The ID is temporary and was made for local work, so a release build refuses it. The edition is not approved for release, and its release date and final ID are still open.

## Import an edition

```sh
npm run import -- path/to/edition.html --edition 1.0 --date 2027-03-01 --approved
npm run docs
npm run build
```

Leave out `--approved` while the text is under review. A preview can show it, and a release build will refuse it.

The import never changes wording. It folds technical spaces and line breaks, and keeps no-break spaces. If it finds a problem, it prints the line and the reason, and keeps the previous edition.

For a book in another language add `--lang <tag>`. The result goes into the folder of that language, and the approvals are kept in its `release.json`. See [docs/LANGUAGES.md](../docs/LANGUAGES.md).

## The HTML it accepts

There are two layouts. The import tells them apart by itself.

The first is the layout of the beta edition: `main` holds `section.part`, each part holds `section.ch`, a `div.sign` closes the last chapter, and an `aside` with the ID `after-reading` follows the text. `scripts/adapt.mjs` reads it. It knows every element of that layout and stops at anything else. It also stops if the contents and the headings differ, or if a single letter of the source is missing from the result. The styles, the script and the links back to the contents are left out, because the reader has its own. All IDs are kept. One ID is added, `sig-1`, for the signature.

The questions after reading can be checked against a separate file: add `--after path/to/questions.json`.

The second is a plain layout for any other text:

```html
<html lang="en">
<body>
<article data-manifesto>
  <h1>Title</h1>
  <p class="subtitle">Subtitle, if there is one</p>
  <section class="chapter" id="ch14">
    <h2>Chapter title</h2>
    <p id="p14-16">A paragraph with <em>emphasis</em> and a note.<a class="noteref" href="#n3">3</a></p>
    <h3 id="h14-a">A subheading</h3>
    <blockquote><p id="p14-17">A quotation.</p></blockquote>
    <ul><li id="p14-18">A list item.</li></ul>
    <hr>
  </section>
  <section class="notes"><h2>Notes</h2><ol><li id="n3">A note.</li></ol></section>
  <footer class="signature"><p id="sig-1">Signature</p></footer>
</article>
</body>
</html>
```

- Every paragraph, subheading, list item, note and signature line needs the ID it has in the original. IDs that start with `ui-` are reserved.
- Inside text you can use `em`, `i`, `strong`, `b`, `cite`, `q`, `sup`, `sub`, `code`, `br` and links to `#id`, `https` or `mailto`.
- A preface is a chapter with its own ID and heading.
- The signature is compared with `attribution` in `site.config.json`. Neither is changed: a release build stops if they differ.
- In the plain layout, closing questions, if the manuscript has them, go into the signature block as further lines after the signature, each with its own ID. Everything the site adds stands below them.
- Anything outside `<article data-manifesto>` is left out, and the import lists it so you can check that no text was lost.

The import stops on scripts, unknown blocks or attributes, text outside a paragraph, missing or repeated IDs, empty chapters and links that lead nowhere. If a text uses a third layout, change the HTML to match one of these. Don't remove text to make it pass.

## A new version of the text

Import it over the old one. You will see which paragraphs were added, edited or removed.

- Give a new paragraph a new ID. Don't renumber the ones after it.
- Don't reuse the ID of a removed paragraph.
- If an ID now leads to clearly different text, the import stops. Use `--accept-changes` only when the change is intended.

For a new edition, also update [CONTRIBUTORS.md](../CONTRIBUTORS.md) and [docs/CREATION.md](../docs/CREATION.md). Record each contributor's role, what the attribution is based on and how the contribution changed the text, including proposals that were declined. Leave out private details. Credit a translation only to those who actually worked on it.

After an import, check `passage_id` for each question in `questions/questions.json`. Set `verified_for_edition` to the new edition number only after someone has read the passage against the question. Until then the build names the question and hides its link.
