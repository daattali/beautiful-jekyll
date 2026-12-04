---
layout: post
title: "Lab 07: A Deliberately Vulnerable Watchlist App on Cloud Run"
subtitle: "A Flask + MySQL sidecar app, deployed with Terraform, built as a remediation target for AI security agents"
gh-repo: avnit/Lab07-CloudRun-Service-Deploy
gh-badge: [star, fork]
tags: [projects, security, terraform, google-cloud]
comments: false
---

A security lab needs a target that looks like a real service, not a toy file with one bad line. For Lab 07 I took my Antigravity and Hermes watch-next recommender (the same idea as [Hermes Watchlist](https://github.com/avnit/hermes-watchlist)), put a Flask and MySQL backend under it, deployed it to Cloud Run with Terraform, and planted known vulnerabilities in it. It is a **deliberately vulnerable training target** for the [CodeMender MCP](https://github.com/avnit/codemender-mcp) security agent lab: an AI agent finds the flaws, proposes patches, and a sandbox proves each patch works. Deploy it only to a throwaway project and destroy it afterwards.

## How it works

**The app.** `data/sources.json` lists where to look: YouTube search terms, podcast RSS feeds, web pages, and regexes that tag items as Antigravity or Hermes. `scripts/fetch_media.py` aggregates those into items. The Flask API serves the catalog to a vanilla-JS front end with Up Next, Browse, Library and Stats views. The recommender scores unwatched items by the topics, sources and creators you have liked or disliked, plus a recency boost. Watch history stays in the browser's `localStorage`.

**One Cloud Run service, two containers.** The `web` container runs Flask under gunicorn. A `mysql` sidecar sits next to it on `127.0.0.1:3306`, and a container-dependency annotation starts MySQL first. The database lives on an in-memory volume, so it is ephemeral by design: each new instance re-seeds from `data/*.json`, and scaling is pinned to one instance. An in-process background refresher re-runs the fetcher every `REFRESH_INTERVAL_MINUTES`. It runs inside the web process because the sidecar can only be reached from its own instance.

**The planted findings.** `SECURITY-LAB.md` lists four issues, each marked in the code with a `VULNERABLE (CWE-…)` comment:

- CWE-89 SQL injection in a catalog search query
- CWE-22 path traversal in the notes endpoint
- CWE-312/250: a plaintext MySQL root password in the service config, and the app connecting as root
- CWE-1104: an end-of-life Python base image

The two code flaws each come with a proof-of-concept test and a reference patch. The test suite follows the lab's sandbox contract: a PoC test *passes* while the app is exploitable, and a fix counts as verified only when the PoC fails after the patch and the normal unit tests still pass. The backend runs identical SQL on SQLite and MySQL, so a fix proven in the network-isolated sandbox is the same fix that runs on Cloud Run.

## Running it

Locally, `python -m app.main` uses SQLite and `docker compose up` uses real MySQL. For Cloud Run, set `project_id` in `terraform/terraform.tfvars`, then run `terraform init` and `terraform apply`. One apply builds the image with Cloud Build and creates the Artifact Registry repository, a runtime service account with no project roles, Secret Manager entries for the optional YouTube key, and the service itself. The service is private by default, so you reach it with `gcloud run services proxy`. `terraform destroy` removes everything when the session ends.

**Language:** Python, JavaScript, HCL  
**Source code:** [github.com/avnit/Lab07-CloudRun-Service-Deploy](https://github.com/avnit/Lab07-CloudRun-Service-Deploy)
