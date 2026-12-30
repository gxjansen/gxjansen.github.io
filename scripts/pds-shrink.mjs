// Shrink guard shared by the build-time PDS loader (src/lib/pds/loader.ts)
// and the daily fingerprint refresh (scripts/pds-fingerprints.mjs). Pure, so
// src/lib/pds/__tests__ covers it.
//
// A collection that suddenly reads as empty, or loses most of its records, is
// far more often a read problem (records moved into a private space, a PDS
// migration, an app bug) than an intentional delete. Both callers keep the
// last good copy and warn instead of publishing the drop. ALLOW_SHRINK=1 (or
// the loader's per-collection `allowShrink` option) lets a real delete through.

/** Below this many records, only a drop to zero counts as suspicious. */
export const SHRINK_MIN_RECORDS = 10;

/**
 * True when going from `before` to `after` records looks like a failed read:
 * any drop to zero, or losing more than half of at least SHRINK_MIN_RECORDS.
 */
export function isSuspiciousShrink(before, after) {
  if (!(before > 0)) return false;
  if (after === 0) return true;
  return before >= SHRINK_MIN_RECORDS && after < before / 2;
}

/** ALLOW_SHRINK=1 in the environment accepts every drop. */
export function allowShrinkFromEnv(env = process.env) {
  return env.ALLOW_SHRINK === "1";
}

/**
 * Merge a fresh set of fingerprints over the current one. A collection whose
 * record count dropped suspiciously keeps its old entry, so the daily run
 * opens no PR (and no deploy) for it; each such case gets a warning line.
 * Moving an entry's `since` cutoff forward can look like a drop too: refresh
 * it once with ALLOW_SHRINK=1.
 */
export function guardFingerprints(current, next, { allowShrink = false } = {}) {
  const fingerprints = {};
  const warnings = [];
  for (const [collection, fresh] of Object.entries(next)) {
    const prev = current[collection];
    if (
      !allowShrink &&
      prev &&
      isSuspiciousShrink(prev.records, fresh.records)
    ) {
      fingerprints[collection] = prev;
      warnings.push(
        `${collection}: ${prev.records} -> ${fresh.records} records. ` +
          `Kept the old fingerprint. Check the records on the PDS; ` +
          `rerun with ALLOW_SHRINK=1 if they were removed on purpose.`,
      );
    } else {
      fingerprints[collection] = fresh;
    }
  }
  return { fingerprints, warnings };
}
