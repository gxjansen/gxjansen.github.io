export { isTransient } from "./atproto.mjs";

export const DOCUMENT_COLLECTION: "site.standard.document";
export const MAX_TEXT_CONTENT: number;

export interface ParsedPost {
  slug: string;
  title: string | null;
  pubDate: string | null;
  updatedDate: string | null;
  description: string | null;
  blueskyUri: string | null;
  isDraft: boolean;
  tags: string[];
  textContent: string;
}

export interface BskyPostRef {
  uri: string;
  cid: string;
}

export interface DocumentRecord {
  $type: "site.standard.document";
  site: string;
  title: string | null;
  path: string;
  publishedAt: string;
  textContent: string;
  description?: string;
  updatedAt?: string;
  tags?: string[];
  bskyPostRef?: BskyPostRef;
}

export interface ListedRecord {
  uri: string;
  cid?: string;
  value: Partial<DocumentRecord> & Record<string, unknown>;
}

export interface RecordIndex {
  byRkey: Map<string, ListedRecord>;
  byPath: Map<string, ListedRecord>;
}

export function parsePost(slug: string, source: string): ParsedPost | null;
export function postPath(slug: string): string;
export function buildRecord(
  post: Pick<
    ParsedPost,
    | "slug"
    | "title"
    | "pubDate"
    | "updatedDate"
    | "description"
    | "tags"
    | "textContent"
  >,
  publicationUri: string,
): DocumentRecord;
export function resolveBskyPostRef(
  post: { slug: string; blueskyUri?: string | null },
  existingRef: BskyPostRef | undefined,
  deps: {
    toAtUri: (uri: string) => Promise<string | null>;
    fetchCid: (atUri: string) => Promise<string | null>;
    warn?: (message: string) => void;
  },
): Promise<BskyPostRef | undefined>;
export function rkeyOf(uri: string): string;
export function indexRecords(records: ListedRecord[]): RecordIndex;
export function matchExisting(
  index: RecordIndex,
  rkey: string,
  path: string,
): {
  current: ListedRecord | undefined;
  previous: ListedRecord | undefined;
  existing: ListedRecord | undefined;
};
export function sameRecord(
  value: Partial<DocumentRecord>,
  record: DocumentRecord,
): boolean;
export function rkeysToDelete(
  byRkey: Map<string, unknown>,
  publishedRkeys: Set<string>,
  keep?: Set<string>,
): string[];
export function isRejection(err: unknown): boolean;
