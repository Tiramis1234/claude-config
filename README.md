# claude-config

Personal Claude Code marketplace with one plugin, **`workflow`**, so every project gets the same workflow without per-project setup.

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
/plugin marketplace add <github-user>/claude-config
/plugin install workflow@claude-config
```

Or in `~/.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": {
    "claude-config": { "source": { "source": "github", "repo": "<github-user>/claude-config" } }
  },
  "enabledPlugins": { "workflow@claude-config": true }
}
```

Restart the session after installing. Update with `/plugin marketplace update claude-config`.

## Develop

```
node --test tests/
```

Change rules in `plugins/workflow/rules/WORKFLOW.md`, bump `version` in `plugins/workflow/.claude-plugin/plugin.json`, commit, push.
