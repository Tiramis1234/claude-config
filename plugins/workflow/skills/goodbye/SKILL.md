---
name: goodbye
description: End-of-session closure - logs Claude's mistakes for future sessions, extracts decisions and TODOs, and appends a session entry to the project log in docs/session/. Use when the user runs /goodbye or says they are done for now (bye, koniec, na dziś tyle).
argument-hint: "[anything to note about this session]"
---

# /goodbye

Close this session so the next one (started with `/hello`) knows what happened. Extra notes from the user (may be empty): $ARGUMENTS

Today's date: use the real current date, format YYYY-MM-DD.

## 1. Review the whole conversation and collect

**Mistakes** – things Claude got wrong in this session:
- the user corrected Claude or rejected a result;
- a wrong assumption about the code, the tools or the user's intent;
- an approach that failed and had to be redone;
- a rule (workflow or project) that was broken, or a guard hook that had to stop Claude.

For each, write a **lesson as a rule for the future**, not a story: what to do instead, and when it applies. Be honest and specific; do not log trivial typos you fixed immediately. If there were none, log none.

**Decisions** – choices made in this session that a future session must respect (approach, library, naming, scope, something the user explicitly wanted or did not want), each with its reason.

**TODOs** – work left open: unfinished steps, follow-ups that came up, things not verified. Also mark TODOs from `docs/session/todo.md` that this session finished.

## 2. Write to docs/ (create files and folders if missing)

`docs/session/mistakes.md` – the lessons list. Before adding, read the file: if a lesson already exists, add `(again YYYY-MM-DD)` to it instead of duplicating; a repeated mistake goes to the top. Format:
```markdown
# Lessons from past sessions
Read at the start of every session (/hello).

- **<rule in imperative form>** – <when it applies / what went wrong>. (YYYY-MM-DD)
```

`docs/decisions.md` – append `- YYYY-MM-DD – <decision> – <reason>` under a `# Decisions` header.

`docs/session/todo.md` – two sections, `## Open` and `## Done`. Add new items to Open as `- [ ] <item> (YYYY-MM-DD)`, move finished ones to Done as `- [x]`. Keep Done to the last ~20 items.

`docs/session/log.md` – append (newest at the bottom):
```markdown
## YYYY-MM-DD – <one-line topic>
- Done: <what was achieved, with files/areas>
- State: <branch, committed or not, what works, what is not verified>
- Next: <the single most useful next step>
```

`docs/README.md` – if it exists and does not link `session/log.md`, `session/mistakes.md`, `session/todo.md`, add one line each. Do not edit CLAUDE.md.

## 3. Report
A short goodbye: how many mistakes, decisions and TODOs were logged (list the mistakes' one-line rules), and the "Next" line. Do not commit; if there are uncommitted changes, mention it and suggest a conventional commit message.
