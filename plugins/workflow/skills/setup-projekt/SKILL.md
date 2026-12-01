---
name: setup-projekt
description: Set up the current repository for the workflow plugin - a short index CLAUDE.md, a docs/ folder, a .claude/launch.json preview config when the project has a dev server, and .gitignore entries for secrets. Use when the user runs /setup-projekt or asks to set up / bootstrap Claude for a new project.
argument-hint: "[short project description]"
---

# /setup-projekt

Prepare this repository for the workflow rules. Project description from the user (may be empty): $ARGUMENTS

Plan first (EnterPlanMode), with a Definition of Done, as the workflow rules require. Touch only the files listed below.

## 1. Inspect
- Read the repo top level, manifests (`package.json`, `pyproject.toml`, `requirements*.txt`, `Cargo.toml`, `go.mod`, `*.csproj`, `Makefile` ...), existing README, CLAUDE.md, `.claude/`, `docs/`, `.gitignore`.
- Work out: what the project is, language/stack, how to install, run, test, build, and whether it serves something on a port.
- If the description is missing and the repo is empty or unclear, ask the user one question for it.

## 2. CLAUDE.md (short index, at most ~30 lines)
If CLAUDE.md exists, do not rewrite it: add only the missing links and commands, and show the user the diff. Otherwise create:

```markdown
# <Project name>

<1-2 sentences: what it is and for whom.>

## Commands
- Install: `...`
- Run: `...`
- Test: `...`

## Docs
- [Docs index](docs/README.md)
- [Setup](docs/setup.md)
- [Architecture](docs/architecture.md)

## Project rules
<Only rules specific to this project; the general workflow comes from the plugin. Link to .claude/rules/*.md for anything longer than a line.>
```

Leave out command lines that do not apply. Never paste detailed docs into CLAUDE.md.

## 3. docs/
Create what does not exist yet:
- `docs/README.md` – index, one line per docs file
- `docs/setup.md` – real install/run/test commands found in step 1
- `docs/architecture.md` – stack and folder layout as found; mark unknowns as `TODO`
- `docs/decisions.md` – header plus a first entry: today's date, "Project set up with the workflow plugin"

## 4. .claude/launch.json (only if there is a dev server)
For a project that serves on a port (vite, next, flask, django, http.server, ...), create or extend:

```json
{
  "version": "0.0.1",
  "configurations": [
    { "name": "<project>-dev", "runtimeExecutable": "<npm|python|...>", "runtimeArgs": ["..."], "port": <port> }
  ]
}
```

Use the real command and port from the manifests. A static site with no server gets `python3 -m http.server <port>` on Linux/macOS, `python -m http.server <port>` on Windows.

## 5. .gitignore
Make sure these are ignored (append only the missing ones, under a `# secrets` comment): `.env`, `.env.*`, `!.env.example`, `*.pem`, `*.key`, `.claude/settings.local.json`.

## 6. Report
List what was created or changed, the commands found, and anything left as `TODO`. Do not commit; offer a commit `chore: set up claude workflow` on a `chore/claude-setup` branch.
