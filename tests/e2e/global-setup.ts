import { execSync } from "node:child_process";

// Fresh demo data before every run, then compile the main routes once so the
// first test does not pay the dev server's cold-compile time.
export default async function globalSetup() {
  execSync("npx tsx --env-file=.env.local scripts/seed.ts --light", { stdio: "inherit" });
  const base = "http://127.0.0.1:3100";
  for (const path of ["/", "/login", "/masuk", "/akun", "/mitra", "/book/kemang", "/booking/x", "/bayar/x", "/admin", "/admin/reports", "/cek-booking"]) {
    await fetch(base + path).catch(() => {});
  }
  await fetch(base + "/api/bookings/x").catch(() => {});
  await fetch(base + "/api/quote", { method: "POST", body: "{}" }).catch(() => {});
}
