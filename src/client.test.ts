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
    expect(url).toBe("https://ppob.asiifdev.com/v1/orders");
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
    expect(url).toBe("https://ppob.asiifdev.com/v1/webhook-endpoints/whe_1");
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
    expect(url).toBe("https://ppob.asiifdev.com/v1/orders/a%2Fb");
  });

  it("reports.transactions melempar UnexpectedResponseError bila CSV dibalas galat (negatif)", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("internal error", { status: 500, headers: { "content-type": "text/csv; charset=utf-8" } }),
    ) as unknown as typeof fetch;
    const client = new TransPPOBClient("sk_test_abc", { fetchImpl });

    await expect(client.reports.transactions({ format: "csv" })).rejects.toBeInstanceOf(UnexpectedResponseError);
  });
});
