# Build, check and release

## Everyday commands

| Command | What it does |
| --- | --- |
| `npm ci` | Installs the exact versions in `package-lock.json` |
| `npm run build` | Builds the preview into `dist/` |
| `npm run serve` | Serves `dist/` on http://127.0.0.1:4173 with the routes and headers from `vercel.json` |
| `npm run build:local` | Builds all languages into `dist-local/`, also those that are not released. Only for your own computer |
| `npm run serve:local` | Serves `dist-local/` on the same address |
| `npm run languages` | Lists the languages and what each still needs for a release |
| `npm run evolution` | Checks the records about changes to the text and lists them. See [evolution/README.md](evolution/README.md) |
| `npm test` | Checks import, build, formats, links and the public file set |
| `npm run test:browser` | Checks the pages in Chromium, first with test texts, then with the imported edition, then in ten test languages, then the page about changes and old links, then the chapter pages in Chromium and Firefox (`BROWSERS=chromium` leaves one). Needs Playwright, which is not a dependency: install it separately. If `jsqr` is installed too, it reads the QR codes a second time |
| `npm run docs` | Updates `FOR_AGENTS.md` and the generated parts of `README.md`, `RIGHTS.md`, `CONTRIBUTING.md` and `questions/README.md` from the same source as the site |
| `npm run build:release` | Builds the release, or lists everything that is still missing |

A build writes to a temporary folder first. If anything fails, the previous `dist/` stays as it was.

## Where things are

- `site.config.json` holds the licences, the files each one covers and every outside address. See Rights below.
- `support/` holds the addresses and QR codes for `/support`. The build reads each QR code and stops if it differs from the address.
- `questions/questions.json` holds the questions, their paragraphs and their discussion addresses.
- `manifesto/manifesto.json` is the imported edition. Its ID is temporary until the release gets one. See [manifesto/README.md](../manifesto/README.md).
- `sample/` is the sample text. The tests use it, and `node scripts/build.mjs --sample` builds it. No other build shows it once an edition has been imported.
- `scripts/adapt.mjs` turns the layout of the beta edition into the one the import reads.
- `locales/` holds the languages: the registry, and for each language its words, book, questions, documents and approvals. See [LANGUAGES.md](LANGUAGES.md).
- `docs/evolution/` holds the records about changes to the text and the snapshots of the released editions.
- `src/forms.js` holds the three kinds of draft: question, objection and request for evidence.
- `scripts/model.mjs` reads the source and writes Markdown. `scripts/pages.mjs` holds the page templates. The interface text is in `locales/`.
- `scripts/markdown.mjs` turns `RIGHTS.md`, `CONTRIBUTING.md` and `GOVERNANCE.md` into the pages `/rights`, `/contributing` and `/governance`. `/how-it-was-created` joins `docs/CREATION.md` and `CONTRIBUTORS.md`. The ten rules on `/participate` come from `CONTRIBUTING.md`.
- `src/` holds the styles and the browser code. Pages work without it.

## Rights in the data

The project's licences and the rights to one document are two different things.

| Field in `/project.json` | Meaning |
| --- | --- |
| `rights` | The credit line for the text in this build. `null` while the rights to it are not confirmed |
| `licensing.project` | The licences the project has chosen: what each one covers, its SPDX name, address and file. `status` is `chosen` |
| `licensing.this_document` | Whether a licence applies to the text in this build. `status` is `not_confirmed` or `confirmed`. `spdx`, `url` and `attribution` are `null` until it is confirmed |
| `licensing.details` | The address of the page about rights |

For an edition with parts, `parts` lists them and each chapter has a `number`. `edition_line` and `edition_date` repeat what the book says about itself. `edition_id_status` is `temporary` while the ID is not the one for the release. `released_at` stays `null` until there is a release.

The schema version stays 2, because nothing was removed or renamed.

All of this comes from `site.config.json`. `licences` lists the licences and the files they cover. `no_licence_yet` lists the files whose terms are not settled. A test fails if a file is in neither list. `rights_confirmed_for_edition` stays `null` until the owner has checked the rights.

The HTML, Markdown and offline files all say what their rights are, outside the author's text. Two closing questions follow the signature. They are not part of the book: word and paragraph counts leave them out, and no other page mentions them. Links and notes about the site always come after them.

## Release

A release build needs all of this:

1. An English edition imported with `--edition`, `--date` and `--approved`. An ID with `local`, `draft`, `test` or `sample` in it is refused.
2. `canonical_origin` in `site.config.json`, for example the site address with `https://` and no slash at the end.
3. Every address under `github` in `site.config.json`. See [GITHUB_SETUP.md](GITHUB_SETUP.md).
4. For each question: `passage_id`, `verified_for_edition` equal to the edition number, and `discussion_url`.
5. `rights_confirmed_for_edition` equal to the edition number. Set it only after the owner has checked the rights to the text, to a translation made with AI, to the code, to the signature and to borrowed passages.
6. The same signature in the edition and in `attribution`. The build never changes the signature in the manuscript. It stops and reports the difference.
7. `owner_confirmed` in `support/support.json` set to `true`. The owner first checks each address in their own wallet and agrees to publish it. A QR code that matches its address does not show who owns the address.
8. `text.sha256` in `locales/en/release.json` equal to the fingerprint of the edition that `npm run languages` prints. For every further language, see [LANGUAGES.md](LANGUAGES.md).
9. A record of this edition in `docs/evolution/registry.json`, with its snapshot: `npm run evolution -- snapshot en`, then `npm run evolution -- links` for the old links. If the text changed, the record says why. See [evolution/README.md](evolution/README.md).
10. Documents that match the edition. Run `npm run docs` after the steps above.

On Vercel, any build outside the Preview environment runs these release checks, so sample text cannot reach production. Automatic deployment from Git is switched off in `vercel.json`.
If the site address is not `manifesto-human.ai`, also change the host in `vercel.json`. Every other host gets a `noindex` header.
