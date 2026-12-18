import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { BrandProvider } from "@/components/brand";
import "./globals.css";

// Variable weight and width: the condensed end sets every headline.
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });

export const metadata: Metadata = {
  title: "Booking Cuy",
  description: "Cari dan booking lapangan, meja biliar, studio, sampai barbershop. Pilih jam kosong, bayar DP, langsung terkonfirmasi.",
};

export const viewport: Viewport = {
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#10131a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${archivo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-stone-900 focus:px-3 focus:py-2 focus:text-sm focus:text-white"
        >
          Langsung ke konten
        </a>
        <BrandProvider>{children}</BrandProvider>
      </body>
    </html>
  );
}
