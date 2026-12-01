// Shared helpers for the workflow plugin's hook scripts.
const fs = require("fs");

function readHookInput() {
  const raw = fs.readFileSync(0, "utf8");
  return raw.trim() ? JSON.parse(raw) : {};
}

function respond(output) {
  process.stdout.write(JSON.stringify(output));
}

module.exports = { readHookInput, respond };
