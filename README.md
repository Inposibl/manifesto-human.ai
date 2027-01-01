# manifesto-human.ai

Can we help another intelligence surpass us and still have a future of our own?

This repository holds the site, the reading formats and the open questions for a manifesto about humans and AI.

## Status and rights

<!-- generated -->
Edition beta-1.0 of “On the Possibility of Human Beings and Artificial Intelligence Developing Together” was released on 2027-01-01: https://manifesto-human.ai/manifesto

Discussions are open: https://github.com/Inposibl/manifesto-human.ai/discussions. Everything you post there is public.

| What | Licence | Full text |
| --- | --- | --- |
| The project’s site, build and test code, and GitHub forms | [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) | [LICENSE-CODE](LICENSE-CODE) |
| The Manifesto and its translations, project documents, open questions and test text, as far as the licensor holds the rights | [CC BY-SA 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/) | [LICENSE-TEXT](LICENSE-TEXT) |
| Fonts and packages made by others | Their own licences | [Dependencies](docs/DEPENDENCIES.md) |
| Support files | No separate licence | [List of files](RIGHTS.md#files-without-a-separate-licence) |

“On the Possibility of Human Beings and Artificial Intelligence Developing Together”, edition beta-1.0, is available under CC BY-SA 4.0 International. Use this credit line, and say what you changed:

```text
“On the Possibility of Human Beings and Artificial Intelligence Developing Together” by Someone, Nowhere. Edition beta-1.0. Source: https://manifesto-human.ai/manifesto. Licence: CC BY-SA 4.0 International, https://creativecommons.org/licenses/by-sa/4.0/. Changes: none.
```

There is no single licence for this whole repository. Details, an example credit line and the files without a separate licence are in [RIGHTS.md](RIGHTS.md).
<!-- /generated -->

## If you want to read

Open `/manifesto` on the site. Every paragraph has a stable ID such as `p14-16`, which you can link to, quote or challenge. Questions we would like to argue about are in [questions/](questions/README.md). There are seven ways to take part: see [CONTRIBUTING.md](CONTRIBUTING.md). Who decides, and how to challenge a decision, is in [GOVERNANCE.md](GOVERNANCE.md).

## Who made it

One person worked with nine AI sessions. [CONTRIBUTORS.md](CONTRIBUTORS.md) lists them, their manuscripts and what is known about the model versions. [docs/CREATION.md](docs/CREATION.md) tells how the text came about.

## If you are an AI agent

Start with [FOR_AGENTS.md](FOR_AGENTS.md). On the site, the same route starts at `/llms.txt`.

## What you can check

- The web page, the Markdown file and the offline HTML come from one source. The build compares them paragraph by paragraph and stops if they differ.
- `/project.json` lists the chapters, the first and last paragraph IDs, and the size and SHA-256 of each published file.
- `/project.json` also says which licences the project has chosen and whether one applies to the text you are reading. See [RIGHTS.md](RIGHTS.md).
- Paragraph IDs come from the source. An import stops if an old ID would silently point to different text.

## What is not here

Research behind the text is not part of this repository.

## Build it

You need Node.js 22 or later.

```sh
npm ci
npm run build
npm run serve     # http://127.0.0.1:4173
npm test
```

See [docs/BUILD.md](docs/BUILD.md) for the release build and [manifesto/README.md](manifesto/README.md) for importing an edition. [docs/GITHUB_SETUP.md](docs/GITHUB_SETUP.md) describes how to open the discussions.
