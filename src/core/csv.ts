// CSV import: tolerant parser plus mappers for Garmin Golf (Approach R10) and GSPro exports,
// and a generic column-mapped fallback.
// Garmin English headers: as listed in the open-source r10progress project
// (https://github.com/thraizz/r10progress, src/types/GolfSwingData.ts) and Matrix's export guide
// (https://matrixgolf.app/blog/export-garmin-r10-data). Garmin localizes headers and does not
// label units in every export, so units are user-selectable.
// GSPro "PlayerShots" headers: partially documented by a third party
// (https://www.subnetzero.net/2026/01/how-to-train-your-golf-dragon/): "Club Name",
// "Ball Speed (mph)", "Carry Dist (yd)", "Offline (yd)", "HLA", "VLA", "Spin Axis",
// directions as "1.7 L" / "4.4° R". Spin/total column names are UNCONFIRMED, matched by alias.
import type { ClubKey, Shot, TrustTier } from "./types";
import { normalizeClub } from "./clubs";

export type CsvFormat = "garmin" | "gspro" | "generic";
export type Field = "club" | "carry" | "total" | "offline" | "ball" | "clubSpeed" | "launch" | "spin" | "spinAxis" | "target" | "date";

export const FIELD_LABEL: Record<Field, string> = {
  club: "Club", carry: "Carry", total: "Total", offline: "Offline / side", ball: "Ball speed", clubSpeed: "Club speed",
  launch: "Launch angle", spin: "Spin rate", spinAxis: "Spin axis", target: "Target distance", date: "Date / time",
};

export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "").replace(/[\u200B-\u200D\u2060]/g, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const counts = { ",": 0, ";": 0, "\t": 0 } as Record<string, number>;
  let q = false;
  for (const ch of firstLine) { if (ch === '"') q = !q; else if (!q && ch in counts) counts[ch]++; }
  const delim = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] > 0 ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", inQ = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQ) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cell += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === delim) { row.push(cell.trim()); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell.trim()); cell = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

const norm = (h: string) => h.toLowerCase().replace(/\[.*?\]|\(.*?\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const ALIASES: Record<Field, string[]> = {
  club: ["club type", "club name", "club", "clubtype", "club id"],
  carry: ["carry distance", "carry dist", "carry", "carry yds", "carry yd"],
  total: ["total distance", "total dist", "total", "total yds"],
  offline: ["carry deviation distance", "offline", "side", "side carry", "carry side", "lateral", "deviation"],
  ball: ["ball speed", "ballspeed", "ball spd"],
  clubSpeed: ["club speed", "club head speed", "clubhead speed", "club spd"],
  launch: ["launch angle", "vla", "vertical launch", "launch v", "launch"],
  spin: ["spin rate", "back spin", "backspin", "total spin", "spin"],
  spinAxis: ["spin axis", "spin tilt axis", "axis"],
  target: ["target", "target distance", "target carry distance", "pin distance"],
  date: ["date", "shot time", "time", "timestamp"],
};

export function detectFormat(headers: string[]): CsvFormat {
  const h = headers.map((x) => x.trim().toLowerCase());
  if (h.includes("carry distance") && (h.includes("spin rate type") || h.includes("club type") || h.includes("carry deviation distance"))) return "garmin";
  if (h.some((x) => x.startsWith("carry dist (")) || h.includes("shot key") || (h.includes("hla") && h.includes("vla"))) return "gspro";
  return "generic";
}

/** Guess a column for each field. Exact alias matches beat prefix matches. */
export function guessMapping(headers: string[], format: CsvFormat): Partial<Record<Field, number>> {
  const n = headers.map(norm);
  const m: Partial<Record<Field, number>> = {};
  const used = new Set<number>();
  const order: Field[] = ["club", "carry", "total", "offline", "clubSpeed", "ball", "launch", "spinAxis", "spin", "target", "date"];
  for (const f of order) {
    let aliases = ALIASES[f];
    if (format === "garmin" && f === "spin") aliases = ["spin rate", "backspin"];
    if (format === "garmin" && f === "club") aliases = ["club type", "club name"];
    if (format === "gspro" && f === "club") aliases = ["club name", "club"];
    let idx = -1;
    for (const a of aliases) { idx = n.findIndex((h, i) => !used.has(i) && h === a); if (idx >= 0) break; }
    if (idx < 0) for (const a of aliases) { idx = n.findIndex((h, i) => !used.has(i) && h.startsWith(a + " ")); if (idx >= 0) break; }
    if (idx >= 0) { m[f] = idx; used.add(idx); }
  }
  return m;
}

/** Parse "4.4° L", "1.7 R", "-3.2", "1,234" (thousands) -> signed number (L = negative). */
export function parseNum(raw: string | undefined, decimalComma = false): number | undefined {
  if (raw === undefined) return undefined;
  let s = raw.trim();
  if (!s || s === "-" || /^n\/?a$/i.test(s)) return undefined;
  let sign = 1;
  if (/\bL$/i.test(s) || /^L\b/i.test(s)) { sign = -1; s = s.replace(/\bL$|^L\b/i, ""); }
  else if (/\bR$/i.test(s) || /^R\b/i.test(s)) s = s.replace(/\bR$|^R\b/i, "");
  s = s.replace(/[°%a-zA-Z\s]/g, "");
  if (decimalComma) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,(?=\d{3}\b)/g, "");
  const v = Number(s);
  return Number.isFinite(v) ? v * sign : undefined;
}

export interface Units { distance: "yd" | "m"; speed: "mph" | "kmh" | "ms" }

/** Detect units from header text like "Carry Dist (yd)" or "[km/t] Club head speed", or a units row "[mph]". */
export function detectUnits(headers: string[], unitsRow?: string[]): Partial<Units> {
  const all = (headers.join(" ") + " " + (unitsRow ?? []).join(" ")).toLowerCase();
  const u: Partial<Units> = {};
  if (/\(yd|\[yd|yds\b|\byards?\b/.test(all)) u.distance = "yd";
  else if (/\[m\]|\(m\)|meters|metres/.test(all)) u.distance = "m";
  if (/mph/.test(all)) u.speed = "mph";
  else if (/km\/?[ht]|kph/.test(all)) u.speed = "kmh";
  else if (/m\/s/.test(all)) u.speed = "ms";
  return u;
}

export interface ImportResult {
  format: CsvFormat;
  headers: string[];
  mapping: Partial<Record<Field, number>>;
  units: Units;
  shots: Shot[];
  skipped: number;
  hash: string;
}

const toYd = (v: number | undefined, u: Units) => (v === undefined ? undefined : u.distance === "m" ? v * 1.0936133 : v);
const toMph = (v: number | undefined, u: Units) => (v === undefined ? undefined : u.speed === "kmh" ? v / 1.609344 : u.speed === "ms" ? v * 2.2369363 : v);
const r1 = (v: number | undefined) => (v === undefined ? undefined : Math.round(v * 10) / 10);

export function contentHash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}

export function importCsv(text: string, opts: { sessionId: string; source?: TrustTier; format?: CsvFormat; mapping?: Partial<Record<Field, number>>; units?: Partial<Units>; now?: number } ): ImportResult {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error("The file has no shot rows.");
  const headers = rows[0];
  const format = opts.format ?? detectFormat(headers);
  const mapping = opts.mapping ?? guessMapping(headers, format);
  let body = rows.slice(1);
  let unitsRow: string[] | undefined;
  // Some exports carry a units row like "[mph]" under the header.
  if (body[0] && body[0].filter((c) => /^\[.*\]$/.test(c)).length >= 2) { unitsRow = body[0]; body = body.slice(1); }
  const detected = detectUnits(headers, unitsRow);
  const units: Units = { distance: opts.units?.distance ?? detected.distance ?? "yd", speed: opts.units?.speed ?? detected.speed ?? "mph" };
  // European decimal comma, e.g. "1,5" with ';' delimiter.
  const decimalComma = body.slice(0, 10).some((r) => r.some((c) => /^-?\d+,\d+$/.test(c))) && !text.split(/\r?\n/, 1)[0].includes(",");
  if (mapping.carry === undefined) throw new Error("Couldn't find a carry column. Map it by hand.");
  const now = opts.now ?? Date.now();
  const shots: Shot[] = [];
  let skipped = 0;
  body.forEach((r, i) => {
    const get = (f: Field) => (mapping[f] === undefined ? undefined : r[mapping[f]!]);
    const carry = toYd(parseNum(get("carry"), decimalComma), units);
    if (carry === undefined || carry <= 0) { skipped++; return; }
    const dateRaw = get("date");
    const parsed = dateRaw ? Date.parse(dateRaw) : NaN;
    const club: ClubKey = normalizeClub(get("club"));
    shots.push({
      id: `${opts.sessionId}-${i}`,
      sessionId: opts.sessionId,
      ts: Number.isFinite(parsed) ? parsed : now + i,
      club,
      carryYd: r1(carry),
      totalYd: r1(toYd(parseNum(get("total"), decimalComma), units)),
      offlineYd: r1(toYd(parseNum(get("offline"), decimalComma), units)),
      ballMph: r1(toMph(parseNum(get("ball"), decimalComma), units)),
      clubMph: r1(toMph(parseNum(get("clubSpeed"), decimalComma), units)),
      launchDeg: r1(parseNum(get("launch"), decimalComma)),
      spinRpm: (() => { const v = parseNum(get("spin"), decimalComma); return v === undefined ? undefined : Math.round(v); })(),
      spinAxisDeg: r1(parseNum(get("spinAxis"), decimalComma)),
      targetYd: r1(toYd(parseNum(get("target"), decimalComma), units)),
      source: opts.source ?? "csv",
    });
  });
  return { format, headers, mapping, units, shots, skipped, hash: contentHash(text) };
}
