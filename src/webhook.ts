import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verifikasi tanda tangan webhook TransPPOB (lihat bagian "Webhook" di openapi.yaml).
 *
 * header = isi header `X-PPOB-Signature`, format `t=<waktu unix detik>,v1=<hex>[,v1=<hex lain>]`
 *          (lebih dari satu v1 muncul saat secret sedang dirotasi; cocok dengan salah satu sudah cukup).
 * rawBody = isi mentah permintaan SEBELUM di-parse (Buffer atau string) — bukan hasil JSON.parse lalu
 *           JSON.stringify ulang, karena itu bisa mengubah urutan/spasi dan membuat tanda tangan tidak cocok.
 * secret = secret webhook endpoint Anda (ditampilkan sekali saat POST /webhook-endpoints).
 * toleranceSeconds = batas selisih waktu wajar (baku 300 dtk / 5 menit, sesuai dokumentasi API).
 *
 * Mengembalikan true hanya bila tanda tangan valid DAN `t` dalam toleransi waktu. Selalu panggil ini sebelum
 * memercayai isi permintaan webhook.
 */
export function verifyWebhookSignature(
  header: string,
  rawBody: Buffer | string,
  secret: string,
  toleranceSeconds = 300,
): boolean {
  const parts: Record<string, string> = {};
  const v1s: string[] = [];
  for (const piece of header.split(",")) {
    const eq = piece.indexOf("=");
    if (eq < 0) continue;
    const key = piece.slice(0, eq).trim();
    const value = piece.slice(eq + 1).trim();
    if (key === "v1") v1s.push(value);
    else parts[key] = value;
  }
  const tRaw = parts["t"];
  if (!tRaw || v1s.length === 0) return false;
  const t = Number(tRaw);
  if (!Number.isFinite(t)) return false;
  if (Math.abs(Date.now() / 1000 - t) > toleranceSeconds) return false;

  const body = typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody;
  const expected = createHmac("sha256", secret).update(`${tRaw}.`).update(body).digest("hex");
  const expectedBuf = Buffer.from(expected, "hex");

  return v1s.some((candidate) => {
    const candidateBuf = Buffer.from(candidate, "hex");
    if (candidateBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(candidateBuf, expectedBuf);
  });
}
