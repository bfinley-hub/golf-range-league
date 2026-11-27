// Turns a finished batch of shots into a scored session: sanity checks, XP, challenges, streaks.
import type { ClubKey, Session, Shot, TrustTier } from "./types";
import { checkSession, type SessionCheck } from "./trust";
import { dailyChallenges, weeklyChallenges, evaluate, type ChallengeStatus } from "./challenges";
import { dayKey, weekKey, sessionXp, weeklyStreak, levelFromXp } from "./economy";

export interface State { sessions: Session[]; shots: Shot[]; claims: Record<string, string[]>; freezeTokens: number }

export interface Finalized {
  session: Session;
  shots: Shot[];
  claims: Record<string, string[]>;
  completed: ChallengeStatus[];
  check: SessionCheck;
  levelBefore: number;
  levelAfter: number;
  streakWeeks: number;
}

export const totalXp = (sessions: Session[]) => sessions.reduce((a, s) => a + s.xp.total, 0);

export function carryHistory(shots: Shot[]): Partial<Record<ClubKey, number[]>> {
  const h: Partial<Record<ClubKey, number[]>> = {};
  for (const s of shots) if (s.carryYd !== undefined && !(s.flags ?? []).length) (h[s.club] ??= []).push(s.carryYd);
  return h;
}

export function honorBaseline(shots: Shot[]): number | undefined {
  const h = shots.filter((s) => s.source === "honor");
  if (h.length < 50) return undefined;
  return h.filter((s) => s.zone === "bull" || s.zone === "in").length / h.length;
}

export function finalizeSession(state: State, batch: Shot[], tier: TrustTier, meta: { id: string; label: string; startedAt: number; endedAt: number; importHash?: string }): Finalized {
  const check = checkSession(batch, tier, carryHistory(state.shots), honorBaseline(state.shots));
  const shots = check.shots.map((s) => ({ ...s, sessionId: meta.id }));
  const today = dayKey(meta.endedAt);
  const week = weekKey(meta.endedAt);
  const priorToday = state.shots.filter((s) => state.sessions.some((x) => x.id === s.sessionId && dayKey(x.endedAt) === today));
  const priorWeek = state.shots.filter((s) => state.sessions.some((x) => x.id === s.sessionId && weekKey(x.endedAt) === week));
  const claims = { ...state.claims };
  const completed: ChallengeStatus[] = [];
  for (const [key, list, pool] of [[today, dailyChallenges(today), priorToday], [week, weeklyChallenges(week), priorWeek]] as const) {
    const claimed = new Set(claims[key] ?? []);
    for (const st of evaluate(list, [...pool, ...shots])) {
      if (st.done && !claimed.has(st.challenge.id)) { completed.push(st); claimed.add(st.challenge.id); }
    }
    claims[key] = [...claimed];
  }
  const streak = weeklyStreak([...state.sessions.map((s) => ({ ts: s.endedAt, balls: s.shotCount })), { ts: meta.endedAt, balls: shots.length }], meta.endedAt, state.freezeTokens);
  const xp = sessionXp({ shots, tier, ballsAlreadyToday: priorToday.length, streakWeeks: Math.max(0, streak.weeks - 1), challengeXp: completed.reduce((a, c) => a + c.challenge.xp, 0) });
  const session: Session = {
    id: meta.id, startedAt: meta.startedAt, endedAt: meta.endedAt, source: tier, label: meta.label, shotCount: shots.length,
    inZone: shots.filter((s) => s.zone === "bull" || s.zone === "in").length, xp, ranked: check.rankedEligible, flaggedShots: check.flagged, importHash: meta.importHash,
  };
  const before = totalXp(state.sessions);
  return { session, shots, claims, completed, check, levelBefore: levelFromXp(before).level, levelAfter: levelFromXp(before + xp.total).level, streakWeeks: streak.weeks };
}
