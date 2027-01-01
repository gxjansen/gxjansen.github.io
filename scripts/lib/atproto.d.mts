export const GUIDO_DID: string;

export class HttpError extends Error {
  constructor(url: string, status: number, statusText: string, body?: string);
  url: string;
  status: number;
  body: string;
}

export interface GetJsonOptions {
  timeoutMs?: number;
  retries?: number;
  backoffMs?: number;
  lenient?: boolean;
}

export interface ListRecordsOptions extends GetJsonOptions {
  maxPages?: number;
  onPageCap?: "throw" | "warn";
  since?: string | number;
  stopWhen?: (record: AtRecord) => boolean;
  pds?: string;
  limit?: number;
}

export interface AtRecord {
  uri: string;
  cid?: string;
  value: any;
}

export function isTransient(err: unknown): boolean;
export function parseJson(text: string, lenient?: boolean): any;
export function getJson(
  url: string | URL,
  options?: GetJsonOptions,
): Promise<any>;
export function didDocumentUrl(did: string): string;
export function resolvePds(
  did: string,
  options?: GetJsonOptions,
): Promise<string>;
export function tidMs(rkey: string): number | null;
export function listRecords(
  did: string,
  collection: string,
  options?: ListRecordsOptions,
): Promise<AtRecord[]>;
export function getRecord(
  did: string,
  collection: string,
  rkey: string,
  options?: GetJsonOptions & { pds?: string },
): Promise<any>;
export function isRecordNotFound(err: unknown): boolean;
