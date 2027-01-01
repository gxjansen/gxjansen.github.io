import { timingSafeEqual } from "node:crypto";

/**
 * Compares two secrets without leaking, through response timing, how many
 * leading characters match. Different lengths return false straight away
 * (timingSafeEqual throws on them); that only reveals the length.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
