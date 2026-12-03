# claude-config

Personal Claude Code marketplace: my own plugin, **`workflow`**, so every project gets the same workflow without per-project setup, plus a [curated set of third-party plugins](#third-party-plugins) pinned to vetted commits.

## What `workflow` does

| Part | File | Effect |
|------|------|--------|
| Rules | [rules/WORKFLOW.md](plugins/workflow/rules/WORKFLOW.md) | Injected at every session start. Small tasks (≤ 2 files, no new logic or dependency) are done directly; everything else goes plan mode → Definition of Done → falsify. Plus readability, comments only when needed, loud tests, scoped edits, conventional commits/branches, docs via subagent, minimal CLAUDE.md. |
| Command guard | [hooks/guard-command.js](plugins/workflow/hooks/guard-command.js) | Before every Bash/PowerShell call: recursive, forced or wildcard deletes outside the temp dir, `git reset --hard`, force push and similar need your approval (deleting single named files does not); non-conventional commit messages and branch names are rejected; staging/committing secrets (`.env`, keys, credentials) is rejected. |
| Plan falsifier | [skills/falsify](plugins/workflow/skills/falsify/SKILL.md) + [hooks/falsify-gate.js](plugins/workflow/hooks/falsify-gate.js) | Every plan is attacked (contradictions, hidden assumptions, missing cases, weak DoD) and revised before you see it: ExitPlanMode is rejected while the plan has no `## Falsification` section. Effort scales with plan size. Also `/falsify <spec>` by hand. |
| `/hello`, `/goodbye` | [skills/hello](plugins/workflow/skills/hello/SKILL.md), [skills/goodbye](plugins/workflow/skills/goodbye/SKILL.md) | Session start briefing and session closure. `/goodbye` logs Claude's mistakes as lessons, decisions and TODOs to `docs/session/` and `docs/decisions.md`; `/hello` reads them back. |
| Formatter | [hooks/format.js](plugins/workflow/hooks/format.js) | After each edit, runs the project's own Prettier or Ruff, only if the project has it configured. |
| Install guard | [hooks/install-guard.js](plugins/workflow/hooks/install-guard.js) | Before `npm/pnpm/yarn/bun` and `pip/uv/poetry` installs: looks up each package on OSV.dev and its registry. Malware is blocked; known CVEs in the version, packages first published < 30 days ago, names missing from the registry ask for your approval. Offline: installs proceed with a warning. Disable with `WORKFLOW_INSTALL_GUARD=off`. |
| Dependency vetting | [agents/dep-scout.md](plugins/workflow/agents/dep-scout.md) | Before a plan proposes a new technology, a subagent checks live on OSV.dev and the registries: open CVEs in the version to be used, malware reports, maintenance, license. Verdict table goes into the plan. |
| Docs agent | [agents/docs-keeper.md](plugins/workflow/agents/docs-keeper.md) | Subagent that keeps `docs/` thorough and current. |
| `/setup-projekt` | [skills/setup-projekt/SKILL.md](plugins/workflow/skills/setup-projekt/SKILL.md) | Bootstraps a repo: short index CLAUDE.md, `docs/`, `.claude/launch.json`, secret entries in `.gitignore`. |

Hooks need only Node.js (no Python, no jq).

## Limitations

- The guards read shell commands with patterns, not a real shell parser. Unusual syntax (variables holding commands, aliases, scripts that delete or install, `git commit -F file`, `pip install -r requirements.txt`) passes unchecked. They are a safety net; the rules still apply when a command slips past them.
- The falsify gate checks that the plan has a `## Falsification` section, not how good it is.
- The install guard sees only packages named in the command, not transitive dependencies. For a full dependency audit use `npm audit`, `pip-audit` or the `claude-security` plugin.

## Install

From GitHub (any machine), in Claude Code:

```
/plugin marketplace add Tiramis1234/claude-config
/plugin install workflow@claude-config
```

Or in `~/.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": {
    "claude-config": { "source": { "source": "github", "repo": "Tiramis1234/claude-config" } }
  },
  "enabledPlugins": { "workflow@claude-config": true }
}
```

Restart the session after installing. Update with `/plugin marketplace update claude-config`.

## Third-party plugins

Listed in this marketplace but **not enabled** by the snippet above: install the ones you want with

```
/plugin install <name>@claude-config
```

Each entry points at the author's repo (nothing is copied here) and is pinned to a full commit sha in [marketplace.json](.claude-plugin/marketplace.json), so upstream changes, including to hooks, reach you only when you bump the pin. Vetted 2026-12-03 (OSV.dev, licenses, maintenance).

| Plugin | What it does | Repo | Runs on your machine / needs |
|--------|--------------|------|------------------------------|
| `ponytail` | Steers Claude to the shortest solution that works | [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | Node hooks on session start, every prompt and subagent start. Optional webhook, off unless you set one. |
| `hallmark` | Design skill for pages that don't look AI-made | [Nutlope/hallmark](https://github.com/Nutlope/hallmark) | Skill only |
| `last30days` | What Reddit, X, YouTube, HN etc. said about a topic in the last 30 days | [mvanhorn/last30days-skill](https://github.com/mvanhorn/last30days-skill) | Stop hook runs `python3`. **Windows:** if `python3` is the Microsoft Store stub, the hook errors after every turn; put a real Python on PATH as `python3`. |
| `humanizer` | Makes Claude's writing sound like a person | [blader/humanizer](https://github.com/blader/humanizer) | Skill only |
| `impeccable` | 24 design commands that catch AI-looking frontends | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | Hooks on session start, after Edit/Write, and at stop; 5 agents |
| `graphify` | Maps the project into a knowledge graph Claude can query | [Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify) | MCP server and hooks before every Bash/Grep/Read/Glob, via `uvx graphifyy==0.9.125`. **Needs [uv](https://docs.astral.sh/uv/)**; without it those hooks fail on every call. |
| `scrapling` | Gives Claude a real web scraper | [D4Vinci/Scrapling](https://github.com/D4Vinci/Scrapling) | Skill only; the library itself: `pip install scrapling==0.5.2` |
| `diagram-design` | Clean diagrams in your own brand (HTML + SVG) | [cathrynlavery/diagram-design](https://github.com/cathrynlavery/diagram-design) | Skills only |

**Bump a pin:** take the new commit sha from the repo, replace `sha` in its entry, run `node --test tests/`, commit, push, then `/plugin marketplace update claude-config`.

**Not included**

- `rea` ([morluto/rea](https://github.com/morluto/rea)): `rea-agents` 7.0.0 ships `cross-spawn` 7.0.6, which has a critical command-injection bug on Windows ([GHSA-ghv9-86vm-4v8m](https://osv.dev/vulnerability/GHSA-ghv9-86vm-4v8m), fixed in 7.1.0). Add it once a release depends on `cross-spawn` >= 7.1.0.
- `taste-skill` ([senlindesign/taste-skill](https://github.com/senlindesign/taste-skill)): no license, so there is no right to use or redistribute it; also unmaintained since July 2026.

## Develop

```
node --test tests/
```

Change rules in `plugins/workflow/rules/WORKFLOW.md`, bump `version` in `plugins/workflow/.claude-plugin/plugin.json`, commit, push.
