// SessionStart: hand Claude the workflow rules so every project gets them without its own config,
// plus the operating system this session runs on (the user switches between Windows and Linux).
const fs = require("fs");
const os = require("os");
const path = require("path");
const { respond } = require("./lib");

function describeOs(platform, release) {
  if (platform === "win32") {
    return "Windows. Shells: PowerShell or Git Bash; paths use backslashes (C:\\Users\\...).";
  }
  if (platform === "linux" && /microsoft/i.test(release)) {
    return "Linux (WSL). Shell: bash, POSIX paths; Windows drives are under /mnt/c.";
  }
  if (platform === "linux") return "Linux. Shell: bash, POSIX paths.";
  if (platform === "darwin") return "macOS. Shell: zsh/bash, POSIX paths.";
  return `${platform}.`;
}

function buildContext() {
  const rules = fs.readFileSync(path.join(__dirname, "..", "rules", "WORKFLOW.md"), "utf8");
  const environment = `## Environment\n- Operating system: ${describeOs(process.platform, os.release())}\n`;
  return `${rules.trimEnd()}\n\n${environment}`;
}

if (require.main === module) {
  respond({
    hookSpecificOutput: {
      hookEventName: "SessionStart",
      additionalContext: buildContext(),
    },
  });
}

module.exports = { describeOs };
