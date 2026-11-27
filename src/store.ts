// Local-only persistence in IndexedDB (idb-keyval). No accounts, no network.
import { get, set, del, clear } from "idb-keyval";
import type { Profile, Session, Shot } from "./core/types";

export interface Draft { startedAt: number; shots: Shot[]; targetYd: number; club: Shot["club"] }
export type Claims = Record<string, string[]>; // dayKey or weekKey -> claimed challenge ids

export const defaultProfile = (): Profile => ({ name: "You", units: "yd", createdAt: Date.now(), freezeTokens: 0 });

export const store = {
  async load() {
    const [profile, sessions, shots, claims, draft] = await Promise.all([
      get<Profile>("profile"), get<Session[]>("sessions"), get<Shot[]>("shots"), get<Claims>("claims"), get<Draft>("draft"),
    ]);
    return { profile: profile ?? defaultProfile(), sessions: sessions ?? [], shots: shots ?? [], claims: claims ?? {}, draft: draft ?? null };
  },
  saveProfile: (p: Profile) => set("profile", p),
  saveAll: (sessions: Session[], shots: Shot[], claims: Claims) => Promise.all([set("sessions", sessions), set("shots", shots), set("claims", claims)]),
  saveDraft: (d: Draft | null) => (d ? set("draft", d) : del("draft")),
  reset: () => clear(),
};
