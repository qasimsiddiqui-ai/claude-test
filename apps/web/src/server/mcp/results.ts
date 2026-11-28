// Shapes of tool results. Text is what the model reads; structuredContent is
// the same information as JSON for clients that use it.

import type { CallToolResult } from "@modelcontextprotocol/server";
import type { Issue } from "@studio/video-spec";
import { issuesMarkdown, pathString } from "./refs";

type Structured = Record<string, unknown>;

export function ok(text: string, structured?: Structured): CallToolResult {
  return structured ? { content: [{ type: "text", text }], structuredContent: structured } : { content: [{ type: "text", text }] };
}

export function fail(text: string, structured?: Structured): CallToolResult {
  return { content: [{ type: "text", text }], isError: true, ...(structured ? { structuredContent: structured } : {}) };
}

/** A failed tool call that lists validation issues so the model can fix them in the same turn. */
export function failWithIssues(headline: string, issues: Issue[], extra?: Structured): CallToolResult {
  return fail(`${headline}\n\n${issuesMarkdown(issues)}`, { ...extra, issues: issuesJson(issues) });
}

export function issuesJson(issues: Issue[]) {
  return issues.map((i) => ({
    severity: i.severity,
    code: i.code,
    message: i.message,
    path: pathString(i.path) || undefined,
    sceneId: i.sceneId,
    lineId: i.lineId,
  }));
}
