import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { predictCarryYd } from "../src/core/physics";
import { volumeXp, sessionXp, levelFromXp, xpForLevel, zoneFromData, zoneRadius, streakBonusPct, dailyStreak, weeklyStreak, consistencyZones } from "../src/core/economy";
import { checkShot, checkSession, robustZ, TIERS } from "../src/core/trust";
import { importCsv, parseNum, parseCsv, detectFormat } from "../src/core/csv";
import { dailyChallenges, weeklyChallenges, evaluate, DAILY_POOL } from "../src/core/challenges";
import { normalizeClub } from "../src/core/clubs";
import type { Shot } from "../src/core/types";

const shot = (p: Partial<Shot>): Shot => ({ id: "x", sessionId: "s", ts: 0, club: "7I", source: "honor", ...p });

describe("physics (ported from Ben's ball-flight canvas)", () => {
  test("tour-average driver lands in a sensible carry band", () => {
    // Trackman 2023 PGA Tour driver average: 171 mph, 10.4 deg, 2545 rpm, 282 yd carry.
    const c = predictCarryYd({ ballMph: 171, launchDeg: 10.4, spinRpm: 2545 });
    expect(c).toBeGreaterThan(240);
    expect(c).toBeLessThan(320);
  });
  test("more ball speed carries further", () => {
    expect(predictCarryYd({ ballMph: 130, launchDeg: 16, spinRpm: 7000 })).toBeGreaterThan(predictCarryYd({ ballMph: 110, launchDeg: 16, spinRpm: 7000 }));
  });
});

describe("economy", () => {
  test("volume XP: 1/ball to 150, 0.5 to 300, then 0", () => {
    expect(volumeXp(100)).toBe(100);
    expect(volumeXp(200)).toBe(175);
    expect(volumeXp(400)).toBe(225);
    expect(volumeXp(50, 300)).toBe(0);
  });
  test("zone radius matches Ben's example (15 yd at 150)", () => {
    expect(zoneRadius(150)).toBe(15);
    expect(zoneRadius(30)).toBe(5);
    expect(zoneFromData(150, 147, 3)).toBe("bull");
    expect(zoneFromData(150, 140, 8)).toBe("in");
    expect(zoneFromData(150, 125, 5)).toBe("near");
    expect(zoneFromData(150, 100, 0)).toBe("miss");
  });
  test("multiplier hits accuracy XP only; volume stays flat (no pay-to-win)", () => {
    const shots = Array.from({ length: 10 }, (_, i) => shot({ zone: i < 5 ? "in" : "miss" }));
    const honor = sessionXp({ shots, tier: "honor" });
    const lm = sessionXp({ shots: shots.map((s) => ({ ...s, source: "lm" as const })), tier: "lm" });
    expect(honor.volume).toBe(lm.volume);
    expect(honor.accuracy).toBe(15);
    expect(lm.accuracy).toBe(30);
  });
  test("flagged shots earn volume but not accuracy", () => {
    const xp = sessionXp({ shots: [shot({ zone: "bull", flags: ["smash_impossible"] }), shot({ zone: "bull" })], tier: "honor" });
    expect(xp.volume).toBe(2);
    expect(xp.accuracyRaw).toBe(5);
  });
  test("streak bonus caps at 25%", () => {
    expect(streakBonusPct(2)).toBeCloseTo(0.1);
    expect(streakBonusPct(10)).toBe(0.25);
  });
  test("level curve", () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(10)).toBe(4860);
    expect(levelFromXp(0).level).toBe(1);
    expect(levelFromXp(59).level).toBe(1);
    expect(levelFromXp(60).level).toBe(2);
    expect(levelFromXp(4860).level).toBe(10);
  });
  test("daily and weekly streaks", () => {
    const now = new Date(2026, 10, 27, 18).getTime();
    const day = 86400000;
    const s = [0, 1, 2, 4].map((d) => ({ ts: now - d * day, balls: 50 }));
    expect(dailyStreak(s, now)).toBe(3);
    const weekly = [0, 1, 2].flatMap((w) => [{ ts: now - w * 7 * day, balls: 40 }, { ts: now - w * 7 * day - 3600000, balls: 40 }]);
    expect(weeklyStreak(weekly, now).weeks).toBe(3);
    const gap = weekly.filter((x) => x.ts > now - 5 * day || x.ts < now - 10 * day);
    expect(weeklyStreak(gap, now, 0).weeks).toBe(1);
    expect(weeklyStreak(gap, now, 1).weeks).toBe(2);
  });
  test("consistency zones for imported shots without a target", () => {
    const shots = [150, 152, 148, 151, 120].map((c, i) => shot({ id: String(i), carryYd: c, offlineYd: 2, source: "csv" }));
    const z = consistencyZones(shots);
    expect(z[0].zone).toBe("bull");
    expect(z[4].zone).toBe("miss");
  });
});

describe("trust & anti-cheat", () => {
  test("tier ordering follows the concept (honor < camera < OCR < LM)", () => {
    expect(TIERS.honor.multiplier).toBe(1);
    expect(TIERS.camera.multiplier).toBe(1.5);
    expect(TIERS.ocr.multiplier).toBeGreaterThan(TIERS.camera.multiplier);
    expect(TIERS.lm.multiplier).toBeGreaterThanOrEqual(2);
    expect(TIERS.honor.rankedEligible).toBe(false);
  });
  test("impossible smash factor is flagged", () => {
    expect(checkShot(shot({ club: "DR", clubMph: 100, ballMph: 165, carryYd: 260, source: "csv" }))).toContain("smash_impossible");
  });
  test("350-yard 7-iron is flagged", () => {
    expect(checkShot(shot({ carryYd: 350, source: "csv" }))).toContain("club_carry_implausible");
  });
  test("carry that contradicts launch data is flagged by the physics check", () => {
    const pred = predictCarryYd({ ballMph: 120, launchDeg: 17, spinRpm: 7000 });
    expect(checkShot(shot({ ballMph: 120, launchDeg: 17, spinRpm: 7000, carryYd: Math.round(pred) }))).not.toContain("physics_mismatch");
    expect(checkShot(shot({ ballMph: 120, launchDeg: 17, spinRpm: 7000, carryYd: Math.round(pred + 40) }))).toContain("physics_mismatch");
  });
  test("personal outlier via robust z", () => {
    const hist = [150, 152, 149, 151, 148, 153, 150, 147, 151, 150];
    expect(Math.abs(robustZ(150, hist))).toBeLessThan(1);
    expect(checkShot(shot({ carryYd: 195 }), { "7I": hist })).toContain("personal_outlier");
  });
  test("duplicated rows and honor sessions are unranked", () => {
    const dup = Array.from({ length: 4 }, (_, i) => shot({ id: String(i), carryYd: 150, ballMph: 115, source: "lm" }));
    const r = checkSession(dup, "lm");
    expect(r.rankedEligible).toBe(false);
    expect(r.shots[0].flags).toContain("duplicate_rows");
    expect(checkSession([shot({ zone: "in" })], "honor").rankedEligible).toBe(false);
  });
});

describe("CSV import", () => {
  test("parseNum handles L/R suffixes, degrees and thousands", () => {
    expect(parseNum("4.4° L")).toBeCloseTo(-4.4);
    expect(parseNum("1.7 R")).toBeCloseTo(1.7);
    expect(parseNum("1,234")).toBe(1234);
    expect(parseNum("1,5", true)).toBe(1.5);
    expect(parseNum("")).toBeUndefined();
  });
  test("parseCsv handles quotes, BOM, zero-width chars, semicolons", () => {
    expect(parseCsv('\uFEFFa,"b,c"\n1,"2"\n')).toEqual([["a", "b,c"], ["1", "2"]]);
    expect(parseCsv("x;y\u200B\n1;2")).toEqual([["x", "y"], ["1", "2"]]);
  });
  test("Garmin R10 sample (synthetic) parses and passes sanity checks", () => {
    const text = readFileSync("public/samples/sample-garmin-r10-SYNTHETIC.csv", "utf8");
    const r = importCsv(text, { sessionId: "g" });
    expect(r.format).toBe("garmin");
    expect(r.shots).toHaveLength(36);
    expect(r.shots[0].club).toBe("DR");
    expect(r.shots[0].spinRpm).toBeGreaterThan(1000);
    expect(r.shots.find((s) => s.club === "PW")).toBeTruthy();
    const chk = checkSession(r.shots, "csv");
    expect(chk.hard).toBe(false);
  });
  test("GSPro sample (synthetic) parses L/R offline", () => {
    const text = readFileSync("public/samples/sample-gspro-SYNTHETIC.csv", "utf8");
    const r = importCsv(text, { sessionId: "p" });
    expect(r.format).toBe("gspro");
    expect(r.shots).toHaveLength(36);
    expect(r.shots.some((s) => (s.offlineYd ?? 0) < 0)).toBe(true);
    expect(r.shots[0].launchDeg).toBeGreaterThan(5);
    expect(r.shots[0].spinRpm).toBeGreaterThan(1000);
  });
  test("generic CSV with metres and a units row", () => {
    const text = "Club,Carry,Side\n[club],[m],[m]\n7 iron,137.2,-3\nDriver,210,5\n";
    const r = importCsv(text, { sessionId: "m" });
    expect(detectFormat(["Club", "Carry"])).toBe("generic");
    expect(r.units.distance).toBe("m");
    expect(r.shots[0].carryYd).toBeCloseTo(150, 0);
  });
  test("club normalization", () => {
    expect(normalizeClub("Pitching Wedge")).toBe("PW");
    expect(normalizeClub("7 Iron")).toBe("7I");
    expect(normalizeClub("DR")).toBe("DR");
    expect(normalizeClub("56°")).toBe("SW");
    expect(normalizeClub("4 Hybrid")).toBe("HY");
  });
});

describe("challenges", () => {
  test("daily set is deterministic with one of each kind", () => {
    const a = dailyChallenges("2026-11-27");
    expect(a.map((c) => c.id)).toEqual(dailyChallenges("2026-11-27").map((c) => c.id));
    expect(a[0].kind).toBe("volume");
    expect(a[1].kind).toBe("accuracy");
    expect(weeklyChallenges("2026-11-23")).toHaveLength(2);
    expect(new Set(weeklyChallenges("2026-11-23").map((c) => c.id)).size).toBe(2);
  });
  test("five at the 150", () => {
    const c = DAILY_POOL.find((x) => x.id === "acc150")!;
    const shots = Array.from({ length: 10 }, (_, i) => shot({ targetYd: 150, zone: i % 2 ? "in" : "miss" }));
    expect(evaluate([c], shots)[0].done).toBe(true);
    expect(evaluate([c], shots.slice(0, 8))[0].done).toBe(false);
  });
});
