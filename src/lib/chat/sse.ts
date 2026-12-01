/**
 * Server-sent event shape emitted by the chat route. Existing fields
 * (conversationId, done, error, text, heartbeat, quotaWarning) stay
 * untyped for backward compatibility. Agent-mode events use the `type`
 * discriminator so the UI can switch on it cleanly.
 *
 * See docs/superpowers/specs/2026-05-05-sage-agent-protocol.md.
 */
export interface ChatSseEvent {
  conversationId?: string;
  done?: boolean;
  error?: string;
  /** Why Sage could not answer (a SageFailureCode), on an error event. */
  failure?: string;
  /** The 988 block the server added to `error`, when it added one. */
  crisisBlock?: string;
  /** On the first event: which 988 block ("en" or "es") the message calls for. */
  crisisHelp?: string;
  /** The id of the student's saved message, so Try again can point at it. */
  userMessageId?: string;
  /** On the done event: the id Sage's reply was saved under (FS4 goal receipts). */
  assistantMessageId?: string;
  heartbeat?: boolean;
  quotaWarning?: string;
  text?: string;

  // Agent-mode events (Sage as site administrator).
  type?:
    | "text"
    | "tool_call"
    | "tool_result"
    | "action"
    | "attachment_ack";

  // tool_call
  callId?: string;
  tool?: string;
  args?: Record<string, unknown>;

  // tool_result
  status?: "success" | "error" | "pending";
  summary?: string;
  data?: unknown;

  // action
  action?: "navigate" | "open_form" | "open_resource" | "highlight" | "confirm_tool";
  target?: string;
  label?: string;
  meta?: Record<string, unknown>;

  // attachment_ack
  attachmentId?: string;
  classification?: {
    kind: string;
    confidence: number;
    detectedFields?: Record<string, string>;
  };
  storagePath?: string;
}

export interface ChatSseParseResult {
  buffer: string;
  events: ChatSseEvent[];
}

const STRING_FIELDS = [
  "conversationId", "error", "failure", "crisisBlock", "crisisHelp", "userMessageId", "quotaWarning", "text",
  "type", "callId", "tool", "status", "summary", "action", "target", "label", "attachmentId", "storagePath",
] as const;
const BOOLEAN_FIELDS = ["done", "heartbeat"] as const;

function hasType(record: object, keys: readonly string[], type: "string" | "boolean"): boolean {
  return keys.every((key) => {
    const value: unknown = Object.getOwnPropertyDescriptor(record, key)?.value;
    return value === undefined || typeof value === type;
  });
}

/**
 * The boundary parse for one event: a JSON object whose known scalar fields
 * have the types ChatSseEvent declares. Anything else is dropped, so an
 * `error` that is not a string never reaches the chat as a message.
 */
function toChatSseEvent(value: unknown): ChatSseEvent | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  if (!hasType(value, STRING_FIELDS, "string") || !hasType(value, BOOLEAN_FIELDS, "boolean")) return null;
  return value;
}

function parseEventBlock(block: string): ChatSseEvent | null {
  const dataLines = block
    .split("\n")
    .filter((line) => line.startsWith("data:"));

  if (dataLines.length === 0) return null;

  const payload = dataLines
    .map((line) => (line.startsWith("data: ") ? line.slice(6) : line.slice(5)))
    .join("\n");

  try {
    const parsed: unknown = JSON.parse(payload);
    return toChatSseEvent(parsed);
  } catch {
    return null;
  }
}

export function parseChatSseChunk(
  chunk: string,
  previousBuffer: string,
): ChatSseParseResult {
  const combined = (previousBuffer + chunk).replace(/\r\n/g, "\n");
  const blocks = combined.split("\n\n");
  const buffer = blocks.pop() ?? "";
  const events = blocks
    .map(parseEventBlock)
    .filter((event): event is ChatSseEvent => event !== null);

  return { buffer, events };
}

export function formatChatSseEvent(event: ChatSseEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

export function formatChatSseComment(comment: string): string {
  return `: ${comment.replace(/[\r\n]+/g, " ").trim()}\n\n`;
}
