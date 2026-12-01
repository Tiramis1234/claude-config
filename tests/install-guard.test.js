// Run: node --test tests/
// The install guard is tested against a local mock of OSV, npm and PyPI, so results are deterministic.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const path = require("path");
const { spawn } = require("child_process");

const HOOKS = path.join(__dirname, "..", "plugins", "workflow", "hooks");
const { findInstalls } = require(path.join(HOOKS, "installs.js"));

test("install commands are parsed into registry packages", () => {
  const cases = [
    ["npm install lodash", [{ ecosystem: "npm", name: "lodash", version: null }]],
    ["npm i -D @types/node@20.1.0 left-pad", [
      { ecosystem: "npm", name: "@types/node", version: "20.1.0" },
      { ecosystem: "npm", name: "left-pad", version: null },
    ]],
    ["cd web && pnpm add react@^18", [{ ecosystem: "npm", name: "react", version: null }]],
    ["yarn add express", [{ ecosystem: "npm", name: "express", version: null }]],
    ["pip install requests==2.31.0 'flask>=3'", [
      { ecosystem: "PyPI", name: "requests", version: "2.31.0" },
      { ecosystem: "PyPI", name: "flask", version: null },
    ]],
    ["python -m pip install --upgrade uvicorn[standard]", [{ ecosystem: "PyPI", name: "uvicorn", version: null }]],
    ["uv add httpx", [{ ecosystem: "PyPI", name: "httpx", version: null }]],
  ];
  for (const [command, expected] of cases) {
    assert.deepEqual(findInstalls(command), expected, command);
  }
});

test("installs from files, paths, URLs and plain installs are skipped", () => {
  for (const command of [
    "npm install",
    "npm ci",
    "pip install -r requirements.txt",
    "pip install -e .",
    "pip install ./dist/pkg-1.0.whl",
    "npm install git+https://github.com/a/b.git",
    "npm run install-deps",
    "git status",
  ]) {
    assert.deepEqual(findInstalls(command), [], command);
  }
});

// --- end-to-end against a mock server ---

const OLD = "2015-01-01T00:00:00Z";
const NEW = new Date(Date.now() - 3 * 86400000).toISOString();
const NPM = {
  clean: { "dist-tags": { latest: "1.0.0" }, time: { created: OLD } },
  vulnerable: { "dist-tags": { latest: "2.0.0" }, time: { created: OLD } },
  evil: { "dist-tags": { latest: "0.0.1" }, time: { created: OLD } },
  fresh: { "dist-tags": { latest: "0.1.0" }, time: { created: NEW } },
  leaky: { "dist-tags": { latest: "1.0.0" }, time: { created: OLD } },
  trojan: { "dist-tags": { latest: "1.0.0" }, time: { created: OLD } },
};
const PYPI = {
  safe: { info: { version: "3.0.0" }, releases: { "3.0.0": [{ upload_time_iso_8601: OLD }] } },
};
const OSV = {
  vulnerable: [{
    id: "GHSA-test-0001",
    aliases: ["CVE-2099-0001"],
    database_specific: { severity: "HIGH" },
    affected: [{ ranges: [{ events: [{ introduced: "0" }, { fixed: "2.0.1" }] }] }],
  }],
  evil: [{ id: "MAL-2099-1", summary: "evil is malware" }],
  // Real-world shape (requests GHSA-9hjg-9r4m-mvj7): an ordinary vuln that mentions "malicious".
  "leaky": [{
    id: "GHSA-test-0002",
    summary: "leaky vulnerable to credentials leak via malicious URLs",
    details: "A malicious server can ...",
    database_specific: { severity: "MODERATE", cwe_ids: ["CWE-522"] },
  }],
  "trojan": [{ id: "GHSA-test-0003", summary: "Embedded code", database_specific: { cwe_ids: ["CWE-506"] } }],
};

function startMock() {
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const send = (status, obj) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(obj));
      };
      if (req.url === "/osv/v1/query") {
        const name = JSON.parse(body).package.name;
        if (name === "osv-down") return send(500, {});
        return send(200, OSV[name] ? { vulns: OSV[name] } : {});
      }
      const npm = req.url.match(/^\/npm\/(.+)$/);
      if (npm) {
        const name = decodeURIComponent(npm[1]);
        if (name === "osv-down") return send(200, NPM.clean);
        return NPM[name] ? send(200, NPM[name]) : send(404, {});
      }
      const pypi = req.url.match(/^\/pypi\/pypi\/(.+)\/json$/);
      if (pypi) return PYPI[pypi[1]] ? send(200, PYPI[pypi[1]]) : send(404, {});
      send(404, {});
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function runGuardRaw(command, base, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(HOOKS, "install-guard.js")], {
      env: {
        ...process.env,
        WORKFLOW_OSV_URL: `${base}/osv`,
        WORKFLOW_NPM_URL: `${base}/npm`,
        WORKFLOW_PYPI_URL: `${base}/pypi`,
        ...extraEnv,
      },
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (c) => (out += c));
    child.stderr.on("data", (c) => (err += c));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`install-guard exited ${code}: ${err}`));
      resolve(out ? JSON.parse(out) : {});
    });
    child.stdin.end(JSON.stringify({ tool_name: "Bash", tool_input: { command } }));
  });
}

async function runGuard(command, base) {
  const out = await runGuardRaw(command, base);
  return out.hookSpecificOutput || { permissionDecision: "allow", systemMessage: out.systemMessage };
}

test("install guard offline: proceeds with a warning instead of asking", async () => {
  // Grab a free port, then close it so nothing listens there.
  const server = http.createServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const deadBase = `http://127.0.0.1:${server.address().port}`;
  await new Promise((r) => server.close(r));

  const out = await runGuardRaw("npm install lodash", deadBase);
  assert.equal(out.hookSpecificOutput, undefined, "no permission decision when offline");
  assert.match(out.systemMessage, /offline, could not check lodash \[npm\]/);

  const off = await runGuardRaw("npm install lodash", deadBase, { WORKFLOW_INSTALL_GUARD: "off" });
  assert.deepEqual(off, {}, "kill switch disables the guard");
});

test("install guard decisions against a mock OSV and registries", async () => {
  const server = await startMock();
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await runGuard("npm install clean", base)).permissionDecision, "allow");
    assert.equal((await runGuard("pip install safe", base)).permissionDecision, "allow");
    assert.equal((await runGuard("ls -la", base)).permissionDecision, "allow");

    const vuln = await runGuard("npm install vulnerable", base);
    assert.equal(vuln.permissionDecision, "ask");
    assert.match(vuln.permissionDecisionReason, /GHSA-test-0001 \(CVE-2099-0001\) HIGH, fixed in 2\.0\.1/);

    const evil = await runGuard("npm install clean evil", base);
    assert.equal(evil.permissionDecision, "deny", "malware wins over other packages");
    assert.match(evil.permissionDecisionReason, /MALWARE \(MAL-2099-1\)/);

    const leaky = await runGuard("npm install leaky", base);
    assert.equal(leaky.permissionDecision, "ask", "'malicious URLs' in an ordinary advisory is not malware");
    assert.doesNotMatch(leaky.permissionDecisionReason, /MALWARE/);

    assert.equal((await runGuard("npm install trojan", base)).permissionDecision, "deny", "CWE-506 is malware");

    const fresh = await runGuard("npm install fresh", base);
    assert.equal(fresh.permissionDecision, "ask");
    assert.match(fresh.permissionDecisionReason, /first published 3 days ago/);

    const missing = await runGuard("pip install reqeusts", base);
    assert.equal(missing.permissionDecision, "ask");
    assert.match(missing.permissionDecisionReason, /not found in the registry/);

    const down = await runGuard("npm install osv-down", base);
    assert.equal(down.permissionDecision, "ask", "unverifiable installs are never silently allowed");
    assert.match(down.permissionDecisionReason, /could not verify .*HTTP 500/);
  } finally {
    server.close();
  }
});
