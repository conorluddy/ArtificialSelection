import type { CallToolResult } from "@modelcontextprotocol/server";
import type { Result, StudioError } from "../session/result.js";

// How a tool answers. Success is the data as JSON, with any guidance as a second block of plain text. Failure is
// `{ code, message, retryable }`, marked as an error, with a message that says what to do next.

/** The data, then guidance the agent should read at this point in the loop. */
export function toolSuccess(data: unknown, guidance?: string): CallToolResult {
  const content: CallToolResult["content"] = [{ type: "text", text: JSON.stringify(data, null, 2) }];
  if (guidance) {
    content.push({ type: "text", text: guidance });
  }
  return { content };
}

export function toolFailure(error: StudioError): CallToolResult {
  const { code, message, retryable } = error;
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify({ code, message, retryable }, null, 2) }],
  };
}

/** A session operation's outcome as a tool result, shaping the data on success. */
export function toolResultFrom<T>(
  result: Result<T>,
  shape: (value: T) => { data: unknown; guidance?: string },
): CallToolResult {
  if (!result.ok) {
    return toolFailure(result.error);
  }
  const { data, guidance } = shape(result.value);
  return toolSuccess(data, guidance);
}
