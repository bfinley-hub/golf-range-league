import type { ClubKey } from "./types";

export const CLUB_ORDER: ClubKey[] = ["DR", "3W", "5W", "HY", "3I", "4I", "5I", "6I", "7I", "8I", "9I", "PW", "GW", "SW", "LW"];

export const CLUB_LABEL: Record<ClubKey, string> = {
  DR: "Driver", "3W": "3 Wood", "5W": "5 Wood", HY: "Hybrid", "3I": "3 Iron", "4I": "4 Iron",
  "5I": "5 Iron", "6I": "6 Iron", "7I": "7 Iron", "8I": "8 Iron", "9I": "9 Iron", PW: "Pitching Wedge",
  GW: "Gap Wedge", SW: "Sand Wedge", LW: "Lob Wedge", UNK: "Unknown club",
};

/**
 * Trackman 2023 PGA Tour averages (carry yd, ball mph, spin rpm), published May 2024
 * (https://www.trackman.com/blog/introducing-updated-tour-averages; table as reproduced at
 * https://carryandspin.com/learn/trackman-pga-tour-averages/). GW/SW/LW are not in that table:
 * values below for them are DESIGN ESTIMATES used only to scale plausibility ceilings.
 */
export const TOUR_AVG: Partial<Record<ClubKey, { carry: number; ball: number; spin: number; estimate?: boolean }>> = {
  DR: { carry: 282, ball: 171, spin: 2545 },
  "3W": { carry: 249, ball: 162, spin: 3663 },
  "5W": { carry: 236, ball: 156, spin: 4322 },
  HY: { carry: 231, ball: 149, spin: 4587 },
  "3I": { carry: 218, ball: 145, spin: 4404 },
  "4I": { carry: 209, ball: 140, spin: 4782 },
  "5I": { carry: 199, ball: 135, spin: 5280 },
  "6I": { carry: 188, ball: 130, spin: 6204 },
  "7I": { carry: 176, ball: 123, spin: 7124 },
  "8I": { carry: 164, ball: 118, spin: 8078 },
  "9I": { carry: 152, ball: 112, spin: 8793 },
  PW: { carry: 142, ball: 104, spin: 9316 },
  GW: { carry: 128, ball: 96, spin: 9800, estimate: true },
  SW: { carry: 112, ball: 88, spin: 10200, estimate: true },
  LW: { carry: 95, ball: 80, spin: 10500, estimate: true },
};

const ALIASES: [RegExp, ClubKey][] = [
  [/^(dr|driver|1w|d)$/, "DR"],
  [/^(3w|3 ?wood|wood ?3|fairway ?wood ?3)$/, "3W"],
  [/^(5w|5 ?wood|wood ?5|7w|7 ?wood)$/, "5W"],
  [/^(\d ?)?(hy|hyb|hybrid|h\d|\dh|\d ?hybrid|hybrid ?\d|rescue)$/, "HY"],
  [/^(3i|3 ?iron|iron ?3)$/, "3I"],
  [/^(4i|4 ?iron|iron ?4)$/, "4I"],
  [/^(5i|5 ?iron|iron ?5)$/, "5I"],
  [/^(6i|6 ?iron|iron ?6)$/, "6I"],
  [/^(7i|7 ?iron|iron ?7)$/, "7I"],
  [/^(8i|8 ?iron|iron ?8)$/, "8I"],
  [/^(9i|9 ?iron|iron ?9)$/, "9I"],
  [/^(pw|p|pitching ?wedge|wedge ?pitching|46|48)$/, "PW"],
  [/^(gw|aw|uw|gap ?wedge|approach ?wedge|50|52)$/, "GW"],
  [/^(sw|sand ?wedge|54|56)$/, "SW"],
  [/^(lw|lob ?wedge|58|60|62|64)$/, "LW"],
];

export function normalizeClub(raw: string | undefined | null): ClubKey {
  if (!raw) return "UNK";
  const s = raw.toLowerCase().replace(/[°º-]/g, " ").replace(/\s+/g, " ").trim().replace(/ ?deg(ree)?s?$/, "");
  for (const [re, key] of ALIASES) if (re.test(s)) return key;
  return "UNK";
}

export const isWedge = (c: ClubKey) => c === "PW" || c === "GW" || c === "SW" || c === "LW";
