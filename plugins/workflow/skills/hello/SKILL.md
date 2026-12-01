---
name: hello
description: Start-of-session briefing - reads the project's session log, past mistakes, open TODOs and recent decisions, and proposes where to pick up. Use when the user runs /hello or greets Claude at the start of a work session.
argument-hint: "[what you want to work on today]"
---

# /hello

Brief the user on where this project stands, so this session picks up where the last one ended. What the user wants to do today (may be empty): $ARGUMENTS

## 1. Read (skip files that do not exist)
- `docs/session/mistakes.md` – mistakes from past sessions. **Read all of it and follow it for the rest of this session.**
- `docs/session/todo.md` – open TODOs.
- `docs/session/log.md` – only the last 2–3 entries.
- `docs/decisions.md` – only entries from the last few sessions.
- CLAUDE.md (if not already in context).
- `git status`, current branch, `git log --oneline -10`.

If `docs/session/` does not exist, say that there is no session history yet (it is created by `/goodbye`) and continue with git and CLAUDE.md only.

## 2. Brief the user (short, max ~15 lines)
- **Last time:** one or two lines from the latest log entry.
- **State:** branch, uncommitted changes, anything that looks unfinished.
- **Open TODOs:** the top 3–5, most important first.
- **Watch out for:** the 1–3 past mistakes most relevant to today's work.
- **Suggested next step:** one concrete proposal; if the user named a task, how it connects to the above.

Do not start working on a task here. The next task begins with plan mode, as the workflow rules require.
