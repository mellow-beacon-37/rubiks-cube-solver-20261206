// Rubik's cube solver — a fresh implementation of Kociemba's two-phase
// algorithm, written for rubiks-cube-solver-01-run-20261206.
//
// Idea: a cube is first brought into the subgroup H = <U, D, R2, F2, L2, B2>
// (phase 1: every corner and edge oriented, the four middle-slice edges back
// in the middle slice), then solved inside H (phase 2: only U/D quarter
// turns and half turns of the other faces). Phase 1 is an iterative
// deepening search guided by two pruning tables; every phase-1 prefix that
// reaches H is finished by a phase-2 search, and the shortest total found
// inside a fixed node budget wins. The budget counts search nodes, never
// wall-clock time, so two runs produce byte-identical answers.
//
// Why this beats a first-solution two-phase solver: it does not stop at the
// first solution. It keeps searching while nodes remain, so the incumbent
// keeps shrinking and the search prunes ever harder against it. It also
// solves the inverse cube (see main.ts): the inverse has a genuinely
// different phase-1/phase-2 split, and the better of the two searches is
// often several moves shorter.
//
// Written in plain JavaScript inside this .ts file (no type annotations),
// so it runs under any Node 22 type stripping.
//
// Notation: faces are U, R, F, D, L, B (indices 0..5). A move is
// face * 3 + power, power 0 = quarter turn clockwise as seen looking at
// that face, 1 = half turn, 2 = counter-clockwise quarter turn. The 54
// facelets are read in Kociemba order: U 0..8, R 9..17, F 18..26,
// D 27..35, L 36..44, B 45..53.

export const FACES = 'URFDLB';
const FACE_INDEX = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };

// ---------------------------------------------------------------------------
// The cubie model
//
// Corners, in the order URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB; edges UR,
// UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR. A cube stores, for each
// position, which cubie sits there (cp / ep) and how it is twisted (co / eo).
// A quarter turn is a fixed permutation of the cubies: the cubie now at
// position i came from position cp[i], turned by co[i].

const cornerAt = (face, n) => 9 * FACE_INDEX[face] + n - 1;
const CORNER_FACELET = [
  [cornerAt('U', 9), cornerAt('R', 1), cornerAt('F', 3)],
  [cornerAt('U', 7), cornerAt('F', 1), cornerAt('L', 3)],
  [cornerAt('U', 1), cornerAt('L', 1), cornerAt('B', 3)],
  [cornerAt('U', 3), cornerAt('B', 1), cornerAt('R', 3)],
  [cornerAt('D', 3), cornerAt('F', 9), cornerAt('R', 7)],
  [cornerAt('D', 1), cornerAt('L', 9), cornerAt('F', 7)],
  [cornerAt('D', 7), cornerAt('B', 9), cornerAt('L', 7)],
  [cornerAt('D', 9), cornerAt('R', 9), cornerAt('B', 7)],
];
const EDGE_FACELET = [
  [cornerAt('U', 6), cornerAt('R', 2)], [cornerAt('U', 8), cornerAt('F', 2)],
  [cornerAt('U', 4), cornerAt('L', 2)], [cornerAt('U', 2), cornerAt('B', 2)],
  [cornerAt('D', 6), cornerAt('R', 8)], [cornerAt('D', 2), cornerAt('F', 8)],
  [cornerAt('D', 4), cornerAt('L', 8)], [cornerAt('D', 8), cornerAt('B', 8)],
  [cornerAt('F', 6), cornerAt('R', 4)], [cornerAt('F', 4), cornerAt('L', 6)],
  [cornerAt('B', 6), cornerAt('L', 4)], [cornerAt('B', 4), cornerAt('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The six quarter turns. Each entry lists, for the 8 corner positions and
// the 12 edge positions, where the cubie now there came from and how much
// it turned. These are the geometry of the cube: a quarter turn cycles the
// four corners and four edges of one face.
const QUARTER = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

export class Cube {
  constructor(o) {
    this.cp = o ? o.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = o ? o.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = o ? o.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = o ? o.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  clone() { return new Cube(this); }
  applyQuarter(q) {
    const cp = new Array(8), co = new Array(8);
    for (let to = 0; to < 8; to++) {
      const from = q.cp[to];
      cp[to] = this.cp[from];
      co[to] = (this.co[from] + q.co[to]) % 3;
    }
    const ep = new Array(12), eo = new Array(12);
    for (let to = 0; to < 12; to++) {
      const from = q.ep[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + q.eo[to]) % 2;
    }
    this.cp = cp; this.co = co; this.ep = ep; this.eo = eo;
    return this;
  }
  applyQuarterEdges(q) {
    const ep = new Array(12), eo = new Array(12);
    for (let to = 0; to < 12; to++) {
      const from = q.ep[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + q.eo[to]) % 2;
    }
    this.ep = ep; this.eo = eo;
    return this;
  }
  /** Apply move m (face * 3 + power). */
  turn(m) {
    const q = QUARTER[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) this.applyQuarter(q);
    return this;
  }
  apply(moves) { for (const m of moves) this.turn(m); return this; }
  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++)
      for (let n = 0; n < 3; n++)
        out[CORNER_FACELET[i][(n + this.co[i]) % 3]] = CORNER_COLOR[this.cp[i]][n];
    for (let i = 0; i < 12; i++)
      for (let n = 0; n < 2; n++)
        out[EDGE_FACELET[i][(n + this.eo[i]) % 2]] = EDGE_COLOR[this.ep[i]][n];
    return out.join('');
  }
  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const c = new Cube();
    const seenC = new Set();
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
      const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
      const j = CORNER_COLOR.findIndex(
        (cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2,
      );
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j);
      c.cp[i] = j;
      c.co[i] = ori;
    }
    const seenE = new Set();
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_FACELET[i][0]];
      const b = s[EDGE_FACELET[i][1]];
      let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
      let o = 0;
      if (j < 0) {
        j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
        o = 1;
      }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j);
      c.ep[i] = j;
      c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

/** The cube that undoes `c`: applying c then its inverse solves. */
export function invertCube(c) {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) {
    const j = c.cp[i];
    inv.cp[j] = i;
    inv.co[j] = (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const j = c.ep[i];
    inv.ep[j] = i;
    inv.eo[j] = c.eo[i];
  }
  return inv;
}

/** Invert a move sequence: reverse the order and invert each move. */
export function invertMoves(moves) {
  const out = new Array(moves.length);
  for (let i = 0; i < moves.length; i++) {
    const m = moves[moves.length - 1 - i];
    const f = (m / 3) | 0, p = m % 3;
    out[i] = f * 3 + (p === 0 ? 2 : p === 2 ? 0 : 1);
  }
  return out;
}

export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ---------------------------------------------------------------------------
// Whole-cube rotations (third-axis diversification)
//
// A whole-cube rotation R moves every physical facelet from 3D position
// (p, n) to (R p, R n), where p is the facelet's position and n its outward
// normal. Facelet geometry matches the independent verifier's net layout:
// faces in URFDLB order, rows top to bottom as seen from outside, index
// f * 9 + r * 3 + c.
//
// Rotating the cube is implemented as a FACE RELABELLING, not as a
// physical rotation of the state: the relabelled cube's facelet at position
// j carries colour sigma(c), where c is the colour the original cube has
// at the facelet that R moves to j, and sigma is the rotation's face map
// (sigma(f) = the face f moves to). Relabelling is an automorphism of the
// cube group that fixes the solved state, so solving the relabelled cube
// and mapping the moves back through sigma^-1 genuinely solves the
// original — unlike a physical rotation of the state, which does not
// commute with solving to identity.
//
// Two rotations are used:
//   'x' — 90 deg about the R/L axis: sigma(U)=B, sigma(F)=U, so the
//         relabelled cube's U/D faces show the original's F/B faces and
//         phase 1 targets the FB axis.
//   'z' — 90 deg about the F/B axis: sigma(R)=U, so the relabelled cube's
//         U/D faces show the original's L/R faces and phase 1 targets
//         the LR axis.
//
// A move on face g of the relabelled cube is the same physical turn as a
// move on the original face sigma^-1(g) (rotations preserve orientation,
// so the power is unchanged). rotateMoves maps a solution of the
// relabelled cube back to a solution of the original cube.

function faceletGeom(face, r, c) {
  switch (face) {
    case 'U': return { p: [c - 1, 1, r - 1], n: [0, 1, 0] };
    case 'R': return { p: [1, 1 - r, 1 - c], n: [1, 0, 0] };
    case 'F': return { p: [c - 1, 1 - r, 1], n: [0, 0, 1] };
    case 'D': return { p: [c - 1, -1, 1 - r], n: [0, -1, 0] };
    case 'L': return { p: [-1, 1 - r, c - 1], n: [-1, 0, 0] };
    case 'B': return { p: [1 - c, 1 - r, -1], n: [0, 0, -1] };
  }
}

const ROT3 = {
  x: { fwd: ([x, y, z]) => [x, z, -y], inv: ([x, y, z]) => [x, -z, y] },
  z: { fwd: ([x, y, z]) => [y, -x, z], inv: ([x, y, z]) => [-y, x, z] },
};
const FACE_NORMAL = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];

function buildRotation(name) {
  const { fwd, inv } = ROT3[name];
  const geom = [];
  for (let f = 0; f < 6; f++)
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) geom.push(faceletGeom(FACES[f], r, c));
  const key = (p, n) => p.join(',') + '|' + n.join(',');
  const index = new Map(geom.map((g, i) => [key(g.p, g.n), i]));
  const faceOf = (n) => FACE_NORMAL.findIndex((m) => m[0] === n[0] && m[1] === n[1] && m[2] === n[2]);
  // perm[j] = index of the original facelet now sitting at position j.
  const perm = new Array(54);
  for (let j = 0; j < 54; j++) {
    const g = geom[j];
    const src = index.get(key(inv(g.p), inv(g.n)));
    if (src === undefined) throw new Error(`rotation ${name}: no source facelet`);
    perm[j] = src;
  }
  // sigma[f] = face the original face f moves to; faceMap[g] = original
  // face of a move on the relabelled cube's face g (sigma^-1).
  const sigma = new Array(6);
  for (let f = 0; f < 6; f++) {
    sigma[f] = faceOf(fwd(FACE_NORMAL[f]));
    if (sigma[f] < 0) throw new Error(`rotation ${name}: no image face`);
  }
  const faceMap = new Array(6);
  for (let g = 0; g < 6; g++) {
    faceMap[g] = sigma.findIndex((s) => s === g);
    if (faceMap[g] < 0) throw new Error(`rotation ${name}: no source face`);
  }
  return { perm, sigma, faceMap };
}

const ROTATIONS = { x: buildRotation('x'), z: buildRotation('z') };

/** The cube `c` relabelled by the whole-cube rotation so phase 1 targets another axis. */
export function rotateCube(c, axis) {
  const { perm, sigma } = ROTATIONS[axis];
  const fl = c.toFacelets().split('');
  const out = new Array(54);
  for (let j = 0; j < 54; j++) out[j] = FACES[sigma[FACES.indexOf(fl[perm[j]])]];
  const r = Cube.fromFacelets(out.join(''));
  if (r === null) throw new Error(`rotation ${axis}: not a cube`);
  return r;
}

/** Map moves solving the rotated cube back to moves solving the original. */
export function rotateMoves(moves, axis) {
  const fm = ROTATIONS[axis].faceMap;
  return moves.map((m) => fm[(m / 3) | 0] * 3 + (m % 3));
}

export function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Coordinates
//
// twist: corner orientation as a base-3 number over the first 7 corners
// (2187 values). flip: edge orientation as a base-2 number over the first
// 11 edges (2048 values). The permutation coordinates pack a combination
// rank (which slots a set of cubies occupies) with a Lehmer rank (their
// order there): coord = combRank * k! + orderRank. FRtoBR tracks the four
// middle-slice edges (FR, FL, BL, BR); its slice = coord / 24 (which 4 of
// the 12 edge slots they occupy) and slice2 = coord % 24 (their order).

const fact = (n) => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};
const cnk = (n, k) => {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let s = 1;
  for (let i = 0; i < k; i++) { s *= n - i; s /= i + 1; }
  return s;
};

function permCoord(subset, n, corners, reverse) {
  const k = subset.length;
  const fk = fact(k);
  const inS = new Uint8Array(n);
  for (const v of subset) inS[v] = 1;
  const arr = (cube) => (corners ? cube.cp : cube.ep);
  const combRank = (pos) => {
    let a = 0;
    if (reverse) for (let i = 0; i < k; i++) a += cnk(n - 1 - pos[k - 1 - i], i + 1);
    else for (let i = 0; i < k; i++) a += cnk(pos[i], i + 1);
    return a;
  };
  const combPositions = (a0) => {
    let a = a0;
    const q = new Array(k);
    let maxP = n - 1;
    for (let i = k - 1; i >= 0; i--) {
      let p = maxP;
      while (cnk(p, i + 1) > a) p--;
      q[i] = p;
      a -= cnk(p, i + 1);
      maxP = p - 1;
    }
    if (!reverse) return q;
    const pos = new Array(k);
    for (let i = 0; i < k; i++) pos[i] = n - 1 - q[k - 1 - i];
    return pos;
  };
  const orderRank = (val) => {
    let b = 0;
    const rest = subset.slice();
    for (let i = 0; i < k; i++) {
      let r = 0;
      while (rest[r] !== val[i]) r++;
      b += r * fact(k - 1 - i);
      rest.splice(r, 1);
    }
    return b;
  };
  const orderValues = (b0) => {
    const rest = subset.slice();
    let b = b0;
    const val = new Array(k);
    for (let i = 0; i < k; i++) {
      const f = fact(k - 1 - i);
      const r = (b / f) | 0;
      b %= f;
      val[i] = rest[r];
      rest.splice(r, 1);
    }
    return val;
  };
  return {
    size: cnk(n, k) * fk,
    get(cube) {
      const perm = arr(cube);
      const pos = [], val = [];
      for (let j = 0; j < n; j++) if (inS[perm[j]]) { pos.push(j); val.push(perm[j]); }
      return combRank(pos) * fk + orderRank(val);
    },
    set(cube, coord) {
      const perm = arr(cube);
      const pos = combPositions((coord / fk) | 0);
      const val = orderValues(coord % fk);
      for (let i = 0; i < k; i++) perm[pos[i]] = val[i];
      let s = 0;
      const used = new Uint8Array(n);
      for (let i = 0; i < k; i++) used[pos[i]] = 1;
      for (let j = 0; j < n; j++) {
        if (used[j]) continue;
        while (inS[s]) s++;
        perm[j] = s;
        s++;
      }
    },
    decode(coord) {
      return { pos: combPositions((coord / fk) | 0), val: orderValues(coord % fk) };
    },
  };
}

const twistCoord = {
  size: 2187,
  get(c) { let v = 0; for (let i = 0; i < 7; i++) v = 3 * v + c.co[i]; return v; },
  set(c, t) {
    let parity = 0;
    for (let i = 6; i >= 0; i--) { const o = t % 3; t = (t / 3) | 0; c.co[i] = o; parity += o; }
    c.co[7] = (3 - (parity % 3)) % 3;
  },
};
const flipCoord = {
  size: 2048,
  get(c) { let v = 0; for (let i = 0; i < 11; i++) v = 2 * v + c.eo[i]; return v; },
  set(c, fl) {
    let parity = 0;
    for (let i = 10; i >= 0; i--) { const o = fl % 2; fl = (fl / 2) | 0; c.eo[i] = o; parity += o; }
    c.eo[11] = parity % 2;
  },
};

const COORD = {
  twist: twistCoord,
  flip: flipCoord,
  URFtoDLF: permCoord([0, 1, 2, 3, 4, 5], 8, true),
  URtoUL: permCoord([0, 1, 2], 12, false),
  UBtoDF: permCoord([3, 4, 5], 12, false),
  URtoDF: permCoord([0, 1, 2, 3, 4, 5], 12, false),
  FRtoBR: permCoord([8, 9, 10, 11], 12, false, true),
};

function cornerParity(cube) {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
}

// ---------------------------------------------------------------------------
// Tables
//
// Move tables: for each coordinate, the value after each of the 18 moves.
// Pruning tables: breadth-first distances to the solved coordinate, which
// lower-bound the moves still needed. Phase 1 is bounded by
// max(sliceFlip, sliceTwist); phase 2 by max(sliceURtoDFParity,
// sliceURFtoDLFParity). The URtoDF coordinate is recovered from the two
// three-edge coordinates URtoUL and UBtoDF through a merge table (inside H
// the six edges sit among the eight non-slice slots, so a 336 x 336 merge
// covers every case).

const N_TWIST = 2187, N_FLIP = 2048, N_FRtoBR = 11880, N_SLICE = 495;
const N_URFtoDLF = 20160, N_URtoDF = 20160, N_URtoUL = 1320, N_UBtoDF = 1320;

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/**
 * The moves allowed after a move of face f: never the same face twice
 * running, and opposite faces only in the order U D, R L, F B (face f's
 * opposite is f - 3 for f >= 3, so the test `face !== last && face !==
 * last - 3` with last = 6 for "no previous move" covers it).
 */
function allowedMoves(last, phase2) {
  const out = [];
  if (!phase2) {
    for (let face = 0; face < 6; face++) {
      if (last === 6 || (face !== last && face !== last - 3))
        for (let p = 0; p < 3; p++) out.push(face * 3 + p);
    }
  } else {
    for (const m of MOVES2) {
      const face = (m / 3) | 0;
      if (last === 6 || (face !== last && face !== last - 3)) out.push(m);
    }
  }
  return out;
}
const NEXT1 = [];
const NEXT2 = [];
for (let last = 0; last < 7; last++) {
  NEXT1.push(Int8Array.from(allowedMoves(last, false)));
  NEXT2.push(Int8Array.from(allowedMoves(last, true)));
}

let T = null;

function buildMoveTable(coordName, size, corners) {
  const table = new Int32Array(size * 18);
  const coord = COORD[coordName];
  for (let i = 0; i < size; i++) {
    // A fresh solved cube each time: the coordinate alone must decide the
    // transition, so no leftover permutation or orientation may leak in.
    const cube = new Cube();
    coord.set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        if (corners) cube.applyQuarter(QUARTER[j]);
        else cube.applyQuarterEdges(QUARTER[j]);
        table[i * 18 + j * 3 + k] = coord.get(cube);
      }
      if (corners) cube.applyQuarter(QUARTER[j]);
      else cube.applyQuarterEdges(QUARTER[j]);
    }
  }
  return table;
}

function buildPruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = new Int32Array(size);
  let head = 0, tail = 0, done = 1;
  queue[tail++] = 0;
  while (head < tail) {
    const i = queue[head++];
    const d = table[i];
    for (const m of moves) {
      const j = next(i, m);
      if (table[j] === 255) {
        table[j] = d + 1;
        queue[tail++] = j;
        done++;
      }
    }
  }
  if (done !== size) throw new Error(`pruning table incomplete: ${done}/${size}`);
  return table;
}

/** Build every table once; called before the first solve. */
export function initTables() {
  if (T !== null) return;
  const twist = buildMoveTable('twist', N_TWIST, true);
  const flip = buildMoveTable('flip', N_FLIP, false);
  const FRtoBR = buildMoveTable('FRtoBR', N_FRtoBR, false);
  const URFtoDLF = buildMoveTable('URFtoDLF', N_URFtoDLF, true);
  const URtoDF = buildMoveTable('URtoDF', N_URtoDF, false);
  const URtoUL = buildMoveTable('URtoUL', N_URtoUL, false);
  const UBtoDF = buildMoveTable('UBtoDF', N_UBtoDF, false);

  // Merge URtoUL + UBtoDF into URtoDF. A pair whose edges would share a
  // slot is no real cube and merges to -1.
  const merge = new Int32Array(336 * 336);
  const dxList = Array.from({ length: 336 }, (_, x) => COORD.URtoUL.decode(x));
  const dyList = Array.from({ length: 336 }, (_, y) => COORD.UBtoDF.decode(y));
  const ep = new Array(12);
  for (let x = 0; x < 336; x++) {
    const dx = dxList[x];
    for (let y = 0; y < 336; y++) {
      const dy = dyList[y];
      for (let i = 0; i < 12; i++) ep[i] = -1;
      let ok = true;
      for (let i = 0; i < 3 && ok; i++) {
        if (ep[dx.pos[i]] !== -1) ok = false;
        else ep[dx.pos[i]] = dx.val[i];
      }
      for (let i = 0; i < 3 && ok; i++) {
        if (ep[dy.pos[i]] !== -1) ok = false;
        else ep[dy.pos[i]] = dy.val[i];
      }
      merge[x * 336 + y] = ok ? COORD.URtoDF.get({ ep }) : -1;
    }
  }

  const all18 = Array.from({ length: 18 }, (_, m) => m);
  const sliceOf = (frtobr) => (frtobr / 24) | 0;
  const sliceTwist = buildPruningTable(N_SLICE * N_TWIST, all18, (i, m) => {
    const slice = i % N_SLICE, tw = (i / N_SLICE) | 0;
    return twist[tw * 18 + m] * N_SLICE + sliceOf(FRtoBR[slice * 24 * 18 + m]);
  });
  const sliceFlip = buildPruningTable(N_SLICE * N_FLIP, all18, (i, m) => {
    const slice = i % N_SLICE, fl = (i / N_SLICE) | 0;
    return flip[fl * 18 + m] * N_SLICE + sliceOf(FRtoBR[slice * 24 * 18 + m]);
  });
  const parityAfter = (parity, m) => (m % 3 === 1 ? parity : parity ^ 1);
  const sliceURFtoDLFParity = buildPruningTable(24 * N_URFtoDLF * 2, MOVES2, (i, m) => {
    const parity = i % 2, slice2 = ((i / 2) | 0) % 24, c = (i / 48) | 0;
    return (URFtoDLF[c * 18 + m] * 24 + FRtoBR[slice2 * 18 + m]) * 2 + parityAfter(parity, m);
  });
  const sliceURtoDFParity = buildPruningTable(24 * N_URtoDF * 2, MOVES2, (i, m) => {
    const parity = i % 2, slice2 = ((i / 2) | 0) % 24, c = (i / 48) | 0;
    return (URtoDF[c * 18 + m] * 24 + FRtoBR[slice2 * 18 + m]) * 2 + parityAfter(parity, m);
  });
  T = {
    twist, flip, FRtoBR, URFtoDLF, URtoDF, URtoUL, UBtoDF, merge,
    sliceTwist, sliceFlip, sliceURFtoDLFParity, sliceURtoDFParity,
  };
}

// ---------------------------------------------------------------------------
// The search
//
// solve() returns the shortest solution found within `nodes` search nodes
// and `maxLength` moves (moves is null when none fits). It deepens phase 1
// one depth at a time; every phase-1 prefix that lands in H is finished by
// a phase-2 search, and the incumbent (shortest so far) prunes everything
// at or above its length. A phase-1 prefix ending in a phase-2 move is
// skipped: dropping that last move leaves a shorter prefix in H with the
// same total solution. Deterministic: the budget counts nodes, never time.

export function solve(cube, opts) {
  initTables();
  const t = T;
  opts = opts || {};
  const maxLength = opts.maxLength !== undefined ? opts.maxLength : 22;
  const nodeCap = opts.nodes !== undefined ? opts.nodes : Infinity;

  // Starting coordinates.
  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);

  // Table shortcuts, hoisted out of the hot loops.
  const twT = t.twist, flT = t.flip, frT = t.FRtoBR;
  const udT = t.URFtoDLF, ueT = t.URtoDF, ulT = t.URtoUL, ubT = t.UBtoDF;
  const sFl = t.sliceFlip, sTw = t.sliceTwist;
  const sUd = t.sliceURFtoDLFParity, sUe = t.sliceURtoDFParity;
  const merge = t.merge;

  const path = new Int8Array(64);
  let best = opts.initialBest ? Array.from(opts.initialBest) : null;
  let bestLen = opts.initialBest ? opts.initialBest.length : maxLength + 1;
  let spent = 0;
  let stop = false;

  // Lower bound on phase-2 moves from the coordinates inside H.
  const dist2 = (urtodf, urftodlf, slice2, parity) => {
    const a = sUe[(24 * urtodf + slice2) * 2 + parity];
    const b = sUd[(24 * urftodlf + slice2) * 2 + parity];
    return a > b ? a : b;
  };

  function phase2(depth, togo, urtodf, urftodlf, slice2, parity, last) {
    if (++spent > nodeCap) { stop = true; return false; }
    if (togo === 0) return dist2(urtodf, urftodlf, slice2, parity) === 0;
    if (dist2(urtodf, urftodlf, slice2, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(
        depth + 1, togo - 1,
        ueT[urtodf * 18 + m],
        udT[urftodlf * 18 + m],
        frT[slice2 * 18 + m],
        parity ^ (m % 3 === 1 ? 0 : 1),
        (m / 3) | 0,
      )) return true;
      if (stop) return false;
    }
    return false;
  }

  // Try to finish a phase-1 prefix of length d1 (already in `path`).
  function startPhase2(d1) {
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = udT[urftodlf * 18 + m];
      frtobr = frT[frtobr * 18 + m];
      parity ^= (m % 3 === 1 ? 0 : 1);
      urtoul = ulT[urtoul * 18 + m];
      ubtodf = ubT[ubtodf * 18 + m];
    }
    const urtodf = merge[urtoul * 336 + ubtodf];
    if (urtodf < 0) return;
    const slice2 = frtobr % 24;
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, slice2, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, slice2, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodeCap) { stop = true; return; }
    if (togo === 0) {
      // In the subgroup, and the last move is not itself a phase-2 move
      // (else the same solution is reachable from a shorter prefix).
      const a = sFl[N_SLICE * flip + slice];
      const b = sTw[N_SLICE * twist + slice];
      if ((a > b ? a : b) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    const a = sFl[N_SLICE * flip + slice];
    const b = sTw[N_SLICE * twist + slice];
    if ((a > b ? a : b) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(
        depth + 1, togo - 1,
        flT[flip * 18 + m],
        twT[twist * 18 + m],
        (frT[slice * 24 * 18 + m] / 24) | 0,
        (m / 3) | 0,
      );
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: spent };
}
