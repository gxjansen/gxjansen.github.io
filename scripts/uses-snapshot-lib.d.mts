export interface SnapshotRecord {
  uri: string;
  value: Record<string, unknown>;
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
