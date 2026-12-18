import type { Vertical } from "@/lib/types";

const px = (id: number) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1200`;

/** Each category wears the colour of the surface it is played (or done) on. */
export const FIELDS: Record<Vertical, { bg: string; ink: string; photo: string; line: string }> = {
  futsal: { bg: "#0d6b3a", ink: "#ffffff", photo: px(16378314), line: "Vinyl, sintetis, sampai rumput mini soccer. Sewa per jam." },
  padel: { bg: "#1b45d6", ink: "#ffffff", photo: px(40776000), line: "Court indoor dan outdoor, dari pagi sampai malam." },
  badminton: { bg: "#ffcb1f", ink: "#10131a", photo: px(8007089), line: "Cocok buat latihan rutin tiap minggu." },
  tenis: { bg: "#cf3f2a", ink: "#ffffff", photo: px(1784798), line: "Buka dari jam 6 pagi, sebelum matahari naik." },
  billiard: { bg: "#0b5a4b", ink: "#ffffff", photo: px(6253911), line: "Pilih mejanya, pilih jamnya. Paling ramai sehabis jam kantor." },
  ps: { bg: "#10234f", ink: "#ffffff", photo: px(28850990), line: "Konsol dan layar besar. Sewa sejam atau ambil paket." },
  karaoke: { bg: "#a5142f", ink: "#ffffff", photo: px(41520739), line: "Room kecil buat berdua, room besar buat satu kantor." },
  studio: { bg: "#f3a3c7", ink: "#10131a", photo: px(39232446), line: "Pilih paket dan jamnya. Datang, foto, selesai." },
  barbershop: { bg: "#a9561c", ink: "#ffffff", photo: px(13138476), line: "Pilih kapster langganan dan jamnya. Datang, langsung duduk." },
  salon: { bg: "#f4d6cd", ink: "#10131a", photo: px(1654834), line: "Potong, warna, perawatan. Stylist dan jamnya kamu yang tentukan." },
};

/** One day on Booking Cuy: what people book as the hours go by. */
export const DAY: { time: string; what: string; category: Vertical; photo: string; position?: string }[] = [
  { time: "07:00", what: "main badminton", category: "badminton", photo: px(8796050), position: "50% 25%" },
  { time: "10:00", what: "potong rambut", category: "barbershop", photo: px(19664876) },
  { time: "13:00", what: "foto studio", category: "studio", photo: px(1932666) },
  { time: "16:00", what: "main padel", category: "padel", photo: px(32474981) },
  { time: "19:00", what: "mini soccer", category: "futsal", photo: px(1378425) },
  { time: "20:00", what: "main biliar", category: "billiard", photo: px(19680649) },
  { time: "22:00", what: "karaokean", category: "karaoke", photo: px(29298514), position: "50% 35%" },
];
