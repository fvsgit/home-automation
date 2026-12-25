// Shows the open GitHub issues (the project backlog) at session start. Run by the SessionStart hook in
// .claude/settings.json, and safe to run by hand:  node tools/backlog.mjs [--json]
// Never fails the session: always exits 0. Needs the GitHub CLI (`gh`) logged in.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
const asJson = process.argv.includes("--json");

function emit(text, agentText) {
  if (asJson) {
    console.log(JSON.stringify({ systemMessage: text, hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: agentText ?? text } }));
  } else console.log(agentText ?? text);
  process.exit(0);
}

let issues;
try {
  const { stdout } = await run("gh", ["issue", "list", "--state", "open", "--limit", "100", "--json", "number,title,labels,updatedAt"], { timeout: 20000, shell: true });
  issues = JSON.parse(stdout);
} catch (e) {
  emit("Backlog: could not read GitHub issues (is `gh` installed and logged in?). Check the issues on GitHub before starting work.");
}

if (!issues.length) emit("Backlog: no open issues.");

issues.sort((a, b) => a.number - b.number);
const line = (i) => `#${i.number} ${i.title}${i.labels.length ? "  [" + i.labels.map((l) => l.name).join(", ") + "]" : ""}`;
const list = issues.map(line).join("\n");
const rule =
  "Backlog rules (see AGENT.md): work from these issues; when something is deferred or newly found, file an issue; " +
  "set 'In progress' when starting; close with evidence (comment, then state Done) when resolved; reference issues in commits/PRs.";
emit(`Backlog: ${issues.length} open GitHub issue(s). Ask what to pick up, or continue the one in progress.`, `Open GitHub issues (the project backlog), ${issues.length}:\n${list}\n\n${rule}`);
