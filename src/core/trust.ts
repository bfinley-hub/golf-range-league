// Data-trust tiers and anti-cheat sanity checks. Pure functions, no I/O.
// All thresholds below are DESIGN PROPOSALS unless a source is cited.
import type { ClubKey, Shot, TrustTier } from "./types";
import { TOUR_AVG } from "./clubs";
import { predictCarryYd } from "./physics";

export interface TierInfo {
  tier: TrustTier;
  label: string;
  multiplier: number; // applies to accuracy XP only (volume and streak XP stay flat)
  rankedEligible: boolean;
  available: boolean; // in this prototype
  note: string;
}

export const TIERS: Record<TrustTier, TierInfo> = {
  honor: { tier: "honor", label: "Honor system", multiplier: 1.0, rankedEligible: false, available: true, note: "You tap where each ball finished." },
  csv: { tier: "csv", label: "File import", multiplier: 1.25, rankedEligible: false, available: true, note: "Launch-monitor CSV. Real data, but a text file is easy to edit, so it is unranked until matched to a verified source." },
  camera: { tier: "camera", label: "Phone camera", multiplier: 1.5, rankedEligible: true, available: false, note: "Shots measured by the phone camera (Swing Lab, later phase)." },
  ocr: { tier: "ocr", label: "Screenshot (OCR)", multiplier: 1.75, rankedEligible: true, available: false, note: "Photo of a sim or launch-monitor screen, read by OCR and sanity-checked (later phase)." },
  lm: { tier: "lm", label: "Connected launch monitor", multiplier: 2.0, rankedEligible: true, available: false, note: "Shots streamed straight from the device (later phase)." },
  venue: { tier: "venue", label: "Verified venue", multiplier: 2.25, rankedEligible: true, available: false, note: "Shots delivered by a partner venue's system (needs a venue agreement)." },
};

export type FlagCode =
  | "out_of_range"
  | "smash_impossible"
  | "club_carry_implausible"
  | "club_ball_implausible"
  | "spin_implausible"
  | "physics_mismatch"
  | "personal_outlier"
  | "duplicate_rows"
  | "honor_rate";

export const FLAG_TEXT: Record<FlagCode, string> = {
  out_of_range: "A value is outside any physically sensible range",
  smash_impossible: "Smash factor (ball speed / club speed) above 1.52",
  club_carry_implausible: "Carry far beyond tour average for this club",
  club_ball_implausible: "Ball speed far beyond tour average for this club",
  spin_implausible: "Spin rate implausible for this club",
  physics_mismatch: "Carry doesn't match ball speed, launch and spin (ball-flight model)",
  personal_outlier: "Far outside your own history with this club",
  duplicate_rows: "Identical shot rows repeated",
  honor_rate: "Hit rate far above your usual honor-system rate",
};

/** Hard flags block ranked eligibility for the whole session. */
export const HARD_FLAGS: FlagCode[] = ["out_of_range", "smash_impossible", "club_carry_implausible", "club_ball_implausible", "duplicate_rows"];

export const LIMITS = {
  ballMph: [10, 220],
  clubMph: [20, 160],
  carryYd: [0, 420],
  launchDeg: [-10, 60],
  spinRpm: [0, 14000],
  maxSmash: 1.52, // design threshold; Trackman 2023 PGA Tour driver average smash is 1.49
  clubCeilingFactor: 1.18, // flag carry > 118% of tour-average carry for that club
  physicsTolPct: 0.15,
  physicsTolYd: 15,
  outlierZ: 3.5,
} as const;

function inRange(v: number | undefined, [lo, hi]: readonly [number, number] | readonly number[]): boolean {
  return v === undefined || (v >= lo && v <= hi);
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Robust z-score using median absolute deviation. */
export function robustZ(x: number, sample: number[]): number {
  if (sample.length < 8) return 0;
  const med = median(sample);
  const mad = median(sample.map((v) => Math.abs(v - med))) || 1;
  return (0.6745 * (x - med)) / mad;
}

export function checkShot(shot: Shot, history: Partial<Record<ClubKey, number[]>> = {}): FlagCode[] {
  const f = new Set<FlagCode>();
  if (!inRange(shot.ballMph, LIMITS.ballMph) || !inRange(shot.clubMph, LIMITS.clubMph) || !inRange(shot.carryYd, LIMITS.carryYd) ||
      !inRange(shot.launchDeg, LIMITS.launchDeg) || !inRange(shot.spinRpm, LIMITS.spinRpm)) f.add("out_of_range");
  if (shot.ballMph && shot.clubMph && shot.ballMph / shot.clubMph > LIMITS.maxSmash) f.add("smash_impossible");
  const tour = TOUR_AVG[shot.club];
  if (tour) {
    if (shot.carryYd !== undefined && shot.carryYd > tour.carry * LIMITS.clubCeilingFactor) f.add("club_carry_implausible");
    if (shot.ballMph !== undefined && shot.ballMph > tour.ball * LIMITS.clubCeilingFactor) f.add("club_ball_implausible");
    if (shot.spinRpm !== undefined && shot.spinRpm > 0 && (shot.spinRpm < tour.spin * 0.3 || shot.spinRpm > tour.spin * 2.2)) f.add("spin_implausible");
  }
  if (shot.carryYd !== undefined && shot.ballMph && shot.launchDeg !== undefined && shot.spinRpm && !f.has("out_of_range")) {
    const pred = predictCarryYd({ ballMph: shot.ballMph, launchDeg: shot.launchDeg, spinRpm: shot.spinRpm, spinAxisDeg: shot.spinAxisDeg });
    const tol = Math.max(LIMITS.physicsTolYd, pred * LIMITS.physicsTolPct);
    if (Math.abs(shot.carryYd - pred) > tol) f.add("physics_mismatch");
  }
  const hist = history[shot.club];
  if (shot.carryYd !== undefined && hist && Math.abs(robustZ(shot.carryYd, hist)) > LIMITS.outlierZ) f.add("personal_outlier");
  return [...f];
}

export interface SessionCheck {
  shots: Shot[];
  flagged: number;
  hard: boolean;
  rankedEligible: boolean;
  reasons: string[];
}

export function checkSession(shots: Shot[], tier: TrustTier, history: Partial<Record<ClubKey, number[]>> = {}, honorBaselineRate?: number): SessionCheck {
  const seen = new Map<string, number>();
  for (const s of shots) {
    if (s.carryYd === undefined) continue;
    const k = [s.club, s.carryYd, s.ballMph, s.spinRpm, s.launchDeg, s.offlineYd].join("|");
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const out = shots.map((s) => {
    const flags = checkShot(s, history);
    const k = [s.club, s.carryYd, s.ballMph, s.spinRpm, s.launchDeg, s.offlineYd].join("|");
    if (s.carryYd !== undefined && (seen.get(k) ?? 0) >= 3) flags.push("duplicate_rows");
    return { ...s, flags };
  });
  const reasons: string[] = [];
  if (tier === "honor" && honorBaselineRate !== undefined && shots.length >= 30) {
    const rate = shots.filter((s) => s.zone === "bull" || s.zone === "in").length / shots.length;
    if (rate > Math.min(0.95, honorBaselineRate + 0.35)) reasons.push(FLAG_TEXT.honor_rate);
  }
  const flagged = out.filter((s) => s.flags.length > 0).length;
  const hard = out.some((s) => s.flags.some((x) => HARD_FLAGS.includes(x as FlagCode)));
  if (!TIERS[tier].rankedEligible) reasons.push(`${TIERS[tier].label} data is unranked`);
  if (hard) reasons.push("Contains physically implausible shots");
  if (shots.length && flagged / shots.length > 0.1) reasons.push("More than 10% of shots flagged");
  return { shots: out, flagged, hard, rankedEligible: TIERS[tier].rankedEligible && !hard && flagged / Math.max(1, shots.length) <= 0.1, reasons };
}

/** Flagged shots earn volume XP but no accuracy XP (design proposal). */
export const shotEarnsAccuracy = (s: Shot) => !(s.flags ?? []).length;
