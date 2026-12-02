/**
 * Record types with no probed table (RH1). The database test cannot check
 * them, so every role that holds any grant on one must name the finding that
 * says so. table.test.ts checks this map against the table and the model.
 */
import type { FindingId } from "./findings";
import type { RecordType, Role } from "./vocabulary";

export const UNPROBED_RECORD_FINDINGS: {
  readonly [T in RecordType]?: { readonly [R in Role]?: FindingId };
} = {
  progressCounts: { student: "P34", teacher: "P34", admin: "P34", coordinator: "P5", program_coordinator: "P5" },
  regionReports: { admin: "P34", coordinator: "P34", program_coordinator: "P34" },
};
