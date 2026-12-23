<p align="center">
  <img src="https://transppob.asia/brand/transppob-wordmark.svg" alt="TransPPOB" height="40">
</p>

<p align="center">
  <a href="https://transppob.asia">Website</a> ·
  <a href="https://docs.transppob.asia">Dokumentasi API</a> ·
  <a href="https://www.npmjs.com/package/@transppob/sdk">npm</a>
</p>

# @transppob/sdk

**TransPPOB** adalah platform API PPOB (Payment Point Online Bank) multi-tenant: satu API yang konsisten, aman
standar perbankan, dan terdokumentasi untuk pulsa, paket data, listrik PLN, e-wallet, voucher game, dan
tagihan lainnya — dipakai merchant untuk membangun produk top-up/pembayaran mereka sendiri di atasnya.
Dokumentasi API lengkap di https://docs.transppob.asia (spesifikasi mentah: https://api.transppob.asia/openapi.yaml)
— itulah sumber kebenaran; SDK ini diturunkan darinya. Pendaftaran Sandbox instan & pengajuan KYC Produksi tersedia mandiri melalui https://app.transppob.asia/daftar/.

Ini adalah SDK TypeScript resmi untuk API tersebut. Mencakup seluruh permukaan kontrak publik: katalog
(termasuk pohon lengkap, resolve, perubahan katalog), cek tagihan (quotes/validations), pesanan (`/orders`,
cara yang disarankan untuk mulai), transaksi lanjutan, saldo, laporan (termasuk CSV), top-up, dan manajemen
webhook endpoint + verifikasi tanda tangan.

## Pasang

```bash
npm install @transppob/sdk
```

## Pakai

### 1. Inisialisasi client

```ts
import { TransPPOBClient } from "@transppob/sdk";

const client = new TransPPOBClient(process.env.TRANSPPOB_API_KEY!);
// opsional: { baseUrl, fetchImpl, timeoutMs } sebagai argumen kedua
```

`apiKey` wajib diisi (lempar error kalau kosong). Jangan commit API key ke git — selalu dari env var/secret manager.

> **Catatan bentuk respons:** hampir semua method mengembalikan objek `{ data: ..., meta?: ... }` — persis
> badan JSON yang dibalas API (lihat kontrak di https://docs.transppob.asia), dengan isi sebenarnya ada di
> field `data`-nya — jadi selalu ambil lewat `.data`, seperti pada setiap contoh di bawah. Perkecualian:
> `catalog.getRoot`/`getTree` (304 → `undefined`), `webhookEndpoints.delete` (204 → `void`), dan `reports.*`
> (bisa berupa string CSV mentah, lihat §5).

### 2. Lihat katalog produk

```ts
const tree = await client.catalog.getTree(); // { data: CatalogTreeEntry[], meta? } — kategori → grup → provider → varian → produk
const hasil = await client.catalog.searchProducts("telkomsel pulsa"); // { data: Product[], meta? }
const { data: produk } = await client.catalog.getProduct("telkomsel-pulsa-5000"); // Product tunggal
```

`getRoot`/`getTree` mendukung caching HTTP: kirim ETag dari panggilan sebelumnya sebagai argumen kedua
(`ifNoneMatch`, lihat `meta` pada respons untuk info versi katalog) — jika katalog belum berubah, server
balas 304 dan method ini mengembalikan `undefined` (hemat bandwidth, jangan diperlakukan sebagai error):

```ts
// simpanEtag didapat dari header ETag respons sebelumnya (via proxy/log Anda sendiri, atau catalog.listChanges
// di bawah untuk mendeteksi perubahan tanpa perlu menyimpan ETag sama sekali):
const tidakBerubah = await client.catalog.getTree(undefined, simpanEtag); // undefined kalau katalog belum berubah sejak itu
```

Alternatif yang lebih sederhana untuk mendeteksi perubahan katalog: `client.catalog.listChanges(sejakVersi)`
mengembalikan daftar perubahan sejak nomor versi tertentu (`meta.catalog_version` pada respons `getTree`).

### 3. Buat transaksi — cara termudah: `/orders`

Ini jalur yang disarankan untuk kebanyakan kasus (satu panggilan, markup & harga sudah final di respons):

```ts
const { data: order } = await client.orders.create({
  reference: "order-saya-001", // ID milik Anda sendiri, unik per percobaan transaksi baru
  product_code: "telkomsel-pulsa-5000",
  customer_inputs: { customer_no: "081234567890" },
});
// order.status: "pending" | "need_action" | "success" | "failed"

// Reference yang SAMA + payload yang SAMA → aman dipanggil ulang (retry aman, tidak beli ganda).
// Reference yang SAMA + payload BEDA → server menolak (bukan membuat transaksi baru diam-diam).

// Cek status kapan saja (mis. polling setelah status "pending"):
const { data: terbaru } = await client.orders.get(order.id);

// Sebagian produk pascabayar butuh konfirmasi eksplisit setelah tagihan tampil ke user
// (order.action berisi detail tagihan untuk ditampilkan, mis. nama pelanggan & jumlah):
if (terbaru.status === "need_action" && terbaru.action?.type === "confirm_payment") {
  console.log(terbaru.action.customer_name, terbaru.action.amount); // tampilkan ke user dulu...
  await client.orders.confirm(order.id); // ...baru konfirmasi setelah user setuju
}
```

### 4. Jalur lanjutan: quote → validasi → transaksi

Dipakai kalau Anda butuh kontrol lebih (mis. tampilkan estimasi harga ke user dulu sebelum submit, terpisah
dari alur `/orders`):

```ts
const idemKey = crypto.randomUUID(); // wajib untuk createQuote — simpan kalau perlu retry panggilan yang sama
const { data: quote } = await client.quotes.create({ product_code: "telkomsel-pulsa-5000", customer_inputs: { customer_no: "081234567890" } }, idemKey);
// tampilkan quote.total_price (mis. `Rp${quote.total_price.amount}`) ke user, quote berlaku sampai quote.expires_at...

const { data: validasi } = await client.validations.create({ product_code: "pln-pascabayar", customer_inputs: { customer_no: "1234567890" } });
if (validasi.valid) console.log(validasi.customer_name); // tampilkan nama pelanggan sebelum beli

const { data: trx } = await client.transactions.create({ quote_id: quote.quote_id }); // atau { product_code, customer_inputs } langsung
```

### 5. Saldo & laporan

```ts
const { data: balance } = await client.balance.get(); // { available, held, total }: masing-masing { amount, currency }
const { data: movements } = await client.balance.listMovements({ limit: 50 });

// Laporan transaksi, bisa JSON ({ data, meta }) atau CSV mentah tergantung format:
const json = await client.reports.transactions({ from: "2026-12-01", to: "2026-12-14" });
const csv = await client.reports.transactions({ from: "2026-12-01", to: "2026-12-14", format: "csv" });
if (typeof csv === "string") {
  fs.writeFileSync("laporan.csv", csv); // format=csv selalu mengembalikan string mentah, bukan JSON
}
```

### 6. Top-up saldo

```ts
const { data: topup } = await client.topups.create(
  { amount: 1_000_000, method: "bank_transfer", bank: "bca" },
  crypto.randomUUID(), // idempotencyKey, wajib untuk createTopup
);
```

### 7. Webhook: terima & verifikasi event

Anda akan menerima event (status transaksi berubah, katalog berubah, dll.) via webhook yang sudah Anda
daftarkan lewat `client.webhookEndpoints.create(...)`. **Body request HARUS mentah (belum di-`JSON.parse`)**
saat diverifikasi — signature dihitung dari bytes mentah, bukan dari objek yang sudah di-parse ulang.

```ts
import { verifyWebhookSignature } from "@transppob/sdk";
import express from "express";

app.post("/webhook/transppob", express.raw({ type: "application/json" }), (req, res) => {
  const header = req.header("X-PPOB-Signature") ?? "";
  const ok = verifyWebhookSignature(header, req.body, process.env.WEBHOOK_SECRET!);
  if (!ok) return res.sendStatus(401); // signature salah, atau timestamp kedaluwarsa (>5 menit baku; argumen ke-4 mengubahnya)

  const event = JSON.parse(req.body.toString("utf8"));
  // Simpan id event Anda sendiri sebelum memprosesnya, lalu skip kalau sudah pernah diproses —
  // webhook bisa dikirim lebih dari sekali (at-least-once delivery), proses harus idempoten.
  res.sendStatus(200); // balas cepat; proses berat lakukan async setelah respons 200
});
```

Mendaftar/kelola endpoint webhook lewat API (bukan dashboard):

```ts
const { data: endpoint } = await client.webhookEndpoints.create(
  { url: "https://toko-saya.com/webhook/transppob", event_types: ["transaction.updated"] },
  crypto.randomUUID(), // idempotencyKey, wajib untuk createWebhookEndpoint
);
if ("secret" in endpoint) {
  console.log(endpoint.secret); // simpan SEKARANG — dipakai sebagai argumen ke-3 verifyWebhookSignature, hanya tampil sekali (saat create)
}

// Rotasi secret berkala (secret lama tetap berlaku 24 jam agar tak ada downtime verifikasi):
const { data: rotasi } = await client.webhookEndpoints.rotateSecret(endpoint.id, crypto.randomUUID());
```

### 8. Menangani error

Semua error dari API (4xx/5xx dengan body `{error: {...}}` sesuai kontrak) dilempar sebagai `ApiError`:

```ts
import { ApiError, UnexpectedResponseError } from "@transppob/sdk";

try {
  await client.orders.create({ reference: "x", product_code: "y", customer_inputs: {} });
} catch (e) {
  if (e instanceof ApiError) {
    // SELALU cabangkan pada e.code (stabil, mis. "insufficient_balance", "price_changed", "duplicate_reference"),
    // JANGAN pada e.message (teks untuk manusia, bisa berubah tanpa pemberitahuan).
    if (e.code === "insufficient_balance") { /* ... */ }
    console.error(e.status, e.code, e.requestId); // sertakan requestId saat lapor ke support
  } else if (e instanceof UnexpectedResponseError) {
    // Respons bukan JSON yang diharapkan (mis. gateway timeout mengembalikan HTML) — anggap gagal/pending,
    // JANGAN dianggap sukses, dan cek ulang status via client.orders.get(...).
  }
}
```

### Referensi lengkap

Semua tipe (`Order`, `Transaction`, `CreateOrderInput`, dst.) diekspor dari paket ini dan cocok 1:1 dengan
skema pada https://api.transppob.asia/openapi.yaml — pakai autocomplete editor Anda untuk melihat field yang
tersedia, atau baca kontraknya langsung untuk deskripsi tiap field.

## Kembangkan

```
pnpm install   # sekali, pakai lockfile sendiri (sdk/typescript/pnpm-lock.yaml) -- lepas dari workspace web/
pnpm test      # vitest
pnpm typecheck
pnpm build     # emit dist/
```

## Komplain (wajib diintegrasikan)

```ts
const hasil = await client.complaints.create({ transaction_ids: ["txn_..."], reason: "not_received" });
const terbuka = await client.complaints.list({ status: "open" });
```

Ajukan pada hari yang sama dan dengarkan webhook `complaint.updated`.
