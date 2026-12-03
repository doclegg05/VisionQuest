/** Prepare the real demo-role instruction/tool prefixes without user-specific context.
 * This never executes tools, reads student records, or stores a conversation.
 * stream:false makes preparation interruptible by interactive chat at the Mac.
 */
import { buildCacheableSystemPrompt } from "./system-prompts";
import { getEnabledTools, toolsForTurn } from "./agent/tools";
import { usesMacPromptCache, MAC_MLX_MODEL } from "@/lib/ai/local-model";
import { assertLocalDemoTarget } from "@/lib/ai/demo-local-only";
import { logAiAuditEvent } from "@/lib/ai/audit";
import { logLlmCall } from "@/lib/llm-usage";
import { logger } from "@/lib/logger";
import { errorForLog, type LoggedError } from "@/lib/log-error";

export function buildMacWarmupRequests() {
  return (["student", "teacher"] as const).map(role => {
    const prompt = buildCacheableSystemPrompt(role === "student" ? "discovery" : "teacher_assistant",
      { programType: "spokes" }, "compact");
    return {
      model: MAC_MLX_MODEL, think: false, stream: false, keep_alive: "-1s",
      // A system-only request puts Ollama's explicit end-of-prompt snapshot
      // before dynamic context. Identity-divergent full prompts create an
      // inferred branch snapshot that MLX may compact away after extraction.
      messages: [
        { role: "system", content: prompt.text.slice(0, prompt.systemPrefixLength) },
      ],
      tools: toolsForTurn(getEnabledTools(role), { hasAttachment: false }).map(tool => ({ type: "function", function: {
        name: tool.name, description: tool.description, parameters: tool.parameters,
      } })),
      options: { num_ctx: 16384, num_predict: 1, temperature: 0 },
    };
  });
}

/** Why preparation was deferred. A fixed set plus the relay's status code, so a
 * log line says what went wrong without the reply body, token or prompt text. */
export type MacWarmupFailure =
  | `http_${number}` | "timeout" | "network" | "incomplete_reply" | "auth_unavailable" | "record_failed";

export class MacWarmupError extends Error {
  constructor(readonly failure: MacWarmupFailure) {
    super("Mac prompt preparation deferred");
    this.name = "MacWarmupError";
  }
}

interface WarmupReply { prompt_eval_count?: number; eval_count?: number }

async function requestWarmup(origin: string, token: string, body: unknown): Promise<WarmupReply> {
  let response: Response;
  try {
    response = await fetch(`${origin}/api/chat`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(180_000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    throw new MacWarmupError(name === "TimeoutError" || name === "AbortError" ? "timeout" : "network");
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new MacWarmupError(`http_${response.status}`);
  }
  const result: unknown = await response.json().catch(() => null);
  if (!result || typeof result !== "object" || "error" in result || !("done" in result) || !result.done) {
    throw new MacWarmupError("incomplete_reply");
  }
  return result as WarmupReply;
}

export async function warmMacSage(): Promise<void> {
  if (!usesMacPromptCache()) return;
  const origin = "http://127.0.0.1:11437";
  assertLocalDemoTarget(origin, MAC_MLX_MODEL);
  const token = process.env.VQ_MAC_RELAY_APP_TOKEN;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new MacWarmupError("auth_unavailable");
  for (const body of buildMacWarmupRequests()) {
    const audit = { route: "background:mac-prompt-warmup", task: "sage_student_chat" as const,
      sensitivity: "system" as const, policyDecision: "local_only" as const, providerName: "ollama",
      providerClass: "local" as const, allowCloud: false };
    await logAiAuditEvent({ ...audit, status: "routed", reason: "Synthetic prompt preparation; no student records or tools executed." });
    try {
      const result = await requestWarmup(origin, token, body);
      await logAiAuditEvent({ ...audit, status: "completed" });
      await logLlmCall({ studentId: null, callSite: "sage_mac_warmup", model: MAC_MLX_MODEL,
        inputTokens: result.prompt_eval_count ?? 0, outputTokens: result.eval_count ?? 0,
        totalTokens: (result.prompt_eval_count ?? 0) + (result.eval_count ?? 0) });
    } catch (error) {
      await logAiAuditEvent({ ...audit, status: "failed", errorCode: "LOCAL_WARMUP_DEFERRED" });
      throw error instanceof MacWarmupError ? error : new MacWarmupError("record_failed");
    }
  }
}

/** The warn-log context for a deferred preparation: error class and failure kind only. */
export function warmupDeferredLog(error: unknown): { error: LoggedError; failure: MacWarmupFailure | "unknown" } {
  return { error: errorForLog(error), failure: error instanceof MacWarmupError ? error.failure : "unknown" };
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Refresh after restart and periodically, so runner restarts/eviction recover.
 * Retry failures without creating overlapping work or blocking server startup.
 */
export function startMacWarmup(): void {
  if (timer || !usesMacPromptCache()) return;
  const run = async () => {
    let delay = 15 * 60_000;
    try { await warmMacSage(); logger.info("Sage demo prompt preparation complete"); }
    catch (error) { delay = 60_000; logger.warn("Sage demo prompt preparation deferred", warmupDeferredLog(error)); }
    timer = setTimeout(() => { void run(); }, delay); timer.unref();
  };
  timer = setTimeout(() => { void run(); }, 10_000); timer.unref();
}
