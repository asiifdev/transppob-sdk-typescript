// Tipe yang dipakai SDK ini, sejalan dengan openapi/openapi.yaml (sumber kebenaran kontrak).
// Mencakup permukaan kontrak publik secara penuh; bidang baru di kontrak tidak memutus ini (lihat ApiErrorBody).

export type Money = { amount: number; currency: "IDR" };

export type ListMeta = {
  request_id?: string;
  next_cursor?: string | null;
  catalog_version?: number;
  as_of?: string;
  max_age_seconds?: number;
  facets?: Record<string, unknown>;
};

export type Icon = { url: string; kind: "svg" | "png" | "webp" | "initials"; fallback: string };

export type NodeKind = "category" | "group" | "provider" | "variant";

export type Node = {
  id: string;
  kind: NodeKind;
  slug: string;
  name: string;
  is_implicit: boolean;
  icon: Icon;
  available: boolean;
  next_level: "groups" | "providers" | "variants" | "products";
  children_href?: string;
  path: Array<{ kind?: string; slug?: string; is_implicit?: boolean }>;
};

export type Category = Node & {
  flow: "direct_topup" | "validate_then_topup" | "inquiry_pay" | "voucher_delivery" | "check";
  payment_type: "prepaid" | "postpaid";
  levels?: Record<string, "required" | "optional" | "implicit">;
  auto_detect?: string | null;
  input_schema: Record<string, unknown>;
  result_fields?: string[];
};

export type Product = {
  code: string;
  name: string;
  kind: "product";
  denomination?: number | null;
  price: Money;
  available: boolean;
  unavailable_reason?: "cut_off" | "out_of_stock" | "temporarily_unavailable" | "disabled" | null;
  cut_off?: { start: string; end: string; tz: string } | null;
  flow: string;
  payment_type: string;
  input_schema: Record<string, unknown>;
  icon: Icon;
  path: Array<Record<string, unknown>>;
};

/** Node grup/provider/varian (dengan children) atau produk (daun). */
export type TreeNode = (Node & { children?: TreeNode[] }) | Product;

export type CatalogTreeEntry = Category & { children?: TreeNode[] };

export type CatalogTree = {
  /** Kirim sebagai `ifNoneMatch` pada panggilan berikutnya. */
  etag?: string; data: CatalogTreeEntry[]; meta?: ListMeta };

export type NodeList = { data: Node[]; meta?: ListMeta };
export type CategoryList = { data: Category[]; meta?: ListMeta };
export type ProductList = { data: Product[]; meta?: ListMeta };

export type OfferType =
  | "nominal_topup"
  | "data_pack"
  | "voice_sms_pack"
  | "game_item"
  | "app_item"
  | "gift_voucher"
  | "tv_package"
  | "service"
  | "validity_extension"
  | "other"
  | (string & {});

export type OfferBrand = { slug: string; name: string; kind: string };

export type OfferNominalSpec = {
  face_value: number;
  currency: string;
  admin_fee: number;
  fee_model: string;
};

export type OfferDataComponent = {
  seq: number;
  kind: string;
  unlimited: boolean;
  amount_value?: number;
  amount_unit?: string;
  amount_kb?: number;
  app_slug?: string;
  app_name?: string;
};

export type OfferDataPackSpec = {
  family_slug?: string;
  family_name?: string;
  zone_slug?: string;
  zone_name?: string;
  network_gen?: string;
  validity_kind: string;
  validity_value?: number;
  validity_unit?: string;
  validity_minutes?: number;
  quota_total_kb: number;
  quota_main_kb: number;
  has_unlimited: boolean;
  voice_minutes?: number;
  voice_unlimited?: boolean;
  voice_scope?: string;
  sms_count?: number;
  components: OfferDataComponent[];
};

export type OfferVoiceSMSSpec = {
  family_slug?: string;
  family_name?: string;
  zone_slug?: string;
  zone_name?: string;
  voice_minutes?: number;
  voice_unlimited: boolean;
  voice_scope?: string;
  sms_count?: number;
  validity_value?: number;
  validity_unit?: string;
  validity_minutes?: number;
};

export type OfferGameItemSpec = {
  item_kind: string;
  currency_slug?: string;
  currency_label?: string;
  qty?: number;
  bonus_qty: number;
  server_region_slug?: string;
  server_region_name?: string;
  cycles?: number;
  platform?: string;
  validity_value?: number;
  validity_unit?: string;
  validity_minutes?: number;
  face_value?: number;
  face_currency?: string;
};

export type OfferGiftVoucherSpec = {
  face_value: number;
  currency: string;
  store_region_slug?: string;
  store_region_name?: string;
};

export type OfferTVPackageSpec = {
  package_name: string;
  device_tier?: string;
  duration_value?: number;
  duration_unit?: string;
  duration_minutes?: number;
};

export type OfferServiceSpec = {
  service_kind: string;
  area?: string;
};

export type OfferValidityExtensionSpec = {
  duration_value: number;
  duration_unit: string;
  duration_minutes?: number;
};

export type Offer = {
  code: string;
  name: string;
  description?: string;
  category: string;
  payment_type: "prepaid" | "postpaid";
  offer_type: OfferType;
  brand: OfferBrand;
  price: Money;
  available: boolean;
  reason?: string | null;
  /** JSON Schema untuk `customer_inputs` penawaran ini. */
  input_schema?: Record<string, unknown>;
  nominal?: OfferNominalSpec;
  data_pack?: OfferDataPackSpec;
  voice_sms?: OfferVoiceSMSSpec;
  game_item?: OfferGameItemSpec;
  app_item?: OfferGameItemSpec;
  gift_voucher?: OfferGiftVoucherSpec;
  tv_package?: OfferTVPackageSpec;
  service?: OfferServiceSpec;
  validity_extension?: OfferValidityExtensionSpec;
};

export type OfferList = {
  /** Kirim sebagai `ifNoneMatch` pada panggilan berikutnya. */
  etag?: string; data: Offer[]; meta?: ListMeta };

export type OfferListParams = {
  q?: string;
  category?: string;
  brand?: string;
  type?: OfferType;
  min_price?: number;
  max_price?: number;
  cursor?: string;
  limit?: number;
};

export type CategoryOfferListParams = {
  q?: string;
  brand?: string;
  min_price?: number;
  max_price?: number;
  cursor?: string;
  limit?: number;
};

export type DataOfferListParams = CategoryOfferListParams & {
  min_quota_mb?: number;
  max_quota_mb?: number;
  min_validity_days?: number;
  network_gen?: string;
  zone?: string;
};

export type GameOfferListParams = CategoryOfferListParams & {
  currency?: string;
  server_region?: string;
  item_kind?: string;
};

export type ResolveRequest = {
  category: string;
  provider?: string;
  variant?: string;
  denomination?: number;
  customer_no?: string;
  code?: string;
  q?: string;
};

export type ResolveResult = {
  data?: {
    category?: string;
    detection: { method: "filter" | "msisdn_prefix"; status: "matched" | "no_match" | "unavailable"; note?: string };
    candidates: Array<{ provider: Node; confidence: number; variants: Node[]; products: Product[] }>;
  };
  meta?: ListMeta;
};

export type CatalogChangeKind =
  | "product.created"
  | "product.updated"
  | "product.price_changed"
  | "product.availability_changed"
  | "product.removed"
  | "catalog.node_changed";

export type CatalogChange = {
  change_id: string;
  kind: CatalogChangeKind;
  product_code: string;
  path?: string[];
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  product?: Product;
  effective_at?: string;
};

export type CatalogChanges = {
  data?: { from_version: number; to_version: number; changes: CatalogChange[]; more: boolean };
};

/** bill_amount + admin_fee + price_adjustment = jumlah yang dipotong dari saldo Anda. */
export type BillDetails = {
  bill_amount?: number;
  admin_fee?: number;
  /** Negatif = potongan untuk Anda; positif = biaya layanan. */
  price_adjustment?: number;
  [key: string]: unknown;
};

export type QuoteStatus = "active" | "used" | "expired";

export type CreateQuoteInput = { product_code: string; customer_inputs: Record<string, unknown> };

export type Quote = {
  quote_id: string;
  product_code: string;
  customer_inputs?: Record<string, unknown>;
  customer_name?: string | null;
  period?: string | null;
  total_price: Money;
  bill_details?: BillDetails;
  status: QuoteStatus;
  expires_at: string;
  created_at: string;
};

export type ValidationInput = { product_code: string; customer_inputs: Record<string, unknown> };

export type ValidationResult = {
  valid: boolean;
  customer_name?: string;
  meter_no?: string;
  subscriber_id?: string;
  power?: string;
};

/** `success` masih bisa menjadi `failed` bila dananya dikembalikan kemudian (lihat `Order.refunded_at`). */
export type OrderStatus = "pending" | "need_action" | "success" | "failed";

export type OrderAction = {
  type: "confirm_payment";
  customer_name: string | null;
  period: string | null;
  /** Yang dipotong dari saldo Anda saat dikonfirmasi. */
  amount: Money;
  bill_details?: BillDetails;
  expires_at: string;
};

export type Order = {
  id: string;
  status: OrderStatus;
  product_code: string;
  customer_inputs?: Record<string, unknown>;
  reference: string;
  /** ID transaksi di balik order; dipakai untuk `complaints.create`. Belum ada selama `need_action`. */
  transaction_id?: string;
  action?: OrderAction;
  price?: Money;
  result?: Record<string, unknown> | null;
  failure?: Failure | null;
  /** Ada bila pesanan sempat berhasil lalu dananya dikembalikan; `status` menjadi `failed`. */
  refunded_at?: string;
  warnings?: { code: string; message: string }[];
  created_at: string;
  updated_at?: string;
};

/** Alasan gagal rinci. Nilai baru bisa ditambahkan kelak: perlakukan nilai tak dikenal sebagai "unspecified". */
export type FailureReason =
  | "unspecified"
  | "invalid_customer_number"
  | "customer_number_blocked"
  | "out_of_area"
  | "bill_not_available"
  | "product_unavailable"
  | "out_of_stock"
  | "cut_off"
  | "package_unreg_required"
  | "kwh_limit_exceeded"
  | "invalid_amount"
  | "refunded_by_operator"
  | "not_processed"
  | "service_unavailable"
  | (string & {});

/** `code` stabil (transaction_failed | service_unavailable); `reason` merinci penyebab; `message` siap tampil. */
export type Failure = { code: string; reason: FailureReason; message: string };

export type CreateOrderInput = {
  reference: string;
  product_code: string;
  customer_inputs: Record<string, unknown>;
  max_price?: number;
};

export type CheckStatus = "success" | "failed" | "pending";

export type CheckResult = {
  kind: "game" | "ewallet" | "pln" | "bill";
  display_name: string;
  name_masked: boolean;
  fields: Record<string, string>;
  /** Jawaban lengkap satu baris; ada bila memuat lebih dari nama dan field yang dikenal. */
  text?: string;
};

export type CheckData = {
  id: string;
  status: CheckStatus;
  product_code: string;
  reference: string | null;
  price: Money;
  cached: boolean;
  checked_at?: string | null;
  result?: CheckResult | null;
  result_expired?: boolean;
  failure?: Failure | null;
  created_at: string;
  updated_at: string;
};

export type CreateCheckInput = {
  product_code: string;
  /** server/zone_id untuk game ber-server; boleh juga digabung di customer_no: "12345678|1201". */
  customer_inputs: { customer_no: string; server?: string; zone_id?: string };
  reference?: string;
};

export type TransactionStatus =
  | "created"
  | "processing"
  | "success"
  | "failed"
  | "pending_verification"
  | "reversed"
  | "rejected";

export type Transaction = {
  id: string;
  status: TransactionStatus;
  product_code: string;
  reference: string | null;
  customer_inputs?: Record<string, unknown>;
  price: Money;
  result?: Record<string, unknown> | null;
  failure?: Failure | null;
  version?: number;
  /** Hanya pada jawaban pembuatan transaksi. */
  warnings?: { code: string; message: string }[];
  created_at: string;
  updated_at?: string;
};

/** Salah satu dari {product_code, customer_inputs} atau {quote_id} wajib diisi (oneOf di kontrak). */
export type CreateTransactionInput = {
  product_code?: string;
  quote_id?: string;
  customer_inputs?: Record<string, unknown>;
  reference?: string;
  expected_price?: Money;
  max_price?: Money;
};

export type Balance = { available: Money; held: Money; total: Money };

export type MovementType = "topup" | "topup_fee" | "hold" | "purchase" | "refund" | "adjustment";

export type Movement = {
  occurred_at: string;
  occurred_at_wib: string;
  type: MovementType;
  type_label: string;
  description: string;
  amount_in: Money;
  amount_out: Money;
  balance_after: Money;
  held_change: number;
  held_after: Money;
  transaction_id?: string | null;
  topup_id?: string | null;
  reference?: string | null;
};

export type MovementListParams = {
  /** Tanggal WIB (YYYY-MM-DD), berpasangan dengan `to`; rentang paling panjang 92 hari. */
  from?: string;
  to?: string;
  type?: MovementType;
  order?: "asc" | "desc";
  format?: "json" | "csv";
  limit?: number;
  cursor?: string;
};

export type MovementList = { data: Movement[]; meta?: ListMeta };

export type ReportGroup = { count: number; total_price: Money };

export type TransactionReportRow = {
  id: string;
  occurred_at: string;
  occurred_at_wib?: string;
  created_at: string;
  created_at_wib?: string;
  status: TransactionStatus;
  status_label?: string;
  category?: string | null;
  category_name?: string | null;
  product_code: string;
  product_name?: string | null;
  customer_no?: string;
  reference: string | null;
  price: Money;
  serial_number?: string | null;
  failure_code?: string | null;
  failure_message?: string | null;
};

export type TransactionReport = {
  data: TransactionReportRow[];
  summary?: { count: number; total_price: Money; success: ReportGroup; reversed: ReportGroup; failed: ReportGroup; pending: ReportGroup };
  meta?: ListMeta;
};

export type TopupReportRow = {
  id: string;
  status: string;
  status_label?: string;
  method: string;
  method_label?: string;
  created_at: string;
  credited_at?: string | null;
  effective_at: string;
  effective_at_wib?: string;
  amount_requested: Money;
  unique_code: number;
  amount_payable: Money;
  fee: Money;
  amount_credited: Money;
};

export type TopupReport = {
  data: TopupReportRow[];
  summary?: {
    count: number;
    pending_count: number;
    expired_count: number;
    rejected_count: number;
    credited: { count: number; amount_paid: Money; fee: Money; amount_credited: Money };
  };
  meta?: ListMeta;
};

export type DailySummaryRow = {
  date: string;
  opening_balance: Money;
  net_change: number;
  held_net_change: number;
  closing_balance: Money;
  transactions?: { count: number; total_price: Money; success_count: number; success_total: Money; failed_count: number; pending_count: number; reversed_count: number };
  topups?: { credited_count: number; amount_paid: Money; fee: Money; amount_credited: Money };
};

export type DailySummary = { data: DailySummaryRow[]; meta?: ListMeta };

export type TopupMethod = "qris_dynamic" | "bank_transfer";
export type TopupBank = "bsi" | "bca" | "seabank";
export type TopupStatus = "pending" | "awaiting_verification" | "credited" | "expired" | "rejected" | "cancelled";

export type CreateTopupInput = {
  amount: number;
  method: TopupMethod;
  bank?: TopupBank;
};

export type Topup = {
  id: string;
  status: TopupStatus;
  method: TopupMethod;
  bank?: TopupBank | null;
  amount_requested: Money;
  unique_code: number;
  /** Jumlah yang harus dibayar persis: nominal ditambah kode unik. */
  amount_payable: Money;
  fee: Money;
  amount_credited: Money;
  /** Isi QRIS; hanya untuk `qris_dynamic` di Live. */
  qr_payload?: string | null;
  /** Rekening tujuan; hanya untuk `bank_transfer`. */
  pay_to?: { bank?: string; account_number?: string; account_name?: string } | null;
  expires_at: string;
  credited_at?: string | null;
  created_at: string;
  breakdown: TopupBreakdown;
  display: TopupDisplay;
};

export type TopupBreakdown = {
  lines: { label: string; amount: Money }[];
  unique_code_note: string | null;
  pay_before: string | null;
  instructions: string;
};

/** Teks siap tampil (angka sudah berformat rupiah). */
export type TopupDisplay = { lines: { label: string; value: string }[]; notes: string[]; text: string };

export type WebhookEventType =
  | "transaction.processing"
  | "transaction.success"
  | "transaction.failed"
  | "transaction.pending_verification"
  | "transaction.reversed"
  | "complaint.updated"
  | "topup.credited"
  | "catalog.changed";

export type WebhookEndpointStatus = "active" | "disabled";

export type WebhookEndpoint = {
  id: string;
  url: string;
  event_types: string[];
  status: WebhookEndpointStatus;
  consecutive_failures: number;
  created_at: string;
};

export type WebhookEndpointCreated = WebhookEndpoint & { secret: string };

/** `event_types` kosong = semua jenis event. */
export type CreateWebhookEndpointInput = { url: string; event_types?: WebhookEventType[] };

export type UpdateWebhookEndpointInput = { url?: string; status?: WebhookEndpointStatus; event_types?: WebhookEventType[] };

export type WebhookSecretRotation = { id: string; secret?: string; previous_secret_expires_at: string };

export type WebhookTestEvent = { event_id: string; delivery_ids: string[] };

export type WebhookDeliveryStatus = "pending" | "sending" | "delivered" | "dead";

export type WebhookDelivery = {
  id: string;
  event_id: string;
  event_type: string;
  endpoint_id: string;
  status: WebhookDeliveryStatus;
  /** Ditahan karena alamatnya nonaktif atau sedang dijeda; terkirim sendiri sesudah alamatnya aktif lagi. */
  held?: boolean;
  attempts: number;
  next_attempt_at: string;
  last_status_code?: number | null;
  last_error_class?: string | null;
  created_at: string;
};

export type WebhookAttempt = {
  attempt_no: number;
  started_at: string;
  duration_ms: number;
  status_code?: number | null;
  outcome: string;
  error_class?: string | null;
};

/** Isi event `transaction.*` yang dikirim ke endpoint webhook Anda (lihat openapi.yaml `webhooks.transactionUpdated`). */
export type TransactionEvent = {
  id: string;
  type: "transaction.processing" | "transaction.success" | "transaction.failed" | "transaction.pending_verification" | "transaction.reversed";
  created_at: string;
  environment: "sandbox" | "live";
  data: Transaction;
};

export type ComplaintReason = "not_received" | "invalid_serial" | "wrong_product" | "cancel_request" | "other";
export type ComplaintStatus = "received" | "in_progress" | "refunded" | "delivered" | "closed";

export type Complaint = {
  id: string;
  transaction_id: string;
  reason: ComplaintReason;
  status: ComplaintStatus;
  late: boolean;
  message: string;
  note: string;
  product_code: string;
  customer_no: string;
  reference?: string | null;
  price: Money;
  serial_number: string;
  refund_window_ends_at: string;
  created_at: string;
  updated_at: string;
  resolved_at?: string | null;
};

/** Satu permintaan memakai satu alasan; `note` wajib bila `reason` = "other". */
export type CreateComplaintInput = { transaction_ids: string[]; reason: ComplaintReason; note?: string };

export type ComplaintItemResult = {
  transaction_id: string;
  outcome: "created" | "existing" | "not_eligible" | "already_refunded" | "not_found";
  message: string;
  complaint?: Complaint;
};

/** Isi event `complaint.updated` yang dikirim ke endpoint webhook Anda. */
export type ComplaintEvent = {
  id: string;
  type: "complaint.updated";
  created_at: string;
  environment: "sandbox" | "live";
  data: { data: Complaint };
};

/** Isi event `topup.credited`: sebagian isian `Topup`. */
export type TopupCreditedData = {
  id: string;
  status: "credited";
  method: TopupMethod;
  bank: TopupBank | null;
  amount_requested: Money;
  unique_code: number;
  amount_payable: Money;
  fee: Money;
  amount_credited: Money;
  created_at: string;
  credited_at: string;
};

export type TopupEvent = {
  id: string;
  type: "topup.credited";
  created_at: string;
  environment: "sandbox" | "live";
  data: TopupCreditedData;
};

/** Isi event `catalog.changed` yang dikirim ke endpoint webhook Anda. */
export type CatalogChangedEvent = {
  id: string;
  type: "catalog.changed";
  created_at: string;
  environment: "sandbox" | "live";
  /** Hanya ringkasan; ambil daftarnya dengan `catalog.listChanges(previous_version)`. */
  data: { catalog_version: number; previous_version: number; change_count: number; summary: Record<string, number>; changes_href: string };
};

/** `field` = nama isian yang salah; `message` = apa yang harus dibetulkan. */
export type ApiErrorDetail = { field?: string; message?: string; [key: string]: unknown };

/** Bentuk badan galat API, sesuai skema Error di openapi.yaml. */
export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    request_id: string;
    details?: ApiErrorDetail[];
    doc_url?: string;
  };
};
