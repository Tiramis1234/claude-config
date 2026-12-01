// PostToolUse (Edit|Write|MultiEdit): run the project's own formatter on the edited file.
// Does nothing unless the project has the formatter configured, so it never imposes a style.
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { readHookInput } = require("./lib");

const PRETTIER_EXT = /\.(js|jsx|mjs|cjs|ts|tsx|css|scss|less|json|md|mdx|html|vue|svelte|ya?ml|graphql)$/i;
const PRETTIER_CONFIGS = [
  ".prettierrc", ".prettierrc.json", ".prettierrc.yaml", ".prettierrc.yml", ".prettierrc.js",
  ".prettierrc.cjs", ".prettierrc.mjs", ".prettierrc.toml", "prettier.config.js",
  "prettier.config.cjs", "prettier.config.mjs",
];

// Nearest directory from the file's folder up to `root` for which `predicate` holds.
function findUp(file, root, predicate) {
  let dir = path.dirname(file);
  while (true) {
    if (predicate(dir)) return dir;
    if (path.resolve(dir) === path.resolve(root) || path.dirname(dir) === dir) return null;
    dir = path.dirname(dir);
  }
}

function hasPrettierConfig(dir) {
  if (PRETTIER_CONFIGS.some((f) => fs.existsSync(path.join(dir, f)))) return true;
  const pkg = path.join(dir, "package.json");
  if (!fs.existsSync(pkg)) return false;
  try {
    return "prettier" in JSON.parse(fs.readFileSync(pkg, "utf8"));
  } catch {
    return false;
  }
}

function prettierBin(dir) {
  const pkgPath = path.join(dir, "node_modules", "prettier", "package.json");
  if (!fs.existsSync(pkgPath)) return null;
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin && pkg.bin.prettier;
  return bin ? path.join(dir, "node_modules", "prettier", bin) : null;
}

function hasRuffConfig(dir) {
  if (fs.existsSync(path.join(dir, "ruff.toml")) || fs.existsSync(path.join(dir, ".ruff.toml"))) return true;
  const pyproject = path.join(dir, "pyproject.toml");
  return fs.existsSync(pyproject) && /^\[tool\.ruff/m.test(fs.readFileSync(pyproject, "utf8"));
}

function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, { cwd, encoding: "utf8" });
  if (result.error && result.error.code === "ENOENT") return; // formatter not installed: skip quietly
  if (result.status !== 0) {
    process.stderr.write(`workflow: ${path.basename(cmd)} failed on ${args[args.length - 1]}:\n${result.stderr || result.error}`);
    process.exit(1); // non-blocking error, shown to the user
  }
}

const input = readHookInput();
const file = input.tool_input && input.tool_input.file_path;
const root = input.cwd || process.cwd();
if (!file || !fs.existsSync(file)) process.exit(0);

if (PRETTIER_EXT.test(file)) {
  const dir = findUp(file, root, (d) => hasPrettierConfig(d) && prettierBin(d));
  if (dir) run(process.execPath, [prettierBin(dir), "--write", file], dir);
} else if (/\.pyi?$/i.test(file)) {
  const dir = findUp(file, root, hasRuffConfig);
  if (dir) run("ruff", ["format", file], dir);
}

process.exit(0);
