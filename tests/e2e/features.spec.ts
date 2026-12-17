import { expect, test, type Page } from "@playwright/test";
import { addDays, jakartaNow } from "../../src/lib/time";

// Phase 2 features on the futsal demo seeded by global-setup.
const DATE = addDays(jakartaNow().date, 4);

async function pick(page: Page, court: string, times: string[], date = DATE) {
  await page.goto("/book/kemang");
  await page.locator(`[data-date="${date}"]`).click();
  await page.getByRole("button", { name: new RegExp(court) }).click();
  for (const t of times) await page.locator(`[data-slot="${t}"]`).click();
}

async function pay(page: Page) {
  await expect(page).toHaveURL(/\/bayar\//);
  await page.getByRole("button", { name: "Bayar berhasil" }).click();
  await expect(page.getByTestId("booking-headline")).toHaveText("Booking kamu sudah terkonfirmasi");
}

async function staffLogin(page: Page, email = "owner@demo.test") {
  await page.goto("/admin");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill("demo12345");
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page.getByRole("link", { name: "Kalender" }).first()).toBeVisible();
}

test("member discount and voucher are priced by the server and kept on the booking", async ({ page }) => {
  await pick(page, "Lapangan 2", ["10:00", "11:00"]);
  await page.locator('input[name="name"]').fill("Member Demo");
  await page.locator('input[name="phone"]').fill("081299990000");
  const summary = page.getByTestId("price-summary");
  await expect(summary).toContainText("Member Gold 20%");
  await page.locator('input[name="voucher"]').fill("HEMAT20");
  await page.getByRole("button", { name: "Pakai" }).click();
  await expect(summary).toContainText("Voucher HEMAT20");
  const total = (await page.getByTestId("total").textContent())!;
  await page.getByRole("button", { name: /Lanjut bayar/ }).click();
  await pay(page);
  await expect(page.getByText("Member Gold 20%")).toBeVisible();
  await expect(page.getByText("Voucher HEMAT20")).toBeVisible();
  await expect(page.locator("dl")).toContainText(total.trim());
});

test("unknown voucher shows the reason and does not block the price", async ({ page }) => {
  await pick(page, "Lapangan 2", ["13:00"]);
  await page.locator('input[name="voucher"]').fill("NGASAL");
  await page.getByRole("button", { name: "Pakai" }).click();
  await expect(page.getByText("Kode voucher tidak ditemukan")).toBeVisible();
});

test("customer cancels online within policy and gets the refund", async ({ page }) => {
  await pick(page, "Lapangan 1", ["09:00"]);
  await page.locator('input[name="name"]').fill("Batal Sendiri");
  await page.locator('input[name="phone"]').fill("081255556666");
  await page.getByText(/Bayar lunas/).click();
  await page.getByRole("button", { name: /Lanjut bayar/ }).click();
  await pay(page);
  await page.getByRole("button", { name: "Batalkan" }).click();
  await page.locator('input[name="confirmPhone"]').fill("081255556666");
  await page.getByRole("button", { name: "Ya, batalkan booking" }).click();
  await expect(page.getByText(/dikembalikan ke metode pembayaran asal/)).toBeVisible();
  await expect(page.getByTestId("booking-headline")).toHaveText("Booking dibatalkan");

  await pick(page, "Lapangan 1", []);
  await expect(page.locator('[data-slot="09:00"]')).toHaveAttribute("data-state", "available");
});

test("customer reschedules online", async ({ page }) => {
  await pick(page, "Lapangan 1", ["12:00"]);
  await page.locator('input[name="name"]').fill("Pindah Jam");
  await page.locator('input[name="phone"]').fill("081266667777");
  await page.getByRole("button", { name: /Lanjut bayar/ }).click();
  await pay(page);
  await page.getByRole("button", { name: "Ganti jadwal" }).click();
  await page.locator('select[name="newStart"]').selectOption("14:00");
  await page.locator('input[name="confirmPhone"]').fill("081266667777");
  await page.getByRole("button", { name: "Simpan jadwal baru" }).click();
  await expect(page.getByText("Jadwal berhasil diganti.")).toBeVisible();
  await expect(page.locator("dl").getByText("14:00–15:00")).toBeVisible();
  // Policy allows one change: the button is now disabled.
  await expect(page.getByRole("button", { name: "Ganti jadwal" })).toBeDisabled();
});

test("staff books a weekly series; WhatsApp outbox and reports work", async ({ page }) => {
  await staffLogin(page, "admin.kemang@demo.test");
  await page.getByLabel("Pilih tanggal").fill(DATE);
  await page.locator('[data-cell="lap-3|21:00"]').click();
  await page.locator('input[name="name"]').fill("Liga Kantor");
  await page.locator('input[name="phone"]').fill("081277778888");
  await page.locator('select[name="repeat"]').selectOption("4");
  await page.getByRole("button", { name: "Buat 4 booking" }).click();
  await expect(page.locator("[data-booking]").filter({ hasText: "Liga Kantor" }).getByRole("img", { name: "Booking rutin" })).toBeVisible();
  await page.getByLabel("Pilih tanggal").fill(addDays(DATE, 21));
  await expect(page.locator("[data-booking]").filter({ hasText: "Liga Kantor" })).toBeVisible();

  await page.getByRole("link", { name: "Notifikasi WA" }).first().click();
  await expect(page.getByText("Liga Kantor").first()).toBeVisible();
  await expect(page.getByText(/terkonfirmasi/).first()).toBeVisible();

  await page.getByRole("link", { name: "Laporan" }).first().click();
  await expect(page.getByText("Pendapatan per hari")).toBeVisible();
  await expect(page.getByText("Jam ramai")).toBeVisible();
});

test("cashier cannot see owner menus", async ({ page }) => {
  await staffLogin(page, "kasir.bsd@demo.test");
  for (const name of ["Voucher", "Laporan", "Staf", "Cabang & harga"]) {
    await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
  }
});

test("partners sign in from the public header via /mitra and /login", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Untuk pemilik usaha" }).click();
  await expect(page).toHaveURL(/\/mitra$/);
  await page.getByRole("link", { name: "Sudah jadi mitra? Masuk" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.locator('input[name="email"]').fill("owner@demo.test");
  await page.locator('input[name="password"]').fill("salah-password");
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page.getByText("Email atau password salah")).toBeVisible();
  await page.locator('input[name="password"]').fill("demo12345");
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Kalender", level: 1 })).toBeVisible();
  // Signed in already: /login goes straight to the dashboard.
  await page.goto("/login");
  await expect(page).toHaveURL(/\/admin$/);
});
