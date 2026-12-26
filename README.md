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
const { data: produk } = await client.catalog.getProduct("TSEL5"); // Product tunggal
```

`getRoot`/`getTree` dan `offers.*` mendukung cache HTTP. Simpan `etag` dari jawaban, lalu kirim sebagai `ifNoneMatch`;
bila katalog belum berubah, hasilnya `undefined` (bukan galat):

```ts
const baru = await client.catalog.getTree(undefined, tree.etag);
const katalog = baru ?? tree; // undefined = pakai salinan yang sudah Anda simpan
```

Alternatif yang lebih sederhana untuk mendeteksi perubahan katalog: `client.catalog.listChanges(sejakVersi)`
mengembalikan daftar perubahan sejak nomor versi tertentu (`meta.catalog_version` pada respons `getTree`).

### 3. Buat transaksi — cara termudah: `/orders`

Ini jalur yang disarankan untuk kebanyakan kasus (satu panggilan, markup & harga sudah final di respons):

```ts
const pesanan = {
  reference: "INV-1001", // ID pesanan milik Anda, satu untuk satu pembelian
  product_code: "TSEL5",
  customer_inputs: { customer_no: "081234567890" },
  max_price: 6_000, // opsional: tolak bila harga sudah di atas ini
};
const { data: order } = await client.orders.create(pesanan);
// order.status: "pending" | "need_action" | "success" | "failed"

// Cek status kapan saja (misalnya sesudah "pending"):
const { data: terbaru } = await client.orders.get(order.id);

// Pascabayar berhenti di need_action: tampilkan tagihannya, lalu bayar sesudah pengguna setuju.
if (terbaru.status === "need_action" && terbaru.action) {
  console.log(terbaru.action.customer_name, terbaru.action.amount);
  await client.orders.confirm(order.id);
}
```

- **Mengulang aman.** `reference` dan isi yang sama mengembalikan pesanan semula dengan `replayed: true`, tanpa pembelian baru.
- **Permintaan yang ditolak tidak menghabiskan `reference`.** Betulkan kode, nomor, atau `max_price`, lalu kirim lagi dengan `reference` yang sama.
- **`reference_reuse`** berarti reference itu sudah punya pesanan dengan isi berbeda. Periksa dengan `client.orders.findByReference("INV-1001")` sebelum membeli lagi.
- **`success` bisa berubah menjadi `failed`** bila dananya dikembalikan kemudian; `refunded_at` terisi. Dengarkan webhook `transaction.reversed`.

### 4. Jalur lanjutan: cek tagihan, cek nama, transaksi

Dipakai bila Anda ingin mengatur tiap langkah sendiri. `idempotencyKey` wajib untuk `quotes.create` dan
`transactions.create`: buat satu per pembelian, simpan, dan pakai lagi saat mengulang.

```ts
const { data: nama } = await client.validations.create({ product_code: "PLN20", customer_inputs: { customer_no: "12345678901" } });
if (nama.valid) console.log(nama.customer_name); // tampilkan sebelum pelanggan membayar

const { data: quote } = await client.quotes.create(
  { product_code: "PLN-PASCABAYAR", customer_inputs: { customer_no: "530000000001" } },
  "INV-1002-cek",
);
// tampilkan quote.total_price; berlaku sampai quote.expires_at
const { data: trx } = await client.transactions.create({ quote_id: quote.quote_id }, "INV-1002-bayar");
```

### 5. Saldo & laporan

```ts
const { data: balance } = await client.balance.get(); // { available, held, total }: masing-masing { amount, currency }
const { data: movements } = await client.balance.listMovements({ from: "2026-12-01", to: "2026-12-14", type: "refund" });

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
  "TOPUP-2026-12-14-01", // idempotencyKey: simpan, pakai lagi saat mengulang
);
// Semua nominal berbentuk { amount, currency }; bayar persis sebesar amount_payable.
console.log(topup.amount_payable.amount, topup.pay_to?.account_number, topup.expires_at);
// Belum ditransfer dan ingin batal: await client.topups.cancel(topup.id);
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
  // transaction.*: event.data adalah transaksinya (event.data.id, event.data.status, event.data.reference).
  // Simpan id event Anda sendiri sebelum memprosesnya, lalu skip kalau sudah pernah diproses —
  // webhook bisa dikirim lebih dari sekali (at-least-once delivery), proses harus idempoten.
  res.sendStatus(200); // balas cepat; proses berat lakukan async setelah respons 200
});
```

Mendaftar/kelola endpoint webhook lewat API (bukan dashboard):

```ts
const { data: endpoint } = await client.webhookEndpoints.create(
  { url: "https://toko-saya.com/webhook/transppob", event_types: ["transaction.success", "transaction.failed", "transaction.reversed"] },
  "webhook-toko-saya", // idempotencyKey
);
if ("secret" in endpoint) {
  console.log(endpoint.secret); // simpan SEKARANG — dipakai sebagai argumen ke-3 verifyWebhookSignature, hanya tampil sekali (saat create)
}

// Sesudah server Anda sempat mati, kirim ulang semua yang gagal:
await client.webhookEndpoints.resendFailed(endpoint.id);

// Rotasi secret berkala (secret lama tetap berlaku 24 jam agar tak ada downtime verifikasi):
const { data: rotasi } = await client.webhookEndpoints.rotateSecret(endpoint.id, crypto.randomUUID());
```

### 8. Menangani error

```ts
import { ApiError, NetworkError, UnexpectedResponseError } from "@transppob/sdk";

try {
  await client.orders.create(pesanan);
} catch (e) {
  if (e instanceof ApiError && e.status < 500) {
    // Ditolak, belum ada pembelian. Cabangkan pada e.code, bukan e.message.
    if (e.code === "insufficient_balance") { /* top-up dulu */ }
    if (e.code === "rate_limited") { /* tunggu e.retryAfterSeconds detik, lalu ulangi */ }
    console.error(e.status, e.code, e.details, e.requestId); // sertakan requestId saat menghubungi dukungan
  } else if (e instanceof NetworkError || e instanceof UnexpectedResponseError || e instanceof ApiError) {
    // HASIL BELUM DIKETAHUI: pesanan bisa saja sudah masuk. Jangan membuat reference baru.
    // Kirim lagi `pesanan` yang sama persis sampai dijawab.
  }
}
```

| Galat | Artinya | Tindakan |
|---|---|---|
| `ApiError` 4xx | Ditolak | Perbaiki menurut `code` dan `details`; `reference` masih bisa dipakai |
| `reference_reuse` (409) | Reference sudah punya pesanan lain | `orders.findByReference(...)` dulu |
| `ApiError` 5xx, `NetworkError`, `UnexpectedResponseError` | Hasil belum diketahui | Ulangi dengan `reference` dan isi yang sama |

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
