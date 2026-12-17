import { PublicFooter, PublicHeader } from "@/components/public-header";
import { LookupForm } from "./lookup-form";

export default function CekBookingPage() {
  return (
    <>
      <PublicHeader />
      <main id="main" className="mx-auto w-full max-w-md flex-1 px-4 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Cek booking</h1>
        <p className="mt-1 text-sm text-stone-600">Masukkan kode booking dan nomor HP yang dipakai saat booking.</p>
        <LookupForm />
      </main>
      <PublicFooter />
    </>
  );
}
