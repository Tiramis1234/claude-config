// PreToolUse (Bash|PowerShell): enforce the workflow rules on shell commands.
//  - destructive commands -> ask the user
//  - non-conventional commit messages / branch names -> deny with the fix
//  - committing or staging secret files -> deny
const { execFileSync } = require("child_process");
const path = require("path");
const { readHookInput, respond } = require("./lib");
const {
  findDestructive,
  extractCommitSubject,
  isConventionalSubject,
  extractNewBranches,
  isConventionalBranch,
  isSecretFile,
  COMMIT_TYPES,
} = require("./checks");

function decide(decision, reason) {
  respond({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: decision,
      permissionDecisionReason: reason,
    },
  });
  process.exit(0);
}

function git(cwd, args) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return "";
  }
}

// Files this command could put into a commit.
function filesAboutToBeCommitted(command, cwd) {
  const staged = git(cwd, ["diff", "--cached", "--name-only"]).split("\n").filter(Boolean);
  const pending = git(cwd, ["status", "--porcelain", "-uall"])
    .split("\n")
    .filter(Boolean)
    .map((line) => line.slice(3).replace(/^"|"$/g, "").split(" -> ").pop());

  const candidates = new Set(staged);
  const addsEverything = /\bgit\s+add\b[^;&|\n]*\s(-A|--all|-u|--update|\.)(\s|$)/.test(command);
  const commitsAll = /\bgit\s+commit\b[^;&|\n]*\s(-a\b|--all\b|-[a-zA-Z]*a[a-zA-Z]*\b)/.test(command);
  if (addsEverything || commitsAll) pending.forEach((f) => candidates.add(f));

  for (const m of command.matchAll(/\bgit\s+add\b([^;&|\n]*)/g)) {
    const paths = m[1].trim().split(/\s+/).filter((a) => a && !a.startsWith("-"));
    for (const p of paths) {
      const prefix = p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/$/, "");
      candidates.add(prefix);
      pending.filter((f) => f === prefix || f.startsWith(prefix + "/")).forEach((f) => candidates.add(f));
    }
  }
  return [...candidates];
}

const input = readHookInput();
const command = (input.tool_input && input.tool_input.command) || "";
const cwd = input.cwd || process.cwd();

if (/\bgit\s+(add|commit)\b/.test(command)) {
  const secrets = filesAboutToBeCommitted(command, cwd).filter(isSecretFile);
  if (secrets.length) {
    decide(
      "deny",
      `workflow: refusing to stage/commit likely secret files: ${secrets.join(", ")}. ` +
        "Unstage them (git restore --staged <file>), add them to .gitignore, and tell the user."
    );
  }
}

const subject = extractCommitSubject(command);
if (subject !== null && !isConventionalSubject(subject)) {
  decide(
    "deny",
    `workflow: commit message "${subject}" is not a Conventional Commit. ` +
      `Use "type(scope): summary" with type one of ${COMMIT_TYPES.split("|").join(", ")}.`
  );
}

const badBranches = extractNewBranches(command).filter((b) => !isConventionalBranch(b));
if (badBranches.length) {
  decide(
    "deny",
    `workflow: branch name(s) ${badBranches.join(", ")} do not follow "type/short-kebab-description" ` +
      `(type one of ${COMMIT_TYPES.split("|").join(", ")}), e.g. feat/user-login.`
  );
}

const destructive = findDestructive(command);
if (destructive.length) {
  decide(
    "ask",
    `workflow: destructive command (${destructive.join(", ")}). It runs only with the user's explicit approval.`
  );
}

process.exit(0);
