// Rubik's cube solver entry (axis-3 build): reads each scrambled cube under
// the input directory and writes its shortest found solution under the
// output directory. One run answers the whole set; the search budget is
// counted in nodes, never in wall-clock time, so two runs write byte-for-byte
// the same answers.
//
//   node main.ts            (reads /input, writes /output)
//   MAKEFUN_INPUT_DIR=... MAKEFUN_OUTPUT_DIR=... node main.ts
//
// Strategy (see solver.ts): every cube is solved under THREE phase-1 axes
// — UD (as-is), FB (cube relabelled by a 90-degree whole-cube rotation
// about the R/L axis) and LR (relabeled by a rotation about the F/B axis)
// — each both as-is and inverted, and the shortest answer is kept. The
// axes are genuinely different searches: on the practice set the FB axis
// alone finds 17-move solutions where UD needs 19-20, and the LR axis
// finds a 16 where UD needs 18. Pass 1 gives the UD sides a large share
// (they need 15M nodes to reach their best) and the FB sides a small one
// (their wins already appear at 5M); pass 2 spends what is left on the
// LR sides of the worst cubes first.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName, initTables, solve, invertCube, invertMoves, rotateCube, rotateMoves } from './solver.ts';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Total search nodes for the whole set. Sized so the set runs well inside
// the 60-second wall budget on one CPU: table building takes ~2 s, and the
// search runs at roughly 24M nodes/s. Pass 1 uses 400M (UD 15M per side,
// FB 5M per side); the remaining ~20M goes to pass-2 LR sides.
const TOTAL_NODES = 420000000;
const PER_SIDE_UD = 15000000;
const PER_SIDE_FB = 5000000;
// Nodes for one pass-2 LR side run.
const LR_BUDGET = 10000000;

initTables();
const ids = readdirSync(I).sort();

// Per-cube state. `best` is the solution for the original cube; `bestRaw`
// is the solver's own moves for the side that produced it (moves for that
// side's target cube, before being mapped back), so a later run could reuse
// it as a correct incumbent for that side.
const state = [];
for (const id of ids) {
  const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  state.push({
    id, cube, best: null, bestRaw: null, bestLen: Infinity,
    bestAxis: 'ud', bestInv: false, sideBudget: 0,
    lrTried: { orig: false, inv: false },
  });
}

// Solve one side of a cube: axis 'ud' (as-is), 'fb' (x rotation) or 'lr'
// (z rotation); inv solves the inverted target cube and maps back.
function solveSide(cube, axis, inv, nodes, initialBest) {
  const target0 = axis === 'ud' ? cube : rotateCube(cube, axis === 'fb' ? 'x' : 'z');
  const target = inv ? invertCube(target0) : target0;
  const r = solve(target, { maxLength: 22, nodes, initialBest });
  if (r.moves === null) return { moves: null, raw: null, nodes: r.nodes };
  let back = r.moves;
  if (inv) back = invertMoves(back);
  if (axis !== 'ud') back = rotateMoves(back, axis === 'fb' ? 'x' : 'z');
  return { moves: back, raw: r.moves, nodes: r.nodes };
}

function consider(s, res, axis, inv, budget) {
  if (res.moves !== null && res.moves.length < s.bestLen) {
    s.best = res.moves;
    s.bestRaw = res.raw;
    s.bestLen = res.moves.length;
    s.bestAxis = axis;
    s.bestInv = inv;
    s.sideBudget = budget;
  }
}

let remaining = TOTAL_NODES;

// Pass 1: UD sides at 15M, FB sides at 5M.
for (const s of state) {
  let r = solveSide(s.cube, 'ud', false, PER_SIDE_UD);
  consider(s, r, 'ud', false, PER_SIDE_UD);
  remaining -= r.nodes;
  r = solveSide(s.cube, 'ud', true, PER_SIDE_UD);
  consider(s, r, 'ud', true, PER_SIDE_UD);
  remaining -= r.nodes;
  r = solveSide(s.cube, 'fb', false, PER_SIDE_FB);
  consider(s, r, 'fb', false, PER_SIDE_FB);
  remaining -= r.nodes;
  r = solveSide(s.cube, 'fb', true, PER_SIDE_FB);
  consider(s, r, 'fb', true, PER_SIDE_FB);
  remaining -= r.nodes;
}

// Pass 2: spend what is left on the LR sides of the worst cubes first.
// Each LR side is run once, at 10M nodes; a side that finishes before
// spending its budget has proved no shorter solution exists for it.
while (remaining >= LR_BUDGET) {
  let worst = null;
  for (const s of state) {
    if (s.bestLen <= 17) continue;
    if (s.lrTried.orig && s.lrTried.inv) continue;
    if (worst === null || s.bestLen > worst.bestLen) worst = s;
  }
  if (worst === null) break;
  const inv = worst.lrTried.orig;
  const r = solveSide(worst.cube, 'lr', inv, LR_BUDGET);
  remaining -= r.nodes;
  worst.lrTried[inv ? 'inv' : 'orig'] = true;
  consider(worst, r, 'lr', inv, LR_BUDGET);
}

// Last resort: any cube still unsolved gets a longer allowance.
for (const s of state) {
  if (s.best !== null) continue;
  const r = solve(s.cube, { maxLength: 24, nodes: Math.max(remaining, 0) });
  remaining -= r.nodes;
  if (r.moves !== null) {
    s.best = r.moves;
    s.bestRaw = r.moves;
    s.bestLen = r.moves.length;
  }
}

for (const s of state) {
  mkdirSync(join(O, s.id), { recursive: true });
  writeFileSync(join(O, s.id, 'solution.txt'), (s.best ?? []).map(moveName).join(' ') + '\n');
}
