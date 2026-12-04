#!/usr/bin/env python3
"""Sync site posts with github.com/avnit repositories and Medium articles.

Idempotent: running it twice in a row produces no changes the second time.

What it does
------------
1. Fetches every public repo under the ``avnit`` GitHub user (originals and forks).
2. Fetches the latest articles from the Medium RSS feed for ``@avnitbambah``.
3. Routes and merges content:
   * Repos whose name starts with ``XCS`` (case-insensitive) are Stanford SCPD
     coursework. They live in the ``_stanford_course_work`` collection, never in
     ``_posts``, so they stay out of the home feed, RSS feed and Projects index.
   * A Medium article that covers a repo (it links github.com/avnit/<repo>, the
     mapping in ``_data/content_sync.yml`` says so, or the repo name appears in
     the article slug) is joined to that repo's post instead of getting its own.
   * Other Medium articles get a post with ``canonical-url`` pointing at Medium.
4. Records repo metadata (stars, languages, topics, last push) in
   ``_data/github_repos.json``.

What it never does
------------------
* Rewrite the body or front matter of a post someone wrote or edited. Only posts
  carrying ``auto-generated: true`` are regenerated; delete that line once a post
  has been refined by hand and the script will leave it alone. On other posts the
  script only touches its own ``<!-- sync:medium -->`` block and ``medium-url``.
* Delete files.

Usage
-----
    python scripts/sync_content.py --dry-run   # show what would change
    python scripts/sync_content.py             # apply

A token in GITHUB_TOKEN or GH_TOKEN (or a logged-in ``gh`` CLI) raises the GitHub
API rate limit; without one the script still works for small changes.
"""
from __future__ import annotations

import argparse
import datetime as dt
import email.utils
import html
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

try:  # hardened XML parser when available (installed in the workflow)
    import defusedxml.ElementTree as ET
except ImportError:  # stdlib expat >= 2.4 already refuses external entities and entity bombs
    import xml.etree.ElementTree as ET  # noqa: S405

ROOT = Path(__file__).resolve().parent.parent
POSTS_DIR = ROOT / "_posts"
STANFORD_DIR = ROOT / "_stanford_course_work"
REDIRECTS_DIR = ROOT / "_redirects"
CONFIG_FILE = ROOT / "_data" / "content_sync.yml"
REPO_DATA_FILE = ROOT / "_data" / "github_repos.json"

GITHUB_USER = "avnit"
MEDIUM_USER = "avnitbambah"
GITHUB_API = "https://api.github.com"
MEDIUM_FEED = f"https://medium.com/feed/@{MEDIUM_USER}"
USER_AGENT = "avnit-site-content-sync/1.0"

STANFORD_PREFIX = "xcs"
MEDIUM_BLOCK_START = "<!-- sync:medium:start -->"
MEDIUM_BLOCK_END = "<!-- sync:medium:end -->"
FULL_ARTICLE_MIN_CHARS = 2000  # shorter feed entries are only a teaser
CONTENT_NS = "{http://purl.org/rss/1.0/modules/content/}encoded"
ATOM_UPDATED = "{http://www.w3.org/2005/Atom}updated"


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #

def is_stanford(repo_name: str) -> bool:
    return repo_name.lower().startswith(STANFORD_PREFIX)


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def short_slug(text: str, limit: int = 80) -> str:
    slug = slugify(text)
    return slug if len(slug) <= limit else slug[:limit].rsplit("-", 1)[0]


def squash(text: str) -> str:
    """Lowercase alphanumerics only, for fuzzy slug matching."""
    return re.sub(r"[^a-z0-9]", "", text.lower())


def normalize_url(url: str) -> str:
    return url.split("?", 1)[0].split("#", 1)[0].rstrip("/").lower()


def yaml_str(value: str) -> str:
    return json.dumps(value, ensure_ascii=False)


def yaml_list(values: list[str]) -> str:
    return "[" + ", ".join(values) + "]"


def tagify(value: str) -> str:
    return slugify(value)


def liquid_safe(body: str) -> str:
    if "{{" in body or "{%" in body:
        return "{% raw %}\n" + body + "\n{% endraw %}"
    return body


def split_front_matter(text: str) -> tuple[dict[str, Any] | None, str, str]:
    """Return (parsed front matter, raw front matter text, body)."""
    m = re.match(r"---\r?\n(.*?)\r?\n---\r?\n?(.*)\Z", text, re.S)
    if not m:
        return None, "", text
    try:
        data = yaml.safe_load(m.group(1)) or {}
    except yaml.YAMLError:
        data = {}
    return data, m.group(1), m.group(2)


def set_front_matter_key(raw: str, key: str, value: str) -> str:
    """Set ``key: value`` in raw front matter text, keeping every other line."""
    line = f"{key}: {value}"
    pattern = re.compile(rf"^{re.escape(key)}:.*$", re.M)
    if pattern.search(raw):
        return pattern.sub(lambda _m: line, raw, count=1)
    return raw.rstrip("\n") + "\n" + line


@dataclass
class Changes:
    created: list[str] = field(default_factory=list)
    updated: list[str] = field(default_factory=list)
    moved: list[str] = field(default_factory=list)
    paired: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def any(self) -> bool:
        return bool(self.created or self.updated or self.moved)


class Writer:
    def __init__(self, dry_run: bool, changes: Changes) -> None:
        self.dry_run = dry_run
        self.changes = changes

    def write(self, path: Path, content: str) -> bool:
        """Write only if content differs. Returns True when something changed."""
        rel = path.relative_to(ROOT).as_posix()
        old = path.read_text(encoding="utf-8") if path.exists() else None
        if old == content:
            return False
        (self.changes.created if old is None else self.changes.updated).append(rel)
        if not self.dry_run:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8", newline="\n")
        return True

    def move(self, src: Path, dst: Path) -> None:
        self.changes.moved.append(f"{src.relative_to(ROOT).as_posix()} -> {dst.relative_to(ROOT).as_posix()}")
        if not self.dry_run:
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(src), str(dst))


# --------------------------------------------------------------------------- #
# Fetching
# --------------------------------------------------------------------------- #

def github_token() -> str | None:
    for var in ("GITHUB_TOKEN", "GH_TOKEN"):
        if os.environ.get(var):
            return os.environ[var]
    if shutil.which("gh"):
        try:
            out = subprocess.run(["gh", "auth", "token"], shell=False, capture_output=True, text=True, timeout=15)
            if out.returncode == 0 and out.stdout.strip():
                return out.stdout.strip()
        except (OSError, subprocess.SubprocessError):
            pass
    return None


class GitHub:
    def __init__(self, token: str | None) -> None:
        self.token = token

    def _get(self, path: str, accept: str = "application/vnd.github+json") -> tuple[Any, bytes]:
        headers = {"Accept": accept, "User-Agent": USER_AGENT, "X-GitHub-Api-Version": "2022-11-28"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        req = urllib.request.Request(GITHUB_API + path, headers=headers)
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.headers, resp.read()

    def json(self, path: str) -> Any:
        return json.loads(self._get(path)[1])

    def repos(self) -> list[dict[str, Any]]:
        repos: list[dict[str, Any]] = []
        page = 1
        while True:
            batch = self.json(f"/users/{GITHUB_USER}/repos?per_page=100&type=all&sort=full_name&page={page}")
            repos.extend(r for r in batch if not r.get("private"))
            if len(batch) < 100:
                return repos
            page += 1

    def optional(self, path: str, accept: str = "application/vnd.github+json") -> Any:
        try:
            _, body = self._get(path, accept)
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return None
            raise
        return body.decode("utf-8", "replace") if "raw" in accept else json.loads(body)

    def readme(self, name: str) -> str:
        return self.optional(f"/repos/{GITHUB_USER}/{name}/readme", "application/vnd.github.raw+json") or ""

    def languages(self, name: str) -> list[str]:
        langs = self.optional(f"/repos/{GITHUB_USER}/{name}/languages") or {}
        return sorted(langs, key=lambda k: -langs[k])

    def top_level(self, name: str) -> list[str]:
        items = self.optional(f"/repos/{GITHUB_USER}/{name}/contents") or []
        return [f"{i['name']}/" if i.get("type") == "dir" else i["name"] for i in items if isinstance(i, dict)]

    def detail(self, name: str) -> dict[str, Any] | None:
        """Full repo record, or None if it was deleted or made private since listing."""
        detail = self.optional(f"/repos/{GITHUB_USER}/{name}")
        return detail if detail and not detail.get("private") else None


@dataclass
class Article:
    title: str
    url: str
    slug: str
    published: dt.datetime
    updated: str
    tags: list[str]
    html: str
    snippet: str
    image: str | None
    repo_links: set[str]

    @property
    def is_full(self) -> bool:
        return len(self.html) >= FULL_ARTICLE_MIN_CHARS


def fetch_medium() -> list[Article]:
    req = urllib.request.Request(MEDIUM_FEED, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        root = ET.fromstring(resp.read())
    articles = []
    for item in root.iter("item"):
        url = normalize_url(item.findtext("link") or "")
        body = item.findtext(CONTENT_NS) or item.findtext("description") or ""
        # Drop Medium's tracking pixel and the "continue reading" footer link.
        body = re.sub(r'<img[^>]+medium\.com/_/stat[^>]*>', "", body)
        snippet_m = re.search(r'<p class="medium-feed-snippet">(.*?)</p>', body, re.S)
        image_m = re.search(r'<img[^>]+src="([^"]+)"', body)
        published = email.utils.parsedate_to_datetime(item.findtext("pubDate") or "")
        articles.append(Article(
            title=html.unescape(item.findtext("title") or "").strip(),
            url=url,
            slug=url.rsplit("/", 1)[-1],
            published=published,
            updated=(item.findtext(ATOM_UPDATED) or "")[:10],
            tags=[tagify(c.text) for c in item.findall("category") if c.text],
            html=body,
            snippet=html.unescape(re.sub(r"<[^>]+>", "", snippet_m.group(1))).strip() if snippet_m else "",
            image=image_m.group(1) if image_m else None,
            repo_links={n.lower().removesuffix(".git") for n in re.findall(rf"github\.com/{GITHUB_USER}/([\w.-]+)", body, re.I)},
        ))
    return articles


# --------------------------------------------------------------------------- #
# Existing site content
# --------------------------------------------------------------------------- #

@dataclass
class Post:
    path: Path
    meta: dict[str, Any]
    raw_meta: str
    body: str

    @property
    def repo_name(self) -> str | None:
        repo = str(self.meta.get("gh-repo") or "")
        return repo.split("/", 1)[1].lower() if "/" in repo else None

    @property
    def auto(self) -> bool:
        return bool(self.meta.get("auto-generated"))


def load_posts() -> list[Post]:
    posts = []
    for folder in (POSTS_DIR, STANFORD_DIR):
        for path in sorted(folder.glob("*.md")) + sorted(folder.glob("*.markdown")):
            meta, raw, body = split_front_matter(path.read_text(encoding="utf-8"))
            if meta is None:  # no front matter: Jekyll does not render it as a post
                continue
            posts.append(Post(path, meta, raw, body))
    return posts


def load_config() -> dict[str, Any]:
    if CONFIG_FILE.exists():
        return yaml.safe_load(CONFIG_FILE.read_text(encoding="utf-8")) or {}
    return {}


# --------------------------------------------------------------------------- #
# Rendering
# --------------------------------------------------------------------------- #

def readme_summary(readme: str) -> tuple[list[str], list[str]]:
    """Return (first prose paragraphs, section headings) from a README."""
    text = re.sub(r"```.*?```", "", readme, flags=re.S)
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    headings = [h.strip().strip("#").strip() for h in re.findall(r"^#{2,3} .+$", text, re.M)]
    paragraphs = []
    for block in re.split(r"\n\s*\n", text):
        block = block.strip()
        if not block or block.startswith(("#", "|", "-", "*", ">", "[!", "!", "<", "1.")):
            continue
        plain = re.sub(r"<[^>]+>", "", block)
        plain = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", plain)
        plain = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", plain)
        plain = " ".join(plain.split())
        if len(plain) >= 60:
            paragraphs.append(plain)
        if len(paragraphs) == 2:
            break
    keep = [h for h in headings if not re.match(r"(?i)(table of contents|contents|license|contributing|acknowledg)", h)]
    return paragraphs, keep[:8]


def medium_block(article: Article) -> str:
    return (
        f"{MEDIUM_BLOCK_START}\n"
        f"**Also on Medium:** [{article.title}]({article.url}), my write-up of this project.\n"
        f"{MEDIUM_BLOCK_END}"
    )


def with_medium_block(body: str, article: Article | None) -> str:
    pattern = re.compile(re.escape(MEDIUM_BLOCK_START) + r".*?" + re.escape(MEDIUM_BLOCK_END), re.S)
    body = pattern.sub("", body).rstrip()
    if article:
        body += "\n\n" + medium_block(article)
    return body + "\n"


def render_repo_post(repo: dict[str, Any], info: dict[str, Any], stanford: bool, article: Article | None) -> str:
    name = repo["name"]
    paragraphs, headings = readme_summary(info["readme"])
    desc = (repo.get("description") or "").strip()
    title = name.replace("-", " ").replace("_", " ") if not stanford else name
    subtitle = desc or f"Source and notes for {name}"
    topics = [tagify(t) for t in repo.get("topics") or []]
    lang = info["languages"][0] if info["languages"] else None

    if stanford:
        course = name.split("-", 1)[0].upper()
        tags = ["stanford-course-work", course.lower()] + topics
    else:
        tags = ["projects"] + topics + ([tagify(lang)] if lang else [])
    tags = list(dict.fromkeys(tags))[:6]

    fm = ["layout: post"]
    if stanford:
        fm += [f"date: {repo['created_at'][:10]}", f"course: {name.split('-', 1)[0].upper()}"]
    fm += [
        f"title: {yaml_str(title)}",
        f"subtitle: {yaml_str(subtitle)}",
        f"gh-repo: {GITHUB_USER}/{name}",
        "gh-badge: [star, fork]",
        f"tags: {yaml_list(tags)}",
        "comments: false",
        "auto-generated: true  # remove this line after editing by hand; the sync script then leaves the post alone",
    ]
    if article:
        fm.append(f"medium-url: {article.url}")

    intro = desc or f"`{name}` is one of my repositories on GitHub."
    if info["parent"]:
        intro += f" It is my fork of [{info['parent']}](https://github.com/{info['parent']})."
    lines = [intro, ""]
    if paragraphs:
        lines += ["## What it does", ""] + [p + "\n" for p in paragraphs]
    if headings:
        lines += ["## What's inside", "", "The README covers:", ""] + [f"- {h}" for h in headings] + [""]
    if info["top_level"]:
        shown = info["top_level"][:12]
        lines += ["## Repository layout", "", "Top-level entries: " + ", ".join(f"`{e}`" for e in shown)
                  + (" and more." if len(info["top_level"]) > len(shown) else "."), ""]
    details = []
    if info["languages"]:
        details.append("**Languages:** " + ", ".join(info["languages"][:4]))
    if topics:
        details.append("**Topics:** " + ", ".join(topics))
    if details:
        lines += ["  \n".join(details), ""]
    lines.append(f"**Source code:** [github.com/{GITHUB_USER}/{name}](https://github.com/{GITHUB_USER}/{name})")
    body = liquid_safe("\n".join(lines).strip())
    body = with_medium_block(body, article)
    return "---\n" + "\n".join(fm) + "\n---\n\n" + body


def render_medium_post(article: Article) -> str:
    subtitle = article.snippet if article.snippet and article.snippet.lower() != article.title.lower() else None
    tags = list(dict.fromkeys(article.tags + ["medium"]))
    fm = [
        "layout: post",
        f"title: {yaml_str(article.title)}",
    ]
    if subtitle:
        fm.append(f"subtitle: {yaml_str(subtitle)}")
    fm += [
        f"tags: {yaml_list(tags)}",
        "comments: false",
        f"canonical-url: {article.url}",
        "auto-generated: true  # remove this line after editing by hand; the sync script then leaves the post alone",
    ]
    if article.image:
        fm.append(f"thumbnail-img: {article.image}")
    lines = [f"> Originally published on [Medium]({article.url}).", ""]
    if article.is_full:
        content = re.sub(r"<p class=\"medium-feed-link\">.*?</p>", "", article.html, flags=re.S)
        lines.append('<div class="medium-article" markdown="0">\n' + content.strip() + "\n</div>")
    else:
        if article.image:
            lines += [f"![{article.title}]({article.image})", ""]
        if subtitle:
            lines += [subtitle, ""]
        lines.append(f"**[Read the full article on Medium →]({article.url})**")
    return "---\n" + "\n".join(fm) + "\n---\n\n" + liquid_safe("\n".join(lines)) + "\n"


def render_redirect(old_url: str, new_url: str) -> str:
    return f"---\nlayout: redirect\npermalink: {old_url}\nredirect_to: {new_url}\nsitemap: false\n---\n"


# --------------------------------------------------------------------------- #
# Sync
# --------------------------------------------------------------------------- #

def pair_articles(articles: list[Article], repos: dict[str, dict[str, Any]], config: dict[str, Any]) -> dict[str, Article]:
    """Map lowercase repo name -> the Medium article that covers it."""
    explicit = {str(k).lower(): (str(v).lower() if v else None) for k, v in (config.get("medium_repo_map") or {}).items()}
    pairs: dict[str, Article] = {}
    for art in articles:
        key = art.slug.lower()
        candidates: list[str] = []
        if key in explicit or art.url in explicit:
            mapped = explicit.get(key, explicit.get(art.url))
            candidates = [mapped] if mapped else []
        else:
            candidates = [r for r in art.repo_links if r in repos]
            if not candidates:
                # Only multi-word repo names, matched word-for-word, so a repo
                # called "integration" doesn't claim every article using the word.
                slug = "-" + slugify(art.slug) + "-"
                candidates = [r for r in repos
                              if slugify(r).count("-") >= 1 and len(squash(r)) >= 8
                              and f"-{slugify(r)}-" in slug]
        candidates = [c for c in candidates if c in repos and not is_stanford(c)]
        if len(candidates) == 1 and candidates[0] not in pairs:
            pairs[candidates[0]] = art
    return pairs


def stanford_filename(name: str) -> str:
    return slugify(name) + ".md"


def sync(dry_run: bool) -> Changes:
    changes = Changes()
    writer = Writer(dry_run, changes)
    config = load_config()
    excluded = {str(n).lower() for n in config.get("exclude_repos") or []}

    gh = GitHub(github_token())
    if not gh.token:
        changes.notes.append("No GitHub token found; using the unauthenticated rate limit (60 requests/hour).")
    repos = {r["name"].lower(): r for r in gh.repos()}
    articles = fetch_medium()
    posts = load_posts()

    # ---- Index what already exists -------------------------------------- #
    by_repo: dict[str, Post] = {}
    by_medium: dict[str, Post] = {}
    for post in posts:
        if post.repo_name:
            by_repo.setdefault(post.repo_name, post)
        for key in ("canonical-url", "medium-url"):
            if post.meta.get(key):
                by_medium.setdefault(normalize_url(str(post.meta[key])), post)
        # A post written from Medium may cite the article only in its body.
        for url in re.findall(rf"https://medium\.com/@{MEDIUM_USER}/[\w-]+", post.body):
            by_medium.setdefault(normalize_url(url), post)

    # ---- 1. Stanford routing: XCS* posts never live in _posts ----------- #
    for post in posts:
        if post.repo_name and is_stanford(post.repo_name) and post.path.parent == POSTS_DIR:
            m = re.match(r"(\d{4}-\d{2}-\d{2})-(.+)\.(md|markdown)$", post.path.name)
            dst = STANFORD_DIR / stanford_filename(post.repo_name)
            raw = post.raw_meta
            if m and "date" not in post.meta:
                raw = set_front_matter_key(raw, "date", m.group(1))
            if "course" not in post.meta:
                raw = set_front_matter_key(raw, "course", post.repo_name.split("-", 1)[0].upper())
            tags = [t for t in (post.meta.get("tags") or []) if t != "projects"]
            if "stanford-course-work" not in tags:
                tags.insert(0, "stanford-course-work")
            raw = set_front_matter_key(raw, "tags", yaml_list(tags))
            writer.move(post.path, dst)
            if not dry_run:
                dst.write_text(f"---\n{raw}\n---\n{post.body}", encoding="utf-8", newline="\n")
            if m:
                old_url = f"/{m.group(1)}-{m.group(2)}/"
                writer.write(REDIRECTS_DIR / f"{m.group(1)}-{m.group(2)}.html",
                             render_redirect(old_url, f"/stanford-course-work/{dst.stem}/"))
            post.path = dst

    # Match posts whose gh-repo points at another owner (e.g. an org copy) by bare name.
    for post in posts:
        if post.repo_name and post.repo_name in repos:
            continue
        repo = str(post.meta.get("gh-repo") or "")
        bare = repo.rsplit("/", 1)[-1].lower()
        if bare in repos and bare not in by_repo:
            by_repo[bare] = post

    pairs = pair_articles(articles, repos, config)
    paired_urls = {art.url for art in pairs.values()}

    # ---- 2. Repos -> posts ---------------------------------------------- #
    repo_data: dict[str, Any] = {}
    for key, repo in sorted(repos.items()):
        name = repo["name"]
        stanford = is_stanford(name)
        repo_data[key] = {
            "name": name,
            "url": repo["html_url"],
            "description": repo.get("description"),
            "fork": repo.get("fork", False),
            "language": repo.get("language"),
            "topics": repo.get("topics") or [],
            "stars": repo.get("stargazers_count", 0),
            "created": repo["created_at"][:10],
            "pushed": (repo.get("pushed_at") or repo["updated_at"])[:10],
            "section": "stanford-course-work" if stanford else "projects",
        }
        if key in excluded:
            repo_data[key]["section"] = "excluded"
            continue
        article = pairs.get(key)
        post = by_repo.get(key)
        if article:
            changes.paired.append(f"{name} <-> {article.title}")

        if post is None or post.auto:
            detail = gh.detail(name)
            if detail is None:
                changes.notes.append(f"{name}: listed but no longer reachable (deleted or private); skipped.")
                repo_data.pop(key, None)
                continue
            info = {
                "readme": gh.readme(name),
                "languages": gh.languages(name),
                "top_level": gh.top_level(name),
                "parent": (detail.get("parent") or {}).get("full_name"),
            }
            content = render_repo_post(repo, info, stanford, article)
            if post is not None:
                path = post.path
                if (post.meta.get("medium-url") or "") and not article:
                    # keep a pairing made earlier even if this feed no longer lists the article
                    content = content.replace("auto-generated: true", f"auto-generated: true\nmedium-url: {post.meta['medium-url']}", 1) \
                        if "medium-url:" not in content else content
                    old_block = re.search(re.escape(MEDIUM_BLOCK_START) + r".*?" + re.escape(MEDIUM_BLOCK_END), post.body, re.S)
                    if old_block:
                        content = content.rstrip("\n") + "\n\n" + old_block.group(0) + "\n"
            elif stanford:
                path = STANFORD_DIR / stanford_filename(name)
            else:
                path = POSTS_DIR / f"{repo['created_at'][:10]}-project-{slugify(name)}.md"
            writer.write(path, content)
            continue

        # Hand-written post: only manage the Medium cross-link.
        if article and normalize_url(str(post.meta.get("canonical-url") or "")) != article.url:
            raw = set_front_matter_key(post.raw_meta, "medium-url", article.url)
            body = with_medium_block(post.body, article)
            writer.write(post.path, f"---\n{raw}\n---\n{body}")

    # ---- 3. Medium articles without a repo -> their own post ------------ #
    for art in articles:
        if art.url in paired_urls:
            continue
        existing = by_medium.get(art.url)
        if existing and not existing.auto:
            continue
        path = existing.path if existing else POSTS_DIR / f"{art.published:%Y-%m-%d}-{short_slug(art.slug.rsplit('-', 1)[0])}.md"
        writer.write(path, render_medium_post(art))

    for art in articles:
        existing = by_medium.get(art.url)
        if art.url in paired_urls and existing and existing.repo_name is None:
            changes.notes.append(f"Medium post {existing.path.name} and the repo post for the same project both exist; merge them by hand if you want one.")

    # ---- 4. Repo metadata ----------------------------------------------- #
    writer.write(REPO_DATA_FILE, json.dumps(repo_data, indent=2, ensure_ascii=False, sort_keys=True) + "\n")
    return changes


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--dry-run", action="store_true", help="print the plan without writing files")
    args = parser.parse_args()
    try:
        changes = sync(args.dry_run)
    except urllib.error.URLError as exc:
        print(f"error: network request failed: {exc}", file=sys.stderr)
        return 1
    prefix = "[dry-run] would " if args.dry_run else ""
    for label, items in (("create", changes.created), ("update", changes.updated), ("move", changes.moved)):
        for item in items:
            print(f"{prefix}{label}: {item}")
    for item in changes.paired:
        print(f"paired: {item}")
    for note in changes.notes:
        print(f"note: {note}")
    if not changes.any():
        print("Everything is already in sync.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
