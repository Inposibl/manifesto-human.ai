# Records about changes to the text

**First editorial revision:** [beta-1.1 — reasons and corrections](beta-1.1.md).

The page `/evolution`, the page of each record and the files `/evolution.json` and `/evolution/<id>.json` are made from the files in this folder. Discussions, work on the text and checks take place on GitHub. Here stands only what the keeper has chosen to record, with a reason and a link. Nothing is collected from GitHub automatically.

The list of records is empty until the keeper records the first one. An empty list does not mean that nobody has objected.

## Files

| File | What it holds |
| --- | --- |
| `registry.json` | The released editions of the English text, each with its date, source and snapshot, and the records it carries out |
| `cases/<id>.json` | One record: what was questioned, what was said, what was decided |
| `snapshots/<edition>.json`, `.md` | The text of a released edition. Never changed afterwards |
| `schema.json` | The form of these files, version 1. The build uses it, and it names every field |
| `case-template.json` | An empty record to copy |

Every other language has the same folder inside its own: `locales/<tag>/evolution/` with `registry.json`, `snapshots/`, `cases/` for records that began in that language, and `told/<id>.json` for records that are told in it but kept elsewhere. A file may quote only texts of its own language. A language that is not in the build is not read, so nothing of it can get into the public files. Do not mention such a language in this folder.

## What a record consists of

- **Case.** A permanent `id`, which is also its address, a `kind`, the disputed `fragments`, suggested wordings in `proposals`, the events and the `text` people read. The kinds are `original` (the thought of the book, concerns all languages), `translation` (one language), `site` (a fault of the site, never a new edition) and `rules` (rules and decisions, with `about_keeper` if the keeper is the subject).
- **Event.** An `id`, a `type`, a `date` and, if it was written down later, the day it was `recorded`. The order in the file is the order in which things happened, also within one day. The types are `question`, `argument`, `proposal`, `check`, `decision`, `reopened`, `note` (a correction to an earlier event), `applied` (a repair of the site or a change to the rules is in place) and `closed` (ended without a decision).
- **Decision.** All fields of [DECISION_TEMPLATE.md](../DECISION_TEMPLATE.md). That no conflict is known and that somebody independent has looked are two separate answers.
- **Fragment.** Edition, language, paragraph ID and, if needed, the exact words. If the words occur more than once in the paragraph, `start` says where they begin, counted in characters from 0. A fragment with `page` instead points to a page of the site.
- **Release.** Edition, language, date, source and the two files of the snapshot. `cases` names the records it carries out, and for each one the event `after` which the release came. `id_changes` says what became of paragraphs that were split, joined or removed. `also_changed` names paragraphs that changed without a record, such as a typing error, but may not overlap the group of any accepted wording.
- **Accepted wording.** A decision names the accepted wording in `proposals`, and only that one, even if it is not the latest. In another language it is the proposal whose `same_as` points to it. Words that are only taken out have `"remove": true` instead of `text`. For each released language the build puts the accepted wordings into the old text and compares the result with the snapshot. Paragraphs that were split or joined are compared together.

There is no field for the state of a record. The build works it out from the events and the releases. So nobody can write "released" by hand: that needs a release whose text says, word for word, what the decision accepted.

Who made the argument (`origin.argument_by`) and a name (`origin.credit`) are shown only with `may_be_published`. Without it write `undisclosed` or leave `origin` out. Leave out e-mail addresses and private messages. Retell what people said. Copy their words only if the rights allow it.

## Bytes and checksums

`snapshots/<edition>.json` is a copy of the imported book as it lies in the project, byte for byte: UTF-8 without a byte order mark, line ends LF. `snapshots/<edition>.md` is the Markdown file as the site published it. For each file the registry holds its length in `bytes` and the `sha256` of exactly these bytes, as 64 lower-case hexadecimal digits. `content_sha256` is the fingerprint of the text that `npm run languages` prints and that the approval names. The build compares all three, and it compares the texts of the two files with each other.

The old words can be read at `/evolution/editions/<edition>` and as Markdown at the same address with `.md`. These pages are closed to search engines and are not in the map of the site.

Readers have already copied links such as `/manifesto?edition=<edition>#<paragraph>`. Once an edition is no longer the current one, `vercel.json` sends these links to its archived text, with the same paragraph and without a script. A name that is not recorded leads to `/evolution/editions`, which says so. Links without an edition stay with the current text.

## Commands

| Command | What it does |
| --- | --- |
| `npm run evolution` | Checks all records and lists them with their states. Names the file and the field of a mistake |
| `npm run evolution -- snapshot en` | Keeps the text of the present edition and adds its release to the registry. Refuses a text that is not approved and dated |
| `npm run evolution -- links` | Writes the rules for old links into `vercel.json`. Run it after a new snapshot, otherwise the release stops |

`npm run build:release` makes the same checks and stops at the first set of mistakes. The previous `dist/` then stays as it was.

## For the keeper

Each step below is a separate change in the repository. None of them publishes anything by itself.

### Add a record

1. Copy `case-template.json` to `cases/<id>.json`. The ID is short, describes the question and never changes. It is not the answer: `what-alone-means`, not `alone-was-wrong`.
2. Fill in what is known and delete the rest. Somebody who only points at a problem owes nobody a replacement: then there is one `question` event and no `proposals`.
3. Copy the disputed words from `snapshots/<edition>.json` or from the page, with the ID of the paragraph.
4. Run `npm run evolution`, then `npm run build:local` and look at the page.

### Record a refusal

Add a `decision` event with the outcome `declined`. `reasons`, `objections` and `revisit` are required: what spoke against the change, what the other side says, and what would open the question again. No pull request is needed. The page then says that the text stays as it is. For a postponement the outcome is `postponed`.

### Publish a decision before a release

Add a `decision` event with the outcome `accepted`, and name the accepted wording in `proposals`, one for each disputed place. Do not touch the book. The page says: "Accepted. Not in the current text yet." A merged pull request changes nothing about that.

### Release a new edition

1. Import and approve the new text as [BUILD.md](../BUILD.md) describes, with a new edition ID. Paragraphs that stay keep their IDs. A new paragraph gets a new ID, and an ID that is gone is never used again.
2. Run `npm run evolution -- snapshot en`. It lists the paragraphs that changed, vanished or are new. Then run `npm run evolution -- links`.
3. In the new release in `registry.json` fill in `cases`, `id_changes` and `also_changed`. The build stops until every changed paragraph is explained and every accepted wording stands in the new text. If another wording came out, open the question again and record a decision that accepts it. Use `also_changed` only for other paragraphs, outside the entire group of IDs affected by an accepted wording, including those split or joined. If something else in that group changed too, record a decision accepting the complete final wording. Two records about the same words need one common wording, accepted in both.
4. Run `npm run docs`, `npm test` and `npm run build:release`.

Each language does this for itself. A release in one language says nothing about the others, and the page lists them one by one.

### Open a question again

Add a `reopened` event whose `refers_to` names the decision, and say what is new. The old decision stays on the page. A later `decision` names it in `refers_to` as well. Never delete or rewrite an event: a mistake in one is corrected by a `note`. The exception is dangerous or private material. Take that out, and say in a `note` that something was removed, without repeating it.

### If the complaint is about the keeper

Use the kind `rules` with `about_keeper`. Whoever is the subject has an interest, so `interest` is `disclosed` and the text gives the `connection`. If nobody independent was there, `review` is `unavailable`, and the page says that the answer is not an independent review.

## The first real record on the live site

1. Normally wait until the discussion is public on GitHub. An agreement among the makers about a draft is not a decision. The owner expressly made one exception for the first amendment of the publicly released English beta-1.0 to beta-1.1: record the absence of public discussion with `first_revision_exception: true`, the actual owner decision and its reasons, and distinguish the release PR from a discussion. No later amendment or other language can use this exception.
2. Work in a branch: add the record, run `npm run evolution`, `npm run docs`, `npm test` and `npm run build:release`.
3. Compare the new `dist/` with the last release. New are the page and the JSON of the record, and one more address in `sitemap.xml`. `/evolution`, `/evolution.json`, the book on the web and the page of its chapter now link to the record. `manifesto.md`, the saved book and the archive are the same byte for byte. If one of them differs, stop.
4. Look at the protected preview, then publish in the usual way. If something is wrong, put the previous release back. Do not repair a record by removing the trace of it.
