// Run: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync, execFileSync } = require("child_process");

const HOOKS = path.join(__dirname, "..", "plugins", "workflow", "hooks");
const checks = require(path.join(HOOKS, "checks.js"));

function runHook(script, input, env = {}) {
  const result = spawnSync(process.execPath, [path.join(HOOKS, script)], {
    input: JSON.stringify(input),
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  assert.equal(result.status, 0, `${script} exited ${result.status}: ${result.stderr}`);
  return result.stdout ? JSON.parse(result.stdout) : null;
}

function guard(command, cwd = os.tmpdir()) {
  const out = runHook("guard-command.js", { tool_name: "Bash", tool_input: { command }, cwd });
  return out ? out.hookSpecificOutput.permissionDecision : "allow";
}

test("destructive commands are detected", () => {
  const cases = [
    "rm -rf build",
    "rm -f a.txt",
    "cd x && rm *.log",
    "rm -rf",
    "sudo rm -r /var/www",
    "Remove-Item -Recurse -Force .\\dist",
    "Remove-Item .\\dist -r",
    "rm -Force C:\\Users\\marek\\project\\out",
    "rmdir /s /q out",
    "del /q *.tmp",
    "rm -rf /tmp/x build",
    "shred secret.txt",
    "git reset --hard HEAD~1",
    "git clean -fd",
    "git push --force origin main",
    "git push -f",
    "git checkout -- .",
    "git restore src/app.js",
    "git branch -D feat/old",
    "git rm src/old.js",
    "git stash drop",
    "psql -c 'DROP TABLE users'",
    "find . -name '*.log' -delete",
  ];
  for (const c of cases) {
    assert.notDeepEqual(checks.findDestructive(c), [], `expected destructive: ${c}`);
  }
});

test("safe commands are not flagged as destructive", () => {
  const cases = [
    "ls -la",
    "git status",
    "git rm --cached secret.env",
    "git restore --staged a.js",
    "git push origin feat/x",
    "npm run format",
    "echo firmware",
    "git branch -d feat/merged",
    "rm notes.txt",
    "cd x && rm old.js new.js",
    "Remove-Item .\\build\\report.html",
    "rmdir empty-dir",
    "rm -rf /tmp/workflow-test-123",
    "rm -rf C:/Users/marek/AppData/Local/Temp/claude/abc/scratchpad/out",
    "Remove-Item -Recurse -Force $env:TEMP\\build-cache",
    "npm run format -- --force",
  ];
  for (const c of cases) {
    assert.deepEqual(checks.findDestructive(c), [], `unexpected destructive: ${c}`);
  }
});

test("commit subjects are extracted from -m, heredoc and here-string", () => {
  assert.equal(checks.extractCommitSubject('git commit -m "feat: add login"'), "feat: add login");
  assert.equal(checks.extractCommitSubject("git commit -am 'fix(cart): null total'"), "fix(cart): null total");
  assert.equal(checks.extractCommitSubject("git commit --message=docs:x"), "docs:x");
  assert.equal(
    checks.extractCommitSubject("git commit -m \"$(cat <<'EOF'\nfix: handle empty cart\n\nbody\nEOF\n)\""),
    "fix: handle empty cart"
  );
  assert.equal(checks.extractCommitSubject("git commit -m @'\nchore: bump deps\n'@"), "chore: bump deps");
  assert.equal(checks.extractCommitSubject("git commit"), null);
  assert.equal(checks.extractCommitSubject("git status"), null);
});

test("conventional commit subjects", () => {
  for (const ok of ["feat: add x", "fix(api): y", "refactor!: drop z", "Merge branch 'a'"]) {
    assert.equal(checks.isConventionalSubject(ok), true, ok);
  }
  for (const bad of ["Add login", "feature: x", "fix:no space", "wip"]) {
    assert.equal(checks.isConventionalSubject(bad), false, bad);
  }
});

test("new branch names are extracted and validated", () => {
  assert.deepEqual(checks.extractNewBranches("git checkout -b feat/login"), ["feat/login"]);
  assert.deepEqual(checks.extractNewBranches("git switch -c my-branch"), ["my-branch"]);
  assert.deepEqual(checks.extractNewBranches("git branch fix/typo main"), ["fix/typo"]);
  assert.deepEqual(checks.extractNewBranches("git branch -a"), []);
  assert.deepEqual(checks.extractNewBranches("git branch -d feat/old"), []);
  assert.equal(checks.isConventionalBranch("feat/user-login"), true);
  assert.equal(checks.isConventionalBranch("my-branch"), false);
  assert.equal(checks.isConventionalBranch("feat/User_Login"), false);
});

test("secret file names", () => {
  for (const s of [".env", ".env.local", "config/credentials.json", "id_rsa", "server.pem", ".claude/settings.local.json", "secrets.yaml"]) {
    assert.equal(checks.isSecretFile(s), true, s);
  }
  for (const s of [".env.example", "src/env.js", "README.md", "keyboard.js", "credentials_form.tsx"]) {
    assert.equal(checks.isSecretFile(s), false, s);
  }
});

test("guard hook: decisions end to end", () => {
  assert.equal(guard("rm -rf dist"), "ask");
  assert.equal(guard('git commit -m "added stuff"'), "deny");
  assert.equal(guard('git commit -m "feat: add stuff"'), "allow");
  assert.equal(guard("git checkout -b random"), "deny");
  assert.equal(guard("git checkout -b feat/random"), "allow");
  assert.equal(guard("ls"), "allow");
});

test("guard hook: blocks staging and committing secrets in a real repo", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "workflow-test-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: repo });
    fs.writeFileSync(path.join(repo, ".env"), "TOKEN=x");
    fs.writeFileSync(path.join(repo, "app.js"), "1");
    fs.mkdirSync(path.join(repo, "cfg"));
    fs.writeFileSync(path.join(repo, "cfg", "id_rsa"), "k");

    assert.equal(guard("git add .", repo), "deny");
    assert.equal(guard("git add -A && git commit -m 'feat: x'", repo), "deny");
    assert.equal(guard("git add cfg", repo), "deny");
    assert.equal(guard("git add app.js", repo), "allow");

    execFileSync("git", ["add", ".env"], { cwd: repo });
    assert.equal(guard('git commit -m "feat: x"', repo), "deny");
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test("falsify gate: plan text without a Falsification section is denied, with one it passes", () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), "workflow-gate-"));
  const exitPlan = (plan) =>
    runHook("falsify-gate.js", { session_id: "s1", tool_input: { plan } }, { WORKFLOW_STATE_DIR: stateDir });
  try {
    const raw = exitPlan("# Plan\n1. do x\n## Definition of Done\n- x");
    assert.equal(raw.hookSpecificOutput.permissionDecision, "deny");
    assert.match(raw.hookSpecificOutput.permissionDecisionReason, /workflow:falsify/);
    assert.equal(exitPlan("# Plan\n1. do x\n\n## Falsification\n- Fixed: none"), null);
    assert.equal(exitPlan("# Plan\n### falsification\n- ok"), null, "heading level and case do not matter");
    assert.equal(
      exitPlan("# Plan\nWe skip Falsification here.").hookSpecificOutput.permissionDecision,
      "deny",
      "the word in prose is not a section"
    );
    assert.deepEqual(fs.readdirSync(stateDir), [], "plan-text path leaves no state behind");
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true });
  }
});

test("falsify gate fallback without plan text: deny, then allow, markers expire", () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), "workflow-gate-"));
  const env = { WORKFLOW_STATE_DIR: stateDir };
  const exitPlan = (sessionId) => runHook("falsify-gate.js", { session_id: sessionId, tool_input: {} }, env);
  try {
    assert.equal(exitPlan("s1").hookSpecificOutput.permissionDecision, "deny");
    assert.equal(exitPlan("s1"), null, "revised plan should pass");
    assert.equal(exitPlan("s2").hookSpecificOutput.permissionDecision, "deny", "other session has its own gate");
    assert.equal(exitPlan("s1").hookSpecificOutput.permissionDecision, "deny", "next plan is gated again");

    // An interrupted session left a marker two hours ago: it must not count as falsified.
    const stale = path.join(stateDir, "falsify-pending-s3");
    fs.writeFileSync(stale, "old");
    const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000);
    fs.utimesSync(stale, twoHoursAgo, twoHoursAgo);
    assert.equal(exitPlan("s3").hookSpecificOutput.permissionDecision, "deny", "stale marker is ignored");
  } finally {
    fs.rmSync(stateDir, { recursive: true, force: true });
  }
});

test("all skills referenced by the rules exist with frontmatter", () => {
  for (const name of ["setup-projekt", "hello", "goodbye", "falsify"]) {
    const file = path.join(HOOKS, "..", "skills", name, "SKILL.md");
    const text = fs.readFileSync(file, "utf8");
    assert.match(text, new RegExp(`^---\\nname: ${name}\\ndescription: .+`, "m"), `${name}/SKILL.md frontmatter`);
  }
});

test("all agents referenced by the rules exist with frontmatter", () => {
  const rules = fs.readFileSync(path.join(HOOKS, "..", "rules", "WORKFLOW.md"), "utf8");
  for (const name of ["docs-keeper", "dep-scout"]) {
    assert.match(rules, new RegExp(`workflow:${name}`), `rules mention ${name}`);
    const text = fs.readFileSync(path.join(HOOKS, "..", "agents", `${name}.md`), "utf8");
    assert.match(text, new RegExp(`^---\\nname: ${name}\\ndescription: .+\\ntools: .+`, "m"), `${name}.md frontmatter`);
  }
});

test("session-start hook injects the rules", () => {
  const out = runHook("session-start.js", { hook_event_name: "SessionStart" });
  assert.equal(out.hookSpecificOutput.hookEventName, "SessionStart");
  assert.match(out.hookSpecificOutput.additionalContext, /Definition of Done/);
  assert.match(out.hookSpecificOutput.additionalContext, /Conventional Commits/);
  assert.match(out.hookSpecificOutput.additionalContext, /## Environment\n- Operating system: \S/);
});

test("describeOs names each operating system", () => {
  const { describeOs } = require(path.join(HOOKS, "session-start.js"));
  assert.match(describeOs("win32", "10.0.26300"), /^Windows\. .*PowerShell/);
  assert.match(describeOs("linux", "6.8.0-45-generic"), /^Linux\. Shell: bash/);
  assert.match(describeOs("linux", "5.15.153.1-microsoft-standard-WSL2"), /^Linux \(WSL\)\. .*\/mnt\/c/);
  assert.match(describeOs("darwin", "24.1.0"), /^macOS\./);
  assert.equal(describeOs("freebsd", "14.1"), "freebsd.");
});

test("format hook is a silent no-op without a configured formatter", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "workflow-fmt-"));
  try {
    const file = path.join(dir, "a.js");
    fs.writeFileSync(file, "const  a=1");
    const out = runHook("format.js", { tool_name: "Write", tool_input: { file_path: file }, cwd: dir });
    assert.equal(out, null);
    assert.equal(fs.readFileSync(file, "utf8"), "const  a=1");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
