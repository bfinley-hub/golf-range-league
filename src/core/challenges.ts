// Daily and weekly challenges. Deterministic per date so every player sees the same set
// (needed later for shared leaderboards). Rewards are DESIGN PROPOSALS.
import type { Shot } from "./types";
import { isWedge } from "./clubs";

export interface Challenge {
  id: string;
  kind: "volume" | "accuracy" | "skill" | "variety";
  title: string;
  detail: string;
  xp: number;
  goal: number;
  progress: (shots: Shot[]) => number; // 0..goal
}

const inZone = (s: Shot) => s.zone === "bull" || s.zone === "in";
const near = (t: number | undefined, d: number) => t !== undefined && Math.abs(t - d) <= 5;

/** Best count of in-zone shots within any window of `win` consecutive shots at a target. */
function bestWindow(shots: Shot[], dist: number, win: number): number {
  const at = shots.filter((s) => near(s.targetYd, dist));
  let best = 0;
  for (let i = 0; i < at.length; i++) best = Math.max(best, at.slice(i, i + win).filter(inZone).length);
  return best;
}

function longestRun(shots: Shot[]): number {
  let best = 0, cur = 0;
  for (const s of shots) { cur = inZone(s) ? cur + 1 : 0; best = Math.max(best, cur); }
  return best;
}

export const DAILY_POOL: Challenge[] = [
  { id: "vol50", kind: "volume", title: "Warm bucket", detail: "Hit 50 balls today", xp: 40, goal: 50, progress: (s) => Math.min(50, s.length) },
  { id: "vol100", kind: "volume", title: "Full bucket", detail: "Hit 100 balls today", xp: 60, goal: 100, progress: (s) => Math.min(100, s.length) },
  { id: "acc150", kind: "accuracy", title: "Five at the 150", detail: "5 of 10 inside 15 yd of the 150 flag", xp: 75, goal: 5, progress: (s) => Math.min(5, bestWindow(s, 150, 10)) },
  { id: "acc100", kind: "accuracy", title: "Six at the 100", detail: "6 of 10 inside 10 yd of the 100 flag", xp: 70, goal: 6, progress: (s) => Math.min(6, bestWindow(s, 100, 10)) },
  { id: "ladder", kind: "skill", title: "Ladder", detail: "Land one in the zone at 50, 100 and 150", xp: 60, goal: 3,
    progress: (s) => [50, 100, 150].filter((d) => s.some((x) => near(x.targetYd, d) && inZone(x))).length },
  { id: "wedge10", kind: "accuracy", title: "Wedge wizard", detail: "10 wedge shots in the zone", xp: 50, goal: 10, progress: (s) => Math.min(10, s.filter((x) => isWedge(x.club) && inZone(x)).length) },
  { id: "variety5", kind: "variety", title: "Whole bag", detail: "Hit 5 different clubs", xp: 30, goal: 5, progress: (s) => Math.min(5, new Set(s.map((x) => x.club).filter((c) => c !== "UNK")).size) },
  { id: "run3", kind: "skill", title: "Hat trick", detail: "3 in the zone in a row", xp: 50, goal: 3, progress: (s) => Math.min(3, longestRun(s)) },
];

export const WEEKLY_POOL: Challenge[] = [
  { id: "w-vol300", kind: "volume", title: "300 club", detail: "Hit 300 balls this week", xp: 150, goal: 300, progress: (s) => Math.min(300, s.length) },
  { id: "w-zone25", kind: "accuracy", title: "Long-iron grind", detail: "25 in the zone at targets of 150 yd or more", xp: 200, goal: 25,
    progress: (s) => Math.min(25, s.filter((x) => (x.targetYd ?? 0) >= 145 && inZone(x)).length) },
  { id: "w-wedge40", kind: "accuracy", title: "Scoring zone", detail: "40 wedge shots in the zone", xp: 150, goal: 40, progress: (s) => Math.min(40, s.filter((x) => isWedge(x.club) && inZone(x)).length) },
];

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** 3 dailies: one volume, one accuracy, one skill/variety, picked by date. */
export function dailyChallenges(dayKey: string): Challenge[] {
  const h = hash(dayKey);
  const vol = DAILY_POOL.filter((c) => c.kind === "volume");
  const acc = DAILY_POOL.filter((c) => c.kind === "accuracy");
  const oth = DAILY_POOL.filter((c) => c.kind === "skill" || c.kind === "variety");
  return [vol[h % vol.length], acc[(h >>> 8) % acc.length], oth[(h >>> 16) % oth.length]];
}

export function weeklyChallenges(weekKey: string): Challenge[] {
  const h = hash(weekKey);
  const a = WEEKLY_POOL[h % WEEKLY_POOL.length];
  const b = WEEKLY_POOL[(h % WEEKLY_POOL.length + 1 + ((h >>> 8) % (WEEKLY_POOL.length - 1))) % WEEKLY_POOL.length];
  return [a, b];
}

export interface ChallengeStatus { challenge: Challenge; progress: number; done: boolean }

export const evaluate = (list: Challenge[], shots: Shot[]): ChallengeStatus[] =>
  list.map((c) => { const p = c.progress(shots); return { challenge: c, progress: p, done: p >= c.goal }; });
