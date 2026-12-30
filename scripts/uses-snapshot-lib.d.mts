/** The uses.at catalog thing resolved for an item (see uses-resolve-lib.mjs). */
export interface ResolvedThing {
  id: string;
  name: string;
  url?: string;
  /** File name in src/assets/images/uses/things/. */
  iconFile?: string;
  /** The img.uses.at URL the file came from; a new URL means a new download. */
  iconUrl?: string;
}
export interface SnapshotRecord {
  uri: string;
  /** The record's cid on the PDS. Absent in snapshots from before the resolve step. */
  cid?: string;
  value: Record<string, unknown>;
  thing?: ResolvedThing;
  resolvedAt?: string;
  /** The record cid `thing` was resolved for. */
  resolvedCid?: string;
  /** First record image, file name relative to src/assets/images/uses/. */
  photoFile?: string;
}
export interface UsesSnapshot {
  did: string;
  items: SnapshotRecord[];
  profile: SnapshotRecord | null;
}
export function sortByRkey<T extends { uri: string }>(records: T[]): T[];
export function validateSnapshot(snapshot: UsesSnapshot): string[];
export function shrinkError(
  prev: { items: unknown[]; profile?: unknown },
  next: { items: unknown[]; profile?: unknown },
): string | null;
export function isVague(value: Record<string, unknown>): boolean;
export function redactVague<V extends Record<string, unknown>>(value: V): V;
