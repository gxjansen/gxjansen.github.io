/**
 * One-time use for solved ALTCHA challenges, shared by the newsletter signup
 * (netlify/functions/newsletter-subscribe.ts) and the AMA submit endpoint
 * (src/pages/api/ama/submit.ts).
 *
 * verifySolution() only checks that a payload is valid and unexpired, so the
 * same solution could be posted many times until it expires. Each redeemed
 * payload's hash is kept in a Netlify Blobs store; a second use is refused.
 */
import { getStore } from "@netlify/blobs";

/** Store of ALTCHA payload hashes that have already been redeemed. */
export const USED_CHALLENGES_STORE = "altcha-used-challenges";

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/**
 * Marks an ALTCHA payload as used. Returns false if it was already redeemed,
 * or if the store can't be reached (fail closed: the newsletter bomber
 * replayed one solution from several Tor exits within seconds).
 *
 * Strong consistency matters: with the default eventual consistency a read
 * can be up to 60 seconds stale, which let those replays through.
 */
export async function redeemChallenge(altcha: string): Promise<boolean> {
  try {
    const store = getStore({
      name: USED_CHALLENGES_STORE,
      consistency: "strong",
    });
    const key = await sha256Hex(altcha);
    if (await store.get(key)) return false;
    await store.set(key, new Date().toISOString());
    return true;
  } catch (error) {
    console.error(
      "ALTCHA replay check unavailable:",
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}
