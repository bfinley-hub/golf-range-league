// XP, levels, streaks. Pure functions; every constant is a DESIGN PROPOSAL to tune with playtests.
import type { ResultZone, Shot, TrustTier, XpBreakdown } from "./types";
import { TIERS, shotEarnsAccuracy } from "./trust";

export const ECON = {
  volumeFullBalls: 150, // first 150 balls a day: 1 XP each
  volumeHalfBalls: 300, // balls 151-300: 0.5 XP each; beyond 300: 0
  zoneXp: { bull: 5, in: 3, near: 1, miss: 0 } as Record<ResultZone, number>,
  streakStep: 0.05, // +5% volume XP per consecutive qualifying week
  streakCap: 0.25,
  levelK: 60, // cumulative XP to reach level L = 60 * (L-1)^2
  maxLevel: 100,
  weekQualSessions: 2,
  weekQualBalls: 60,
  dayQualBalls: 20,
};

/** Bullseye radius = round(zone/2). Target zone radius: 10% of distance, min 5 yd. 150 yd target -> 15 yd (Ben's "inside 15 of the 150"). */
export const zoneRadius = (targetYd: number) => Math.max(5, Math.round(targetYd * 0.1));

export function zoneFromData(targetYd: number, carryYd: number, offlineYd = 0): ResultZone {
  const r = zoneRadius(targetYd);
  const d = Math.hypot(carryYd - targetYd, offlineYd);
  if (d <= Math.round(r / 2)) return "bull";
  if (d <= r) return "in";
  if (d <= 2 * r) return "near";
  return "miss";
}

/**
 * Imported launch-monitor shots usually have no target. Proxy: "consistency zone" around the
 * session median carry for that club (same radius rule) plus offline. Design proposal.
 */
export function consistencyZones(shots: Shot[]): Shot[] {
  const byClub = new Map<string, number[]>();
  for (const s of shots) if (s.carryYd !== undefined) byClub.set(s.club, [...(byClub.get(s.club) ?? []), s.carryYd]);
  const med = new Map<string, number>();
  for (const [c, xs] of byClub) {
    const sorted = [...xs].sort((a, b) => a - b);
    med.set(c, sorted[Math.floor(sorted.length / 2)]);
  }
  return shots.map((s) => {
    if (s.zone || s.carryYd === undefined) return s;
    const target = s.targetYd ?? med.get(s.club) ?? s.carryYd;
    return { ...s, targetYd: s.targetYd ?? Math.round(target), zone: zoneFromData(target, s.carryYd, s.offlineYd ?? 0) };
  });
}

export function volumeXp(balls: number, ballsAlreadyToday = 0): number {
  let xp = 0;
  for (let i = ballsAlreadyToday + 1; i <= ballsAlreadyToday + balls; i++) {
    if (i <= ECON.volumeFullBalls) xp += 1;
    else if (i <= ECON.volumeHalfBalls) xp += 0.5;
  }
  return Math.round(xp);
}

export const streakBonusPct = (weeks: number) => Math.min(ECON.streakCap, Math.max(0, weeks) * ECON.streakStep);

export function sessionXp(opts: {
  shots: Shot[];
  tier: TrustTier;
  ballsAlreadyToday?: number;
  streakWeeks?: number;
  challengeXp?: number;
}): XpBreakdown {
  const balls = opts.shots.length;
  const volume = volumeXp(balls, opts.ballsAlreadyToday ?? 0);
  const streakBonus = Math.round(volume * streakBonusPct(opts.streakWeeks ?? 0));
  const accuracyRaw = opts.shots.filter(shotEarnsAccuracy).reduce((a, s) => a + (s.zone ? ECON.zoneXp[s.zone] : 0), 0);
  const multiplier = TIERS[opts.tier].multiplier;
  const accuracy = Math.round(accuracyRaw * multiplier);
  const challenges = opts.challengeXp ?? 0;
  return { balls, volume, streakBonus, accuracyRaw, multiplier, accuracy, challenges, total: volume + streakBonus + accuracy + challenges };
}

export const xpForLevel = (level: number) => ECON.levelK * Math.pow(Math.max(1, level) - 1, 2);

export function levelFromXp(xp: number): { level: number; into: number; need: number; pct: number } {
  const level = Math.min(ECON.maxLevel, Math.floor(1 + Math.sqrt(Math.max(0, xp) / ECON.levelK)));
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  const into = xp - base;
  const need = next - base;
  return { level, into, need, pct: level >= ECON.maxLevel ? 1 : into / need };
}

const TITLES: [number, string][] = [
  [75, "Range Legend"], [50, "Tour Range Rat"], [35, "Dialed In"], [20, "Flagseeker"], [10, "Grinder"], [5, "Bucket Regular"], [1, "Range Rookie"],
];
export const titleForLevel = (level: number) => TITLES.find(([min]) => level >= min)![1];

// ---- Streaks ---------------------------------------------------------------
export const dayKey = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Monday-start week key (local time). */
export function weekKey(ts: number): string {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);
  return dayKey(d.getTime());
}

export interface StreakInput { ts: number; balls: number }

/** Consecutive practice days ending today or yesterday (a day needs >= 20 balls). */
export function dailyStreak(sessions: StreakInput[], now = Date.now()): number {
  const days = new Map<string, number>();
  for (const s of sessions) days.set(dayKey(s.ts), (days.get(dayKey(s.ts)) ?? 0) + s.balls);
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  if ((days.get(dayKey(d.getTime())) ?? 0) < ECON.dayQualBalls) d.setDate(d.getDate() - 1);
  let n = 0;
  while ((days.get(dayKey(d.getTime())) ?? 0) >= ECON.dayQualBalls) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/** Consecutive qualifying weeks (>= 2 sessions and >= 60 balls). The current week counts once it qualifies; freeze tokens bridge missed weeks. */
export function weeklyStreak(sessions: StreakInput[], now = Date.now(), freezeTokens = 0): { weeks: number; tokensUsed: number } {
  const wk = new Map<string, { n: number; balls: number }>();
  for (const s of sessions) {
    const k = weekKey(s.ts);
    const v = wk.get(k) ?? { n: 0, balls: 0 };
    wk.set(k, { n: v.n + 1, balls: v.balls + s.balls });
  }
  const ok = (k: string) => { const v = wk.get(k); return !!v && v.n >= ECON.weekQualSessions && v.balls >= ECON.weekQualBalls; };
  const d = new Date(weekKey(now) + "T12:00:00");
  if (!ok(dayKey(d.getTime()))) d.setDate(d.getDate() - 7);
  let weeks = 0, tokensUsed = 0;
  for (let guard = 0; guard < 520; guard++) {
    const k = dayKey(d.getTime());
    if (ok(k)) weeks++;
    else if (tokensUsed < freezeTokens && weeks > 0) tokensUsed++;
    else break;
    d.setDate(d.getDate() - 7);
  }
  return { weeks, tokensUsed };
}
