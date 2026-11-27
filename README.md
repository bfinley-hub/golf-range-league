# Range League (prototype)

A mobile-first, Android-first PWA prototype of a gamified, MMO-style range-practice app: XP for balls hit and accuracy, levels, daily/weekly challenges, streaks, data-trust tiers with an XP multiplier, CSV shot import, and a demo league and guild.

**Live:** https://bfinley-hub.github.io/golf-range-league/

> Local-only demo. No accounts, no backend, no analytics. Your sessions live in IndexedDB on your phone. Everyone on the leaderboard and guild screens except you is a **labeled sample player**. The sample CSVs in `public/samples/` are **synthetic**, generated from the ball-flight model, not real exports.

It is the next phase after the sibling swing-analysis app ([golf-swing-lab](https://github.com/bfinley-hub/golf-swing-lab)); the two will share accounts, swing data and the ball-flight physics later.

## What works

- **Log a range session** (honor system): pick a target (50-200 yd or custom) and club, tap Bullseye / In zone / Near / Miss. In zone = within 10% of the target distance (min 5 yd), so 15 yd at the 150 flag. Undo, live XP, draft survives a reload.
- **Import shots from CSV**: Garmin Golf (Approach R10) export, GSPro Practice Range export, or any CSV with a carry column (column mapping UI, yards or metres, units rows, decimal commas, `L`/`R` suffixes). Duplicate files are blocked.
- **Trust tiers and sanity checks**: honor 1.0x, file import 1.25x (unranked), later tiers shown: phone camera 1.5x, screenshot OCR 1.75x, connected launch monitor 2.0x, verified venue 2.25x. Checks: value ranges, smash factor > 1.52, carry or ball speed beyond 118% of Trackman tour average for the club, spin bands, a **physics check** (carry vs ball speed, launch and spin using the RK4 drag/Magnus model ported from Ben's Golf Ball-Flight Simulator), personal outliers (robust z on your own history), duplicated rows.
- **XP, levels, streaks, challenges**: per the economy in `src/core/economy.ts` and `src/core/challenges.ts`.
- **Demo league** (weekly XP board for all tiers, ranked board for verified tiers only) and **demo guild** with a range-vs-range card.
- Installable PWA with offline caching.

## Code map

| Path | What |
| --- | --- |
| `src/core/economy.ts` | XP formulas, level curve, zones, daily and weekly streaks (pure TS) |
| `src/core/trust.ts` | Trust tiers, multipliers, anti-cheat checks (pure TS) |
| `src/core/physics.ts` | Carry model ported from Ben's ball-flight canvas |
| `src/core/csv.ts` | CSV parser, format detection, Garmin/GSPro/generic mapping |
| `src/core/challenges.ts` | Deterministic daily/weekly challenge sets |
| `src/core/engine.ts` | Scores a finished session: checks, XP, challenges, streaks |
| `src/ui/App.tsx` | All screens |
| `tests/core.test.ts` | Unit tests for the core modules |
| `scripts/shots.mjs` | Headless Chromium walkthrough at a phone viewport |

```bash
npm ci
npm test          # unit tests
npm run dev       # local dev server
npm run build && npx vite preview --port 4173 & node scripts/shots.mjs
```

## Deploy

The site is currently published from the `gh-pages` branch (built `dist/`), because the box's GitHub token lacks the `workflow` scope needed to push an Actions file. `ci/pages.yml` is the ready-made test-and-deploy workflow: once the token has that scope (`gh auth refresh -s workflow`), move it to `.github/workflows/pages.yml` and switch Pages to "GitHub Actions".

## Later: shared accounts and backend (not created)

Nothing below has been set up; each needs Ben's OK, and all have free tiers as of Nov 2026:

- **Supabase Free**: Postgres, auth, realtime; 500 MB database, 50,000 monthly active users, projects pause after 1 week of inactivity ([pricing](https://supabase.com/pricing)). Best fit if the swing app also lands on Supabase.
- **Firebase Spark**: Firestore 1 GiB stored, 50,000 reads and 20,000 writes per day ([pricing](https://firebase.google.com/pricing)).
- **Cloudflare Workers + D1 Free**: 100,000 Worker requests per day; D1 5 million rows read and 100,000 rows written per day, 5 GB storage ([Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/)).

Ranked boards must be computed server-side from raw shots (the client can't be trusted), so the backend phase moves `src/core/trust.ts` and `economy.ts` to run on the server too; they are pure TS for that reason.

## Data sources

Format notes and thresholds are cited in the source comments. Garmin English headers follow the open-source [r10progress](https://github.com/thraizz/r10progress) project and [Matrix's export guide](https://matrixgolf.app/blog/export-garmin-r10-data); GSPro headers are only partly documented publicly ([example](https://www.subnetzero.net/2026/01/how-to-train-your-golf-dragon/)), so the GSPro mapper matches by alias. Tour averages: [Trackman 2023](https://www.trackman.com/blog/introducing-updated-tour-averages).

MIT licensed.
