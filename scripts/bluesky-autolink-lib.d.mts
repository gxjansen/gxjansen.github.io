export function slugFromUrl(raw: string): string | null;
export function linkedUrls(record: unknown): string[];
export interface FeedPost {
  uri: string;
  record: { createdAt?: string; [k: string]: unknown };
}
export function matchAnnouncements(
  posts: FeedPost[],
  wanted: Set<string>,
): Map<string, { uri: string; createdAt: string }>;
export function hasBlueskyUri(source: string): boolean;
export function isDraft(source: string): boolean;
export function addBlueskyUri(source: string, atUri: string): string;
