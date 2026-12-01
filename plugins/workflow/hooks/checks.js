// Pure checks for shell commands. No I/O here, so tests can call them directly.

const COMMIT_TYPES = "feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert";
const CONVENTIONAL_COMMIT = new RegExp(`^(${COMMIT_TYPES})(\\([\\w./-]+\\))?!?: \\S`);
const CONVENTIONAL_BRANCH = new RegExp(`^(${COMMIT_TYPES})/[a-z0-9][a-z0-9._-]*$`);

// Matches `word` where a new command starts: line start, after ; & | ( or $(.
function atCommandStart(word) {
  return new RegExp(`(^|[;&|(\\n]|\\$\\()\\s*(sudo\\s+)?(${word})(?=\\s|$)`, "im");
}

const DELETE_COMMAND = /^(sudo\s+)?(rm|rmdir|del|erase|rd|ri|Remove-Item|shred)$/i;
// rm -r/-f/-rf, PowerShell -Recurse/-Force (and abbreviations), cmd /s /q.
const RISKY_DELETE_FLAG = /^(-[a-zA-Z]*[rRfF][a-zA-Z]*|--(recursive|force)|\/[sSqQ])$/;
const TEMP_PATH = /(^|[\\/"'])(tmp|temp)([\\/"']|$)|scratchpad|\$env:TEMP|%TEMP%|\$TMPDIR|\$TEMP\b/i;

// Deletes that need approval: recursive, forced or wildcard, unless every target is in a temp dir.
// Deleting single named files (`rm notes.txt`) is allowed.
function findRiskyDeletes(command) {
  const reasons = [];
  for (const segment of command.split(/&&|\|\||;|\||\n/)) {
    const words = segment.trim().split(/\s+/).filter(Boolean);
    const sudo = words[0] === "sudo" ? 1 : 0;
    const cmd = words[sudo];
    if (!cmd || !DELETE_COMMAND.test(cmd)) continue;

    const args = words.slice(sudo + 1);
    const flags = args.filter((a) => a.startsWith("-") || /^\/[a-zA-Z]$/.test(a));
    const targets = args.filter((a) => !flags.includes(a));
    const risky =
      /^shred$/i.test(cmd) ||
      flags.some((f) => RISKY_DELETE_FLAG.test(f)) ||
      targets.some((t) => /[*?]/.test(t)) ||
      targets.length === 0;
    if (!risky) continue;
    if (targets.length > 0 && targets.every((t) => TEMP_PATH.test(t))) continue;
    reasons.push(`recursive/forced/wildcard delete (${segment.trim()})`);
  }
  return reasons;
}

const DESTRUCTIVE = [
  { name: "find -delete", re: /\bfind\b[^;&|]*\s-delete\b/ },
  { name: "git reset --hard", re: /\bgit\s+reset\b[^;&|]*--hard\b/ },
  { name: "git clean", re: /\bgit\s+clean\b[^;&|]*\s-[a-zA-Z]*f/ },
  { name: "force push", re: /\bgit\s+push\b[^;&|]*(\s--force(-with-lease)?\b|\s-[a-zA-Z]*f\b|\s\+\S)/ },
  { name: "discarding changes (git checkout --/.)", re: /\bgit\s+checkout\b[^;&|]*(\s--\s|\s\.(\s|$))/ },
  { name: "discarding changes (git restore)", re: /\bgit\s+restore\b(?![^;&|]*--staged)/ },
  { name: "deleting a branch", re: /\bgit\s+branch\b[^;&|]*\s(-D|--delete\s+--force|-d\s+-f)\b/ },
  { name: "git rm (deletes files)", re: /\bgit\s+rm\b(?![^;&|]*--cached)/ },
  { name: "dropping a stash", re: /\bgit\s+stash\s+(drop|clear)\b/ },
  { name: "SQL drop/truncate", re: /\b(DROP\s+(TABLE|DATABASE|SCHEMA)|TRUNCATE\s+TABLE)\b/i },
  { name: "disk formatting", re: /(\bmkfs(\.\w+)?\b|\bdd\s+[^;&|]*\bof=|\bformat\s+[a-z]:)/i },
  { name: "clearing file contents", re: atCommandStart("Clear-Content|truncate") },
];

function findDestructive(command) {
  const matched = DESTRUCTIVE.filter((rule) => rule.re.test(command)).map((rule) => rule.name);
  return [...findRiskyDeletes(command), ...matched];
}

// Returns the first line of the commit message, or null when the command
// has no message we can read (editor, -F file, --no-edit, ...).
function extractCommitSubject(command) {
  const commit = command.match(/\bgit\s+commit\b([\s\S]*)/);
  if (!commit) return null;
  const args = commit[1];

  const heredoc = args.match(/<<-?\s*['"]?(\w+)['"]?[^\n]*\n([\s\S]*?)\n\s*\1\b/);
  if (heredoc) return firstLine(heredoc[2]);

  const hereString = args.match(/@(['"])\r?\n([\s\S]*?)\r?\n\1@/);
  if (hereString) return firstLine(hereString[2]);

  const quoted = args.match(/(?:^|\s)(?:-[a-zA-Z]*m|--message)(?:\s+|=)(["'])([\s\S]*?)\1/);
  if (quoted) return firstLine(quoted[2]);

  const bare = args.match(/(?:^|\s)(?:-[a-zA-Z]*m|--message)(?:\s+|=)([^\s"'$@][^\s]*)/);
  if (bare) return bare[1];

  return null;
}

function firstLine(text) {
  const line = text.split(/\r?\n/).find((l) => l.trim() !== "");
  return line === undefined ? "" : line.trim();
}

function isConventionalSubject(subject) {
  if (/^(Merge|Revert ")/.test(subject)) return true;
  return CONVENTIONAL_COMMIT.test(subject);
}

// Branch names this command would create.
function extractNewBranches(command) {
  const names = [];
  const patterns = [
    /\bgit\s+(?:checkout|switch)\b[^;&|\n]*?\s(?:-b|-B|-c|-C|--create|--force-create)\s+([^\s;&|]+)/g,
    /\bgit\s+worktree\s+add\b[^;&|\n]*?\s(?:-b|-B)\s+([^\s;&|]+)/g,
  ];
  for (const re of patterns) {
    for (const m of command.matchAll(re)) names.push(m[1]);
  }
  // `git branch NAME [start]`: the first non-flag argument, unless a flag means list/delete/rename.
  for (const m of command.matchAll(/\bgit\s+branch\b([^;&|\n]*)/g)) {
    const args = m[1].trim().split(/\s+/).filter(Boolean);
    const listsOrEdits = args.some((a) => /^(-[dDmMcCavrl]|--(delete|move|copy|list|all|remotes|show-current|contains|merged|no-merged|set-upstream-to|unset-upstream|edit-description)\b)/.test(a));
    if (listsOrEdits) continue;
    const name = args.find((a) => !a.startsWith("-"));
    if (name) names.push(name);
  }
  return names.map((n) => n.replace(/^["']|["']$/g, ""));
}

function isConventionalBranch(name) {
  return CONVENTIONAL_BRANCH.test(name);
}

const SECRET_FILE_PATTERNS = [
  /^\.env(\..+)?$/i,
  /(^|[._-])credentials?(\.[a-z]+)?$/i,
  /\.(pem|key|p12|pfx|keystore|jks|ppk)$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)$/,
  /^secrets?\.(json|ya?ml|toml|env)$/i,
  /^\.(npmrc|pypirc|netrc)$/,
  /^settings\.local\.json$/,
];
const SECRET_ALLOWED = /^\.env\.(example|sample|template|dist)$/i;

function isSecretFile(filePath) {
  const base = filePath.replace(/\\/g, "/").split("/").pop();
  if (SECRET_ALLOWED.test(base)) return false;
  return SECRET_FILE_PATTERNS.some((re) => re.test(base));
}

module.exports = {
  findDestructive,
  extractCommitSubject,
  isConventionalSubject,
  extractNewBranches,
  isConventionalBranch,
  isSecretFile,
  COMMIT_TYPES,
};
