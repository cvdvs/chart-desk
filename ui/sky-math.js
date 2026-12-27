// ============================================================
// Sky math — the arithmetic behind the Sky page (the planetarium
// view). Pure: no DOM, no fetch. It takes the astronomy library as
// `A`: the page loads /vendor/astronomy.browser.min.js (the same
// astronomy-engine 2.1.19 the engines run on) and the test suite
// passes the npm package, so the page and the suite run the same
// numbers.
//
// Frames (astronomy-engine's names):
//   EQJ  the J2000 equator: catalog stars, and bodies from Equator(…, false)
//   ECT  the true ecliptic of date: the engine's tropical longitudes;
//        sidereal = tropical − the Lahiri ayanamsa (true equinox)
//   EQD  the equator of date: the celestial equator line
//   HOR  the observer's horizon: x north, y west, z up
//   GAL  galactic coordinates: the Milky Way map
// Azimuth runs clockwise from north (east = 90°).
//
// No refraction: everything is drawn where it geometrically is. At
// the horizon the real sky lifts things about half a degree; the rise
// and set times, which come from the library's own search, include it.
// ============================================================
export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;

/** Unit vector for a direction given as longitude/latitude in degrees. */
export function unit(lonDeg, latDeg, out = new Float64Array(3)) {
  const lo = lonDeg * D2R, la = latDeg * D2R, c = Math.cos(la);
  out[0] = c * Math.cos(lo); out[1] = c * Math.sin(lo); out[2] = Math.sin(la);
  return out;
}

/** v′ = R·v, in astronomy-engine's layout (rot[from][to]). */
export function rotate(rot, v, out = new Float64Array(3)) {
  const x = v[0], y = v[1], z = v[2];
  out[0] = rot[0][0] * x + rot[1][0] * y + rot[2][0] * z;
  out[1] = rot[0][1] * x + rot[1][1] * y + rot[2][1] * z;
  out[2] = rot[0][2] * x + rot[1][2] * y + rot[2][2] * z;
  return out;
}

/** The inverse of rotate(): a rotation's transpose. */
export function unrotate(rot, v, out = new Float64Array(3)) {
  const x = v[0], y = v[1], z = v[2];
  out[0] = rot[0][0] * x + rot[0][1] * y + rot[0][2] * z;
  out[1] = rot[1][0] * x + rot[1][1] * y + rot[1][2] * z;
  out[2] = rot[2][0] * x + rot[2][1] * y + rot[2][2] * z;
  return out;
}

/** Longitude (0–360) and latitude, degrees, of a unit vector. */
export function sphere(v) {
  let lon = Math.atan2(v[1], v[0]) * R2D;
  if (lon < 0) lon += 360;
  return { lon, lat: Math.asin(Math.max(-1, Math.min(1, v[2]))) * R2D };
}

/** Altitude and azimuth, degrees, of a horizon-frame unit vector. */
export function altAz(v) {
  let az = Math.atan2(-v[1], v[0]) * R2D;
  if (az < 0) az += 360;
  return { alt: Math.asin(Math.max(-1, Math.min(1, v[2]))) * R2D, az };
}

/** Horizon-frame unit vector for an altitude and azimuth in degrees. */
export function horVec(alt, az, out = new Float64Array(3)) {
  const a = az * D2R, e = alt * D2R, c = Math.cos(e);
  out[0] = c * Math.cos(a); out[1] = -c * Math.sin(a); out[2] = Math.sin(e);
  return out;
}

/** The angle between two unit vectors, degrees. */
export const separation = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * R2D;

/**
 * A stereographic camera looking at (az, alt), `fov` degrees across the
 * shorter side of a w × h canvas. Stereographic keeps shapes true, so a
 * constellation looks like itself at any zoom, as in a planetarium.
 */
export function camera(az, alt, fov, w, h) {
  const a = az * D2R, e = alt * D2R;
  return {
    f: [Math.cos(e) * Math.cos(a), -Math.cos(e) * Math.sin(a), Math.sin(e)],    // forward
    r: [-Math.sin(a), -Math.cos(a), 0],                                        // screen right
    u: [-Math.sin(e) * Math.cos(a), Math.sin(e) * Math.sin(a), Math.cos(e)],   // screen up
    scale: Math.min(w, h) / 2 / (2 * Math.tan((fov * D2R) / 4)),
    // how far round the sphere is still drawn: wider views reach further behind
    limit: Math.cos(Math.min(175, fov * 0.9 + 15) * D2R),
    cx: w / 2, cy: h / 2, w, h, fov,
  };
}

/** Screen x, y (and the depth z) of a horizon-frame unit vector; null when it is behind. */
export function project(cam, v, out = new Float64Array(3)) {
  const z = v[0] * cam.f[0] + v[1] * cam.f[1] + v[2] * cam.f[2];
  if (z < cam.limit) return null;
  const k = (2 / (1 + z)) * cam.scale;
  out[0] = cam.cx + k * (v[0] * cam.r[0] + v[1] * cam.r[1] + v[2] * cam.r[2]);
  out[1] = cam.cy - k * (v[0] * cam.u[0] + v[1] * cam.u[1] + v[2] * cam.u[2]);
  out[2] = z;
  return out;
}

/** The horizon-frame direction under a screen point: project() run backward. */
export function unproject(cam, sx, sy, out = new Float64Array(3)) {
  const X = (sx - cam.cx) / cam.scale, Y = (cam.cy - sy) / cam.scale;
  const q = (X * X + Y * Y) / 4;
  const k = 1 / (1 + q), z = (1 - q) / (1 + q);
  for (let i = 0; i < 3; i++) out[i] = X * k * cam.r[i] + Y * k * cam.u[i] + z * cam.f[i];
  return out;
}

/**
 * Where a camera must look, { az, alt }, for the direction `v` to land at (fx, fy) of its picture, 0 to 1 from
 * the top left. Worked out, not searched for: a search loses its way when that spot lies beyond the zenith.
 */
export function aimAt(v, fx, fy, fov, w, h) {
  const [ahead, left, up] = unproject(camera(0, 0, fov, w, h), fx * w, fy * h);   // that spot, seen from the middle
  const tilt = Math.asin(Math.max(-1, Math.min(1, v[2] / Math.hypot(ahead, up)))) - Math.atan2(up, ahead);
  const alt = Math.max(-20, Math.min(90, tilt * R2D)), e = alt * D2R;             // as far as the view tilts
  const turn = Math.atan2(left, ahead * Math.cos(e) - up * Math.sin(e));
  return { az: (altAz(v).az + turn * R2D + 360) % 360, alt };
}

/** Everything that needs the library: one moment, one place. */
export function skyMath(A) {
  const BODIES = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];

  const EQJ_GAL = A.Rotation_EQJ_GAL();

  /**
   * The rotations for a moment and a place, computed once per drawn frame.
   * `turn`, when given, is another moment whose turn of the Earth to use: the
   * stars and the horizon stand as they do then, and the bodies are where they
   * are at `date`, seen from the place as it stands at `turn`. Play holds the
   * stars still this way, a whole number of turns (sidereal days) apart.
   */
  function frame(date, lat, lon, turn = null) {
    const time = A.MakeTime(date);
    const at = turn ? A.MakeTime(turn) : time;
    const obs = new A.Observer(lat, lon, 0);
    const eqjHor = A.Rotation_EQJ_HOR(at, obs);
    return {
      time, obs, lat, lon, turn: turn ? at : null,
      eqjHor: eqjHor.rot,
      ectHor: A.CombineRotation(A.Rotation_ECT_EQJ(time), eqjHor).rot,
      eqdHor: A.Rotation_EQD_HOR(at, obs).rot,
      horGal: A.CombineRotation(A.InverseRotation(eqjHor), EQJ_GAL).rot,   // for the Milky Way map
    };
  }

  /** A body's direction from the place: topocentric, apparent (light time, aberration). */
  function bodyVec(fr, name, out) {
    if (fr.turn) {           // as Equator() works it out, with the place where it stands at the held turn
      const b = A.GeoVector(A.Body[name], fr.time, true), o = A.ObserverVector(fr.turn, fr.obs, false);
      const x = b.x - o.x, y = b.y - o.y, z = b.z - o.z, n = Math.hypot(x, y, z);
      const v = new Float64Array([x / n, y / n, z / n]);
      return rotate(fr.eqjHor, v, out);
    }
    const eq = A.Equator(A.Body[name], fr.time, fr.obs, false, true);
    return rotate(fr.eqjHor, unit(eq.ra * 15, eq.dec), out);
  }

  /** The visual magnitude (null where the library has none). */
  function magnitude(fr, name) {
    try { return A.Illumination(A.Body[name], fr.time).mag; } catch { return null; }
  }

  /** The Moon's lit fraction, and whether it is waxing. */
  function moonPhase(fr) {
    const elong = A.MoonPhase(fr.time);    // 0 new, 90 first quarter, 180 full, 270 last quarter
    return { fraction: A.Illumination(A.Body.Moon, fr.time).phase_fraction, waxing: elong < 180, elong };
  }

  /** The next rise and set within a day of the moment (null: none in that day). */
  function riseSet(fr, name) {
    const b = A.Body[name];
    const rise = A.SearchRiseSet(b, fr.obs, +1, fr.time, 1);
    const set = A.SearchRiseSet(b, fr.obs, -1, fr.time, 1);
    return { rise: rise ? rise.date : null, set: set ? set.date : null };
  }

  /**
   * The geocentric tropical longitude, true ecliptic of date: the engine's own
   * number (the suite checks they agree), for the panel while time runs.
   */
  const geoLon = (fr, name) => A.Ecliptic(A.GeoVector(A.Body[name], fr.time, true)).elon;

  /** A point of the ecliptic of date (tropical longitude, ecliptic latitude), horizon frame. */
  const eclVec = (fr, lonDeg, latDeg = 0, out) => rotate(fr.ectHor, unit(lonDeg, latDeg), out);
  /** A point of the equator of date (right ascension in degrees), horizon frame. */
  const equVec = (fr, raDeg, decDeg = 0, out) => rotate(fr.eqdHor, unit(raDeg, decDeg), out);
  /** Tropical longitude and ecliptic latitude of a horizon-frame direction. */
  const eclOf = (fr, v) => sphere(unrotate(fr.ectHor, v));

  return { BODIES, frame, bodyVec, geoLon, magnitude, moonPhase, riseSet, eclVec, equVec, eclOf };
}

/** Precession in longitude, degrees per day: how fast the Lahiri ayanamsa grows. */
export const AYANAMSA_RATE = 50.2909 / 3600 / 365.25;
/** The mean node's regression, degrees per day (it moves backward). */
export const NODE_RATE = -0.0529539;
/** One turn of the Earth against the stars (the stellar day), in ms: the sky stands the same again. */
export const SIDEREAL_DAY = 86164.0989e3;
