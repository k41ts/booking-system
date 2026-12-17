import { expect, test, type Page } from "@playwright/test";
import { addDays, jakartaNow } from "../../src/lib/time";

// The marketplace: every category from one home page, customer accounts,
// and the platform team's view. Uses the demo seeded by global-setup.
const DATE = addDays(jakartaNow().date, 3);

async function signIn(page: Page, path: string, email: string) {
  await page.goto(path);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill("demo12345");
  await page.getByRole("button", { name: "Masuk" }).click();
}

test("home lists every category and filters by search and category", async ({ page }) => {
  await page.goto("/");
  for (const name of ["Arena Kita", "Rally Padel Club", "GOR Smash", "Cue Lounge", "Main Terus Rental PS", "Suara Kita Family Karaoke", "Snapshot Studio", "Kapten Barber", "Rambut & Co. Salon", "Baseline Tennis Court"]) {
    await expect(page.getByRole("heading", { level: 3, name })).not.toHaveCount(0);
  }
  await page.getByRole("searchbox").fill("padel");
  await page.getByRole("button", { name: "Cari" }).click();
  await expect(page).toHaveURL(/q=padel/);
  await expect(page.getByRole("heading", { level: 3, name: "Rally Padel Club" })).not.toHaveCount(0);
  await expect(page.getByRole("heading", { level: 3, name: "Kapten Barber" })).toHaveCount(0);
});

test("barbershop: pick a service and a kapster, pay, confirmed", async ({ page }) => {
  await page.goto("/?q=kapten");
  await page.getByRole("link", { name: /Kapten Barber.*Tebet/ }).click();
  await expect(page).toHaveURL(/\/book\/tebet/);

  await page.getByRole("button", { name: /Coloring/ }).click();
  await expect(page.getByRole("heading", { name: /Kapster/ })).toBeVisible();
  // Coloring is for senior barbers only.
  await expect(page.getByRole("button", { name: /^Raka/ })).toHaveCount(0);
  await page.locator(`[data-date="${DATE}"]`).click();
  await page.getByRole("button", { name: /^Bima/ }).click();
  await page.locator('[data-slot="13:00"]').click();
  await expect(page.locator("dl").getByText("13:00–14:30")).toBeVisible();
  await expect(page.getByTestId("total")).toHaveText("Rp275.000");

  await page.locator('input[name="name"]').fill("Pelanggan Barber");
  await page.locator('input[name="phone"]').fill("081211113333");
  await page.getByRole("button", { name: /Lanjut bayar Rp25.000/ }).click();
  await page.getByRole("button", { name: "Bayar berhasil" }).click();
  await expect(page.getByTestId("booking-headline")).toHaveText("Booking kamu sudah terkonfirmasi");
  await expect(page.getByText("Kapten Barber").first()).toBeVisible();
  await expect(page.locator("dl").getByText("Coloring / Highlight", { exact: true })).toBeVisible();
});

test("signed-in customer books and finds it under Booking saya", async ({ page }) => {
  await signIn(page, "/masuk", "pelanggan@demo.test");
  await expect(page.getByRole("link", { name: "Booking saya" })).toBeVisible();

  await page.goto("/book/cue-kemanggisan");
  await page.locator(`[data-date="${DATE}"]`).click();
  await page.getByRole("button", { name: /Meja 3/ }).click();
  await page.locator('[data-slot="14:00"]').click();
  // Name and phone come from the account.
  await expect(page.locator('input[name="name"]')).toHaveValue("Nadia Putri");
  await page.getByRole("button", { name: /Lanjut bayar/ }).click();
  await page.getByRole("button", { name: "Bayar berhasil" }).click();
  await expect(page.getByTestId("booking-headline")).toHaveText("Booking kamu sudah terkonfirmasi");

  await page.goto("/akun");
  await expect(page.getByRole("heading", { level: 1, name: "Halo, Nadia" })).toBeVisible();
  await expect(page.getByText("Cue Lounge").first()).toBeVisible();
  await expect(page.getByText("Rally Padel Club").first()).toBeVisible();
});

test("platform team sees every business and can act as one", async ({ page }) => {
  await signIn(page, "/admin", "platform@demo.test");
  await page.getByRole("link", { name: "Semua bisnis" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Semua bisnis" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Volea Padel Bandung" })).toBeVisible();
  await page.getByTestId("business-select").selectOption("kapten-barber");
  await page.getByRole("link", { name: "Kalender" }).first().click();
  await expect(page.locator("[data-cell]").first()).toBeVisible();
});

test("an owner sees only their own business and cannot add branches", async ({ page }) => {
  await signIn(page, "/admin", "owner.rally-padel@demo.test");
  await expect(page.getByRole("link", { name: "Kalender" }).first()).toBeVisible();
  await expect(page.getByTestId("business-select")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Semua bisnis" })).toHaveCount(0);
  await page.getByRole("link", { name: "Cabang & harga" }).first().click();
  // Only this business's branches are offered.
  await expect(page.getByRole("option", { name: "Alam Sutera" }).first()).toBeAttached();
  await expect(page.getByRole("option", { name: "Kemang" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cabang baru" })).toHaveCount(0);
});
