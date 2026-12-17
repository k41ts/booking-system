import { execSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { addDays, jakartaNow } from "../../src/lib/time";

// Same engine, different business: the barbershop demo sells fixed-price
// services by kapster. Runs last (file name) and restores the futsal demo.
const seed = (v: string) => execSync(`npx tsx --env-file=.env.local scripts/seed.ts --vertical=${v} --light`, { stdio: "ignore" });

test.describe.configure({ mode: "serial" });
test.beforeAll(() => seed("barbershop"));
test.afterAll(() => seed("futsal"));

test("barbershop: pick a service and a kapster, pay, confirmed", async ({ page }) => {
  const date = addDays(jakartaNow().date, 3);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Kapten Barber" })).toBeVisible();
  await page.getByRole("link", { name: /Kapten Barber Tebet/ }).click();

  await page.getByRole("button", { name: /Coloring/ }).click();
  await expect(page.getByRole("heading", { name: /Kapster/ })).toBeVisible();
  // Coloring is for senior barbers only.
  await expect(page.getByRole("button", { name: /^Raka/ })).toHaveCount(0);
  await page.locator(`[data-date="${date}"]`).click();
  await page.getByRole("button", { name: /^Bima/ }).click();
  await page.locator('[data-slot="13:00"]').click();
  await expect(page.locator("dl").getByText("13:00–14:30")).toBeVisible();
  await expect(page.getByTestId("total")).toHaveText("Rp275.000");

  await page.locator('input[name="name"]').fill("Pelanggan Barber");
  await page.locator('input[name="phone"]').fill("081211113333");
  await page.getByRole("button", { name: /Lanjut bayar Rp25.000/ }).click();
  await page.getByRole("button", { name: "Bayar berhasil" }).click();
  await expect(page.getByTestId("booking-headline")).toHaveText("Booking kamu sudah terkonfirmasi");
  await expect(page.locator("dl").getByText("Coloring / Highlight", { exact: true })).toBeVisible();
});
