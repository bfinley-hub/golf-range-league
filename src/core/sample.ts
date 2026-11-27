// CLEARLY-LABELED SAMPLE PLAYERS for the demo leaderboard and guild views. Not real people.
export interface SamplePlayer { name: string; weeklyXp: number; level: number; tier: "honor" | "camera" | "ocr" | "lm"; rankedPct?: number; rankedShots?: number; guild: string }

export const SAMPLE_PLAYERS: SamplePlayer[] = [
  { name: "Sample: Maya R.", weeklyXp: 1240, level: 22, tier: "lm", rankedPct: 58, rankedShots: 64, guild: "The Sim Room" },
  { name: "Sample: Dev P.", weeklyXp: 1105, level: 19, tier: "camera", rankedPct: 47, rankedShots: 40, guild: "The Sim Room" },
  { name: "Sample: Coach Lou", weeklyXp: 990, level: 31, tier: "lm", rankedPct: 63, rankedShots: 52, guild: "Riverside Range" },
  { name: "Sample: Sam K.", weeklyXp: 870, level: 14, tier: "honor", guild: "The Sim Room" },
  { name: "Sample: Priya N.", weeklyXp: 760, level: 17, tier: "ocr", rankedPct: 44, rankedShots: 30, guild: "Riverside Range" },
  { name: "Sample: Big Al", weeklyXp: 720, level: 9, tier: "honor", guild: "Riverside Range" },
  { name: "Sample: Jo T.", weeklyXp: 615, level: 12, tier: "camera", rankedPct: 39, rankedShots: 28, guild: "The Sim Room" },
  { name: "Sample: Hank W.", weeklyXp: 540, level: 8, tier: "honor", guild: "Riverside Range" },
  { name: "Sample: Rosa M.", weeklyXp: 455, level: 11, tier: "lm", rankedPct: 51, rankedShots: 22, guild: "The Sim Room" },
  { name: "Sample: Theo B.", weeklyXp: 380, level: 6, tier: "honor", guild: "Riverside Range" },
  { name: "Sample: Kit L.", weeklyXp: 290, level: 5, tier: "camera", rankedPct: 33, rankedShots: 21, guild: "The Sim Room" },
  { name: "Sample: Ned F.", weeklyXp: 160, level: 3, tier: "honor", guild: "Riverside Range" },
];

export const SAMPLE_GUILDS = [
  { name: "The Sim Room", kind: "Venue guild (sample)", members: 18, seasonXp: 41250, weeklyGoal: 8000 },
  { name: "Riverside Range", kind: "Venue guild (sample)", members: 23, seasonXp: 38900, weeklyGoal: 9000 },
];

export const SEASON = { name: "Winter 2026-27 (season preview)", mode: "Sim season", weeks: 12, week: 1, note: "Winter seasons weight sim and launch-monitor events; summer seasons weight range and course." };
