import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { BrandProvider } from "@/components/brand";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Booking Online",
  description: "Booking online: pilih jadwal, bayar DP, langsung terkonfirmasi.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <BrandProvider>{children}</BrandProvider>
      </body>
    </html>
  );
}
