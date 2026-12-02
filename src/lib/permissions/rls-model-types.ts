/**
 * Types and building blocks of the RLS model (rls-model.ts and
 * rls-model-relations.ts), RH1.
 */
import type { ModelName } from "./records";
import type { RlsOnlyGrant } from "./rls-grants";
import { NONE, type Grant, type Role } from "./vocabulary";

export type RlsGrant = Grant | RlsOnlyGrant;
export type RlsCell = readonly RlsGrant[];

export const DB_ACTIONS = ["read", "create", "update", "delete"] as const;
export type DbAction = (typeof DB_ACTIONS)[number];

export interface RlsRoleRules {
  readonly read: RlsCell;
  readonly create: RlsCell;
  readonly updateUsing: RlsCell;
  readonly updateCheck: RlsCell;
  readonly delete: RlsCell;
}

export type RlsRules = { readonly [R in Role]: RlsRoleRules };

/** Which actions the database test tries for a shape. Reads always. */
export type ProbedWrites = "none" | "update" | "create-update" | "create-update-delete";

export interface RlsShape {
  readonly probe: ModelName;
  readonly writes: ProbedWrites;
  readonly rules: RlsRules;
}

export function same(cell: RlsCell, writes: RlsCell = cell): RlsRoleRules {
  return { read: cell, create: writes, updateUsing: writes, updateCheck: writes, delete: writes };
}

export function readOnly(cell: RlsCell): RlsRoleRules {
  return same(cell, NONE);
}

export const NO_ACCESS = same(NONE);

