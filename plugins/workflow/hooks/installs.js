// Pure parsing of package-install commands. No I/O, so tests can call it directly.
// Returns [{ ecosystem: "npm" | "PyPI", name, version | null }] for every registry package
// the command would install. Local paths, URLs, git sources and requirement files are skipped.

const NPM_INSTALL = /\b(?:npm|pnpm)\s+(?:install|i|add)\b|\b(?:yarn|bun)\s+add\b/;
const PIP_INSTALL = /\b(?:pip3?|pipx|uv\s+pip)\s+install\b|\b(?:python3?|py)\s+-m\s+pip\s+install\b|\b(?:uv|poetry)\s+add\b/;

// npm flags that take a value, so the next word is not a package.
const NPM_FLAGS_WITH_VALUE = new Set(["--registry", "--prefix", "--tag", "-w", "--workspace", "--cache"]);
const PIP_FLAGS_WITH_VALUE = new Set([
  "-r", "--requirement", "-c", "--constraint", "-e", "--editable", "-i", "--index-url",
  "--extra-index-url", "-t", "--target", "--python", "--group", "-G", "--source", "--find-links", "-f",
]);

function splitCommands(command) {
  return command.split(/&&|\|\||;|\||\n/).map((s) => s.trim()).filter(Boolean);
}

function words(segment) {
  return segment.split(/\s+/).map((w) => w.replace(/^["']|["']$/g, "")).filter(Boolean);
}

function argsAfter(segment, re) {
  const m = segment.match(re);
  return m ? words(segment.slice(m.index + m[0].length)) : [];
}

function packageArgs(args, flagsWithValue) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("-")) {
      if (flagsWithValue.has(a)) i++;
      continue;
    }
    out.push(a);
  }
  return out;
}

function isLocalOrRemote(spec) {
  return /^(\.|\/|~|[a-zA-Z]:[\\/])/.test(spec) || /:\/\/|^git\+|^github:|^file:|^link:|\.(tgz|tar\.gz|whl|zip)$/i.test(spec);
}

function parseNpmSpec(spec) {
  // @scope/name@1.2.3, name@1.2.3, name@^1, name@latest, name
  const at = spec.lastIndexOf("@");
  const hasVersion = at > 0;
  const name = hasVersion ? spec.slice(0, at) : spec;
  const range = hasVersion ? spec.slice(at + 1) : "";
  const exact = /^\d+\.\d+\.\d+(-[\w.]+)?$/.test(range) ? range : null;
  if (!/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/i.test(name)) return null;
  return { ecosystem: "npm", name, version: exact };
}

function parsePipSpec(spec) {
  // name, name==1.2.3, name[extra]>=1, name~=1.0
  const m = spec.match(/^([A-Za-z0-9][\w.-]*)(\[[^\]]*\])?\s*(?:(==|===)\s*([\w.!+-]+)|[<>=!~].*)?$/);
  if (!m) return null;
  return { ecosystem: "PyPI", name: m[1], version: m[4] || null };
}

function findInstalls(command) {
  const found = [];
  for (const segment of splitCommands(command)) {
    if (NPM_INSTALL.test(segment)) {
      for (const spec of packageArgs(argsAfter(segment, NPM_INSTALL), NPM_FLAGS_WITH_VALUE)) {
        if (isLocalOrRemote(spec)) continue;
        const pkg = parseNpmSpec(spec);
        if (pkg) found.push(pkg);
      }
    } else if (PIP_INSTALL.test(segment)) {
      for (const spec of packageArgs(argsAfter(segment, PIP_INSTALL), PIP_FLAGS_WITH_VALUE)) {
        if (isLocalOrRemote(spec)) continue;
        const pkg = parsePipSpec(spec);
        if (pkg) found.push(pkg);
      }
    }
  }
  return found;
}

module.exports = { findInstalls };
