/**
 * Post-response pipeline: every background side effect that fires after a
 * Sage reply finishes streaming. Invoked fire-and-forget from
 * src/app/api/chat/send/route.ts — nothing here may block the student's
 * stream.
 *
 * Model-calling steps, in explicit priority order (highest first):
 *   1. mood            — wellbeing signal; low mood scores feed wellbeing
 *                        concerns → staff crisis alerts. Stage-gated
 *                        (checkin/review) by design, but when eligible it
 *                        ALWAYS runs and is EXEMPT from the per-turn cap.
 *   2. goals           — goal extraction → proposals (core product loop).
 *   3. discovery       — discovery-stage replacement for goal extraction
 *                        (stage-exclusive with goals; keeps its early return).
 *   4. classroom_confirmation — onboarding-only detector, stops once the
 *                        student has confirmed their classroom.
 *   5. memory          — durable-fact extraction (has its own daily
 *                        circuit breaker on top of this budget).
 *
 * NOT part of this budget:
 *   - The crisis keyword scan (detectCrisisSignal → recordWellbeingConcern)
 *     does NOT live here. It runs at request time in the chat route
 *     (src/lib/chat/crisis-scan.ts), before provider resolution, so a
 *     provider outage, rate limit, or direct answer cannot suppress it. This
 *     pipeline must not scan again: the alert row is idempotent per day, but
 *     the staff-notification cooldowns are read-then-write.
 *   - The readability check and title generation are deterministic too.
 *   - Rolling summary compaction (maybeUpdateSummary) is owned by the route.
 *
 * Feature flag — SAGE_POST_RESPONSE_MAX_CALLS:
 *   Integer cap on how many NON-EXEMPT model-calling steps may launch per
 *   student turn. Unset, 0, or invalid ⇒ unlimited (current behavior). The
 *   flag defaults OFF so production behavior only changes when the operator
 *   opts in. When set, budget is allocated in the priority order above and
 *   each lower-priority step that loses out is logged via
 *   logger.info("sage.post_response.skipped", { step, cap }). Every turn also
 *   emits one logger.info("sage.post_response.summary", ...) line so the real
 *   fan-out cost can be measured from logs before tightening the cap
 *   (per-call token usage already lands in LlmCallLog via withUsageLogging).
 */
import { prisma } from "@/lib/db";
import { resolveAiProvider } from "@/lib/ai";
import { getProviderClass, logAiAuditEvent, policyDecisionForProvider } from "@/lib/ai/audit";
import { withUsageLogging } from "@/lib/llm-usage";
import { GOAL_PLANNING_STATUSES, isGoalLevel } from "@/lib/goals";
import { extractGoals } from "@/lib/sage/goal-extractor";
import { recordInsight } from "@/lib/sage/record-insight";
import { proposeGoal } from "@/lib/sage/propose-goal";
import { maybeCreateGoalProposalWager } from "@/lib/sage/propose-goal-wager";
import { extractMoodFromConversation } from "@/lib/sage/mood-extractor";
import {
  extractDiscoverySignals,
  topClusterIds,
  type DiscoveryResult,
} from "@/lib/sage/discovery-extractor";
import { determineStage } from "@/lib/sage/system-prompts";
import { detectAndRecordClassroomConfirmation } from "@/lib/sage/classroom-confirmation";
import { extractAndStoreMemories } from "@/lib/sage/memory/extract";
import { rateLimitDaily } from "@/lib/rate-limit";
import { assessReadability, PLAIN_LANGUAGE_MAX_GRADE } from "@/lib/sage/readability";
import { retryWithBackoff } from "@/lib/sage/retry";
import {
  recordWeeklyReview,
  recordMonthlyReview,
} from "@/lib/progression/engine";
import { awardEvent } from "@/lib/progression/events";
import { upsertDiscoveryFromExtraction } from "@/lib/career-discovery";
import { errorForLog } from "@/lib/log-error";
import { logger } from "@/lib/logger";
import { studentLogKey } from "@/lib/log-keys";
import { generateConversationTitle } from "./conversation";
import type { ProgramType } from "@/lib/program-type";

const DEFAULT_MEMORY_EXTRACT_DAILY_LIMIT = 200;

/**
 * Daily circuit-breaker ceiling for memory extraction. Mirrors the
 * validated-env-var pattern used by getDupDistance() in
 * src/lib/sage/memory/extract.ts: parse, reject non-finite/non-positive
 * values, and fall back to the default rather than passing NaN/0 through to
 * rateLimitDaily().
 */
function getMemoryExtractDailyLimit(): number {
  const raw = Number.parseInt(process.env.SAGE_MEMORY_EXTRACT_DAILY_LIMIT ?? "", 10);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_MEMORY_EXTRACT_DAILY_LIMIT;
}

/**
 * True when a parsed discovery extraction recorded nothing at all: no list
 * entry, no score above zero, no summary text, and no completion. Each pass
 * replaces the stored CareerDiscovery fields wholesale, so writing an empty
 * pass can only erase what earlier turns found. The model returns this
 * shape when it has nothing yet (the prompt asks for it), and a local model
 * in JSON mode can return a bare `{}`. Neither is a failure, so neither is
 * dead-lettered; the turn simply writes nothing. A missing row means the
 * teacher's Career Discovery card reads "Not Started" until a turn carries
 * a signal, which is what that card already shows when no row exists.
 */
function isEmptyDiscoveryResult(result: DiscoveryResult): boolean {
  const lists = [
    result.interests,
    result.strengths,
    result.subjects,
    result.problems,
    result.values,
    result.circumstances,
    result.national_career_clusters,
    result.transferable_skills,
    result.work_values,
  ];
  return (
    !result.stage_complete &&
    lists.every((list) => list.length === 0) &&
    Object.values(result.cluster_scores).every((score) => score <= 0) &&
    Object.values(result.riasec_scores).every((score) => score <= 0) &&
    result.summary.trim() === "" &&
    result.assessment_summary.trim() === ""
  );
}

// ─── Per-turn model-call budget (priority order + optional cap) ─────────────

/**
 * Model-calling steps in priority order, highest first. Budget under
 * SAGE_POST_RESPONSE_MAX_CALLS is allocated by walking this list, so when the
 * cap bites, the lowest-priority steps are the ones skipped. Note this
 * governs budget ALLOCATION, not launch position in the function body — the
 * existing launch order (fire-and-forget kick-offs before the awaited
 * extractors) is preserved deliberately rather than restructured.
 */
const MODEL_STEP_PRIORITY = [
  "mood",
  "goals",
  "discovery",
  "classroom_confirmation",
  "memory",
] as const;

export type PostResponseModelStep = (typeof MODEL_STEP_PRIORITY)[number];

type ModelStepStatus =
  /** Stage/flag conditions ruled the step out this turn. */
  | "not_eligible"
  /** Eligible, but the SAGE_POST_RESPONSE_MAX_CALLS budget was exhausted. */
  | "skipped_cap"
  /** Eligible and budgeted, but its launch was never recorded (e.g. an
   *  earlier awaited step threw before execution reached it). */
  | "allowed"
  /** Model call actually launched this turn (fire-and-forget steps count at
   *  launch, not completion). */
  | "ran"
  /** Budgeted, but the step's own limiter blocked it (memory daily cap). */
  | "skipped_limit";

interface PostResponsePlan {
  /** True when the step may launch its model call this turn. */
  allows(step: PostResponseModelStep): boolean;
  /** Record that an allowed step's model call was launched. */
  markRan(step: PostResponseModelStep): void;
  /** Record that an allowed step was withheld by its own limiter. */
  markLimited(step: PostResponseModelStep): void;
  /** Emit the one-per-turn "sage.post_response.summary" instrumentation. */
  logSummary(context: { conversationId: string; stage: string; durationMs: number }): void;
}

/**
 * Per-turn cap on non-exempt model-calling steps. Unset/0/invalid ⇒ 0,
 * meaning unlimited (the pre-flag behavior). Same validated-env pattern as
 * getMemoryExtractDailyLimit() above.
 */
function getPostResponseMaxCalls(): number {
  const raw = Number.parseInt(process.env.SAGE_POST_RESPONSE_MAX_CALLS ?? "", 10);
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

/**
 * Decide, up front and in priority order, which model-calling steps get to
 * launch this turn. Eligibility mirrors the pre-existing per-step conditions
 * (stage gates, classroom confirmation, SAGE_MEMORY_ENABLED) — the plan makes
 * the implicit ordering explicit without moving the execution sites.
 *
 * Safety invariant: "mood" is exempt from the cap. It feeds low-mood
 * wellbeing concerns (staff crisis alerts), so crisis-adjacent work must
 * never be skipped under load. The deterministic crisis keyword scan is not
 * managed here at all — it runs before the plan is even consulted.
 */
function planPostResponseModelSteps(input: {
  conversationId: string;
  conversationStage: string;
  classroomConfirmedAt: Date | null;
}): PostResponsePlan {
  const cap = getPostResponseMaxCalls();
  const isDiscoveryStage = input.conversationStage === "discovery";
  const eligibility: Record<PostResponseModelStep, boolean> = {
    mood: input.conversationStage === "checkin" || input.conversationStage === "review",
    goals: !isDiscoveryStage,
    discovery: isDiscoveryStage,
    classroom_confirmation: input.classroomConfirmedAt === null,
    // Mac deployment memory is admitted from persisted message intents by
    // the durable worker, outside this immediate per-turn model-call budget.
    memory: process.env.SAGE_MEMORY_ENABLED?.trim().toLowerCase() !== "false" && process.env.VQ_MAC_RELAY_ENABLED !== "true",
  };

  const status = new Map<PostResponseModelStep, ModelStepStatus>();
  let counted = 0;
  for (const step of MODEL_STEP_PRIORITY) {
    if (!eligibility[step]) {
      status.set(step, "not_eligible");
      continue;
    }
    if (step === "mood") {
      // Safety exemption: never counted toward, never skipped by, the cap.
      status.set(step, "allowed");
      continue;
    }
    if (cap > 0 && counted >= cap) {
      status.set(step, "skipped_cap");
      logger.info("sage.post_response.skipped", {
        step,
        cap,
        conversationId: input.conversationId,
      });
      continue;
    }
    status.set(step, "allowed");
    counted += 1;
  }

  return {
    allows: (step) => status.get(step) === "allowed",
    markRan: (step) => {
      if (status.get(step) === "allowed") status.set(step, "ran");
    },
    markLimited: (step) => {
      if (status.get(step) === "allowed") status.set(step, "skipped_limit");
    },
    logSummary: ({ conversationId, stage, durationMs }) => {
      const statuses = MODEL_STEP_PRIORITY.map(
        (step) => status.get(step) ?? "not_eligible",
      );
      logger.info("sage.post_response.summary", {
        conversationId,
        stage,
        cap,
        steps: MODEL_STEP_PRIORITY.map((step, i) => `${step}:${statuses[i]}`),
        ran: statuses.filter((s) => s === "ran").length,
        skipped: statuses.filter((s) => s === "skipped_cap").length,
        durationMs,
      });
    },
  };
}

// ─── Main post-response handler ─────────────────────────────────────────────

interface PostResponseParams {
  conversationId: string;
  conversationTitle: string | null;
  conversationStage: string;
  fullResponse: string;
  /** Persisted assistant Message.id that produced any extracted proposals. */
  sourceMessageId?: string;
  studentId: string;
  allMessages: { role: "user" | "model"; content: string }[];
  /** Most recent user turn — needed by the classroom-confirmation detector. */
  userMessage: string;
  /** Student's active program; null only for legacy callers. */
  programType: ProgramType | null;
  /** Null means classroom confirmation has not happened yet. */
  classroomConfirmedAt: Date | null;
}

/**
 * Handles all side effects after the AI response stream completes.
 * Runs asynchronously (fire-and-forget from the route).
 *
 * Steps:
 * 1. Extract goals from conversation
 * 2. Create proposed goal records for student confirmation
 * 3. Keep progression locked until the human confirms a proposal
 * 4. Update conversation stage if stage_complete
 * 5. Award review XP for review conversations
 * 6. Generate conversation title
 *
 * This wrapper computes the per-turn model-call plan (see module header) and
 * guarantees exactly one "sage.post_response.summary" log per invocation,
 * even when the awaited pipeline throws. durationMs covers the awaited
 * portion only — fire-and-forget steps may still be in flight.
 */
export async function handlePostResponse(params: PostResponseParams): Promise<void> {
  const startedAt = Date.now();
  const plan = planPostResponseModelSteps({
    conversationId: params.conversationId,
    conversationStage: params.conversationStage,
    classroomConfirmedAt: params.classroomConfirmedAt,
  });
  try {
    await runPostResponse(params, plan);
  } finally {
    plan.logSummary({
      conversationId: params.conversationId,
      stage: params.conversationStage,
      durationMs: Date.now() - startedAt,
    });
  }
}

async function runPostResponse(
  {
    conversationId,
    conversationTitle,
    conversationStage,
    fullResponse,
    sourceMessageId,
    studentId,
    allMessages,
    userMessage,
    programType,
    // classroomConfirmedAt is consumed by the wrapper's plan (classroom
    // eligibility), not here.
  }: PostResponseParams,
  plan: PostResponsePlan,
): Promise<void> {
  // The crisis keyword scan is NOT here: it runs at request time in the chat
  // route (src/lib/chat/crisis-scan.ts) so no exit can skip it. Do not add a
  // second scan — see the module header.

  // Plain-language guard — deterministic reading-level signal on Sage's reply.
  // Non-blocking and model-free; surfaces when Sage drifts above the ~6th-8th
  // grade target so prompt regressions are visible in logs, never altering the
  // student's experience.
  try {
    const readability = assessReadability(fullResponse);
    if (readability.scorable && !readability.withinTarget) {
      logger.warn("Sage reply above plain-language target", {
        conversationId,
        stage: conversationStage,
        grade: readability.grade,
        ease: readability.ease,
        words: readability.words,
        maxGrade: PLAIN_LANGUAGE_MAX_GRADE,
        signal: "readability_over_target",
      });
    }
  } catch (err) {
    logger.error("Readability check failed", { conversationId, error: errorForLog(err) });
  }

  const provider = await resolveAiProvider({
    studentId,
    task: "sage_post_response",
    sensitivity: "student_record",
  });

  // Real token accounting per extractor. Distinct callSites so
  // scripts/sage-usage-summary.mjs can break down post-response cost by
  // extractor. extractAndStoreMemories (src/lib/sage/memory/extract.ts) is
  // deliberately excluded — it already logs its own LlmCallLog row under
  // callSite "sage_memory_extract" and is out of scope for this change, so
  // it keeps using the unwrapped `provider` below to avoid double-logging.
  const goalsProvider = withUsageLogging(provider, { studentId, callSite: "sage_post.goals" });
  const discoveryProvider = withUsageLogging(provider, { studentId, callSite: "sage_post.discovery" });
  const moodProvider = withUsageLogging(provider, { studentId, callSite: "sage_post.mood" });
  const classroomProvider = withUsageLogging(provider, { studentId, callSite: "sage_post.classroom" });

  const providerClass = getProviderClass(provider.name);
  const postResponsePolicyDecision = policyDecisionForProvider(provider.name);
  const postResponseAllowCloud = providerClass === "cloud";
  const proposalSourceMessageId = sourceMessageId ?? conversationId;
  if (!sourceMessageId) {
    logger.warn("Post-response handler missing sourceMessageId; falling back to conversationId for proposal traceability.", {
      conversationId,
    });
  }

  await logAiAuditEvent({
    actorId: studentId,
    actorRole: "student",
    route: "background:chat/post-response",
    task: "sage_post_response",
    sensitivity: "student_record",
    policyDecision: postResponsePolicyDecision,
    status: "routed",
    targetId: conversationId,
    providerName: provider.name,
    providerClass,
    allowCloud: postResponseAllowCloud,
    inputChars: userMessage.length + fullResponse.length,
    reason:
      postResponsePolicyDecision === "local_only"
        ? "Post-response extraction uses student conversation content and is local-only by policy."
        : "Operator configured cloud AI; post-response extraction routed to the configured provider.",
  });

  // Fire-and-forget classroom-confirmation extractor (priority 4). Only
  // eligible until the student has confirmed their classroom (folded into
  // the plan); after that the onboarding prompt stops asking and this
  // extractor has nothing to look for.
  if (plan.allows("classroom_confirmation")) {
    plan.markRan("classroom_confirmation");
    void detectAndRecordClassroomConfirmation(
      classroomProvider,
      studentId,
      userMessage,
      fullResponse,
    ).catch((err) =>
      logger.error("Classroom confirmation extractor failed", {
        student: studentLogKey(studentId),
        error: errorForLog(err),
      }),
    );
  }

  // Fire-and-forget memory extraction (priority 5; Phase 2, Mem0 pattern).
  // Uses the same resolved provider as every other post-response extractor,
  // so FERPA routing is inherited. extractAndStoreMemories never throws, but
  // the catch stays as a belt-and-suspenders guard — memory must never block
  // or fail the post-response pipeline. The SAGE_MEMORY_ENABLED kill switch
  // is folded into the plan's eligibility check.
  //
  // Independent daily circuit-breaker (separate from the chat message caps):
  // memory extraction can in principle fire once per message, so a prompt
  // regression or adversarial input designed to maximize "durable facts"
  // shouldn't be able to run away unbounded even within the existing message
  // caps. Default well above normal usage — this is a safety ceiling, not a
  // routine limiter.
  if (plan.allows("memory")) {
    const extractionLimit = getMemoryExtractDailyLimit();
    // The rate-limit check must not be able to take down the rest of
    // handlePostResponse (goal extraction, discovery extraction, stage
    // updates, review XP, title generation). It cannot: rateLimitDaily()
    // never throws — a broken counter store resolves to a logged, fail-open
    // result (see the failure-policy note in @/lib/rate-limit). Fail OPEN is
    // right here too; fail-closed is what caused the original blast-radius
    // bug, silently disabling extraction whenever the table misbehaved.
    const extractionRl = await rateLimitDaily(`sage-memory-extract:${studentId}`, extractionLimit);
    if (!extractionRl.success) {
      plan.markLimited("memory");
      logger.warn("Sage memory extraction daily limit reached; skipping extraction for this turn", {
        student: studentLogKey(studentId),
        conversationId,
        extractionLimit,
      });
    } else {
      plan.markRan("memory");
      void extractAndStoreMemories({
        provider,
        studentId,
        conversationId,
        messages: [
          ...allMessages,
          { role: "model" as const, content: fullResponse },
        ],
      }).catch((err) =>
        logger.error("Memory extraction failed", {
          student: studentLogKey(studentId),
          error: errorForLog(err),
        }),
      );
    }
  }
  // 0. Discovery extraction (priority 3; runs instead of goal extraction
  //    during discovery — stage-exclusivity and the early return below are
  //    preserved). As the highest-priority counted step in its stage it can
  //    never lose the budget race in practice; the gate keeps the budget
  //    mechanism uniform across steps.
  if (conversationStage === "discovery") {
    if (plan.allows("discovery")) {
      plan.markRan("discovery");
      try {
        const discoveryWindow = [
          ...allMessages,
          { role: "model" as const, content: fullResponse },
        ];
        const discoveryResult = await retryWithBackoff(
          () => extractDiscoverySignals(discoveryProvider, discoveryWindow),
          {
            label: "Discovery extraction",
            alertKey: "discovery_extraction_exhausted",
            context: { conversationId, student: studentLogKey(studentId) },
            studentId,
            conversationId,
            failurePayload: () => JSON.stringify(discoveryWindow),
          },
        );

        // Upsert CareerDiscovery record with latest signals
        const upsertData = {
          interests: JSON.stringify(discoveryResult.interests),
          strengths: JSON.stringify(discoveryResult.strengths),
          subjects: JSON.stringify(discoveryResult.subjects),
          problems: JSON.stringify(discoveryResult.problems),
          values: JSON.stringify(discoveryResult.values),
          circumstances: JSON.stringify(discoveryResult.circumstances),
          clusterScores: JSON.stringify(discoveryResult.cluster_scores),
          sageSummary: discoveryResult.summary || null,
          riasecScores: JSON.stringify(discoveryResult.riasec_scores),
          hollandCode: discoveryResult.holland_code || null,
          nationalClusters: JSON.stringify(discoveryResult.national_career_clusters),
          transferableSkills: JSON.stringify(discoveryResult.transferable_skills),
          workValues: JSON.stringify(discoveryResult.work_values),
          assessmentSummary: discoveryResult.assessment_summary || null,
          conversationId,
        };

        if (discoveryResult.stage_complete) {
          const top = topClusterIds(discoveryResult.cluster_scores);
          await upsertDiscoveryFromExtraction(studentId, upsertData, {
            topClusters: top,
            completedAt: new Date(),
          });

          // Update conversation stage to onboarding
          await prisma.conversation.update({
            where: { id: conversationId },
            data: { stage: "onboarding" },
          });

          // Award discovery XP
          await awardEvent({
            studentId,
            eventType: "discovery_complete",
            sourceType: "conversation",
            sourceId: conversationId,
            xp: 25,
            mutate: () => {},
            rethrowOnFailure: false,
          }).catch((err) => logger.error("Failed to award discovery XP", { error: errorForLog(err) }));
        } else if (isEmptyDiscoveryResult(discoveryResult)) {
          // Writing an empty pass would erase what earlier turns found. The
          // log line is the only trace if a model keeps replying with nothing.
          logger.info("Discovery extraction found no signals; CareerDiscovery left unchanged", {
            student: studentLogKey(studentId),
            conversationId,
          });
        } else {
          await upsertDiscoveryFromExtraction(studentId, upsertData);
        }
      } catch (err) {
        logger.error("Discovery extraction failed", { error: errorForLog(err) });
      }
    }

    // Still generate title, then return early (skip goal extraction for discovery)
    try {
      await generateConversationTitle(conversationId, fullResponse, conversationTitle);
    } catch (err) {
      logger.error("Failed to generate conversation title", { error: errorForLog(err) });
    }

    // Rolling summary compaction is now handled by maybeUpdateSummary in the route
    await logAiAuditEvent({
      actorId: studentId,
      actorRole: "student",
      route: "background:chat/post-response",
      task: "sage_post_response",
      sensitivity: "student_record",
      policyDecision: postResponsePolicyDecision,
      status: "completed",
      targetId: conversationId,
      providerName: provider.name,
      providerClass,
      allowCloud: postResponseAllowCloud,
      inputChars: userMessage.length + fullResponse.length,
    });
    return;
  }

  // Hoisted out of the goals gate because step 5 (review XP) reads it.
  // When goals is gated off it stays empty, which awards nothing — the
  // conservative outcome.
  let existingLevels = new Set<string>();

  // Goal extraction (priority 2 — core product loop). In practice an active
  // cap can never skip this step (mood is cap-exempt and discovery is
  // stage-exclusive, so goals always wins the first counted slot); the gate
  // keeps the budget mechanism uniform.
  if (plan.allows("goals")) {
    plan.markRan("goals");

    // 1. Extract goals (program-aware framing via PROGRAM_HEADERS). The
    // failure context lets exhausted retries dead-letter to FailedExtraction
    // for teacher review/replay instead of vanishing into logs.
    const extracted = await extractGoals(
      goalsProvider,
      [...allMessages, { role: "model" as const, content: fullResponse }],
      conversationStage,
      programType,
      { studentId, conversationId, sourceMessageId: proposalSourceMessageId },
    );

    // 1b. Close the insight loop (Tier A of the closed-loop plan): when the
    // extraction flagged an observation, persist it as a SageInsight via
    // recordInsight — the writer the SageInsightList UI and GET
    // /api/sage/insights read from, which previously had NO caller in this
    // pipeline. At most one per turn by schema (the extractor returns a
    // single insight or null, validated at >0.7 confidence). Fire-and-forget:
    // an insight is nice-to-have and must never block or fail the turn.
    if (extracted.insight) {
      const { category, content, confidence } = extracted.insight;
      void recordInsight({
        studentId,
        category,
        content,
        invokedBy: studentId,
        conversationId,
        sourceMessageId: proposalSourceMessageId,
        confidence,
      })
        .then((result) => {
          if (result.status === "rejected") {
            logger.warn("Sage insight rejected", {
              conversationId,
              reason: result.reason,
            });
          }
        })
        .catch((err) =>
          logger.error("Failed to record Sage insight", {
            conversationId,
            error: errorForLog(err),
          }),
        );
    }

    // 2. Create proposed goal records. Sage can suggest, but a human must
    // confirm before a goal joins the student's plan/progression.
    const existingGoals = await prisma.goal.findMany({
      where: { studentId, status: { in: ["proposed", ...GOAL_PLANNING_STATUSES] } },
      select: { level: true },
    });
    existingLevels = new Set(existingGoals.map((g) => g.level));

    for (const goal of extracted.goals_found) {
      const content = goal.content.trim();
      if (!isGoalLevel(goal.level) || !content) {
        continue;
      }

      if (!existingLevels.has(goal.level)) {
        try {
          const result = await proposeGoal({
            studentId,
            level: goal.level,
            content,
            sourceMessageId: proposalSourceMessageId,
            conversationId,
            invokedBy: studentId,
          });
          await maybeCreateGoalProposalWager(result, {
            studentId,
            sourceMessageId: proposalSourceMessageId,
            now: new Date(),
          });
          if (result.status === "created" || result.status === "duplicate") {
            existingLevels.add(goal.level);
          } else {
            logger.warn("Goal proposal rejected", { level: goal.level, reason: result.reason });
          }
        } catch (err) {
          logger.error("Failed to propose goal", { level: goal.level, error: errorForLog(err) });
        }
      }
    }

    // 3. No XP/progression here. Confirmation routes award goal-setting XP
    // after the student or staff accepts the proposal.

    // 4. Update conversation stage if needed
    if (extracted.stage_complete) {
      try {
        const [updatedGoals, discovery] = await Promise.all([
          prisma.goal.findMany({
            where: { studentId, status: { in: [...GOAL_PLANNING_STATUSES] } },
            select: { level: true },
          }),
          prisma.careerDiscovery.findUnique({
            where: { studentId },
            select: { status: true },
          }),
        ]);
        const newStage = determineStage(updatedGoals, discovery?.status === "complete");
        await prisma.conversation.update({
          where: { id: conversationId },
          data: { stage: newStage },
        });
      } catch (err) {
        logger.error("Failed to update conversation stage", { error: errorForLog(err) });
      }
    }
  }

  // 5. Award review XP
  if (conversationStage === "review") {
    try {
      const reviewMsgCount = await prisma.message.count({ where: { conversationId } });
      if (reviewMsgCount >= 4) {
        const hasMonthly = existingLevels.has("monthly");
        const hasWeekly = existingLevels.has("weekly");
        if (hasMonthly || hasWeekly) {
          await awardEvent({
            studentId,
            eventType: hasMonthly && hasWeekly ? "weekly_review" : "monthly_review",
            sourceType: "conversation",
            sourceId: conversationId,
            xp: hasMonthly && hasWeekly ? 60 : 40,
            mutate: (state) => {
              if (hasMonthly && hasWeekly) recordWeeklyReview(state);
              else if (hasMonthly) recordMonthlyReview(state);
            },
            rethrowOnFailure: false,
          });
        }
      }
    } catch (err) {
      logger.error("Failed to record review XP", { error: errorForLog(err) });
    }
  }

  // 6. Extract mood scores (priority 1 — wellbeing; fire-and-forget,
  // checkin/review stages only, folded into the plan). When eligible this
  // ALWAYS runs: low mood scores feed wellbeing concerns → staff crisis
  // alerts, so this step is exempt from SAGE_POST_RESPONSE_MAX_CALLS.
  if (plan.allows("mood")) {
    plan.markRan("mood");
    const moodMessages = [...allMessages, { role: "model" as const, content: fullResponse }];
    extractMoodFromConversation(conversationId, studentId, moodMessages, moodProvider).catch((err) =>
      logger.error("Mood extraction failed", { conversationId, error: errorForLog(err) })
    );
  }

  // 7. Generate conversation title
  try {
    await generateConversationTitle(conversationId, fullResponse, conversationTitle);
  } catch (err) {
    logger.error("Failed to generate conversation title", { error: errorForLog(err) });
  }

  // Summary compaction is now handled by maybeUpdateSummary in the route
  await logAiAuditEvent({
    actorId: studentId,
    actorRole: "student",
    route: "background:chat/post-response",
    task: "sage_post_response",
    sensitivity: "student_record",
    policyDecision: postResponsePolicyDecision,
    status: "completed",
    targetId: conversationId,
    providerName: provider.name,
    providerClass,
    allowCloud: postResponseAllowCloud,
    inputChars: userMessage.length + fullResponse.length,
  });
}
