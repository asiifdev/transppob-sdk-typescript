import type { ApiErrorBody } from "./types.js";

/**
 * Galat dari API TransPPOB (HTTP non-2xx dengan badan berbentuk {error:{code,message,...}}).
 * `code` adalah string stabil dari kontrak (mis. "insufficient_balance", "price_changed") — pakai itu untuk
 * percabangan logika, jangan mengandalkan isi `message` (bahasa manusia, bisa berubah).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;
  readonly details: unknown[];
  readonly docUrl?: string;

  constructor(status: number, body: ApiErrorBody) {
    super(body.error.message);
    this.name = "ApiError";
    this.status = status;
    this.code = body.error.code;
    this.requestId = body.error.request_id;
    this.details = body.error.details ?? [];
    this.docUrl = body.error.doc_url;
  }
}

/** Dilempar saat respons tidak bisa diuraikan sebagai JSON {error:...} yang valid (bukan galat API biasa). */
export class UnexpectedResponseError extends Error {
  readonly status: number;
  readonly bodyText: string;

  constructor(status: number, bodyText: string) {
    super(`respons tak terduga (HTTP ${status}), bukan badan galat API yang dikenal`);
    this.name = "UnexpectedResponseError";
    this.status = status;
    this.bodyText = bodyText;
  }
}
