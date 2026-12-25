import { ApiError, NetworkError, UnexpectedResponseError } from "./errors.js";
import type {
  ApiErrorBody,
  Balance,
  CatalogChanges,
  CatalogTree,
  CategoryList,
  CategoryOfferListParams,
  CheckData,
  CreateCheckInput,
  CreateOrderInput,
  CreateQuoteInput,
  CreateTopupInput,
  CreateTransactionInput,
  CreateWebhookEndpointInput,
  DailySummary,
  DataOfferListParams,
  GameOfferListParams,
  ListMeta,
  MovementListParams,
  MovementList,
  NodeList,
  Offer,
  OfferList,
  OfferListParams,
  Order,
  Product,
  ProductList,
  Quote,
  ResolveRequest,
  ResolveResult,
  Topup,
  TopupReport,
  Transaction,
  TransactionReport,
  UpdateWebhookEndpointInput,
  ValidationInput,
  ValidationResult,
  WebhookAttempt,
  WebhookDelivery,
  WebhookEndpoint,
  WebhookEndpointCreated,
  WebhookSecretRotation,
  WebhookTestEvent,
  Complaint,
  ComplaintItemResult,
  ComplaintStatus,
  CreateComplaintInput,
} from "./types.js";

export type ClientOptions = {
  /** Baku: "https://api.transppob.asia/v1". Ganti untuk sandbox lokal/pengujian. */
  baseUrl?: string;
  /** Untuk pengujian: ganti implementasi fetch (mis. mock). Baku: fetch global. */
  fetchImpl?: typeof fetch;
  /** Batas waktu per permintaan dalam milidetik. Baku: 30000 (30 dtk). */
  timeoutMs?: number;
};

const DEFAULT_BASE_URL = "https://api.transppob.asia/v1";
const DEFAULT_TIMEOUT_MS = 30_000;

type Query = Record<string, string | number | boolean | undefined>;

function toQuery(params?: Query): string {
  if (!params) return "";
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

type RequestOpts = {
  query?: Query;
  body?: unknown;
  /** Header `Idempotency-Key`, wajib di beberapa endpoint (lihat masing-masing metode). */
  idempotencyKey?: string;
  /** Header `If-None-Match`, untuk endpoint katalog yang mendukung cache ETag. */
  ifNoneMatch?: string;
};

type ReportParams = { from?: string; to?: string; format?: "json" | "csv"; status?: string; category?: string; product?: string; limit?: number; cursor?: string };

/** Client resmi TransPPOB API. Satu kunci API = satu environment (sandbox atau live), ditentukan prefix kunci. */
export class TransPPOBClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(apiKey: string, options: ClientOptions = {}) {
    if (!apiKey) throw new Error("TransPPOBClient: apiKey wajib diisi");
    this.apiKey = apiKey;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  private async request<T>(method: string, path: string, opts: RequestOpts = {}): Promise<T> {
    const url = `${this.baseUrl}${path}${toQuery(opts.query)}`;
    const headers: Record<string, string> = { Authorization: `Bearer ${this.apiKey}` };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
    if (opts.ifNoneMatch) headers["If-None-Match"] = opts.ifNoneMatch;

    const body = opts.body !== undefined ? JSON.stringify(opts.body) : undefined;
    let res: Response;
    let text: string;
    try {
      res = await this.fetchImpl(url, { method, headers, body, signal: AbortSignal.timeout(this.timeoutMs) });
      text = res.status === 204 || res.status === 304 ? "" : await res.text(); // sambungan juga bisa putus saat membaca isi
    } catch (cause) {
      throw new NetworkError(cause);
    }

    // 304 (ETag katalog cocok) tak punya badan untuk diuraikan — pemanggil memakai salinan tersimpannya.
    if (res.status === 204 || res.status === 304) return undefined as T;

    const contentType = res.headers.get("content-type") ?? "";

    if (contentType.includes("text/csv")) {
      if (!res.ok) throw new UnexpectedResponseError(res.status, text);
      return text as unknown as T;
    }

    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      throw new UnexpectedResponseError(res.status, text);
    }

    if (!res.ok) {
      if (isApiErrorBody(parsed)) throw new ApiError(res.status, parsed, retryAfter(res.headers.get("retry-after")));
      throw new UnexpectedResponseError(res.status, text);
    }
    if (typeof parsed === "object" && parsed !== null) {
      const etag = res.headers.get("etag");
      if (etag) (parsed as { etag?: string }).etag = etag;
      if (res.headers.get("idempotent-replayed") === "true") (parsed as { replayed?: boolean }).replayed = true;
    }
    return parsed as T;
  }

  readonly catalog = {
    /** `GET /catalog` (alias `/catalog/tree`) — seluruh pohon katalog 5 level dengan harga jual merchant. */
    getRoot: (params?: { category?: string; depth?: number }, ifNoneMatch?: string): Promise<CatalogTree> =>
      this.request("GET", "/catalog", { query: params, ifNoneMatch }),
    getTree: (params?: { category?: string; depth?: number }, ifNoneMatch?: string): Promise<CatalogTree> =>
      this.request("GET", "/catalog/tree", { query: params, ifNoneMatch }),
    listCategories: (): Promise<CategoryList> => this.request("GET", "/catalog/categories"),
    listGroups: (category: string, params?: { q?: string; limit?: number; cursor?: string }): Promise<NodeList> =>
      this.request("GET", `/catalog/categories/${encodeURIComponent(category)}/groups`, { query: params }),
    listProviders: (category: string, params?: { group?: string; q?: string; limit?: number; cursor?: string }): Promise<NodeList> =>
      this.request("GET", `/catalog/categories/${encodeURIComponent(category)}/providers`, { query: params }),
    listVariants: (providerId: string, params?: { q?: string; limit?: number; cursor?: string }): Promise<NodeList> =>
      this.request("GET", `/catalog/providers/${encodeURIComponent(providerId)}/variants`, { query: params }),
    listVariantProducts: (
      variantId: string,
      params?: { available?: boolean; q?: string; sort?: string; limit?: number; cursor?: string },
    ): Promise<ProductList> => this.request("GET", `/catalog/variants/${encodeURIComponent(variantId)}/products`, { query: params }),
    /** `GET /catalog/products?q=...` — cara mencari `product_code` untuk dipakai di orders.create. */
    searchProducts: (
      q: string,
      params?: { category?: string; group?: string; provider?: string; variant?: string; available?: boolean; facets?: boolean; sort?: string; limit?: number; cursor?: string },
    ): Promise<ProductList> => this.request("GET", "/catalog/products", { query: { q, ...params } }),
    getProduct: (code: string): Promise<{ data: Product; meta?: ListMeta }> => this.request("GET", `/catalog/products/${encodeURIComponent(code)}`),
    /** Mendeteksi provider dari nomor pelanggan (mis. prefiks nomor telepon) pada satu kategori. */
    resolve: (params: ResolveRequest): Promise<ResolveResult> => this.request("GET", "/catalog/resolve", { query: params as Query }),
    resolvePost: (input: ResolveRequest): Promise<ResolveResult> => this.request("POST", "/catalog/resolve", { body: input }),
    listChanges: (sinceVersion: number, params?: { limit?: number; cursor?: string }): Promise<CatalogChanges> =>
      this.request("GET", "/catalog/changes", { query: { since_version: sinceVersion, ...params } }),
  };

  /** Penawaran katalog terstruktur Tahap 4 (inti bersama + endpoint modular per kategori). */
  readonly offers = {
    list: (params?: OfferListParams, ifNoneMatch?: string): Promise<OfferList> =>
      this.request("GET", "/offers", { query: params as Query, ifNoneMatch }),
    get: (code: string, ifNoneMatch?: string): Promise<{ data: Offer; meta?: ListMeta; etag?: string }> =>
      this.request("GET", `/offers/${encodeURIComponent(code)}`, { ifNoneMatch }),
    pulsa: (params?: CategoryOfferListParams, ifNoneMatch?: string): Promise<OfferList> =>
      this.request("GET", "/pulsa/offers", { query: params as Query, ifNoneMatch }),
    data: (params?: DataOfferListParams, ifNoneMatch?: string): Promise<OfferList> =>
      this.request("GET", "/data/offers", { query: params as Query, ifNoneMatch }),
    voiceSms: (params?: CategoryOfferListParams, ifNoneMatch?: string): Promise<OfferList> =>
      this.request("GET", "/voice-sms/offers", { query: params as Query, ifNoneMatch }),
    games: (params?: GameOfferListParams, ifNoneMatch?: string): Promise<OfferList> =>
      this.request("GET", "/games/offers", { query: params as Query, ifNoneMatch }),
    giftVouchers: (params?: CategoryOfferListParams, ifNoneMatch?: string): Promise<OfferList> =>
      this.request("GET", "/gift-vouchers/offers", { query: params as Query, ifNoneMatch }),
    tv: (params?: CategoryOfferListParams, ifNoneMatch?: string): Promise<OfferList> =>
      this.request("GET", "/tv/offers", { query: params as Query, ifNoneMatch }),
    bills: (params?: CategoryOfferListParams, ifNoneMatch?: string): Promise<OfferList> =>
      this.request("GET", "/bills/offers", { query: params as Query, ifNoneMatch }),
    checks: (params?: CategoryOfferListParams, ifNoneMatch?: string): Promise<OfferList> =>
      this.request("GET", "/checks/offers", { query: params as Query, ifNoneMatch }),
  };

  readonly quotes = {
    /** Cek tagihan pascabayar; harga dikunci sampai `expires_at`. Wajib `idempotencyKey`. */
    create: (input: CreateQuoteInput, idempotencyKey: string): Promise<{ data: Quote }> => this.request("POST", "/quotes", { body: input, idempotencyKey }),
    get: (id: string): Promise<{ data: Quote }> => this.request("GET", `/quotes/${encodeURIComponent(id)}`),
  };

  readonly validations = {
    /** Cek nama pelanggan (mis. PLN) sebelum membeli. Tidak mengunci harga, tanpa Idempotency-Key. */
    create: (input: ValidationInput): Promise<{ data: ValidationResult }> => this.request("POST", "/validations", { body: input }),
  };

  /** `POST /orders` lalu `GET /orders/{id}` dan `POST /orders/{id}/confirm` — satu bentuk untuk prabayar & pascabayar. */
  readonly orders = {
    /**
     * Aman diulang dengan `reference` dan isi yang sama: jawabannya pesanan semula dengan `replayed: true`, tanpa pembelian
     * baru. Bila jawaban tidak sampai (`NetworkError`, `UnexpectedResponseError`, HTTP 5xx), ulangi persis seperti itu.
     */
    create: (input: CreateOrderInput): Promise<{ data: Order; replayed?: boolean }> => this.request("POST", "/orders", { body: input }),
    /** Pesanan milik satu `reference`: 0 atau 1 isi. Kosong = reference itu belum menghasilkan pesanan. */
    findByReference: (reference: string): Promise<{ data: Order[] }> => this.request("GET", "/orders", { query: { reference } }),
    get: (id: string): Promise<{ data: Order }> => this.request("GET", `/orders/${encodeURIComponent(id)}`),
    confirm: (id: string): Promise<{ data: Order }> => this.request("POST", `/orders/${encodeURIComponent(id)}/confirm`),
  };

  /** `POST /checks` dan `GET /checks/{id}` — cek identitas (nickname game, akun e-wallet, pelanggan PLN, tagihan). */
  readonly checks = {
    /** Isi `reference` atau `idempotencyKey` (salah satu wajib). */
    create: (input: CreateCheckInput, idempotencyKey?: string): Promise<{ data: CheckData; replayed?: boolean }> =>
      this.request("POST", "/checks", { body: input, idempotencyKey }),
    get: (id: string): Promise<{ data: CheckData }> => this.request("GET", `/checks/${encodeURIComponent(id)}`),
  };

  readonly transactions = {
    /** Kontrol penuh: isi salah satu dari {product_code,customer_inputs} atau {quote_id}. Kebanyakan integrasi cukup pakai `orders`. Wajib `idempotencyKey`. */
    create: (input: CreateTransactionInput, idempotencyKey: string): Promise<{ data: Transaction; replayed?: boolean }> =>
      this.request("POST", "/transactions", { body: input, idempotencyKey }),
    list: (
      params?: { status?: string; reference?: string; from?: string; to?: string; limit?: number; cursor?: string },
    ): Promise<{ data: Transaction[]; meta?: ListMeta }> => this.request("GET", "/transactions", { query: params }),
    get: (id: string): Promise<{ data: Transaction }> => this.request("GET", `/transactions/${encodeURIComponent(id)}`),
  };

  /** Wajib diintegrasikan: ajukan pada hari yang sama bila produk bermasalah. */
  readonly complaints = {
    create: (input: CreateComplaintInput): Promise<{ data: ComplaintItemResult[] }> => this.request("POST", "/complaints", { body: input }),
    list: (
      params?: { status?: "open" | ComplaintStatus; transaction_id?: string; limit?: number; cursor?: string },
    ): Promise<{ data: Complaint[]; meta?: ListMeta }> => this.request("GET", "/complaints", { query: params }),
    confirmDelivered: (id: string): Promise<{ data: Complaint }> =>
      this.request("POST", `/complaints/${encodeURIComponent(id)}/confirm-delivered`),
  };

  readonly balance = {
    get: (): Promise<{ data: Balance }> => this.request("GET", "/balance"),
    /** `format: "csv"` mengembalikan string CSV mentah, bukan objek. */
    listMovements: <P extends MovementListParams = MovementListParams>(params?: P): Promise<P extends { format: "csv" } ? string : MovementList> =>
      this.request("GET", "/balance/movements", { query: params }),
  };

  readonly reports = {
    /** `format: "csv"` mengembalikan string CSV mentah, bukan objek. */
    transactions: (params?: ReportParams): Promise<TransactionReport | string> => this.request("GET", "/reports/transactions", { query: params }),
    topups: (params?: ReportParams): Promise<TopupReport | string> => this.request("GET", "/reports/topups", { query: params }),
    dailySummary: (params?: Omit<ReportParams, "status" | "category" | "product">): Promise<DailySummary | string> =>
      this.request("GET", "/reports/summary", { query: params }),
  };

  readonly topups = {
    create: (input: CreateTopupInput, idempotencyKey: string): Promise<{ data: Topup }> => this.request("POST", "/topups", { body: input, idempotencyKey }),
    list: (params?: { status?: string; limit?: number; cursor?: string }): Promise<{ data: Topup[]; next_cursor?: string | null }> =>
      this.request("GET", "/topups", { query: params }),
    get: (id: string): Promise<{ data: Topup }> => this.request("GET", `/topups/${encodeURIComponent(id)}`),
    /** Membatalkan tagihan yang masih `pending`. Jangan dipakai bila sudah mentransfer. */
    cancel: (id: string): Promise<{ data: Topup }> => this.request("POST", `/topups/${encodeURIComponent(id)}/cancel`),
    reportPayment: (id: string): Promise<{ data: Topup }> => this.request("POST", `/topups/${encodeURIComponent(id)}/payment-report`),
  };

  readonly webhookEndpoints = {
    list: (): Promise<{ data: WebhookEndpoint[] }> => this.request("GET", "/webhook-endpoints"),
    /** Secret hanya tampil pada respons pertama (201) — simpan segera, tak bisa dilihat ulang. Wajib `idempotencyKey`. */
    create: (input: CreateWebhookEndpointInput, idempotencyKey: string): Promise<{ data: WebhookEndpoint | WebhookEndpointCreated }> =>
      this.request("POST", "/webhook-endpoints", { body: input, idempotencyKey }),
    get: (id: string): Promise<{ data: WebhookEndpoint }> => this.request("GET", `/webhook-endpoints/${encodeURIComponent(id)}`),
    update: (id: string, input: UpdateWebhookEndpointInput): Promise<{ data: WebhookEndpoint }> =>
      this.request("PATCH", `/webhook-endpoints/${encodeURIComponent(id)}`, { body: input }),
    delete: (id: string): Promise<void> => this.request("DELETE", `/webhook-endpoints/${encodeURIComponent(id)}`),
    /** Secret baru hanya tampil sekali; secret lama tetap berlaku 24 jam. Wajib `idempotencyKey`. */
    rotateSecret: (id: string, idempotencyKey: string): Promise<{ data: WebhookSecretRotation }> =>
      this.request("POST", `/webhook-endpoints/${encodeURIComponent(id)}/rotate-secret`, { idempotencyKey }),
    test: (id: string, idempotencyKey: string): Promise<{ data: WebhookTestEvent }> =>
      this.request("POST", `/webhook-endpoints/${encodeURIComponent(id)}/test`, { idempotencyKey }),
    /** Kirim ulang semua kiriman yang gagal permanen (baku 7 hari terakhir). Ulangi selama `has_more` true. */
    resendFailed: (id: string, input?: { since?: string }): Promise<{ data: { queued: number; has_more: boolean } }> =>
      this.request("POST", `/webhook-endpoints/${encodeURIComponent(id)}/resend-failed`, { body: input ?? {} }),
  };

  readonly webhookDeliveries = {
    list: (params?: { limit?: number }): Promise<{ data: WebhookDelivery[] }> => this.request("GET", "/webhook-deliveries", { query: params }),
    listAttempts: (id: string): Promise<{ data: WebhookAttempt[] }> => this.request("GET", `/webhook-deliveries/${encodeURIComponent(id)}/attempts`),
    resend: (id: string): Promise<{ data: { id: string; status: "pending" } }> => this.request("POST", `/webhook-deliveries/${encodeURIComponent(id)}/resend`),
  };
}

/** Header Retry-After dalam detik; bentuk tanggal ikut dihitung. */
function retryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = /^\d+$/.test(value.trim()) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isFinite(seconds) ? Math.max(0, seconds) : undefined;
}

function isApiErrorBody(v: unknown): v is ApiErrorBody {
  return typeof v === "object" && v !== null && "error" in v && typeof (v as ApiErrorBody).error?.code === "string";
}
