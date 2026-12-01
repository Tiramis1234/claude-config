// PreToolUse (Bash|PowerShell): vet packages before `npm install` / `pip install` and friends.
//  - malware report on OSV            -> deny
//  - known vulnerability in the version -> ask the user
//  - package first published < 30 days ago (possible slopsquatting) -> ask
//  - package missing from the registry, or lookups failed -> ask (never silently allow unverified)
const { readHookInput, respond } = require("./lib");
const { findInstalls } = require("./installs");

const OSV_URL = process.env.WORKFLOW_OSV_URL || "https://api.osv.dev";
const NPM_URL = process.env.WORKFLOW_NPM_URL || "https://registry.npmjs.org";
const PYPI_URL = process.env.WORKFLOW_PYPI_URL || "https://pypi.org";
const TIMEOUT_MS = 8000;
const NEW_PACKAGE_DAYS = 30;

async function getJson(url, options = {}) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
}

// { version, created } from the registry, or null if the package does not exist.
async function registryInfo(pkg) {
  if (pkg.ecosystem === "npm") {
    const data = await getJson(`${NPM_URL}/${pkg.name.replace("/", "%2F")}`);
    if (!data) return null;
    return { version: pkg.version || data["dist-tags"].latest, created: data.time && data.time.created };
  }
  const data = await getJson(`${PYPI_URL}/pypi/${encodeURIComponent(pkg.name)}/json`);
  if (!data) return null;
  const uploads = Object.values(data.releases || {}).flat().map((f) => f.upload_time_iso_8601 || f.upload_time);
  const created = uploads.filter(Boolean).sort()[0];
  return { version: pkg.version || data.info.version, created };
}

async function osvVulns(pkg, version) {
  const data = await getJson(`${OSV_URL}/v1/query`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ package: { name: pkg.name, ecosystem: pkg.ecosystem }, version }),
  });
  return (data && data.vulns) || [];
}

// Only explicit malware markers count: ordinary advisories often say "malicious input/URL".
function isMalware(vuln) {
  const cwes = (vuln.database_specific && vuln.database_specific.cwe_ids) || [];
  return (
    /^MAL-/.test(vuln.id) ||
    cwes.includes("CWE-506") ||
    /\b(is|contains) malware\b|\bmalicious (package|code)\b/i.test(vuln.summary || "")
  );
}

function describeVuln(vuln) {
  const cve = (vuln.aliases || []).find((a) => a.startsWith("CVE-"));
  const severity = (vuln.database_specific && vuln.database_specific.severity) || "severity n/a";
  const fixed = (vuln.affected || [])
    .flatMap((a) => (a.ranges || []).flatMap((r) => (r.events || []).map((e) => e.fixed)))
    .filter(Boolean);
  const fix = fixed.length ? `fixed in ${[...new Set(fixed)].join(", ")}` : "no fix";
  return `${vuln.id}${cve ? ` (${cve})` : ""} ${severity}, ${fix}`;
}

async function vet(pkg) {
  const label = `${pkg.name}${pkg.version ? `@${pkg.version}` : ""} [${pkg.ecosystem}]`;
  try {
    const info = await registryInfo(pkg);
    if (!info) return { level: "ask", text: `${label}: not found in the registry (misspelled or hallucinated name?)` };

    const vulns = await osvVulns(pkg, info.version);
    const malware = vulns.filter(isMalware);
    if (malware.length) return { level: "deny", text: `${label}: reported as MALWARE (${malware.map((v) => v.id).join(", ")})` };

    const notes = [];
    if (vulns.length) notes.push(`known vulnerabilities in ${info.version}: ${vulns.map(describeVuln).join("; ")}`);
    const ageDays = info.created ? (Date.now() - Date.parse(info.created)) / 86400000 : null;
    if (ageDays !== null && ageDays < NEW_PACKAGE_DAYS) {
      notes.push(`first published ${Math.floor(ageDays)} days ago, check it is the package you meant`);
    }
    return notes.length ? { level: "ask", text: `${pkg.name}@${info.version}: ${notes.join("; ")}` } : { level: "ok" };
  } catch (err) {
    // No network: the install itself can only use cached packages, so warn instead of blocking.
    // A service that answers with an error is unexpected, so that still asks.
    if (isNetworkError(err)) return { level: "offline", text: label };
    return { level: "ask", text: `${label}: could not verify (${err.message})` };
  }
}

function isNetworkError(err) {
  return err.name === "TimeoutError" || err.name === "AbortError" || (err.name === "TypeError" && /fetch failed/i.test(err.message));
}

async function main() {
  if (process.env.WORKFLOW_INSTALL_GUARD === "off") return;
  const input = readHookInput();
  const command = (input.tool_input && input.tool_input.command) || "";
  const packages = findInstalls(command);
  if (!packages.length) return;

  const results = await Promise.all(packages.map(vet));
  const offline = results.filter((r) => r.level === "offline");
  const findings = results.filter((r) => r.level === "ask" || r.level === "deny");

  if (!findings.length) {
    if (offline.length) {
      respond({
        systemMessage:
          `workflow install guard: offline, could not check ${offline.map((r) => r.text).join(", ")} on OSV.dev. ` +
          "Installing unverified.",
      });
    }
    return;
  }

  const decision = findings.some((r) => r.level === "deny") ? "deny" : "ask";
  respond({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: decision,
      permissionDecisionReason:
        `workflow install guard (OSV.dev): ${findings.map((r) => r.text).join(" | ")}. ` +
        (decision === "deny"
          ? "Do not install it; tell the user and pick another package."
          : "Install only with the user's approval; prefer a fixed version if one exists."),
    },
  });
}

// A crash must not let an unverified install through: fall back to asking.
main().catch((err) => {
  respond({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason: `workflow install guard failed (${err.message}); packages are unverified.`,
    },
  });
});
