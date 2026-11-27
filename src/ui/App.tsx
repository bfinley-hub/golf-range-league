import { useCallback, useEffect, useMemo, useState } from "react";
import type { ClubKey, Profile, ResultZone, Session, Shot, TrustTier } from "../core/types";
import { store, type Claims, type Draft, defaultProfile } from "../store";
import { finalizeSession, totalXp, type Finalized } from "../core/engine";
import { levelFromXp, titleForLevel, dailyStreak, weeklyStreak, dayKey, weekKey, zoneRadius, sessionXp, consistencyZones } from "../core/economy";
import { dailyChallenges, weeklyChallenges, evaluate } from "../core/challenges";
import { CLUB_LABEL, CLUB_ORDER } from "../core/clubs";
import { TIERS, FLAG_TEXT, checkSession, type FlagCode } from "../core/trust";
import { importCsv, FIELD_LABEL, type Field, type ImportResult, type CsvFormat } from "../core/csv";
import { SAMPLE_PLAYERS, SAMPLE_GUILDS, SEASON } from "../core/sample";
import { carryHistory } from "../core/engine";

type Tab = "home" | "log" | "import" | "league" | "guild" | "me";
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const fmt = (n: number) => n.toLocaleString("en-US");
const TARGETS = [50, 75, 100, 125, 150, 175, 200];
const QUICK_CLUBS: ClubKey[] = ["LW", "SW", "GW", "PW", "9I", "8I", "7I", "6I", "5I", "HY", "3W", "DR"];

export default function App() {
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>("home");
  const [profile, setProfile] = useState<Profile>(defaultProfile());
  const [sessions, setSessions] = useState<Session[]>([]);
  const [shots, setShots] = useState<Shot[]>([]);
  const [claims, setClaims] = useState<Claims>({});
  const [draft, setDraft] = useState<Draft | null>(null);
  const [result, setResult] = useState<Finalized | null>(null);

  useEffect(() => {
    store.load().then((d) => { setProfile(d.profile); setSessions(d.sessions); setShots(d.shots); setClaims(d.claims); setDraft(d.draft); setReady(true); });
  }, []);

  const commit = useCallback(async (f: Finalized) => {
    const ns = [...sessions, f.session];
    const nsh = [...shots, ...f.shots];
    setSessions(ns); setShots(nsh); setClaims(f.claims); setResult(f);
    await store.saveAll(ns, nsh, f.claims);
    // Earn a streak freeze every 4 qualifying weeks (max 2).
    if (f.streakWeeks > 0 && f.streakWeeks % 4 === 0 && profile.freezeTokens < 2) {
      const p = { ...profile, freezeTokens: profile.freezeTokens + 1 };
      setProfile(p); await store.saveProfile(p);
    }
  }, [sessions, shots, profile]);

  const xp = totalXp(sessions);
  const lvl = levelFromXp(xp);
  const streakInput = sessions.map((s) => ({ ts: s.endedAt, balls: s.shotCount }));
  const dStreak = dailyStreak(streakInput);
  const wStreak = weeklyStreak(streakInput, Date.now(), profile.freezeTokens).weeks;

  if (!ready) return <div className="boot">Loading…</div>;

  return (
    <div className="app">
      <header className="top">
        <div className="brand"><span className="dot" />Range League</div>
        <button className="lvl-chip" onClick={() => setTab("me")} aria-label="Profile">Lv {lvl.level}</button>
      </header>
      <main className="screen" key={tab}>
        {tab === "home" && <Home profile={profile} xp={xp} sessions={sessions} shots={shots} claims={claims} dStreak={dStreak} wStreak={wStreak} draft={draft} go={setTab} />}
        {tab === "log" && <LogSession draft={draft} setDraft={(d) => { setDraft(d); store.saveDraft(d); }} onFinish={async (batch, startedAt) => {
          const f = finalizeSession({ sessions, shots, claims, freezeTokens: profile.freezeTokens }, batch, "honor", { id: uid(), label: "Range session", startedAt, endedAt: Date.now() });
          setDraft(null); await store.saveDraft(null); await commit(f);
        }} />}
        {tab === "import" && <Import sessions={sessions} shots={shots} onSave={async (r, label) => {
          const f = finalizeSession({ sessions, shots, claims, freezeTokens: profile.freezeTokens }, r.shots, "csv", { id: uid(), label, startedAt: Math.min(...r.shots.map((s) => s.ts)), endedAt: Date.now(), importHash: r.hash });
          await commit(f);
        }} />}
        {tab === "league" && <League sessions={sessions} name={profile.name} />}
        {tab === "guild" && <Guild sessions={sessions} name={profile.name} />}
        {tab === "me" && <Me profile={profile} xp={xp} sessions={sessions} shots={shots} save={async (p) => { setProfile(p); await store.saveProfile(p); }} reset={async () => { await store.reset(); location.reload(); }} />}
      </main>
      {result && <Summary f={result} onClose={() => { setResult(null); setTab("home"); }} />}
      <nav className="tabs" aria-label="Main">
        {([["home", "Home", "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"], ["log", "Log", "M12 5v14M5 12h14"], ["import", "Import", "M12 3v12m0 0l-4-4m4 4l4-4M4 17v3h16v-3"], ["league", "League", "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"], ["guild", "Guild", "M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3 3-5 6-5s6 2 6 5M14 15c3 0 8 1 8 5"]] as [Tab, string, string][]).map(([k, label, d]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function Bar({ pct, tone }: { pct: number; tone?: "gold" }) {
  return <div className="bar"><div className={`fill ${tone ?? ""}`} style={{ width: `${Math.max(0, Math.min(1, pct)) * 100}%` }} /></div>;
}

function Home({ profile, xp, sessions, shots, claims, dStreak, wStreak, draft, go }: { profile: Profile; xp: number; sessions: Session[]; shots: Shot[]; claims: Claims; dStreak: number; wStreak: number; draft: Draft | null; go: (t: Tab) => void }) {
  const lvl = levelFromXp(xp);
  const today = dayKey(Date.now());
  const week = weekKey(Date.now());
  const inSessions = (pred: (s: Session) => boolean) => { const ids = new Set(sessions.filter(pred).map((s) => s.id)); return shots.filter((s) => ids.has(s.sessionId)); };
  const daily = evaluate(dailyChallenges(today), inSessions((s) => dayKey(s.endedAt) === today));
  const weekly = evaluate(weeklyChallenges(week), inSessions((s) => weekKey(s.endedAt) === week));
  const recent = [...sessions].sort((a, b) => b.endedAt - a.endedAt).slice(0, 5);
  return (
    <>
      <section className="hero card">
        <div className="hero-row">
          <div className="ring" style={{ ["--p" as string]: `${lvl.pct * 360}deg` }}><div><b>{lvl.level}</b><small>LEVEL</small></div></div>
          <div className="hero-txt">
            <div className="muted">{profile.name === "You" ? "Welcome back" : `Hi, ${profile.name}`}</div>
            <h1>{titleForLevel(lvl.level)}</h1>
            <Bar pct={lvl.pct} />
            <div className="muted small">{fmt(lvl.into)} / {fmt(lvl.need)} XP to level {lvl.level + 1} · {fmt(xp)} total</div>
          </div>
        </div>
        <div className="chips">
          <span className="chip"><b>{dStreak}</b> day streak</span>
          <span className="chip"><b>{wStreak}</b> week streak{wStreak > 0 ? ` · +${Math.min(25, Math.max(0, wStreak - 1) * 5)}% vol XP` : ""}</span>
          {profile.freezeTokens > 0 && <span className="chip">{profile.freezeTokens} streak freeze</span>}
        </div>
        <div className="cta-row">
          <button className="btn primary big" onClick={() => go("log")}>{draft ? `Resume session (${draft.shots.length} balls)` : "Start range session"}</button>
          <button className="btn ghost big" onClick={() => go("import")}>Import shots</button>
        </div>
      </section>

      <h2 className="sec">Today's challenges</h2>
      <div className="list">
        {daily.map((c) => {
          const claimed = (claims[today] ?? []).includes(c.challenge.id);
          return (
            <div key={c.challenge.id} className={`card ch ${claimed ? "done" : ""}`}>
              <div className="ch-top"><b>{c.challenge.title}</b><span className="xp">+{c.challenge.xp} XP</span></div>
              <div className="muted small">{c.challenge.detail}</div>
              <Bar pct={c.progress / c.challenge.goal} tone={claimed ? "gold" : undefined} />
              <div className="muted tiny">{claimed ? "Completed" : `${c.progress} / ${c.challenge.goal}`}</div>
            </div>
          );
        })}
      </div>

      <h2 className="sec">This week</h2>
      <div className="list">
        {weekly.map((c) => {
          const claimed = (claims[week] ?? []).includes(c.challenge.id);
          return (
            <div key={c.challenge.id} className={`card ch ${claimed ? "done" : ""}`}>
              <div className="ch-top"><b>{c.challenge.title}</b><span className="xp">+{c.challenge.xp} XP</span></div>
              <div className="muted small">{c.challenge.detail}</div>
              <Bar pct={c.progress / c.challenge.goal} tone={claimed ? "gold" : undefined} />
              <div className="muted tiny">{claimed ? "Completed" : `${c.progress} / ${c.challenge.goal}`}</div>
            </div>
          );
        })}
      </div>

      <div className="card season">
        <div className="ch-top"><b>{SEASON.name}</b><span className="muted small">Week {SEASON.week} of {SEASON.weeks}</span></div>
        <div className="muted small">{SEASON.note}</div>
      </div>

      {recent.length > 0 && <>
        <h2 className="sec">Recent sessions</h2>
        <div className="card">
          {recent.map((s) => (
            <div key={s.id} className="row">
              <div><b>{s.label}</b><div className="muted tiny">{new Date(s.endedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · {s.shotCount} balls · {s.inZone} in zone</div></div>
              <div className="right"><b>+{fmt(s.xp.total)}</b><div className="tiny"><span className={`tier t-${s.source}`}>{TIERS[s.source].label}</span></div></div>
            </div>
          ))}
        </div>
      </>}
    </>
  );
}

function LogSession({ draft, setDraft, onFinish }: { draft: Draft | null; setDraft: (d: Draft | null) => void; onFinish: (shots: Shot[], startedAt: number) => Promise<void> }) {
  const d: Draft = draft ?? { startedAt: Date.now(), shots: [], targetYd: 150, club: "7I" };
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const r = zoneRadius(d.targetYd);
  const tap = (zone: ResultZone) => {
    navigator.vibrate?.(zone === "bull" ? [20, 40, 20] : 15);
    const s: Shot = { id: uid(), sessionId: "draft", ts: Date.now(), club: d.club, targetYd: d.targetYd, zone, source: "honor" };
    setDraft({ ...d, shots: [...d.shots, s] });
  };
  const counts = { bull: 0, in: 0, near: 0, miss: 0 } as Record<ResultZone, number>;
  d.shots.forEach((s) => s.zone && counts[s.zone]++);
  const preview = sessionXp({ shots: d.shots, tier: "honor" });
  const last10 = d.shots.slice(-10);
  return (
    <>
      <div className="card">
        <div className="lbl">Target</div>
        <div className="seg wrap">
          {TARGETS.map((t) => <button key={t} className={d.targetYd === t ? "on" : ""} onClick={() => setDraft({ ...d, targetYd: t })}>{t}</button>)}
          <input className="mini" inputMode="numeric" placeholder="Other" value={custom} aria-label="Custom target yards"
            onChange={(e) => setCustom(e.target.value.replace(/\D/g, ""))}
            onBlur={() => { const v = Number(custom); if (v >= 10 && v <= 350) setDraft({ ...d, targetYd: v }); }} />
        </div>
        <div className="lbl">Club</div>
        <div className="seg wrap clubs">
          {QUICK_CLUBS.map((c) => <button key={c} className={d.club === c ? "on" : ""} onClick={() => setDraft({ ...d, club: c })}>{c}</button>)}
        </div>
      </div>

      <div className="zone-hint">{d.targetYd} yd flag · in zone = within <b>{r} yd</b> · bullseye = within {Math.round(r / 2)} yd</div>
      <div className="pad">
        <button className="z bull" onClick={() => tap("bull")}><b>Bullseye</b><span>≤ {Math.round(r / 2)} yd · +5</span></button>
        <button className="z in" onClick={() => tap("in")}><b>In zone</b><span>≤ {r} yd · +3</span></button>
        <button className="z near" onClick={() => tap("near")}><b>Near</b><span>≤ {r * 2} yd · +1</span></button>
        <button className="z miss" onClick={() => tap("miss")}><b>Miss</b><span>+0 · still 1 XP/ball</span></button>
      </div>
      <div className="dots" aria-label="Last 10 shots">{last10.map((s) => <i key={s.id} className={`d-${s.zone}`} />)}</div>

      <div className="card stats">
        <div><b>{d.shots.length}</b><small>balls</small></div>
        <div><b>{counts.bull + counts.in}</b><small>in zone</small></div>
        <div><b>{d.shots.length ? Math.round(((counts.bull + counts.in) / d.shots.length) * 100) : 0}%</b><small>hit rate</small></div>
        <div><b>{preview.total}</b><small>XP so far</small></div>
      </div>
      <div className="cta-row">
        <button className="btn ghost" disabled={!d.shots.length} onClick={() => setDraft({ ...d, shots: d.shots.slice(0, -1) })}>Undo</button>
        <button className="btn primary" disabled={!d.shots.length || busy} onClick={async () => { setBusy(true); await onFinish(d.shots, d.startedAt); setBusy(false); }}>Finish & score</button>
      </div>
      <p className="muted tiny center">Honor system · 1.0× accuracy multiplier · counts toward XP, streaks and challenges, not ranked boards.</p>
    </>
  );
}

function Import({ sessions, shots, onSave }: { sessions: Session[]; shots: Shot[]; onSave: (r: ImportResult, label: string) => Promise<void> }) {
  const [text, setText] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [format, setFormat] = useState<CsvFormat | undefined>();
  const [mapping, setMapping] = useState<Partial<Record<Field, number>> | undefined>();
  const [dist, setDist] = useState<"yd" | "m" | undefined>();
  const [saved, setSaved] = useState(false);
  const parsed = useMemo(() => {
    if (!text) return null;
    try {
      const r = importCsv(text, { sessionId: "preview", format, mapping, units: dist ? { distance: dist } : undefined });
      const zoned = consistencyZones(r.shots);
      const chk = checkSession(zoned, "csv", carryHistory(shots));
      return { r: { ...r, shots: chk.shots }, chk, err: null as string | null };
    } catch (e) { return { r: null, chk: null, err: (e as Error).message }; }
  }, [text, format, mapping, dist, shots]);
  const dup = parsed?.r && sessions.some((s) => s.importHash === parsed.r!.hash);
  const load = async (file: File) => { setSaved(false); setFormat(undefined); setMapping(undefined); setDist(undefined); setName(file.name); setText(await file.text()); };
  const sample = async (f: string) => { setSaved(false); setFormat(undefined); setMapping(undefined); setDist(undefined); setName(f); const res = await fetch(`${import.meta.env.BASE_URL}samples/${f}`); setText(await res.text()); };
  const xp = parsed?.r ? sessionXp({ shots: parsed.r.shots, tier: "csv" }) : null;
  const byClub = useMemo(() => {
    if (!parsed?.r) return [];
    const m = new Map<ClubKey, Shot[]>();
    parsed.r.shots.forEach((s) => m.set(s.club, [...(m.get(s.club) ?? []), s]));
    return [...m.entries()].sort((a, b) => CLUB_ORDER.indexOf(a[0]) - CLUB_ORDER.indexOf(b[0]));
  }, [parsed]);
  return (
    <>
      <div className="card">
        <h2 className="h">Import launch-monitor shots</h2>
        <p className="muted small">CSV from Garmin Golf (Approach R10), GSPro Practice Range, or any CSV with a carry column. The file is read on this phone only.</p>
        <label className="btn primary big file">Choose CSV file<input type="file" accept=".csv,text/csv,text/plain" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} /></label>
        <div className="muted tiny">No file handy? Try a synthetic sample:</div>
        <div className="seg wrap">
          <button onClick={() => sample("sample-garmin-r10-SYNTHETIC.csv")}>Garmin R10 sample</button>
          <button onClick={() => sample("sample-gspro-SYNTHETIC.csv")}>GSPro sample</button>
        </div>
      </div>

      {parsed?.err && <div className="card warn">{parsed.err}</div>}
      {parsed?.r && parsed.chk && xp && !saved && <>
        <div className="card">
          <div className="ch-top"><b className="trunc">{name}</b><span className="tier t-csv">{parsed.r.format === "garmin" ? "Garmin format" : parsed.r.format === "gspro" ? "GSPro format" : "Generic CSV"}</span></div>
          <div className="stats inline">
            <div><b>{parsed.r.shots.length}</b><small>shots</small></div>
            <div><b>{byClub.length}</b><small>clubs</small></div>
            <div><b>{parsed.chk.flagged}</b><small>flagged</small></div>
            <div><b>+{xp.total}</b><small>XP</small></div>
          </div>
          <div className="seg wrap">
            <span className="muted tiny">Distances in</span>
            {(["yd", "m"] as const).map((u) => <button key={u} className={parsed.r!.units.distance === u ? "on" : ""} onClick={() => setDist(u)}>{u === "yd" ? "yards" : "metres"}</button>)}
          </div>
          {parsed.r.skipped > 0 && <div className="muted tiny">{parsed.r.skipped} rows skipped (no carry).</div>}
          {dup && <div className="warn small">This exact file was already imported. Importing again would double-count, so it's blocked.</div>}
        </div>

        <details className="card">
          <summary>Column mapping</summary>
          {(["club", "carry", "offline", "ball", "clubSpeed", "launch", "spin", "target"] as Field[]).map((f) => (
            <label key={f} className="map-row"><span>{FIELD_LABEL[f]}</span>
              <select value={parsed.r!.mapping[f] ?? -1} onChange={(e) => { const v = Number(e.target.value); setMapping({ ...parsed.r!.mapping, [f]: v < 0 ? undefined : v }); setFormat(parsed.r!.format); }}>
                <option value={-1}>(none)</option>
                {parsed.r!.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
              </select>
            </label>
          ))}
        </details>

        <div className="card">
          <b>By club</b>
          <table className="tbl"><thead><tr><th>Club</th><th>Shots</th><th>Avg carry</th><th>In zone</th></tr></thead>
            <tbody>{byClub.map(([c, ss]) => {
              const carries = ss.map((s) => s.carryYd ?? 0);
              return <tr key={c}><td>{CLUB_LABEL[c]}</td><td>{ss.length}</td><td>{Math.round(carries.reduce((a, b) => a + b, 0) / carries.length)} yd</td><td>{ss.filter((s) => s.zone === "bull" || s.zone === "in").length}</td></tr>;
            })}</tbody></table>
          <div className="muted tiny">"In zone" for imports = within 10% of your median carry for that club (min 5 yd), measured with offline.</div>
        </div>

        {parsed.chk.flagged > 0 && <div className="card">
          <b>Sanity checks</b>
          {Object.entries(parsed.r.shots.flatMap((s) => s.flags ?? []).reduce<Record<string, number>>((a, f) => ({ ...a, [f]: (a[f] ?? 0) + 1 }), {})).map(([f, n]) => (
            <div key={f} className="row small"><span>{FLAG_TEXT[f as FlagCode]}</span><b>{n}</b></div>
          ))}
          <div className="muted tiny">Flagged shots still earn 1 XP per ball but no accuracy XP.</div>
        </div>}

        <div className="card">
          <div className="row small"><span>Volume XP</span><b>{xp.volume}</b></div>
          <div className="row small"><span>Accuracy XP ({xp.accuracyRaw} × {TIERS.csv.multiplier} file-import multiplier)</span><b>{xp.accuracy}</b></div>
          <div className="muted tiny">File imports are unranked: plain text is easy to edit. Ranked boards need camera, screenshot or connected-device data.</div>
        </div>
        <button className="btn primary big" disabled={!!dup || !parsed.r.shots.length} onClick={async () => { await onSave(parsed.r!, name.replace(/\.csv$/i, "")); setSaved(true); setText(null); }}>Save session</button>
      </>}
    </>
  );
}

function League({ sessions, name }: { sessions: Session[]; name: string }) {
  const [board, setBoard] = useState<"xp" | "ranked">("xp");
  const week = weekKey(Date.now());
  const myXp = sessions.filter((s) => weekKey(s.endedAt) === week).reduce((a, s) => a + s.xp.total, 0);
  const myLevel = levelFromXp(totalXp(sessions)).level;
  const rankedMine = sessions.filter((s) => s.ranked);
  const rows = board === "xp"
    ? [...SAMPLE_PLAYERS.map((p) => ({ name: p.name, val: p.weeklyXp, sub: `Lv ${p.level} · ${TIERS[p.tier].label}`, me: false })), { name: name === "You" ? "You" : `${name} (you)`, val: myXp, sub: `Lv ${myLevel}`, me: true }].sort((a, b) => b.val - a.val)
    : SAMPLE_PLAYERS.filter((p) => p.rankedPct !== undefined).map((p) => ({ name: p.name, val: p.rankedPct!, sub: `${p.rankedShots} verified shots · ${TIERS[p.tier].label}`, me: false })).sort((a, b) => b.val - a.val);
  return (
    <>
      <div className="banner">Demo league: everyone except you is a labeled sample player. Real leagues need shared accounts (later phase).</div>
      <div className="card">
        <div className="ch-top"><b>Silver League · Division 7</b><span className="muted small">Resets Monday</span></div>
        <div className="muted small">Top 3 promote to Gold, bottom 3 drop to Bronze. Weekly XP counts every trust tier, so volume and streaks can carry you.</div>
      </div>
      <div className="seg full">
        <button className={board === "xp" ? "on" : ""} onClick={() => setBoard("xp")}>Weekly XP · all data</button>
        <button className={board === "ranked" ? "on" : ""} onClick={() => setBoard("ranked")}>Ranked · verified only</button>
      </div>
      <div className="card lb">
        {rows.map((r, i) => (
          <div key={r.name} className={`lb-row ${r.me ? "me" : ""} ${board === "xp" && i < 3 ? "up" : ""} ${board === "xp" && i >= rows.length - 3 ? "down" : ""}`}>
            <span className="pos">{i + 1}</span>
            <div className="who"><b>{r.name}</b><div className="muted tiny">{r.sub}</div></div>
            <b className="val">{board === "xp" ? `${fmt(r.val)} XP` : `${r.val}%`}</b>
          </div>
        ))}
      </div>
      {board === "ranked" && <div className="card">
        <b>Ranked: in-zone rate at the 150, last 7 days</b>
        <div className="muted small">Needs 20+ shots from a ranked tier (phone camera, screenshot OCR, connected launch monitor or verified venue) with no hard sanity flags.</div>
        <div className="row small"><span>{name === "You" ? "You" : `${name} (you)`}</span><b>{rankedMine.length ? `${rankedMine.length} ranked sessions` : "Not ranked yet: honor and file imports don't count here"}</b></div>
      </div>}
    </>
  );
}

function Guild({ sessions, name }: { sessions: Session[]; name: string }) {
  const g = SAMPLE_GUILDS[0], rival = SAMPLE_GUILDS[1];
  const week = weekKey(Date.now());
  const myXp = sessions.filter((s) => weekKey(s.endedAt) === week).reduce((a, s) => a + s.xp.total, 0);
  const members = [...SAMPLE_PLAYERS.filter((p) => p.guild === g.name).map((p) => ({ name: p.name, xp: p.weeklyXp, me: false })), { name: name === "You" ? "You" : `${name} (you)`, xp: myXp, me: true }].sort((a, b) => b.xp - a.xp);
  const guildWeek = members.reduce((a, m) => a + Math.min(m.xp, 1500), 0);
  const rivalWeek = SAMPLE_PLAYERS.filter((p) => p.guild === rival.name).reduce((a, p) => a + Math.min(p.weeklyXp, 1500), 0);
  return (
    <>
      <div className="banner">Demo guild built from labeled sample players. You're shown as a member so you can see how your XP would count.</div>
      <div className="card">
        <div className="ch-top"><b>{g.name}</b><span className="muted small">{g.kind}</span></div>
        <div className="muted small">{g.members} members · season XP {fmt(g.seasonXp + myXp)}</div>
        <div className="lbl">Weekly guild goal</div>
        <Bar pct={guildWeek / g.weeklyGoal} />
        <div className="muted tiny">{fmt(guildWeek)} / {fmt(g.weeklyGoal)} XP (each member counts up to 1,500 a week, so one grinder can't carry the guild)</div>
      </div>
      <div className="card vs">
        <div className="muted tiny">RANGE VS RANGE · {SEASON.name.toUpperCase()}</div>
        <div className="vs-row">
          <div><b>{g.name}</b><div className="big-n">{fmt(guildWeek)}</div></div>
          <span className="muted">vs</span>
          <div className="right"><b>{rival.name}</b><div className="big-n">{fmt(rivalWeek)}</div></div>
        </div>
        <Bar pct={guildWeek / Math.max(1, guildWeek + rivalWeek)} />
        <div className="muted tiny">Capped weekly XP per member, summed. Cross-play: sim and range members both count.</div>
      </div>
      <h2 className="sec">Members this week</h2>
      <div className="card lb">
        {members.map((m, i) => <div key={m.name} className={`lb-row ${m.me ? "me" : ""}`}><span className="pos">{i + 1}</span><div className="who"><b>{m.name}</b></div><b className="val">{fmt(m.xp)} XP</b></div>)}
      </div>
    </>
  );
}

function Me({ profile, xp, sessions, shots, save, reset }: { profile: Profile; xp: number; sessions: Session[]; shots: Shot[]; save: (p: Profile) => Promise<void>; reset: () => Promise<void> }) {
  const [name, setName] = useState(profile.name);
  const [venue, setVenue] = useState(profile.homeVenue ?? "");
  const [confirm, setConfirm] = useState(false);
  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ profile, sessions, shots, exportedAt: new Date().toISOString() }, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `range-league-${dayKey(Date.now())}.json`; a.click();
  };
  const tiers: TrustTier[] = ["honor", "csv", "camera", "ocr", "lm", "venue"];
  return (
    <>
      <div className="card">
        <h2 className="h">Profile</h2>
        <label className="map-row"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} /></label>
        <label className="map-row"><span>Home range</span><input value={venue} placeholder="Optional" onChange={(e) => setVenue(e.target.value)} maxLength={40} /></label>
        <button className="btn primary" onClick={() => save({ ...profile, name: name.trim() || "You", homeVenue: venue.trim() || undefined })}>Save</button>
        <div className="muted tiny">{fmt(xp)} XP · {sessions.length} sessions · {shots.length} shots. Everything stays on this phone (IndexedDB). No account.</div>
      </div>
      <div className="card">
        <b>Data trust tiers</b>
        <table className="tbl"><thead><tr><th>Source</th><th>Acc. XP</th><th>Ranked</th></tr></thead>
          <tbody>{tiers.map((t) => <tr key={t} className={TIERS[t].available ? "" : "dim"}><td>{TIERS[t].label}{TIERS[t].available ? "" : " (later)"}</td><td>{TIERS[t].multiplier}×</td><td>{TIERS[t].rankedEligible ? "Yes" : "No"}</td></tr>)}</tbody></table>
        <div className="muted tiny">Multipliers apply to accuracy XP only. Volume and streak XP are the same for everyone, so a phone-only player can keep pace by practicing.</div>
      </div>
      <div className="card">
        <b>Your data</b>
        <div className="cta-row">
          <button className="btn ghost" onClick={exportJson}>Export JSON</button>
          {!confirm ? <button className="btn danger" onClick={() => setConfirm(true)}>Reset all data</button> : <button className="btn danger" onClick={reset}>Tap again to erase</button>}
        </div>
      </div>
      <p className="muted tiny center">Range League prototype · local-only demo · sample players are not real.</p>
    </>
  );
}

function Summary({ f, onClose }: { f: Finalized; onClose: () => void }) {
  const x = f.session.xp;
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Session summary">
      <div className="sheet">
        {f.levelAfter > f.levelBefore && <div className="lvlup">Level up! {f.levelBefore} → {f.levelAfter} · {titleForLevel(f.levelAfter)}</div>}
        <div className="muted small">{f.session.label}</div>
        <div className="xp-big">+{fmt(x.total)} XP</div>
        <div className="row small"><span>{x.balls} balls (volume)</span><b>{x.volume}</b></div>
        {x.streakBonus > 0 && <div className="row small"><span>Streak bonus ({f.streakWeeks} weeks)</span><b>{x.streakBonus}</b></div>}
        <div className="row small"><span>Accuracy {x.accuracyRaw} × {x.multiplier} ({TIERS[f.session.source].label})</span><b>{x.accuracy}</b></div>
        {f.completed.map((c) => <div key={c.challenge.id} className="row small gold"><span>Challenge: {c.challenge.title}</span><b>{c.challenge.xp}</b></div>)}
        <div className="row small"><span>Ranked eligible</span><b>{f.session.ranked ? "Yes" : "No"}</b></div>
        {!f.session.ranked && f.check.reasons.length > 0 && <div className="muted tiny">{f.check.reasons.join(" · ")}</div>}
        <button className="btn primary big" onClick={onClose}>Nice</button>
      </div>
    </div>
  );
}
