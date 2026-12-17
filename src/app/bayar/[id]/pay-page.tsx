"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Alert, Button, PageLoading, Spinner, cx } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useNow } from "@/lib/client/hooks";
import { formatRupiah } from "@/lib/time";
import { IconCopy, IconShieldCheck } from "@/components/icons";

interface Charge {
  id: string;
  amount: number;
  type: string;
  status: "pending" | "paid" | "failed" | "expired";
  expired: boolean;
  expiresAt: number | null;
  merchant: string;
  bookingId: string;
  bookingCode: string;
  item: string;
  methods: { id: string; label: string; group: string }[];
  virtualAccounts: Record<string, string>;
}

type Outcome = "settlement" | "deny" | "expire";

// Hosted payment page of the built-in payment gateway simulation. It looks and
// flows like a real gateway's checkout; the "Simulasi" panel stands in for the
// customer's bank or e-wallet app and decides how the payment ends.
export function PayPage({ paymentId }: { paymentId: string }) {
  const router = useRouter();
  const now = useNow(1000);
  const [charge, setCharge] = useState<Charge | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState("qris");
  const [busy, setBusy] = useState<Outcome | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api<Charge>(`/api/simulator/${paymentId}`).then(setCharge, (e) => setError(e.message));
  }, [paymentId]);

  if (error && !charge) return <Alert>{error}</Alert>;
  if (!charge) return <PageLoading />;

  const remaining = charge.expiresAt ? Math.max(0, charge.expiresAt - now) : 0;
  const timedOut = charge.status === "pending" && (charge.expired || remaining === 0);
  const open = charge.status === "pending" && !timedOut;
  const mm = String(Math.floor(remaining / 60000)).padStart(2, "0");
  const ss = String(Math.floor((remaining % 60000) / 1000)).padStart(2, "0");
  const groups = [...new Set(charge.methods.map((m) => m.group))];
  const current = charge.methods.find((m) => m.id === method)!;

  async function simulate(outcome: Outcome) {
    setBusy(outcome);
    setError(null);
    try {
      // A short pause so the demo shows a "processing" state like a real bank.
      await new Promise((r) => setTimeout(r, 700));
      await api(`/api/simulator/${paymentId}`, { body: { outcome, method } });
      router.push(`/booking/${charge!.bookingId}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }

  return (
    <div className="fade-in w-full max-w-md">
      <div className="mb-3 flex items-center justify-between text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-stone-700">
          <IconShieldCheck className="text-emerald-700" />
          Pembayaran aman
        </span>
        <span className="rounded bg-amber-100 px-2 py-0.5 font-medium text-amber-800">Simulasi · tanpa uang sungguhan</span>
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
        <div className="border-b border-stone-100 p-5">
          <p className="text-sm text-stone-500">{charge.merchant}</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums" data-testid="pay-amount">
            {formatRupiah(charge.amount)}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {charge.type === "full" ? "Pembayaran lunas" : "DP"} · {charge.bookingCode} · {charge.item}
          </p>
          {open && (
            <p className={cx("mt-3 text-sm", remaining < 60_000 ? "text-red-600" : "text-stone-600")}>
              Selesaikan dalam <span className="font-mono font-semibold">{mm}:{ss}</span>
            </p>
          )}
        </div>

        {!open ? (
          <div className="space-y-4 p-5">
            <Alert tone={charge.status === "paid" ? "success" : "info"}>
              {charge.status === "paid"
                ? "Tagihan ini sudah dibayar."
                : timedOut
                  ? "Batas waktu pembayaran sudah habis."
                  : "Tagihan ini sudah ditutup."}
            </Alert>
            <Button className="w-full" onClick={() => router.push(`/booking/${charge.bookingId}`)}>
              Lihat booking
            </Button>
          </div>
        ) : busy ? (
          <div className="flex min-h-72 flex-col items-center justify-center gap-3 p-5 text-sm text-stone-600">
            <Spinner className="size-8" />
            {busy === "settlement" ? "Memproses pembayaran…" : busy === "deny" ? "Menunggu respons bank…" : "Menutup tagihan…"}
          </div>
        ) : (
          <>
            <div className="space-y-3 border-b border-stone-100 p-5">
              {groups.map((g) => (
                <div key={g}>
                  <p className="mb-1.5 text-sm font-medium text-stone-700">{g}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {charge.methods
                      .filter((m) => m.group === g)
                      .map((m) => (
                        <button
                          key={m.id}
                          onClick={() => {
                            setMethod(m.id);
                            setCopied(false);
                          }}
                          aria-pressed={method === m.id}
                          className={cx(
                            "rounded-lg border px-3 py-1.5 text-sm",
                            method === m.id ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 hover:border-stone-400",
                          )}
                        >
                          {m.label.replace(" Virtual Account", " VA")}
                        </button>
                      ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex min-h-52 flex-col items-center justify-center p-5 text-center">
              {current.group === "QRIS" && (
                <>
                  <QRCodeSVG value={`SIMQRIS|${charge.id}|${charge.amount}`} size={168} />
                  <p className="mt-3 text-xs text-stone-500">Scan pakai aplikasi bank atau e-wallet apa pun</p>
                </>
              )}
              {current.group === "Virtual Account" && (
                <>
                  <p className="text-sm text-stone-500">Nomor {current.label}</p>
                  <button
                    className="mt-1 inline-flex items-center gap-2 rounded-md px-2 font-mono text-2xl font-semibold tracking-wider tabular-nums hover:bg-stone-100"
                    aria-label={`Salin nomor ${current.label}`}
                    onClick={() => {
                      navigator.clipboard?.writeText(charge.virtualAccounts[method]).catch(() => {});
                      setCopied(true);
                    }}
                    title="Salin"
                  >
                    {charge.virtualAccounts[method]}
                    <IconCopy size={18} className="text-stone-500" />
                  </button>
                  <p className="mt-1 text-xs text-stone-600" aria-live="polite">{copied ? "Nomor tersalin" : "Ketuk nomor untuk menyalin"}</p>
                  <p className="mt-3 text-xs text-stone-500">Transfer tepat {formatRupiah(charge.amount)} lewat m-banking atau ATM</p>
                </>
              )}
              {current.group === "E-wallet" && (
                <>
                  <p className="text-sm text-stone-600">Buka aplikasi {current.label} lalu setujui pembayaran.</p>
                  <p className="mt-2 text-xs text-stone-500">Di HP, tombol ini biasanya membuka aplikasinya langsung.</p>
                </>
              )}
            </div>

            <div className="space-y-2 border-t border-dashed border-amber-300 bg-amber-50 p-5">
              <h2 className="text-sm font-semibold text-amber-900">Simulasi hasil pembayaran</h2>
              <p className="text-sm text-amber-900">Pilih apa yang terjadi di bank / e-wallet pelanggan.</p>
              {error && <Alert>{error}</Alert>}
              <Button className="w-full" onClick={() => simulate("settlement")}>
                Bayar berhasil
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={() => simulate("deny")}>
                  Gagal
                </Button>
                <Button variant="secondary" onClick={() => simulate("expire")}>
                  Biarkan expired
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
      <button onClick={() => router.push(`/booking/${charge.bookingId}`)} className="mt-4 w-full text-center text-sm text-stone-500 hover:text-stone-800">
        Bayar nanti, kembali ke booking
      </button>
    </div>
  );
}
