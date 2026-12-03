# Maintaining third-party plugins

The plugin list and the bump command are in the [README](../README.md#third-party-plugins). This page covers what the README leaves out: how to vet an addition or a new pin, and what the test enforces.

## Rules for entries in `.claude-plugin/marketplace.json`

- The source is the author's repo (`github` or `git-subdir`). Nothing is copied into this repo.
- `sha` is a full 40-character commit sha, never a branch or tag. Hooks can change between commits, so a pin is the only thing stopping unreviewed code from running on your machine.
- Entries are not enabled by default. Only `workflow` is in the install snippet in the README.
- Names are unique, and local sources must exist. `node --test tests/` (`tests/marketplace.test.js`) checks this together with the sha pins.

## Vetting checklist (new plugin or new pin)

1. License: there must be one. No license means no right to use or redistribute.
2. Maintenance: recent commits, and the repo is not abandoned.
3. Dependencies: check shipped packages against [OSV.dev](https://osv.dev), especially anything the hooks or MCP server spawn.
4. Hooks and MCP servers: read `hooks` and `.mcp.json` in the plugin. Note which run on every prompt or tool call and what they need installed (Node, `python3`, `uv`). Check the Windows behavior.
5. Add the runtime needs to the README table.
6. Run `node --test tests/`.

When bumping a pin, repeat steps 3 and 4 on the diff between the old and new sha. Hooks are the part most likely to change.

## Decisions

| Date | Decision | Reason |
|------|----------|--------|
| 2026-12-03 | Add ponytail, hallmark, last30days, humanizer, impeccable, graphify, scrapling and diagram-design, each pinned to a sha and disabled by default | Opt-in installs through one marketplace, with upstream changes only on a deliberate bump |
| 2026-12-03 | Leave out `rea` | `rea-agents` 7.0.0 ships `cross-spawn` 7.0.6 (critical command injection on Windows, fixed in 7.1.0). Revisit when a release depends on `cross-spawn` >= 7.1.0 |
| 2026-12-03 | Leave out `taste-skill` | No license, and unmaintained since July 2026 |
