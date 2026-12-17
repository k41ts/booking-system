import { createHmac, timingSafeEqual } from "node:crypto";
import type { PaymentResult } from "../booking/engine";

// Payment gateway simulation. No money moves and no real provider is involved,
// but the flow is the one a real gateway uses, so a demo behaves like the real
// thing: the customer is sent to a hosted payment page (/bayar/[id]), "pays"
// there, and the simulated gateway notifies the app through a signed webhook
// (/api/payments/webhook) that confirms the booking.

export const SIGNATURE_HEADER = "x-simulator-signature";

export const PAYMENT_METHODS = [
  { id: "qris", label: "QRIS", group: "QRIS" },
  { id: "bca_va", label: "BCA Virtual Account", group: "Virtual Account" },
  { id: "bni_va", label: "BNI Virtual Account", group: "Virtual Account" },
  { id: "mandiri_va", label: "Mandiri Virtual Account", group: "Virtual Account" },
  { id: "gopay", label: "GoPay", group: "E-wallet" },
  { id: "ovo", label: "OVO", group: "E-wallet" },
  { id: "shopeepay", label: "ShopeePay", group: "E-wallet" },
] as const;

export type PaymentMethodId = (typeof PAYMENT_METHODS)[number]["id"];

/** The notification the simulated gateway posts, shaped like common Indonesian gateways'. */
export interface SimulatorNotification {
  transaction_id: string;
  order_id: string; // our payment id
  transaction_status: "settlement" | "deny" | "expire";
  gross_amount: string; // "150000.00"
  payment_type: PaymentMethodId;
  transaction_time: string;
}

export class WebhookSignatureError extends Error {
  constructor() {
    super("Signature webhook tidak valid");
  }
}

function secret(): string {
  const s = process.env.PAYMENT_SIMULATOR_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("PAYMENT_SIMULATOR_SECRET belum di-set");
  return "dev-simulator-secret";
}

export function sign(rawBody: string): string {
  return createHmac("sha256", secret()).update(rawBody).digest("hex");
}

export function verifyWebhook(rawBody: string, headers: Headers): PaymentResult {
  const a = Buffer.from(headers.get(SIGNATURE_HEADER) ?? "", "hex");
  const b = Buffer.from(sign(rawBody), "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new WebhookSignatureError();
  const n = JSON.parse(rawBody) as SimulatorNotification;
  return {
    paymentId: n.order_id,
    status: n.transaction_status === "settlement" ? "paid" : n.transaction_status === "deny" ? "failed" : "expired",
    amount: Math.round(Number(n.gross_amount)),
    method: n.payment_type,
    raw: n,
  };
}

export function paymentUrl(paymentId: string) {
  return `/bayar/${paymentId}`;
}

/** Deterministic fake VA number for a payment, per bank. */
export function virtualAccount(paymentId: string, method: string) {
  const prefix = { bca_va: "39012", bni_va: "98817", mandiri_va: "89508" }[method] ?? "88080";
  let n = 0;
  for (const ch of paymentId) n = (n * 31 + ch.charCodeAt(0)) % 1e11;
  return prefix + String(n).padStart(11, "0");
}
