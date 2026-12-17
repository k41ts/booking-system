import type { Vertical } from "./types";

/**
 * Wording per kind of business. The engine is the same for all of them: a
 * resource (lapangan, meja, room, kapster) is booked in slots, optionally
 * through a service that fixes the duration and price.
 */
export interface VerticalConfig {
  /** Category name on the marketplace. */
  label: string;
  resource: string; // "Lapangan"
  resourceLower: string; // "lapangan"
  resourceTypeLabel: string; // field label for Resource.type
  serviceLabel: string; // "Paket", "Layanan"
  unit: string; // how a slot is spoken of: "jam", "sesi"
  /** Placeholder for the booking name. */
  customerHint: string;
}

const court = (label: string, typeLabel = "Jenis lantai"): VerticalConfig => ({
  label,
  resource: "Lapangan",
  resourceLower: "lapangan",
  resourceTypeLabel: typeLabel,
  serviceLabel: "Paket",
  unit: "jam",
  customerHint: "Nama kamu atau nama tim",
});

export const VERTICALS: Record<Vertical, VerticalConfig> = {
  futsal: court("Futsal & mini soccer"),
  padel: court("Padel", "Jenis court"),
  badminton: court("Badminton"),
  tenis: court("Tenis", "Permukaan"),
  billiard: {
    label: "Biliar",
    resource: "Meja",
    resourceLower: "meja",
    resourceTypeLabel: "Ukuran meja",
    serviceLabel: "Paket",
    unit: "jam",
    customerHint: "Nama kamu",
  },
  ps: {
    label: "Rental PS",
    resource: "Unit",
    resourceLower: "unit",
    resourceTypeLabel: "Konsol & layar",
    serviceLabel: "Paket",
    unit: "jam",
    customerHint: "Nama kamu",
  },
  karaoke: {
    label: "Karaoke",
    resource: "Room",
    resourceLower: "room",
    resourceTypeLabel: "Kapasitas",
    serviceLabel: "Paket",
    unit: "jam",
    customerHint: "Nama pemesan",
  },
  studio: {
    label: "Studio foto",
    resource: "Studio",
    resourceLower: "studio",
    resourceTypeLabel: "Ukuran / tema",
    serviceLabel: "Paket",
    unit: "sesi",
    customerHint: "Nama pemesan",
  },
  barbershop: {
    label: "Barbershop",
    resource: "Kapster",
    resourceLower: "kapster",
    resourceTypeLabel: "Level",
    serviceLabel: "Layanan",
    unit: "sesi",
    customerHint: "Nama kamu",
  },
  salon: {
    label: "Salon",
    resource: "Stylist",
    resourceLower: "stylist",
    resourceTypeLabel: "Keahlian",
    serviceLabel: "Layanan",
    unit: "sesi",
    customerHint: "Nama kamu",
  },
};

/** Marketplace order of the categories. */
export const CATEGORY_ORDER: Vertical[] = [
  "futsal",
  "padel",
  "badminton",
  "tenis",
  "billiard",
  "ps",
  "karaoke",
  "studio",
  "barbershop",
  "salon",
];

export function verticalOf(v: Vertical | undefined | null): VerticalConfig {
  return VERTICALS[v ?? "futsal"] ?? VERTICALS.futsal;
}
