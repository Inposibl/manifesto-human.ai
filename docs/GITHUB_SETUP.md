# Opening GitHub

The repository `Inposibl/manifesto-human.ai` is the existing repository. Don't create another one. The steps below describe how the publication was set up and how to check it.

Every change below changes something in public, so each one needs the owner's explicit permission. Before the repository holds the released files, leave `github.repository` empty: the site would otherwise link to an empty page.

The files in `.github/` define the forms. A file there does not create a category on GitHub, and a form works only after its category exists.

## Order of steps

| Step on GitHub | Field to fill in afterwards |
| --- | --- |
| Push the released files to the existing repository | `github.repository` |
| Open `CONTRIBUTORS.md` there and check that it is the current file | `github.contributors`: its address, for example `.../blob/main/CONTRIBUTORS.md` |
| Check that the imported edition is there | `github.source`: the address of `manifesto/` |
| Turn on Discussions | `github.discussions` |
| Create the category Open Questions, slug `open-questions` | `github.open_questions` |
| Create the category Objections, slug `objections` | `github.objections` |
| Create the category Counterexamples, slug `counterexamples` | `github.counterexamples` |
| Create the category Research Requests, slug `research-requests` | `github.research_requests` |
| Create the category Alternative Approaches, slug `alternative-approaches` | `github.alternative_approaches` |
| Start one discussion for each open question | `discussion_url` in `questions/questions.json` |

The fields are in `site.config.json`. Leave a field empty until you have opened the real address and seen the page.

## Categories

- GitHub makes the slug from the category name. It has to match the file name in `.github/DISCUSSION_TEMPLATE/` exactly. Check it in the address of the category.
- Don't choose the poll format. Forms don't work for polls.
- The files have to be on the default branch.
- GitHub enforces required fields only in a public repository.

## A category is not a discussion

| Address | What it is | Where it goes |
| --- | --- | --- |
| `.../discussions/new?category=objections` | Starts a new discussion in a category | `site.config.json` |
| `.../discussions/12` | One existing discussion | `discussion_url` of one question |

The build refuses an address of the wrong kind, an address with another category's slug and an address in another repository. It makes the addresses for issues and pull requests from `github.repository`.

## Check by hand after opening

1. Open every category address while signed in. The right form appears, and its fields match the lists in [CONTRIBUTING.md](../CONTRIBUTING.md).
2. Compare the required marks on each form with the lists. Close the form without sending it. Don't send or delete test posts: that needs separate permission from the owner, because a post is public and can reach subscribers before it is deleted.
3. Open a new issue. Both the form and the blank issue are offered.
4. Look at the pull request template when the first real pull request arrives. Don't open one as a test without separate permission.
5. Run `npm run docs`, `npm run build` and `npm test`, then follow every GitHub link on the site.
