export const BASELINE_SCHEMA: string;

export function engineCompatible(
  baselineEngineVersion: string | null | undefined,
  currentVersion: string
): boolean;

export function buildBaseline(
  report: { engine?: { version?: string | null; contract?: string | null }; findings?: Array<Record<string, unknown>> },
  options?: { createdAt?: string; configDigest?: string }
): {
  schema: string;
  createdAt: string;
  engine: { version: string | null; contract: string | null };
  configDigest?: string;
  findings: Record<string, Record<string, unknown>>;
};

export type BaselineCounts = {
  newRegressions: number;
  fixed: number;
  persisting: number;
  newUnknown: number;
  newFindings: number;
  resolved: number;
};

export function compareWithBaseline(
  report: { findings?: Array<{ signature: string; status: string }> },
  baseline: { findings?: Record<string, { status: string }> }
): {
  counts: BaselineCounts;
  regressions: string[];
  fixed: string[];
  newUnknown: string[];
};
