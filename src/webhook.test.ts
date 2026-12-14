import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyWebhookSignature } from "./webhook.js";

const secret = "whsec_contoh_rahasia";
const body = JSON.stringify({ id: "evt_1", type: "transaction.success" });

function sign(t: number, s: string, raw: string): string {
  return createHmac("sha256", s).update(`${t}.`).update(raw).digest("hex");
}

describe("verifyWebhookSignature", () => {
  it("menerima tanda tangan valid dalam toleransi waktu (positif)", () => {
    const t = Math.floor(Date.now() / 1000);
    const header = `t=${t},v1=${sign(t, secret, body)}`;
    expect(verifyWebhookSignature(header, body, secret)).toBe(true);
  });

  it("menerima rawBody berupa Buffer, bukan cuma string (positif)", () => {
    const t = Math.floor(Date.now() / 1000);
    const buf = Buffer.from(body, "utf8");
    const header = `t=${t},v1=${sign(t, secret, body)}`;
    expect(verifyWebhookSignature(header, buf, secret)).toBe(true);
  });

  it("menerima salah satu dari beberapa v1 saat rotasi secret (positif)", () => {
    const t = Math.floor(Date.now() / 1000);
    const oldSecret = "whsec_lama";
    const header = `t=${t},v1=${sign(t, oldSecret, body)},v1=${sign(t, secret, body)}`;
    expect(verifyWebhookSignature(header, body, secret)).toBe(true);
  });

  it("menolak tanda tangan yang salah (negatif)", () => {
    const t = Math.floor(Date.now() / 1000);
    const header = `t=${t},v1=${sign(t, "secret_salah", body)}`;
    expect(verifyWebhookSignature(header, body, secret)).toBe(false);
  });

  it("menolak timestamp kedaluwarsa di luar toleransi (negatif)", () => {
    const t = Math.floor(Date.now() / 1000) - 400; // > 300 dtk baku
    const header = `t=${t},v1=${sign(t, secret, body)}`;
    expect(verifyWebhookSignature(header, body, secret)).toBe(false);
  });

  it("menerima timestamp lama bila toleransi diperlonggar eksplisit (positif)", () => {
    const t = Math.floor(Date.now() / 1000) - 400;
    const header = `t=${t},v1=${sign(t, secret, body)}`;
    expect(verifyWebhookSignature(header, body, secret, 500)).toBe(true);
  });

  it("menolak header tanpa t atau tanpa v1 (negatif)", () => {
    expect(verifyWebhookSignature("v1=abcd", body, secret)).toBe(false);
    expect(verifyWebhookSignature(`t=${Math.floor(Date.now() / 1000)}`, body, secret)).toBe(false);
    expect(verifyWebhookSignature("", body, secret)).toBe(false);
  });

  it("tidak melempar dan menolak saat v1 bukan hex valid / panjang beda (negatif)", () => {
    const t = Math.floor(Date.now() / 1000);
    expect(verifyWebhookSignature(`t=${t},v1=zz`, body, secret)).toBe(false);
    expect(verifyWebhookSignature(`t=${t},v1=deadbeef`, body, secret)).toBe(false);
  });

  it("menolak bila body diubah sedikit pun (negatif)", () => {
    const t = Math.floor(Date.now() / 1000);
    const header = `t=${t},v1=${sign(t, secret, body)}`;
    expect(verifyWebhookSignature(header, body + " ", secret)).toBe(false);
  });
});
