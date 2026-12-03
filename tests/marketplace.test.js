// Run: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const MARKETPLACE_FILE = path.join(ROOT, ".claude-plugin", "marketplace.json");
const marketplace = JSON.parse(fs.readFileSync(MARKETPLACE_FILE, "utf8"));
const plugins = marketplace.plugins;

const GIT_SOURCE_TYPES = ["github", "git-subdir", "url"];
const FULL_SHA = /^[0-9a-f]{40}$/;

test("marketplace lists plugins", () => {
  assert.ok(Array.isArray(plugins), "marketplace.json has no plugins array");
  assert.ok(plugins.length > 0, "marketplace.json lists no plugins");
});

test("plugin names are unique", () => {
  const seen = new Set();
  for (const plugin of plugins) {
    assert.ok(!seen.has(plugin.name), `duplicate plugin name: ${plugin.name}`);
    seen.add(plugin.name);
  }
});

// Third-party plugins run hooks and MCP servers on this machine, so each one
// must stay on the commit that was vetted until someone bumps it on purpose.
test("every git source is pinned to a full commit sha", () => {
  for (const plugin of plugins) {
    if (typeof plugin.source !== "object") continue;
    const type = plugin.source.source;
    if (!GIT_SOURCE_TYPES.includes(type)) continue;
    assert.match(
      String(plugin.source.sha),
      FULL_SHA,
      `${plugin.name}: ${type} source needs a 40-char lowercase sha, got ${plugin.source.sha}`
    );
  }
});

test("every local source exists on disk", () => {
  for (const plugin of plugins) {
    if (typeof plugin.source !== "string") continue;
    assert.ok(
      plugin.source.startsWith("./"),
      `${plugin.name}: local source must start with ./, got ${plugin.source}`
    );
    const dir = path.join(ROOT, plugin.source);
    assert.ok(fs.existsSync(dir), `${plugin.name}: local source ${plugin.source} does not exist`);
  }
});
