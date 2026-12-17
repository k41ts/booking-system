import { expect, test, type Page } from "@playwright/test";
import { addDays, jakartaNow } from "../../src/lib/time";

// Three days out: no seeded bookings there, and every slot is in the future.
const DATE = addDays(jakartaNow().date, 3);

async function pickSlots(page: Page, court: string, times: string[]) {
  await page.goto("/book/kemang");
  await page.locator(`[data-date="${DATE}"]`).click();
  await page.getByRole("button", { name: new RegExp(court) }).click();
  for (const t of times) await page.locator(`[data-slot="${t}"]`).click();
}

async function fillCustomer(page: Page, name: string) {
  await page.locator('input[name="name"]').fill(name);
  await page.locator('input[name="phone"]').fill("081299998888");
}

async function staffLogin(page: Page, email: string) {
  await page.goto("/admin");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill("demo12345");
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page.getByRole("link", { name: "Kalender" }).first()).toBeVisible();
}

test("customer books, pays the DP, and staff see it on the calendar", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Arena Kita.*Kemang/ }).click();
  await expect(page).toHaveURL(/\/book\/kemang/);

  await pickSlots(page, "Lapangan 2", ["10:00", "11:00"]);
  await expect(page.getByText("10:00–12:00 (2 jam)")).toBeVisible();
  await fillCustomer(page, "Pelanggan E2E");
  await page.getByRole("button", { name: /Lanjut bayar/ }).click();

  await expect(page).toHaveURL(/\/bayar\//);
  await expect(page.getByText("Simulasi hasil pembayaran")).toBeVisible();
  await page.getByRole("button", { name: "Bayar berhasil" }).click();

  await expect(page).toHaveURL(/\/booking\//);
  await expect(page.getByTestId("booking-headline")).toHaveText("Booking kamu sudah terkonfirmasi");
  const code = (await page.getByTestId("booking-code").textContent())!.trim();
  expect(code).toMatch(/^BK-[A-Z0-9]{6}$/);

  // The slots now read as booked for every other customer.
  await page.goto("/book/kemang");
  await page.locator(`[data-date="${DATE}"]`).click();
  await page.getByRole("button", { name: /Lapangan 2/ }).click();
  await expect(page.locator('[data-slot="10:00"]')).toHaveAttribute("data-state", "booked");

  // Lookup by code + phone.
  await page.goto("/cek-booking");
  await page.getByPlaceholder("BK-XXXXXX").fill(code);
  await page.getByPlaceholder("08xxxxxxxxxx").fill("+62 812-9999-8888");
  await page.getByRole("button", { name: "Cari booking" }).click();
  await expect(page.getByTestId("booking-code")).toHaveText(code);

  // Staff calendar, separate browser session.
  const staff = await browser.newPage();
  await staffLogin(staff, "admin.kemang@demo.test");
  await staff.getByLabel("Pilih tanggal").fill(DATE);
  const cell = staff.locator(`[data-booking="${code}"]`);
  await expect(cell).toContainText("Pelanggan E2E");
  await expect(cell).toContainText("Terkonfirmasi");

  // Check in and settle the balance.
  await cell.click();
  await staff.getByRole("button", { name: "Check-in" }).click();
  await expect(cell).toContainText("Sedang main");
  await cell.click();
  await staff.getByRole("button", { name: /Pelunasan/ }).click();
  await staff.getByRole("button", { name: "Catat pelunasan" }).click();
  await expect(cell).not.toContainText("kurang");
  await staff.close();
});

test("letting the payment expire releases the slot", async ({ page }) => {
  await pickSlots(page, "Lapangan 3", ["14:00"]);
  await fillCustomer(page, "Telat Bayar");
  await page.getByRole("button", { name: /Lanjut bayar/ }).click();
  await expect(page).toHaveURL(/\/bayar\//);

  // While unpaid the slot is held for everyone else.
  const other = await page.context().newPage();
  await other.goto("/book/kemang");
  await other.locator(`[data-date="${DATE}"]`).click();
  await other.getByRole("button", { name: /Lapangan 3/ }).click();
  await expect(other.locator('[data-slot="14:00"]')).toHaveAttribute("data-state", "held");

  await page.getByRole("button", { name: "Biarkan expired" }).click();
  await expect(page.getByTestId("booking-headline")).toHaveText("Waktu pembayaran habis");

  // Live update: the other customer's grid frees the slot without a reload.
  await expect(other.locator('[data-slot="14:00"]')).toHaveAttribute("data-state", "available");
});

test("walk-in entered by staff blocks the slot online", async ({ page, browser }) => {
  const staff = await browser.newPage();
  await staffLogin(staff, "admin.kemang@demo.test");
  await staff.getByLabel("Pilih tanggal").fill(DATE);
  await staff.locator('[data-cell="lap-1|16:00"]').click();
  await staff.locator('input[name="name"]').fill("Walk In FC");
  await staff.locator('input[name="phone"]').fill("081277776666");
  await staff.getByRole("button", { name: /Simpan booking/ }).click();
  await expect(staff.locator("[data-booking]").filter({ hasText: "Walk In FC" })).toBeVisible();
  await staff.close();

  await pickSlots(page, "Lapangan 1", []);
  await expect(page.locator('[data-slot="16:00"]')).toHaveAttribute("data-state", "booked");
});

test("parallel API requests for one slot: exactly one booking", async ({ request }) => {
  const body = {
    branchId: "kemang",
    resourceId: "lap-2",
    date: DATE,
    startTimes: ["21:00"],
    customer: { name: "Race", phone: "081211112222" },
    paymentPlan: "dp",
  };
  const res = await Promise.all(Array.from({ length: 10 }, () => request.post("/api/bookings", { data: body })));
  const statuses = res.map((r) => r.status()).sort();
  expect(statuses.filter((s) => s === 201)).toHaveLength(1);
  expect(statuses.filter((s) => s === 409)).toHaveLength(9);
});

test("payment webhook rejects a bad signature", async ({ request }) => {
  const r = await request.post("/api/payments/webhook", {
    data: { order_id: "x", transaction_status: "settlement", gross_amount: "1.00" },
    headers: { "x-simulator-signature": "00" },
  });
  expect(r.status()).toBe(401);
});

test("staff API: cashier of another branch is refused, admin of the branch is not", async ({ request }) => {
  const created = await request.post("/api/bookings", {
    data: {
      branchId: "kemang",
      resourceId: "lap-3",
      date: DATE,
      startTimes: ["22:00"],
      customer: { name: "Cross", phone: "081233334444" },
      paymentPlan: "full",
    },
  });
  expect(created.status()).toBe(201);
  const { bookingId } = await created.json();

  const token = async (email: string) => {
    const r = await request.post(
      "http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key",
      { data: { email, password: "demo12345", returnSecureToken: true } },
    );
    return (await r.json()).idToken as string;
  };
  const cancel = (t: string | null) =>
    request.patch(`/api/admin/bookings/${bookingId}`, {
      data: { action: "cancel", reason: "uji akses" },
      headers: t ? { authorization: `Bearer ${t}` } : {},
    });

  expect((await cancel(null)).status()).toBe(401);
  expect((await cancel(await token("kasir.bsd@demo.test"))).status()).toBe(403);
  expect((await cancel(await token("admin.kemang@demo.test"))).status()).toBe(200);
});

test("@mobile booking page works on a phone", async ({ page }) => {
  await pickSlots(page, "Lapangan 2", ["08:00"]);
  await expect(page.getByText("Ringkasan booking")).toBeVisible();
  await expect(page.getByRole("button", { name: /Lanjut bayar/ })).toBeVisible();
});
