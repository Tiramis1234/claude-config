// SessionStart: hand Claude the workflow rules so every project gets them without its own config.
const fs = require("fs");
const path = require("path");
const { respond } = require("./lib");

const rulesPath = path.join(__dirname, "..", "rules", "WORKFLOW.md");
const rules = fs.readFileSync(rulesPath, "utf8");

respond({
  hookSpecificOutput: {
    hookEventName: "SessionStart",
    additionalContext: rules,
  },
});
