// Carry model ported from Ben's "Golf Ball-Flight Simulator" canvas
// (RK4 integration, spin-dependent drag and Magnus lift). Calm air only here;
// used by the anti-cheat layer to check that reported carry matches launch data.
const MASS_KG = 0.04593;
const RADIUS_M = 0.021335;
const AREA_M2 = Math.PI * RADIUS_M * RADIUS_M;
const GRAVITY = 9.80665;
const MPH_TO_MS = 0.44704;
const M_TO_YD = 1.0936133;
const DEG_TO_RAD = Math.PI / 180;

export function airDensity(altitudeFt = 0, tempF = 70): number {
  const altM = Math.max(0, altitudeFt) * 0.3048;
  const tempK = ((tempF - 32) * 5) / 9 + 273.15;
  const pressurePa = 101325 * Math.pow(1 - 2.25577e-5 * altM, 5.25588);
  return pressurePa / (287.058 * tempK);
}

export interface CarryInput {
  ballMph: number;
  launchDeg: number;
  spinRpm: number;
  spinAxisDeg?: number;
  altitudeFt?: number;
  tempF?: number;
}

/** Predicted carry in yards (calm air). */
export function predictCarryYd(input: CarryInput): number {
  const rho = airDensity(input.altitudeFt ?? 0, input.tempF ?? 70);
  const v0 = input.ballMph * MPH_TO_MS;
  const launch = input.launchDeg * DEG_TO_RAD;
  let vx = v0 * Math.cos(launch);
  let vy = v0 * Math.sin(launch);
  let vz = 0;
  const omega0 = (input.spinRpm * 2 * Math.PI) / 60;
  const axis = (input.spinAxisDeg ?? 0) * DEG_TO_RAD;
  const oy = -Math.sin(axis);
  const oz = Math.cos(axis);

  const accel = (cvx: number, cvy: number, cvz: number, t: number): [number, number, number] => {
    const vRel = Math.sqrt(cvx * cvx + cvy * cvy + cvz * cvz);
    if (vRel < 1e-5) return [0, -GRAVITY, 0];
    const omega = omega0 * Math.exp(-0.032 * t);
    const spinRatio = (omega * RADIUS_M) / vRel;
    const cd = Math.min(0.55, 0.215 + 0.34 * spinRatio);
    const cl = Math.min(0.42, 0.05 + 0.95 * (1 - Math.exp(-2.6 * spinRatio)));
    const drag = (0.5 * rho * AREA_M2 * cd * vRel) / MASS_KG;
    const cx = oy * cvz - oz * cvy;
    const cy = oz * cvx;
    const cz = -oy * cvx;
    const cMag = Math.sqrt(cx * cx + cy * cy + cz * cz);
    let amx = 0, amy = 0, amz = 0;
    if (cMag > 1e-6) {
      const lift = (0.5 * rho * AREA_M2 * cl * vRel * vRel) / MASS_KG;
      amx = (lift * cx) / cMag;
      amy = (lift * cy) / cMag;
      amz = (lift * cz) / cMag;
    }
    return [-drag * cvx + amx, -GRAVITY - drag * cvy + amy, -drag * cvz + amz];
  };

  let x = 0, y = 0, t = 0;
  const dt = 0.02;
  for (let step = 0; step < 800; step++) {
    const px = x, py = y;
    const [ax1, ay1, az1] = accel(vx, vy, vz, t);
    const vx2 = vx + 0.5 * dt * ax1, vy2 = vy + 0.5 * dt * ay1, vz2 = vz + 0.5 * dt * az1;
    const [ax2, ay2, az2] = accel(vx2, vy2, vz2, t + 0.5 * dt);
    const vx3 = vx + 0.5 * dt * ax2, vy3 = vy + 0.5 * dt * ay2, vz3 = vz + 0.5 * dt * az2;
    const [ax3, ay3, az3] = accel(vx3, vy3, vz3, t + 0.5 * dt);
    const vx4 = vx + dt * ax3, vy4 = vy + dt * ay3, vz4 = vz + dt * az3;
    const [ax4, ay4, az4] = accel(vx4, vy4, vz4, t + dt);
    x += (dt / 6) * (vx + 2 * vx2 + 2 * vx3 + vx4);
    y += (dt / 6) * (vy + 2 * vy2 + 2 * vy3 + vy4);
    vx += (dt / 6) * (ax1 + 2 * ax2 + 2 * ax3 + ax4);
    vy += (dt / 6) * (ay1 + 2 * ay2 + 2 * ay3 + ay4);
    vz += (dt / 6) * (az1 + 2 * az2 + 2 * az3 + az4);
    t += dt;
    if (y <= 0 && step > 1) {
      const frac = py / Math.max(1e-6, py - y);
      x = px + frac * (x - px);
      break;
    }
  }
  return x * M_TO_YD;
}
