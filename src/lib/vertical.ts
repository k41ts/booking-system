import type { Vertical } from "./types";

/**
 * Wording per kind of business. The engine is the same for all of them: a
 * resource (lapangan, studio, kapster) is booked in slots, optionally through
 * a service that fixes the duration and price.
 */
export interface VerticalConfig {
  label: string;
  resource: string; // "Lapangan"
  resourceLower: string; // "lapangan"
  resourceTypeLabel: string; // field label for Resource.type
  serviceLabel: string; // "Paket", "Layanan"
  unit: string; // how a slot is spoken of: "jam", "sesi"
  /** Placeholder for the booking name. */
  customerHint: string;
}

export const VERTICALS: Record<Vertical, VerticalConfig> = {
  futsal: {
    label: "Lapangan olahraga",
    resource: "Lapangan",
    resourceLower: "lapangan",
    resourceTypeLabel: "Jenis lantai",
    serviceLabel: "Paket",
    unit: "jam",
    customerHint: "Nama kamu atau nama tim",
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

export function verticalOf(v: Vertical | undefined | null): VerticalConfig {
  return VERTICALS[v ?? "futsal"] ?? VERTICALS.futsal;
}
