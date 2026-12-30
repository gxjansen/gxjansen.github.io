export interface Fingerprint {
  since?: string;
  records: number;
  sha256: string;
}

export const SHRINK_MIN_RECORDS: number;
export function isSuspiciousShrink(before: number, after: number): boolean;
export function allowShrinkFromEnv(
  env?: Record<string, string | undefined>,
): boolean;
export function guardFingerprints(
  current: Record<string, Fingerprint>,
  next: Record<string, Fingerprint>,
  options?: { allowShrink?: boolean },
): { fingerprints: Record<string, Fingerprint>; warnings: string[] };
