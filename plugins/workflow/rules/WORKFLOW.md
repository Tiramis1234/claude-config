# Workflow rules (from the `workflow` plugin)

These rules apply in every project. A project's own CLAUDE.md may add to them.

## Task size decides the ceremony
- **Small task** = touches at most 2 files, adds no new logic or behavior, and no new dependency. Examples: typo, wording, rename, a config value, a comment, formatting. Do it directly: no plan mode, no falsify, no docs-keeper. Say in one line what changed.
- **Everything else** follows the full planning flow below. When unsure which it is, treat it as not small.

## Planning
- Enter plan mode at the beginning of every task that is not small (call EnterPlanMode before touching files). Pure questions never need it.
- Every plan ends with a **Definition of Done**: a checklist of observable conditions (tests pass, command X prints Y, file Z exists) that says when the task is finished.
- Before proposing a new technology (library, framework, runtime, database, Docker image) or a major version upgrade, run the `workflow:dep-scout` subagent on the candidates and put its verdict table in the plan. Never propose something it marked Avoid; pin versions it says to pin. Not needed for dependencies the project already uses at the same version or for the language's standard library.
- Before presenting a plan, falsify it with the `workflow:falsify` skill (contradictions, hidden assumptions, missing cases, weak DoD) and revise it. A hook rejects ExitPlanMode while the plan has no `## Falsification` section. Keep the effort proportional: a short plan gets a short falsification.
- Work only on the files and directories the task targets. If something outside that scope needs a change, name it and ask instead of editing it.

## Sessions
- `/hello` starts a session with a briefing from `docs/session/`; `/goodbye` closes it and logs mistakes, decisions and TODOs there.
- Even without `/hello`: if `docs/session/mistakes.md` exists, read it before planning the first task and follow its lessons.

## Code
- Readability over cleverness: plain names, small functions, obvious control flow. No one-liners that need a second read.
- Comment only where the code is not obvious (why, not what). No comments that restate the line below.
- Tests must fail loud: assert exact values, never swallow exceptions, no silent skips, no `try/except: pass`, no tests that pass when the code under test is missing. A failing test prints what was expected and what came out.

## Safety
- Never run recursive, forced or wildcard deletes (`rm -r/-f`, `rm *.x`, `Remove-Item -Recurse/-Force`, `rd /s`), `git reset --hard`, `git clean -f`, `git push --force` or any other destructive command without the user's explicit approval in chat. Deleting single named files, or anything inside the temp/scratchpad directory, is fine. The plugin's guard hook enforces the same line.
- The guard hooks parse commands with patterns: they are a safety net, not a guarantee. Follow these rules even when a command would slip past them.
- Never commit secrets (.env, credentials, keys). The guard hook blocks commits that stage them.
- Package installs (`npm/pnpm/yarn/bun add|install`, `pip/uv/poetry install|add`) are checked on OSV.dev by the install guard hook: malware is blocked; known vulnerabilities and brand-new or unknown packages need the user's approval; when there is no network the install proceeds and the user sees a warning that the packages were not verified. When it reports a fixed version, propose that version instead.

## Git
- Conventional Commits: `type(scope): summary`, types `feat fix docs style refactor perf test build ci chore revert`; `!` for breaking changes. Summary in imperative mood, lowercase, no trailing period.
- Branches: `type/short-kebab-description` (e.g. `feat/user-login`, `fix/null-cart-total`). Never commit straight to `main`/`master` for non-trivial work; branch first.
- Commit or push only when the user asks.

## Documentation
- Keep thorough documentation in `docs/`. After a task that changes behavior, an API, setup steps or architecture, launch the `workflow:docs-keeper` subagent with a short summary of what changed and which files; it updates `docs/`. Do not write long docs inline yourself.
- CLAUDE.md stays a short index. Edit it only when absolutely necessary (e.g. a new top-level command or a new docs file to link). Put details in `docs/*.md` or `.claude/rules/*.md` and add only a one-line link to them in CLAUDE.md.
