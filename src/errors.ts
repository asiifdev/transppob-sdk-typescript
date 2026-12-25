import type { ApiErrorBody, ApiErrorDetail } from "./types.js";

/**
 * Galat dari API TransPPOB (HTTP non-2xx dengan badan berbentuk {error:{code,message,...}}).
 * `code` adalah string stabil dari kontrak (mis. "insufficient_balance", "price_changed") — pakai itu untuk
 * percabangan logika, jangan mengandalkan isi `message` (bahasa manusia, bisa berubah).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;
  /** Rincian per isian yang salah, bila ada. */
  readonly details: ApiErrorDetail[];
  readonly docUrl?: string;
  /** Jeda yang diminta server (header Retry-After), dalam detik. Ada pada 429 dan sebagian 503. */
  readonly retryAfterSeconds?: number;

  constructor(status: number, body: ApiErrorBody, retryAfterSeconds?: number) {
    super(body.error.message);
    this.name = "ApiError";
    this.status = status;
    this.code = body.error.code;
    this.requestId = body.error.request_id;
    this.details = body.error.details ?? [];
    this.docUrl = body.error.doc_url;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Jawaban tidak sampai: batas waktu, DNS, atau sambungan putus. HASILNYA BELUM DIKETAHUI, permintaan bisa saja sudah
 * diproses. Ulangi dengan isi dan `reference` / `idempotencyKey` yang sama; jangan membuat yang baru.
 */
export class NetworkError extends TypeError {
  /** true bila karena batas waktu (`timeoutMs`). */
  readonly timedOut: boolean;

  constructor(cause: unknown) {
    const name = (cause as { name?: unknown } | null | undefined)?.name;
    const timedOut = name === "TimeoutError" || name === "AbortError";
    super(timedOut ? "batas waktu habis sebelum server menjawab; hasilnya belum diketahui" : "sambungan ke server gagal; hasilnya belum diketahui", { cause });
    this.name = timedOut ? "TimeoutError" : "NetworkError"; // nama lama dipertahankan untuk kode yang memeriksanya
    this.timedOut = timedOut;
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
