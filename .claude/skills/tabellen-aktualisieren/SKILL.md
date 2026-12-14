---
name: tabellen-aktualisieren
description: "Update the SMM and SGM Zwischentabellen from swisschess.ch and open a PR. Use after an SMM or SGM Runde was played, or when a team page's table is out of date."
---

`script/tabellen` does the work; its header documents what it reads and writes.

## Steps

1. **Run** `script/tabellen` from the repo root. Done when it exits 0.
   - **Missing season** (a FEHLER line naming a season and `script/saison`): stop here and tell the user that season must be set up first with the `saison-anlegen` skill, which also fills its tables. Leave the working tree as the script left it.
   - **Any other FEHLER line**: a group code or swisschess' page format is wrong; the message names which. Fix a wrong `liga`/`gruppe` code on the team page (the code is in the group's URL on swisschess.ch) and rerun. If swisschess changed its page format, stop and report the message to the user.
2. **Review** `git diff _data/tabellen`. Done when every changed file's change is a played Runde: new points, new ranks, or `schluss: true` after the last Runde. Report anything else (a team renamed or vanished, points going down) to the user before going on.
   - No diff: tell the user the tables are current and stop, or, after a `HINWEIS` line, that swisschess has not entered the Runde the pages show yet, so the tables need another run later.
3. **Verify**: `script/check` passes.
4. **Publish**: on a new branch `tabellen/<datum>`, commit `_data/tabellen` with a message naming the updated teams, push, and open a PR against `master`. Done when the PR URL is in your reply to the user. Merging is the user's call.
