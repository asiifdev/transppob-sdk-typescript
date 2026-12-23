import { describe, expect, it, vi } from "vitest";
import { ApiError, UnexpectedResponseError } from "./errors.js";
import { TransPPOBClient } from "./client.js";

function mockFetch(status: number, body: unknown, headersOk = true) {
  const fn = vi.fn(async (_url: string, _init?: RequestInit) => {
    const text = body === undefined ? "" : JSON.stringify(body);
    return new Response(text, { status, statusText: headersOk ? "OK" : "Error" });
  });
  return fn as unknown as typeof fetch;
}

describe("TransPPOBClient", () => {
  it("menolak dibuat tanpa apiKey", () => {
    expect(() => new TransPPOBClient("")).toThrow(/apiKey wajib/);
  });

  it("mengirim Authorization bearer dan body JSON pada orders.create (positif)", async () => {
    const fetchImpl = mockFetch(202, { data: { id: "ord_1", status: "pending", product_code: "p1", reference: "ref1", created_at: "2026-12-13T00:00:00Z" } });
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });

    const res = await client.orders.create({ reference: "ref1", product_code: "p1", customer_inputs: { customer_no: "0812" } });

    expect(res.data.id).toBe("ord_1");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = (fetchImpl as any).mock.calls[0];
    expect(url).toBe("https://api.transppob.asia/v1/orders");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer sk_test_abc");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual({ reference: "ref1", product_code: "p1", customer_inputs: { customer_no: "0812" } });
  });

  it("membangun query string dengan benar pada catalog.searchProducts (positif)", async () => {
    const fetchImpl = mockFetch(200, { data: [], meta: {} });
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl, baseUrl: "https://example.test/v1" });

    await client.catalog.searchProducts("pulsa telkomsel", { limit: 10, cursor: "abc" });

    const [url] = (fetchImpl as any).mock.calls[0];
    expect(url).toBe("https://example.test/v1/catalog/products?q=pulsa+telkomsel&limit=10&cursor=abc");
  });

  it("melempar ApiError saat server membalas badan {error:...} (negatif)", async () => {
    const fetchImpl = mockFetch(409, { error: { code: "price_changed", message: "Harga sudah berubah.", request_id: "req_1" } });
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });

    await expect(client.orders.create({ reference: "r", product_code: "p", customer_inputs: {} })).rejects.toMatchObject({
      name: "ApiError",
      status: 409,
      code: "price_changed",
      requestId: "req_1",
    });
  });

  it("instance ApiError adalah instance Error dan membawa pesan manusiawi", async () => {
    const fetchImpl = mockFetch(403, { error: { code: "insufficient_scope", message: "Kunci tidak punya izin.", request_id: "req_2" } });
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });
    try {
      await client.balance.get();
      throw new Error("harusnya melempar");
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      expect(e).toBeInstanceOf(Error);
      expect((e as ApiError).message).toBe("Kunci tidak punya izin.");
    }
  });

  it("melempar UnexpectedResponseError saat badan bukan JSON {error:...} yang dikenal (negatif)", async () => {
    const fetchImpl = vi.fn(async () => new Response("<html>502 bad gateway</html>", { status: 502 })) as unknown as typeof fetch;
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });

    await expect(client.balance.get()).rejects.toBeInstanceOf(UnexpectedResponseError);
  });

  it("mengirim header Idempotency-Key saat diberikan pada quotes.create/topups.create/webhookEndpoints.create (positif)", async () => {
    const fetchImpl = mockFetch(201, { data: { quote_id: "q1" } });
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });

    await client.quotes.create({ product_code: "pln-pasca", customer_inputs: { customer_no: "123" } }, "idem-1");

    const [, init] = (fetchImpl as any).mock.calls[0];
    expect(init.headers["Idempotency-Key"]).toBe("idem-1");
  });

  it("tidak mengirim header Idempotency-Key bila tidak diberikan (negatif)", async () => {
    const fetchImpl = mockFetch(201, { data: {} });
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });

    await client.transactions.create({ product_code: "p1", customer_inputs: {} });

    const [, init] = (fetchImpl as any).mock.calls[0];
    expect(init.headers["Idempotency-Key"]).toBeUndefined();
  });

  it("mengirim If-None-Match dan mengembalikan undefined pada 304 (positif)", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 304 })) as unknown as typeof fetch;
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });

    const result = await client.catalog.getTree(undefined, 'W/"abc"');

    expect(result).toBeUndefined();
    const [, init] = (fetchImpl as any).mock.calls[0];
    expect(init.headers["If-None-Match"]).toBe('W/"abc"');
  });

  it("mengembalikan void pada webhookEndpoints.delete (204, positif)", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 })) as unknown as typeof fetch;
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });

    await expect(client.webhookEndpoints.delete("whe_1")).resolves.toBeUndefined();
    const [url, init] = (fetchImpl as any).mock.calls[0];
    expect(url).toBe("https://api.transppob.asia/v1/webhook-endpoints/whe_1");
    expect(init.method).toBe("DELETE");
  });

  it("webhookEndpoints.update memakai PATCH dan mengirim body yang diberikan (positif)", async () => {
    const fetchImpl = mockFetch(200, { data: { id: "whe_1", status: "disabled" } });
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });

    await client.webhookEndpoints.update("whe_1", { status: "disabled" });

    const [, init] = (fetchImpl as any).mock.calls[0];
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body)).toEqual({ status: "disabled" });
  });

  it("reports.transactions mengembalikan string mentah saat content-type text/csv (positif)", async () => {
    const csv = "id,status\ntrx_1,success\n";
    const fetchImpl = vi.fn(async () => new Response(csv, { status: 200, headers: { "content-type": "text/csv; charset=utf-8" } })) as unknown as typeof fetch;
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });

    const result = await client.reports.transactions({ format: "csv" });

    expect(result).toBe(csv);
  });

  it("id mengandung slash di-escape penuh, bukan menambah segmen path (negatif)", async () => {
    const fetchImpl = mockFetch(200, { data: { id: "a/b" } });
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });

    await client.orders.get("a/b");

    const [url] = (fetchImpl as any).mock.calls[0];
    expect(url).toBe("https://api.transppob.asia/v1/orders/a%2Fb");
  });

  it("reports.transactions melempar UnexpectedResponseError bila CSV dibalas galat (negatif)", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("internal error", { status: 500, headers: { "content-type": "text/csv; charset=utf-8" } }),
    ) as unknown as typeof fetch;
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });

    await expect(client.reports.transactions({ format: "csv" })).rejects.toBeInstanceOf(UnexpectedResponseError);
  });

  it("offers.list, offers.get, dan helper modular membangun URL/query/ETag dengan benar (positif)", async () => {
    const fetchImpl = mockFetch(200, { data: [], meta: { catalog_version: 1 } });
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl, baseUrl: "https://example.test/v1" });

    await client.offers.list({ q: "flash", category: "data", min_price: 10000, limit: 20 });
    await client.offers.get("TSEL/10K");
    await client.offers.pulsa({ brand: "telkomsel" });
    await client.offers.data({ min_quota_mb: 2000, network_gen: "4g", zone: "jabodetabek" });
    await client.offers.voiceSms({ brand: "telkomsel" });
    await client.offers.games({ brand: "mobile-legends", currency: "diamond", server_region: "brazil", item_kind: "currency" });
    await client.offers.giftVouchers({ brand: "steam" });
    await client.offers.tv({ brand: "k-vision" });
    await client.offers.bills({ q: "pln" });
    await client.offers.checks({ brand: "pln" });

    const calls = (fetchImpl as any).mock.calls.map((c: any[]) => c[0]);
    expect(calls).toEqual([
      "https://example.test/v1/offers?q=flash&category=data&min_price=10000&limit=20",
      "https://example.test/v1/offers/TSEL%2F10K",
      "https://example.test/v1/pulsa/offers?brand=telkomsel",
      "https://example.test/v1/data/offers?min_quota_mb=2000&network_gen=4g&zone=jabodetabek",
      "https://example.test/v1/voice-sms/offers?brand=telkomsel",
      "https://example.test/v1/games/offers?brand=mobile-legends&currency=diamond&server_region=brazil&item_kind=currency",
      "https://example.test/v1/gift-vouchers/offers?brand=steam",
      "https://example.test/v1/tv/offers?brand=k-vision",
      "https://example.test/v1/bills/offers?q=pln",
      "https://example.test/v1/checks/offers?brand=pln",
    ]);
  });

  it("offers.get melempar ApiError not_found dan mendukung 304 If-None-Match (negatif & cache)", async () => {
    const fetchNotFound = mockFetch(404, { error: { code: "not_found", message: "Penawaran tidak ditemukan.", request_id: "req_404" } });
    const c1 = new TransPPOBClient("sk_test_abc", { fetchImpl: fetchNotFound });
    await expect(c1.offers.get("TIDAK-ADA")).rejects.toMatchObject({ name: "ApiError", status: 404, code: "not_found" });

    const fetch304 = vi.fn(async () => new Response(null, { status: 304 })) as unknown as typeof fetch;
    const c2 = new TransPPOBClient("sk_test_abc", { fetchImpl: fetch304 });
    await expect(c2.offers.data(undefined, '"etag-1"')).resolves.toBeUndefined();
    const [, init] = (fetch304 as any).mock.calls[0];
    expect(init.headers["If-None-Match"]).toBe('"etag-1"');
  });

  it("checks.create & checks.get memanggil /checks dengan reference atau Idempotency-Key (positif & negatif)", async () => {
    const fetchImpl = mockFetch(200, {
      data: {
        id: "chk_1",
        status: "success",
        product_code: "cek.mlbb",
        reference: "ref-chk-1",
        price: { amount: 15, currency: "IDR" },
        cached: false,
        result: { kind: "game", display_name: "PlayerOne", name_masked: false, fields: { id: "123", zone: "1201" } },
        created_at: "2026-12-21T00:00:00Z",
        updated_at: "2026-12-21T00:00:00Z",
      },
    });
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl, baseUrl: "https://example.test/v1" });

    const created = await client.checks.create({ product_code: "cek.mlbb", customer_inputs: { customer_no: "123(1201)" }, reference: "ref-chk-1" });
    expect(created.data.id).toBe("chk_1");
    await client.checks.get("chk_1");

    const calls = (fetchImpl as any).mock.calls;
    expect(calls[0][0]).toBe("https://example.test/v1/checks");
    expect(calls[0][1].headers["Idempotency-Key"]).toBeUndefined();
    expect(calls[1][0]).toBe("https://example.test/v1/checks/chk_1");

    const fetch402 = mockFetch(402, { error: { code: "insufficient_balance", message: "Saldo tidak cukup.", request_id: "req_402" } });
    const cErr = new TransPPOBClient("sk_test_abc", { fetchImpl: fetch402 });
    await expect(cErr.checks.create({ product_code: "cek.mlbb", customer_inputs: { customer_no: "123(1201)" } }, "idem-c")).rejects.toMatchObject({
      status: 402,
      code: "insufficient_balance",
    });
  });
});

describe("komplain", () => {
  it("mengirim satu alasan untuk banyak transaksi (positif)", async () => {
    const fetchImpl = mockFetch(200, { data: [{ transaction_id: "txn_1", outcome: "created", message: "ok" }] });
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });
    const res = await client.complaints.create({ transaction_ids: ["txn_1"], reason: "not_received" });
    expect(res.data[0]?.outcome).toBe("created");
    const [url, init] = (fetchImpl as any).mock.calls[0];
    expect(url).toBe("https://api.transppob.asia/v1/complaints");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ transaction_ids: ["txn_1"], reason: "not_received" });
  });

  it("konfirmasi atas komplain yang tidak bisa dikonfirmasi melempar ApiError (negatif)", async () => {
    const fetchImpl = mockFetch(409, { error: { code: "invalid_state", message: "Tidak bisa.", request_id: "req_3" } });
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });
    await expect(client.complaints.confirmDelivered("cmp_1")).rejects.toMatchObject({ status: 409, code: "invalid_state" });
    expect((fetchImpl as any).mock.calls[0][0]).toBe("https://api.transppob.asia/v1/complaints/cmp_1/confirm-delivered");
  });
});
