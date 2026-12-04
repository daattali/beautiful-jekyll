---
layout: post
title: "Lab 07, Take Two: React Front End and a Public-by-Default Target"
subtitle: "The deliberately vulnerable watchlist lab app, rebuilt with React, Vite, Tailwind and HeroUI, and exposed publicly for internet-facing findings"
gh-repo: avnit/Lab07-CloudRun-Service-Deploy-1
gh-badge: [star, fork]
tags: [projects, security, typescript, google-cloud]
comments: false
---

The repo's GitHub description calls it an Antigravity and Hermes watch tracker, and that is accurate: the *application* is the watch-next recommender. The repo exists, though, as the second iteration of my [Lab 07 security target](https://github.com/avnit/Lab07-CloudRun-Service-Deploy), a **deliberately vulnerable training app** on Cloud Run that an AI security agent (the [CodeMender MCP](https://github.com/avnit/codemender-mcp) lab) is asked to find and fix. The backend, Terraform and planted vulnerabilities are the same as in the first version. Two things changed: the front end, and how exposed the service is by default.

## What changed

**A real front-end build.** The first version shipped a hand-written `index.html`, `app.js` and `styles.css`. This one adds a `frontend/` project built with React 19, Vite and Tailwind CSS v4. The components come from HeroUI v3. Colours, typography, radii and shadows are AlignUI design tokens, and HeroUI's theme variables are mapped onto them so every component follows one design system. Light and dark themes follow the system setting, with a toggle in the top bar. The recommender logic moved into a typed `model.ts`. Watch history uses the same `localStorage` key as before, so existing history carries over.

**Build output is committed.** `npm run build` type-checks and writes the bundle to `web/`. Flask, `python -m http.server`, Docker and GitHub Pages can all serve the app without a Node toolchain. `npm run dev` runs Vite with `/api` proxied to Flask on port 8080.

**Public by default.** In the first version `allow_unauthenticated` defaulted to `false`, and you reached the service through `gcloud run services proxy`. Here it defaults to `true`: Terraform grants `allUsers` the Cloud Run invoker role, and the gcloud deploy script does the same, then checks that the app answers without credentials. The lab needs this, because exposing a vulnerable workload to the internet is itself a finding the cloud-posture exercises look for. It also raises the stakes, so the README and variable descriptions repeat that this belongs only in a throwaway lab project. `--private` or `allow_unauthenticated = false` switches back to IAM-only access. The troubleshooting notes cover the case where an organization policy blocks `allUsers`.

## What stayed the same

The backend is still Flask with a MySQL sidecar in a single Cloud Run service, re-seeded from `data/*.json` and refreshed on a timer. It still carries the same four documented findings: SQL injection, path traversal, a plaintext root database password, and an end-of-life base image. Each code flaw has a proof-of-concept test and a reference patch, so a proposed fix can be verified in a sandbox before anyone merges it.

## Running it

Set `project_id` in `terraform/terraform.tfvars`, run `terraform apply`, then `curl "$(terraform output -raw service_url)/health"`. Run `terraform destroy` when the lab is done, since the service keeps one instance warm.

**Language:** Python, TypeScript, HCL  
**Source code:** [github.com/avnit/Lab07-CloudRun-Service-Deploy-1](https://github.com/avnit/Lab07-CloudRun-Service-Deploy-1)
