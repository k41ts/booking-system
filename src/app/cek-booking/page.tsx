import { SplitPage } from "@/components/split-page";
import { LookupForm } from "./lookup-form";

export const metadata = { title: "Cek booking" };

export default function CekBookingPage() {
  return (
    <SplitPage photo={32474981} line="Jam kamu aman">
      <h1 className="display text-6xl">Cek booking</h1>
      <p className="mt-4 text-lg leading-7">Masukkan kode booking dan nomor HP yang dipakai saat booking.</p>
      <LookupForm />
    </SplitPage>
  );
}
