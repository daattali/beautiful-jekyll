# CLAUDE.md: avnit.github.io (avnit.asbblog.com)

Avnit Bambah's personal blog. Beautiful Jekyll theme, published by GitHub Pages
(legacy branch build from `master`, custom domain in `CNAME`).

## Layout

| Path | What it is |
|---|---|
| `_posts/` | Blog feed: project posts (one per GitHub repo) and articles (many from Medium) |
| `_stanford_course_work/` | Stanford SCPD coursework (`XCS*` repos). A Jekyll collection, so it is **not** in `site.posts` |
| `stanford-course-work.html` | The Stanford Course Work tab, grouped by the `course` front-matter field |
| `tags.html` | Tag index; the **Projects** tab links to `tags#projects` |
| `_redirects/` + `_layouts/redirect.html` | Stub pages that keep old URLs working after a post moves |
| `_data/content_sync.yml` | Sync settings: excluded repos, manual Medium-to-repo pairings |
| `_data/github_repos.json` | Repo metadata written by the sync script (don't edit by hand) |
| `scripts/sync_content.py` | GitHub + Medium sync |
| `.github/workflows/sync-content.yml` | Runs the sync every other day (08:00 UTC) and on demand |
| `.github/workflows/ci.yml` | Builds the site with Jekyll 3 and 4 on every push and PR |

Navigation order is set in `_config.yml` → `navbar-links`:
About Me → Projects → Stanford Course Work → GitHub. `_includes/nav.html` marks the
current section's tab `active`.

## Content routing rules

1. **Every public repo under github.com/avnit gets one post**, unless it is listed
   in `_data/content_sync.yml` → `exclude_repos`. Forks count; say they are forks and
   credit the upstream.
2. **`XCS*` repos (case-insensitive) are Stanford coursework.** Their posts live in
   `_stanford_course_work/<repo-name-lowercase>.md`, with `date:` and `course:` (for
   example `XCS224N`) in front matter and tags starting with `stanford-course-work`.
   They must never be in `_posts`, so they stay out of the home feed, `feed.xml` and
   the Projects tag. The sync script moves any that land in `_posts` and leaves a redirect.
3. **Medium + GitHub are one post, not two.** When a Medium article covers a repo
   (it links `github.com/avnit/<repo>`, `medium_repo_map` pairs them, or the
   multi-word repo name appears in the article slug), the repo post gets
   `medium-url:` and a managed `<!-- sync:medium:start -->…<!-- sync:medium:end -->`
   link block. Unpaired articles get their own post with `canonical-url:` set to Medium.
4. **Hand-written content is never overwritten.** The sync script regenerates only
   posts with `auto-generated: true`. After refining a post by hand, delete that
   line. On other posts the script touches only `medium-url` and its own sync block.

## Writing standard for project and coursework posts

Explain what the repo builds or solves, the key algorithms and concepts, and how it
is used, then link the source. Usual shape: intro paragraph, `## The concepts` (or
`## How it works`), `## How I used it` (or `## How I worked through it`), then
`**Language:**` and `**Source code:** [github.com/avnit/NAME](https://github.com/avnit/NAME)`.
Front matter: `title`, `subtitle`, `gh-repo`, `gh-badge: [star, fork]`, `tags`
(project posts start with `projects`), `comments: false`.

Coursework posts explain the concepts and approach in prose. Don't paste solution code.

## Commands

```bash
python scripts/sync_content.py --dry-run   # preview what the sync would change
python scripts/sync_content.py             # apply (idempotent; needs pyyaml)
bundle install && bundle exec appraisal install
bundle exec appraisal jekyll build --future  # build with Jekyll 3 and 4
```

There is no Ruby on the Windows host. Build in WSL Ubuntu, or rely on CI.

## Don'ts

- Don't push to `master`, or start the sync workflow, without confirmation. A push publishes the site.
- Don't delete posts. If a Medium post and a repo post duplicate each other, merge them by hand.
- Don't write up repos that look like non-public or internal material. Add them to
  `exclude_repos` with a comment instead.
