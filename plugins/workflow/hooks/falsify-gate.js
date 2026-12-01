// PreToolUse (ExitPlanMode): make Claude falsify every plan before showing it.
//
// Normal path (stateless): ExitPlanMode carries the plan text. A plan without a
// "Falsification" heading is denied with an instruction to run the falsify skill.
//
// Fallback (no plan text in the input): a per-session marker file. The first call is
// denied and leaves a marker; the next call within MARKER_TTL passes and removes it.
// Markers older than the TTL are ignored, so an interrupted session cannot leave a
// stale "already falsified" state behind.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { readHookInput, respond } = require("./lib");

const STATE_DIR = process.env.WORKFLOW_STATE_DIR || path.join(os.tmpdir(), "claude-workflow");
const MARKER_TTL_MS = 60 * 60 * 1000;
const FALSIFICATION_HEADING = /^#{1,6}\s*Falsification\b/im;

const INSTRUCTION =
  "workflow: every plan is falsified before it is shown. Invoke the `workflow:falsify` skill on this plan now " +
  "(stay in plan mode, read-only), revise the plan, add its `## Falsification` section, then call ExitPlanMode again.";

function deny() {
  respond({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: INSTRUCTION,
    },
  });
}

function markerPath(sessionId) {
  const safeId = String(sessionId || "unknown").replace(/[^\w.-]/g, "_");
  return path.join(STATE_DIR, `falsify-pending-${safeId}`);
}

function removeExpiredMarkers() {
  if (!fs.existsSync(STATE_DIR)) return;
  for (const name of fs.readdirSync(STATE_DIR)) {
    const file = path.join(STATE_DIR, name);
    if (Date.now() - fs.statSync(file).mtimeMs > MARKER_TTL_MS) fs.unlinkSync(file);
  }
}

function markerGate(sessionId) {
  removeExpiredMarkers();
  const marker = markerPath(sessionId);
  if (fs.existsSync(marker)) {
    fs.unlinkSync(marker);
    return;
  }
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(marker, new Date().toISOString());
  deny();
}

const input = readHookInput();
const plan = input.tool_input && input.tool_input.plan;

if (typeof plan === "string" && plan.trim()) {
  if (!FALSIFICATION_HEADING.test(plan)) deny();
} else {
  markerGate(input.session_id);
}
