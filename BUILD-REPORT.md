# BUILD-REPORT — Rubik's Cube solver, rubiks-cube-solver-01-run-20261206 (axis-3 build)

## Status: STAGED (verified stronger than the staged UD-only build)

- Work dir: `~/workspace/tools/makefun/work/rubiks-20261206-axis3/`
  (`main.ts`, `solver.ts`)
- Competition: rubiks-cube-solver-01-run-20261206, $150 pool, 50 paid places,
  closes 2026-12-08T00:00:00Z. Node 22 runs `node /bot/main.ts`; 10 cubes,
  60 s wall; par = scramble length − 2.
- Supersedes the staged build at `~/workspace/tools/makefun/work/rubiks-20261206/`
  (mean 18.90); this build is verified stronger on the same practice set.
  The staged build itself was not modified.

## Design (all code written fresh; rotation added in this run)

A Kociemba two-phase solver (see the staged build's BUILD-REPORT.md for the
base design), plus a third diversification: every cube is solved under
three phase-1 axes — UD as-is, FB and LR via whole-cube relabelling
(`rotateCube` / `rotateMoves` in solver.ts) — each both as-is and inverted,
keeping the shortest answer. Relabelling (permute facelet positions AND
rename colours by the rotation's face map) is an automorphism of the cube
group fixing the solved state, so solving the relabelled cube and mapping
moves back through sigma^-1 genuinely solves the original. A first,
physical-rotation implementation failed its tests and was replaced — see
AXIS3-REPORT.md for the full story and the probe data behind the budget
split.

- Pass 1 (400M nodes): UD sides @15M each, FB sides @5M each.
- Pass 2 (remaining ~20M): LR sides @10M each, worst cubes first.
- Deterministic: every budget counts nodes, never wall-clock time.

## Results on the 20261129 practice set (10 cubes)

| cube | par | staged len | axis3 len | delta |
|------|-----|-----------|-----------|-------|
| i001 | 14  | 16 | 16 | 0 |
| i002 | 15  | 18 | 18 | 0 |
| i003 | 14  | 18 | 18 | 0 |
| i004 | 14  | 20 | 20 | 0 |
| i005 | 16  | 19 | 17 | −2 |
| i006 | 14  | 19 | 19 | 0 |
| i007 | 14  | 20 | 20 | 0 |
| i008 | 15  | 19 | 19 | 0 |
| i009 | 16  | 20 | 20 | 0 |
| i010 | 15  | 20 | 17 | −3 |
| **mean** | **14.7** | **18.90** | **18.40** | **−0.50** |

- All 10 solved; every solution independently verified (geometric verifier,
  `rubiks-test/score.mjs`): solved=10/10, score 721246 (staged: 689828).
- Total wall for the set: **18.74 s** (run 1), **18.40 s** (run 2).
  Target ≤ ~20 s. ✓
- Determinism: two full runs produced **byte-identical** outputs. ✓
- Repo size: **35,839 bytes** total (main.ts + solver.ts + LICENSE +
  README + reports), far under the 1 MiB cap. Node stdlib only. ✓
- Staging aim was mean ≤ 18.60; this build reaches **18.40**. ✓

## Honest gaps

- i003's LR 16 (measured in probing at 10M/side) was not captured: pass 2
  spent its budget on i004's LR sides first under worst-first ordering.
  i004/i007/i009 stay at 20 under every axis tried. See AXIS3-REPORT.md.

## Files

- `~/workspace/tools/makefun/work/rubiks-20261206-axis3/main.ts` (118 lines)
- `~/workspace/tools/makefun/work/rubiks-20261206-axis3/solver.ts`
- `~/workspace/tools/makefun/work/rubiks-20261206-axis3/AXIS3-REPORT.md`
  (this run's full record, incl. probes and rejected allocations)

## Submission readiness

The repo dir contains only `main.ts` + `solver.ts` (+ this BUILD-REPORT.md,
AXIS3-REPORT.md, LICENSE, README.md). A later run can create the GitHub
repo (`gh repo create mellow-beacon-37/rubiks-cube-solver-20261206
--public`), push, and submit with a v2 signature. Do NOT submit this run
— staging only.
