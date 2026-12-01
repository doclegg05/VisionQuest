import type { Prisma } from "@prisma/client";
import { isDemoLocalOnlyRequired } from "@/lib/ai/demo-local-only";
/**
 * Shared write path for every Sage memory producer.
 *
 * Extracted from extract.ts when a second producer (staff-chat extraction)
 * and a third (deterministic operation memories) arrived: subject identity,
 * locking, dedupe, and the embedding write are identical for all three, and
 * only the *candidate source* differs. Keeping one store means a dedupe or
 * provenance fix lands for every producer at once.
 *
 * ADD-only: nothing here mutates or deletes an existing memory — the
 * consolidation cron owns decay/archival.
 *
 * Dedupe is layered:
 *   1. sourceHash pre-check (near-verbatim restatements)
 *   2. embedding-distance probe against stored rows (rephrasings)
 *   3. embedding-distance probe within the same batch
 *   4. the partial unique index SageMemory_subject_sourceHash_active_key as
 *      the race-proof backstop
 * Layers 2 and 3 exist for *model-written* candidates. Deterministic
 * producers opt out via `semanticDedupe: false` (see operation-memory.ts):
 * two different confirmed goals render to similar sentences by construction,
 * and collapsing them would silently drop real events.
 */

import { prisma, type AppTransactionClient } from "@/lib/db";
import { embedTextsWithModel, toVectorLiteral } from "@/lib/ai/embeddings";
import { TokenVault, type IdentityInput } from "@/lib/ai/deidentify";
import { DEIDENTIFY_ALLOWLIST } from "@/lib/ai/deidentify-allowlist";
import { loadIdentityInput } from "@/lib/ai/identity";
import { sourceHashFor, type MemoryCandidate } from "./schema";

/**
 * Semantic dedupe cutoff: a candidate whose embedding is within this cosine
 * distance of an existing ACTIVE memory is a rephrasing, not a new fact.
 * (0.08 distance ≈ 0.92 similarity.) Overridable via SAGE_MEMORY_DUP_DISTANCE.
 */
const DEFAULT_DUP_DISTANCE = 0.08;

export function getDupDistance(): number {
  const raw = Number.parseFloat(process.env.SAGE_MEMORY_DUP_DISTANCE ?? "");
  return Number.isFinite(raw) && raw > 0 && raw <= 1 ? raw : DEFAULT_DUP_DISTANCE;
}

export function cosineDistance(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return 1 - dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/** Postgres unique_violation — the partial unique dedupe index fired. */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

/**
 * Serializes concurrent writes for one subject, and makes them one
 * transaction. The advisory lock is taken as the transaction's first
 * statement and `fn` receives that same `tx`, so its reads and writes run on
 * the lock-holding connection and commit or roll back together.
 * `pg_advisory_xact_lock` is released at COMMIT or ROLLBACK, so a second
 * caller for the same subject waits until the first one's writes are
 * committed and visible to its own duplicate check.
 *
 * Keep network calls out of `fn`: the lock and a pooled connection are held
 * for as long as it runs. storeMemoryCandidates embeds before calling here.
 */
export async function withSubjectLock<T>(
  subjectId: string,
  fn: (tx: AppTransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${subjectId})::bigint)`;
      return fn(tx);
    },
    { timeout: 30_000 },
  );
}

export interface StoreMemoriesResult {
  stored: number;
  deduped: number;
}

export interface StoreMemoriesOptions {
  /** Durable job writes share the transaction that locks their lease. */
  transaction?: Prisma.TransactionClient;
  /** Attribution for the embedding call's token accounting. */
  usage: { studentId: string; callSite: string };
  /**
   * Run the embedding-distance dedupe probes (layers 2 and 3). Model-written
   * candidates want this; deterministic templates do not — see module header.
   */
  semanticDedupe: boolean;
}

/**
 * Substitute identifiers out of a candidate's content BEFORE it is stored.
 *
 * This is not the provider decorator and it is not reversible. A memory row is
 * replayed into every future prompt for that subject, on whichever provider is
 * configured that day, so the only way its contents can be governed is to
 * govern what goes IN. There is deliberately no vault at read time: the row
 * keeps `[STUDENT_NAME]` / `[EMAIL_1]` / `[PHONE_1]` / `[DOB_1]` /
 * `[ADDRESS_1]` for good (FERPA review memo B §2.c.4).
 *
 * What it does NOT catch, and cannot: a third party the student names in
 * passing ("my son Jayden", "my caseworker Brenda"). The app knows every name
 * in the cohort and nothing else; memo B §2.b records this as the residual,
 * and `store.deidentify.test.ts` pins the leak so closing it later is a
 * deliberate change rather than an accident.
 *
 * Fail-open: memory is best-effort everywhere in this module, and a failed
 * identity lookup must not cost a student their memory. It degrades to the
 * free-text families alone, which are what a student typed and the reason
 * this pass exists.
 */
async function pseudonymizeCandidates(
  candidates: MemoryCandidate[],
  actingStudentId: string,
): Promise<MemoryCandidate[]> {
  let identity: IdentityInput = {};
  try {
    identity = await loadIdentityInput({ studentId: actingStudentId });
  } catch {
    // Deliberately silent: a useful log payload here would have to carry a
    // student identifier, which the no-PII-in-logs rule forbids.
  }
  // freeText is on even for an empty identity — a phone number a student
  // typed is exactly what this pass is for, and needs no identity to find.
  const vault = TokenVault.fromIdentity(identity, {
    freeText: true,
    allowlist: DEIDENTIFY_ALLOWLIST,
  });
  return candidates.map((candidate) => ({
    ...candidate,
    content: vault.pseudonymize(candidate.content),
  }));
}

/**
 * The client memory reads and writes go through: a durable job's
 * transaction, the subject lock's transaction, or the app client for the
 * unlocked pre-check.
 */
type MemoryDb = Prisma.TransactionClient | AppTransactionClient | typeof prisma;

/** A candidate that passed the hash pre-check, with its embedding (null when lexical-only). */
interface PreparedCandidate {
  candidate: MemoryCandidate;
  hash: string;
  vector: number[] | null;
}

interface PreparedBatch {
  items: PreparedCandidate[];
  model: string | null;
  deduped: number;
}

/** Candidates whose source hash is not stored yet and not repeated earlier in the batch. */
async function hashFresh(db: MemoryDb, candidates: MemoryCandidate[]): Promise<{ fresh: MemoryCandidate[]; hashes: string[] }> {
  if (candidates.length === 0) return { fresh: [], hashes: [] };
  const { subjectType, subjectId } = candidates[0];
  const hashes = candidates.map((candidate) => sourceHashFor(candidate));
  const existing = await db.sageMemory.findMany({
    where: { subjectType, subjectId, sourceHash: { in: hashes }, OR: [{ validTo: null }, { suppressedByStaff: true }] },
    select: { sourceHash: true },
  });
  const seen = new Set(existing.map((row) => row.sourceHash));
  const keep = candidates.map((_, i) => {
    if (seen.has(hashes[i])) return false;
    seen.add(hashes[i]);
    return true;
  });
  return { fresh: candidates.filter((_, i) => keep[i]), hashes: hashes.filter((_, i) => keep[i]) };
}

/**
 * The hash pre-check and the embedding call, both BEFORE the subject lock.
 * On the inline path (no caller transaction) that also means before any
 * transaction opens, so none stays open across the embedding's network call.
 * On the durable path (src/lib/sage/memory/jobs.ts) the caller's admin
 * transaction is already open and holds the job row, so the embedding call
 * still runs inside it; only the subject lock comes after. The locked phase
 * repeats the hash check, so a row a concurrent writer stored in between is
 * still caught.
 */
async function prepareCandidates(
  db: MemoryDb,
  candidates: MemoryCandidate[],
  usage: StoreMemoriesOptions["usage"],
): Promise<PreparedBatch> {
  const { fresh, hashes } = await hashFresh(db, candidates);
  const deduped = candidates.length - fresh.length;
  if (fresh.length === 0) return { items: [], model: null, deduped };
  // What the embedding carries: a teacher's own memory is staff-entered;
  // every other subject (student, class, program) is written from a
  // student's chat and is a student record. Both are local-only
  // sensitivities, so under ai_cloud_policy=local_only neither reaches a
  // cloud embeddings API — declared here rather than inferred by the
  // facade, so the write path cannot drift to "system" unnoticed.
  const sensitivity = fresh[0].subjectType === "teacher" ? "staff_entered" : "student_record";
  if (isDemoLocalOnlyRequired()) {
    return { items: fresh.map((candidate, i) => ({ candidate, hash: hashes[i], vector: null })), model: null, deduped };
  }
  // Preserve the producing model even if configuration changes in flight.
  const { vectors, model } = await embedTextsWithModel(
    fresh.map((candidate) => candidate.content),
    { taskType: "RETRIEVAL_DOCUMENT", usage: { ...usage, sensitivity } },
  );
  return { items: fresh.map((candidate, i) => ({ candidate, hash: hashes[i], vector: vectors[i] })), model, deduped };
}

/** Layer 2: a rephrasing of a fact already stored for this subject. */
async function isStoredRephrasing(db: MemoryDb, item: PreparedCandidate, model: string | null): Promise<boolean> {
  if (!item.vector) return false;
  const { candidate } = item;
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM "visionquest"."SageMemory"
    WHERE "subjectType" = ${candidate.subjectType}
      AND "subjectId" = ${candidate.subjectId}
      AND ("validTo" IS NULL OR "suppressedByStaff" = true)
      AND embedding IS NOT NULL
      AND "embeddingModel" = ${model}
      AND (embedding <=> ${toVectorLiteral(item.vector)}::vector(768)) <= ${getDupDistance()}
    LIMIT 1
  `;
  return rows.length > 0;
}

/**
 * Insert one candidate inside a savepoint, so a unique violation (a writer
 * that raced past every check) rolls back only this row and leaves the
 * transaction usable. Returns false when the index refused it as a duplicate.
 */
async function insertCandidate(db: MemoryDb, item: PreparedCandidate, model: string | null): Promise<boolean> {
  const { candidate } = item;
  await db.$executeRaw`SAVEPOINT memory_candidate`;
  try {
    const row = await db.sageMemory.create({
      data: {
        subjectType: candidate.subjectType,
        subjectId: candidate.subjectId,
        kind: candidate.kind,
        content: candidate.content,
        category: candidate.category,
        confidence: candidate.confidence,
        sourceType: candidate.sourceType,
        sourceId: candidate.sourceId,
        sourceHash: item.hash,
      },
      select: { id: true },
    });
    if (item.vector) await db.$executeRaw`
      UPDATE "visionquest"."SageMemory"
      SET embedding = ${toVectorLiteral(item.vector)}::vector(768),
          "embeddingModel" = ${model}
      WHERE id = ${row.id}
    `;
    await db.$executeRaw`RELEASE SAVEPOINT memory_candidate`;
    return true;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    await db.$executeRaw`ROLLBACK TO SAVEPOINT memory_candidate`;
    await db.$executeRaw`RELEASE SAVEPOINT memory_candidate`;
    return false; // raced with a concurrent write — index did its job
  }
}

/** The locked phase: every statement on `db`, which holds the subject lock. */
async function writePrepared(db: MemoryDb, batch: PreparedBatch, semanticDedupe: boolean): Promise<StoreMemoriesResult> {
  const recheck = new Set((await hashFresh(db, batch.items.map((item) => item.candidate))).hashes);
  let deduped = batch.deduped;
  let stored = 0;
  const insertedVectors: number[][] = [];
  const dupDistance = getDupDistance();
  for (const item of batch.items) {
    const nearInBatch = item.vector !== null && insertedVectors.some((vector) => cosineDistance(vector, item.vector ?? []) <= dupDistance);
    // Layer 3 (the same fact twice in one response) is checked in memory.
    const duplicate = !recheck.has(item.hash) || (semanticDedupe && (nearInBatch || await isStoredRephrasing(db, item, batch.model)));
    if (duplicate || !(await insertCandidate(db, item, batch.model))) {
      deduped++;
      continue;
    }
    if (item.vector) insertedVectors.push(item.vector);
    stored++;
  }
  return { stored, deduped };
}

/**
 * Persist validated candidates for ONE subject. Every candidate must share
 * the same subjectType/subjectId — the advisory lock and the hash pre-check
 * are both scoped to that single subject.
 *
 * With `transaction` (the durable job path), everything runs on the
 * caller's transaction, which is already open: the identity lookup and the
 * embedding call happen inside it, and the subject lock is taken here before
 * the writes. Without it (the inline path), the identity lookup, the hash
 * pre-check and the embedding run first with no transaction open, and the
 * writes then run on one lock-holding transaction (withSubjectLock).
 *
 * Throws only on unexpected DB failure; callers decide whether that is fatal
 * (it never is, in practice — memory is best-effort everywhere).
 */
export async function storeMemoryCandidates(
  rawCandidates: MemoryCandidate[],
  { usage, semanticDedupe, transaction }: StoreMemoriesOptions,
): Promise<StoreMemoriesResult> {
  if (rawCandidates.length === 0) return { stored: 0, deduped: 0 };

  const { subjectType, subjectId } = rawCandidates[0];
  if (rawCandidates.some((c) => c.subjectType !== subjectType || c.subjectId !== subjectId)) {
    throw new Error("storeMemoryCandidates requires every candidate to share one subject");
  }

  // De-identify BEFORE the lock, the hash, the embedding and the insert, so
  // the stored row, its source hash and its vector all describe the same
  // text, and so a slow identity lookup never runs while the subject lock is
  // held. (On the durable path the caller's transaction is open regardless.)
  const candidates = await pseudonymizeCandidates(rawCandidates, usage.studentId);
  const batch = await prepareCandidates(transaction ?? prisma, candidates, usage);
  if (batch.items.length === 0) return { stored: 0, deduped: batch.deduped };

  if (transaction) {
    await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${subjectId})::bigint)`;
    return writePrepared(transaction, batch, semanticDedupe);
  }
  return withSubjectLock(subjectId, (tx) => writePrepared(tx, batch, semanticDedupe));
}
