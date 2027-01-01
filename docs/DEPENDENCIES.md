# Dependencies

Versions are fixed in `package.json` and `package-lock.json`.

| Package | Version | Licence | Used for |
| --- | --- | --- | --- |
| parse5 | 8.1.1 | MIT | Reading the source HTML during import and build |
| entities (needed by parse5) | see `package-lock.json` | BSD-2-Clause | Character references |
| @fontsource-variable/figtree | 6.0.1 | OFL-1.1 | Interface font, served from the site |
| @fontsource-variable/source-serif-4 | 6.0.3 | OFL-1.1 | Reading font, served from the site |

The site publishes both font licences as `/assets/OFL-figtree.txt` and `/assets/OFL-source-serif-4.txt`. The offline file contains the fonts, so it contains both font licences too. No package runs in the browser.
