# Aarushi Sehgal — personal website

A fast, multi-page static site in an editorial style, with light and dark themes and a scroll-driven
walkthrough of the research. No build step: edit the HTML, push, and GitHub Pages redeploys.

```
index.html                 home: the research question, the scroll walkthrough, prancSTR overview,
                           selected papers, off the clock, contact
research/index.html        research rows, "try it" (mini game + repeat slider), clinical immersion
publications/index.html    papers grouped by year, each with an "in brief" summary, filters, cite button
tools/index.html           software as spec-sheet rows with copy-paste install commands and the prancSTR overview
experience/index.html      CV download, timeline with logos, education, skills, teaching, mentoring
cv/index.html              forwards old /cv/ links to /experience/
404.html                   "page not found"
assets/
  Aarushi_Sehgal_CV.pdf    the CV people download (replace to update)
  profile.webp             the round profile photo
  styles.css               base styling; light and dark colours at the very top
  editorial.css            the editorial look, walkthrough, overview figure, timeline and contact band
  story.js                 the home page walkthrough (an illustrative simulation)
  site.js                  theme toggle, copy buttons, filters, logos, back-to-top
  game.js / repeat.js      the research page's mini game and repeat slider
  logos/                   optional organisation logos for the experience timeline (see below)
.github/workflows/deploy.yml   checks pages and links, then publishes
scripts/                   setup, preview, update and custom-domain helpers
```

## Logos on the experience timeline

Each entry shows a small badge with initials until you add that organisation's logo. Download the
official logo from each organisation's brand or press page, save it as a square PNG in `assets/logos/`
with the name below, and it appears automatically (no code changes):

| File | Used for |
|---|---|
| `ucsd.png` | UC San Diego (Gymrek Lab, Medical Center, PhD, MS) |
| `exact-sciences.png` | Exact Sciences |
| `scripps.png` | Scripps Research Translational Institute |
| `ubc.png` | University of British Columbia |
| `nit-hamirpur.png` | NIT Hamirpur |

Check each organisation's brand guidelines before using its logo.

## Publish

You need a free GitHub account, **git** (https://git-scm.com/downloads) and the **GitHub CLI**
(https://cli.github.com), or install both with `conda install -c conda-forge git gh`. On Windows, use *Git Bash*.

```bash
gh auth login                 # once: log in to GitHub
cd path/to/aarushi-website    # this unzipped folder
```

**You already have a `<username>.github.io` site (for example an old Jekyll site on `master`):**

```bash
bash scripts/replace-old-site.sh
```

This saves your old site in a branch called `old-site-backup` (nothing is lost), replaces the files on
your existing branch with the new site, switches Pages to GitHub Actions, and publishes. It also creates
a folder called `<username>.github.io` next to this one: **make all future changes there.**

**You don't have one yet:**

```bash
bash scripts/setup.sh         # creates the repo, uploads the site, turns on Pages
```

Either way, the site is live at `https://<your-username>.github.io/` within a couple of minutes
(watch the repository's **Actions** tab). The 404 page assumes the site lives at the root of the address.

**Want your old site back?** On GitHub: *Settings › Pages › Source › Deploy from a branch*, and pick
`old-site-backup`.

**No terminal?** In your repository on GitHub, delete the old files, upload everything from this folder
except `scripts/` and `.github/`, then set **Settings › Pages › Source** to *Deploy from a branch*,
your branch (`master` or `main`), folder `/ (root)`.

## Making changes

```bash
bash scripts/preview.sh                    # check edits at http://localhost:8000
bash scripts/update.sh "Added new paper"   # publish; live in about a minute
```

| To change | Do this |
|---|---|
| Add a paper | In `publications/index.html`, copy an `<li class="pub" …>` block into the right year section. Add `first` to the class for first-author work. `data-tags` drives the filters: `first`, `genomics`, `journal`, `talk`, `earlier` |
| Link a paper directly | Replace its Google Scholar link (the **Find paper** button) with the DOI link |
| Add a tool | In `tools/index.html`, copy an `<article class="spec">` block, give it an `id`, and add a matching chip to the chooser at the top |
| Replace the CV | Overwrite `assets/Aarushi_Sehgal_CV.pdf` and update the size/date line in `experience/index.html` |
| Edit the intro | The `e-hero` section near the top of `index.html`: the question (`<h1>`), two sentences, and the Now / Next lines |
| Edit the walkthrough text | The `<div class="step">` blocks in `index.html`; each step's `data-mode` decides what the picture shows |
| Colours | The variables at the top of `assets/styles.css` (one block for light, two identical blocks for dark) |
| Menu or footer | Repeated at the top and bottom of each page; change the same lines in each |

## Optional: your own domain

```bash
bash scripts/set-custom-domain.sh aarushisehgal.com
```
Then add the DNS records it prints at your registrar, and switch on HTTPS once the domain loads.

## Troubleshooting

- **A deploy failed:** start a fresh run under *Actions › Deploy website › Run workflow* rather than clicking **Re-run** (a re-run finds the first attempt's upload too). If the very first run failed, also check that *Settings › Pages › Source* is **GitHub Actions**.
- **"Broken link" in Actions:** the error names the page and the link to fix.
- **Changes not showing:** wait a minute, then hard-refresh (Ctrl+Shift+R, or Cmd+Shift+R on a Mac).
