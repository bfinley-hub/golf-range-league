// Generates SYNTHETIC sample CSVs (not real exports) in public/samples when GEN=1.
import { test } from "vitest";
import { writeFileSync, mkdirSync } from "node:fs";
import { predictCarryYd } from "../src/core/physics";

declare const process: { env: Record<string, string | undefined> };

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }
const gauss = (r: () => number) => { const u = r() || 1e-9, v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

// Mid-handicap-ish profile (design sample; loosely below Trackman tour averages).
const PROFILE = [
  { garmin: "Driver", gspro: "DR", club: 98, smash: 1.45, launch: 12.5, spin: 3000 },
  { garmin: "7 Iron", gspro: "7I", club: 80, smash: 1.33, launch: 17.5, spin: 6800 },
  { garmin: "Pitching Wedge", gspro: "PW", club: 74, smash: 1.22, launch: 26, spin: 8800 },
];

test.runIf(process.env.GEN === "1")("generate synthetic fixtures", () => {
  const r = rng(42);
  const garminHead = ["Date", "Player", "Club Name", "Club Type", "Club Speed", "Attack Angle", "Club Path", "Club Face", "Face to Path", "Ball Speed", "Smash Factor", "Launch Angle", "Launch Direction", "Backspin", "Sidespin", "Spin Rate", "Spin Rate Type", "Spin Axis", "Apex Height", "Carry Distance", "Carry Deviation Angle", "Carry Deviation Distance", "Total Distance", "Total Deviation Angle", "Total Deviation Distance", "Note", "Tag", "Air Density", "Temperature", "Air Pressure", "Relative Humidity"];
  const g: string[] = [garminHead.join(",")];
  const gs: string[] = ["Shot Key,Course Name,Round Date,Shot Time,Hole,Shot Number,Club Name,Ball Speed (mph),Carry Dist (yd),Total Dist (yd),Peak Height (yd),Offline (yd),HLA,VLA,Back Spin,Side Spin,Spin Axis,Club Speed (mph)"];
  let n = 0;
  for (const p of PROFILE) {
    for (let i = 0; i < 12; i++) {
      n++;
      const clubMph = p.club + gauss(r) * 2.5;
      const ball = clubMph * (p.smash + gauss(r) * 0.02);
      const launch = p.launch + gauss(r) * 1.5;
      const spin = Math.round(p.spin + gauss(r) * 350);
      const axis = gauss(r) * 6;
      const carry = predictCarryYd({ ballMph: ball, launchDeg: launch, spinRpm: spin, spinAxisDeg: axis }) * (1 + gauss(r) * 0.02);
      const off = axis * carry / 120 + gauss(r) * 3;
      const total = carry + (p.gspro === "DR" ? 20 : p.gspro === "7I" ? 6 : 2);
      const t = new Date(2026, 10, 21, 9, 0, n * 25);
      const date = `${String(t.getMonth() + 1).padStart(2, "0")}/${String(t.getDate()).padStart(2, "0")}/${String(t.getFullYear()).slice(2)} ${t.toLocaleTimeString("en-US")}`;
      g.push([date, "Sample Player", "", p.garmin, clubMph.toFixed(1), "-2.0", "1.0", "0.5", "-0.5", ball.toFixed(1), (ball / clubMph).toFixed(2), launch.toFixed(1), (off / 20).toFixed(1), String(Math.round(spin * 0.98)), String(Math.round(spin * Math.sin(axis * Math.PI / 180))), String(spin), "Calculated", axis.toFixed(1), "28.0", carry.toFixed(1), (Math.atan2(off, carry) * 180 / Math.PI).toFixed(1), off.toFixed(1), total.toFixed(1), "0", "0", "", "", "1.2", "68", "101.3", "50"].join(","));
      const lr = (v: number, deg = false) => `${Math.abs(v).toFixed(1)}${deg ? "°" : ""} ${v < 0 ? "L" : "R"}`;
      gs.push([`k${n}`, "Practice Range", "2026-11-21", `${t.toISOString()}`, "1", String(n), p.gspro, ball.toFixed(1), carry.toFixed(1), total.toFixed(1), "28.0", lr(off), lr(off / 20, true), launch.toFixed(1), String(spin), String(Math.round(spin * Math.sin(axis * Math.PI / 180))), lr(axis, true), clubMph.toFixed(1)].map((c) => (c.includes(",") ? `"${c}"` : c)).join(","));
    }
  }
  mkdirSync("public/samples", { recursive: true });
  writeFileSync("public/samples/sample-garmin-r10-SYNTHETIC.csv", g.join("\n") + "\n");
  writeFileSync("public/samples/sample-gspro-SYNTHETIC.csv", gs.join("\n") + "\n");
});
