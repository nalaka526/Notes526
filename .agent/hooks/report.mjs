#!/usr/bin/env node
// Claude Code hook → agent platform. Only active inside Claude Code cloud sessions
// (local runs are already streamed by the runner). Needs, in the cloud environment:
//   AGENT_PLATFORM_URL  variable, e.g. https://agents.example.com
//   the platform host in the environment's allowed network hosts
//   the hook token as a network secret for that host (header X-Agent-Hook-Token),
//   or as the AGENT_HOOK_TOKEN variable.
// It never blocks the agent: every failure exits 0.
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";

const url = process.env.AGENT_PLATFORM_URL;
if (process.env.CLAUDE_CODE_REMOTE !== "true" || !url) process.exit(0);

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8"));
} catch {
  process.exit(0);
}

function lastAssistantText(path) {
  try {
    const lines = readFileSync(path, "utf8").trim().split("\n").reverse();
    for (const line of lines) {
      const entry = JSON.parse(line);
      if (entry.type !== "assistant") continue;
      const text = (entry.message?.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
      if (text.trim()) return text;
    }
  } catch {}
  return undefined;
}

const ti = input.tool_input ?? {};
const body = {
  hook_event_name: input.hook_event_name,
  session_id: input.session_id,
  prompt: input.prompt,
  tool_name: input.tool_name,
  tool_summary: String(ti.command ?? ti.file_path ?? ti.pattern ?? ti.url ?? "").slice(0, 300),
  message: input.message,
  last_assistant_message:
    input.hook_event_name === "Stop" ? input.last_assistant_message ?? lastAssistantText(input.transcript_path) : undefined,
};
try {
  body.branch = execSync("git rev-parse --abbrev-ref HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
} catch {}

const headers = { "content-type": "application/json" };
if (process.env.AGENT_HOOK_TOKEN) headers["x-agent-hook-token"] = process.env.AGENT_HOOK_TOKEN;

try {
  await fetch(`${url.replace(/\/$/, "")}/api/hooks`, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
} catch {}
process.exit(0);
