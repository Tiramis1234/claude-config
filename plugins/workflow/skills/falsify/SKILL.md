---
name: falsify
description: Try to break a plan or spec before it is approved - find contradictions, hidden assumptions, missing cases and an unverifiable Definition of Done, then fix the plan. Runs automatically before every plan is presented (the workflow plugin's ExitPlanMode gate); also use when the user runs /falsify on a spec or plan.
argument-hint: "[path to spec/plan, or empty for the current plan]"
---

# /falsify

Your job is to **prove the plan wrong**, not to approve it. Target: $ARGUMENTS (if empty, the plan you are about to present).

Stay read-only: read code, search, run read-only commands. Do not implement anything.

**Scale the effort to the plan.** A plan of a few steps in 1–3 files: verify its claims about the code and check the DoD, then write a Falsification section of 1–3 lines. Run every check below in full only for larger or riskier plans (new dependencies, data, auth, many files).

## 1. Attack the plan
Go through each check. For every claim the plan makes about the existing code, **verify it in the code** (read the file, grep the symbol) instead of trusting it.

1. **Contradictions** – between steps of the plan; between the plan and the user's request; between the plan and the code as it really is (a function that does not exist, a different signature, a config that is read elsewhere).
2. **Hidden assumptions** – list everything the plan silently relies on (input format, environment, OS/paths – the OS named in the Environment section at session start; the user switches between Windows and Linux, so paths and shell commands must suit both when the project is shared, versions, permissions, existing data, the user's intent). For each: is it checked, cheap to check now, or does only the user know?
3. **Missing cases** – empty / huge / malformed input, errors and failures of external calls, first run vs. existing state, concurrency, undo/rollback, what happens to existing users or data.
4. **Scope** – files the plan touches beyond what the task targets; steps that are not needed for the request.
   **New dependencies** – every new library, framework, runtime or image in the plan must have a `workflow:dep-scout` verdict; if one is missing, run it now. A new dependency the task could do without is itself a finding.
5. **Definition of Done** – is there one? Is each item observable and checkable (a command and its expected output, a test, a file)? Does passing all items actually mean the request is met? Would a broken implementation still pass it?

## 2. Fix
- Check every assumption you can check cheaply now, and record the result.
- Revise the plan: resolve contradictions, add the missing cases that matter, cut out-of-scope steps, tighten the DoD.
- What only the user can decide: ask with AskUserQuestion (at most 3 questions) before presenting the plan.
- Do not add gold-plating: a missing case goes into the plan only if it can realistically happen here.

## 3. Output
Add a short section at the end of the plan:

```markdown
## Falsification
- Fixed: <what changed in the plan and why, one line each>
- Verified: <assumptions checked in the code/environment>
- Open assumptions: <what remains unverified, or "none">
```

Then present the revised plan (call ExitPlanMode again). If nothing was wrong, say so in one line in that section; do not invent problems.
