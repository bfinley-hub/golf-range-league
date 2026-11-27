// Headless Chromium walkthrough at an Android phone viewport; saves screenshots.
// Usage: node scripts/shots.mjs [baseUrl] [outDir]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:4173/golf-range-league/";
const out = process.argv[3] ?? "/workspace/golf-range-league-shots";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36" });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const shot = async (name, full = false) => { await page.waitForTimeout(250); await page.screenshot({ path: `${out}/${name}.png`, fullPage: full }); console.log("saved", name); };

await page.goto(base, { waitUntil: "networkidle" });
await page.getByText("Start range session").waitFor();
await shot("01-home-empty");

await page.getByRole("button", { name: "Start range session" }).click();
await page.getByRole("button", { name: "150", exact: true }).click();
await page.getByRole("button", { name: "7I", exact: true }).click();
const seq = ["In zone", "Miss", "Bullseye", "In zone", "Near", "In zone", "Miss", "In zone", "Bullseye", "Near", "In zone", "Miss"];
for (const z of seq) await page.locator(".z", { hasText: z }).click();
await page.getByRole("button", { name: "PW", exact: true }).click();
await page.getByRole("button", { name: "100", exact: true }).click();
for (let i = 0; i < 40; i++) await page.locator(".z", { hasText: i % 3 ? "In zone" : "Near" }).click();
await shot("02-log-session");
await page.getByRole("button", { name: "Finish & score" }).click();
await page.getByText("XP").first().waitFor();
await shot("03-session-summary");
await page.getByRole("button", { name: "Nice" }).click();
await shot("04-home-after", true);

await page.getByRole("button", { name: "Import", exact: true }).click();
await page.getByRole("button", { name: "Garmin R10 sample" }).click();
await page.getByText("Save session").waitFor();
await shot("05-import-preview", true);
await page.getByRole("button", { name: "Save session" }).click();
await page.getByRole("button", { name: "Nice" }).click();

// Upload a real file through the file input too (GSPro sample)
await page.getByRole("button", { name: "Import", exact: true }).click();
await page.setInputFiles('input[type="file"]', "public/samples/sample-gspro-SYNTHETIC.csv");
await page.getByText("GSPro format").waitFor();
await shot("06-import-gspro-file");

await page.getByRole("button", { name: "League" }).click();
await shot("07-league-xp", true);
await page.getByRole("button", { name: "Ranked · verified only" }).click();
await shot("08-league-ranked", true);
await page.getByRole("button", { name: "Guild" }).click();
await shot("09-guild", true);
await page.getByRole("button", { name: "Profile" }).click();
await shot("10-profile", true);

// Persistence check: reload and confirm XP survived (IndexedDB)
await page.reload({ waitUntil: "networkidle" });
const lvl = await page.locator(".lvl-chip").innerText();
const sessions = await page.locator(".row").count();
console.log("after reload:", lvl, "recent rows:", sessions);
await page.getByRole("button", { name: "Home" }).click();
await shot("11-home-after-reload", true);
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no console errors");
await browser.close();
