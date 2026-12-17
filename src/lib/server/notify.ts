import { adminDb } from "../firebase/admin";
import { col } from "../booking/engine";
import { formatDateId, formatRupiah } from "../time";
import { DEFAULT_BRAND_NAME } from "../brand-defaults";
import type { Booking, Notification } from "../types";

// WhatsApp notifications, simulated: each message is written to the
// `notifications` collection (shown in the dashboard as an outbox) instead of
// being sent. Swapping in a real sender later only touches deliver().

export type NotifyEvent =
  | "booking_confirmed"
  | "booking_pending"
  | "booking_cancelled"
  | "booking_rescheduled"
  | "booking_refunded"
  | "booking_reminder"
  | "payment_conflict";

/** Messages go out under the business's own name. */
async function businessName(b: Booking): Promise<string> {
  const snap = await adminDb().collection(col.businesses).doc(b.businessId).get();
  return (snap.get("name") as string) ?? DEFAULT_BRAND_NAME;
}

async function labels(b: Booking) {
  const db = adminDb();
  const [br, res] = await Promise.all([
    db.collection(col.branches).doc(b.branchId).get(),
    db.collection(col.resources(b.branchId)).doc(b.resourceId).get(),
  ]);
  return { branch: (br.get("name") as string) ?? b.branchId, resource: (res.get("name") as string) ?? b.resourceId };
}

function link(b: Booking) {
  const base = process.env.PUBLIC_BASE_URL ?? "";
  return `${base}/booking/${b.id}`;
}

export function render(event: NotifyEvent, b: Booking, ctx: { business: string; branch: string; resource: string; extra?: string }) {
  const when = `${formatDateId(b.date)}, ${b.startTime}–${b.endTime}`;
  const what = [b.serviceName, ctx.resource].filter(Boolean).join(" · ");
  const head = `*${ctx.business}*\nHalo ${b.customer.name},`;
  const detail = `Kode: *${b.code}*\n${ctx.branch} · ${what}\n${when}`;
  const due = b.total - b.paidAmount;
  switch (event) {
    case "booking_pending":
      return `${head} booking kamu sudah kami tahan. Selesaikan pembayaran ${formatRupiah(b.paymentPlan === "full" ? b.total : b.dpAmount)} dalam 15 menit ya.\n\n${detail}\n\n${link(b)}`;
    case "booking_confirmed":
      return `${head} booking kamu *terkonfirmasi* ✅\n\n${detail}\nDibayar: ${formatRupiah(b.paidAmount)}${due > 0 ? `\nSisa di lokasi: ${formatRupiah(due)}` : ""}\n\nTunjukkan kode ini ke kasir. ${link(b)}`; // WhatsApp message text, not UI. taste-skill-ignore
    case "booking_cancelled":
      return `${head} booking *${b.code}* (${when}) sudah dibatalkan.${b.cancelReason ? `\nAlasan: ${b.cancelReason}` : ""}`;
    case "booking_rescheduled":
      return `${head} jadwal booking kamu sudah dipindah.\n\n${detail}\n\n${link(b)}`;
    case "booking_refunded":
      return `${head} dana ${ctx.extra ?? ""} untuk booking *${b.code}* sudah kami kembalikan ke metode pembayaran asal (simulasi).`;
    case "booking_reminder":
      return `${head} pengingat jadwal kamu:\n\n${detail}${due > 0 ? `\nSisa pembayaran di lokasi: ${formatRupiah(due)}` : ""}\n\nSampai ketemu!`;
    case "payment_conflict":
      return `${head} pembayaran kamu untuk *${b.code}* sudah masuk, tapi waktu pembayaran sudah habis dan jadwalnya terisi. Admin kami akan menghubungi kamu untuk refund atau pindah jadwal.`;
  }
}

async function deliver(n: Omit<Notification, "id">) {
  await adminDb().collection(col.notifications).add(n);
}

/** Best effort: a notification failing must never fail the booking action. */
export async function notify(event: NotifyEvent, b: Booking, extra?: string) {
  try {
    const [business, l] = await Promise.all([businessName(b), labels(b)]);
    await deliver({
      at: Date.now(),
      channel: "whatsapp",
      to: b.customer.phone,
      toName: b.customer.name,
      template: event,
      body: render(event, b, { business, ...l, extra }),
      bookingId: b.id,
      businessId: b.businessId,
      branchId: b.branchId,
      status: "simulated",
    });
  } catch (e) {
    console.error("notifikasi gagal", e);
  }
}

export async function notifyById(event: NotifyEvent, bookingId: string, extra?: string) {
  const snap = await adminDb().collection(col.bookings).doc(bookingId).get();
  if (snap.exists) await notify(event, { id: snap.id, ...snap.data() } as Booking, extra);
}
