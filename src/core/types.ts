// Shared domain types for Range League.
export type TrustTier = "honor" | "csv" | "ocr" | "camera" | "lm" | "venue";

export type ClubKey =
  | "DR" | "3W" | "5W" | "HY" | "3I" | "4I" | "5I" | "6I" | "7I" | "8I" | "9I"
  | "PW" | "GW" | "SW" | "LW" | "UNK";

/** Honor-system result buttons. */
export type ResultZone = "bull" | "in" | "near" | "miss";

export interface Shot {
  id: string;
  sessionId: string;
  ts: number; // epoch ms
  club: ClubKey;
  targetYd?: number;
  zone?: ResultZone; // honor-system tap, or derived from data
  carryYd?: number;
  totalYd?: number;
  offlineYd?: number; // negative = left
  ballMph?: number;
  clubMph?: number;
  launchDeg?: number;
  spinRpm?: number;
  spinAxisDeg?: number;
  source: TrustTier;
  flags?: string[];
}

export interface XpBreakdown {
  balls: number;
  volume: number;
  streakBonus: number;
  accuracyRaw: number;
  multiplier: number;
  accuracy: number;
  challenges: number;
  total: number;
}

export interface Session {
  id: string;
  startedAt: number;
  endedAt: number;
  source: TrustTier;
  label: string;
  shotCount: number;
  inZone: number;
  xp: XpBreakdown;
  ranked: boolean;
  flaggedShots: number;
  importHash?: string;
}

export interface Profile {
  name: string;
  units: "yd" | "m";
  createdAt: number;
  homeVenue?: string;
  freezeTokens: number;
}
