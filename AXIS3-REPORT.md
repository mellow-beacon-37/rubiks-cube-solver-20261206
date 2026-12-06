# AXIS3-REPORT — third phase-1 axis (FB / LR) for the Rubik's Cube solver

## Status: STAGED — all gates passed

- Work dir: `~/workspace/tools/makefun/work/rubiks-20261206-axis3/`
  (`main.ts`, `solver.ts` — copied from the staged build
  `~/workspace/tools/makefun/work/rubiks-20261206/` and modified; the staged
  build itself was NOT modified).
- Competition: rubiks-cube-solver-01-run-20261206, $150 pool, 50 paid places,
  closes 2026-12-08T00:00:00Z. Node 22 runs `node /bot/main.ts`; 10 cubes,
  60 s wall; par = scramble length − 2.
- No GitHub repo created, nothing submitted — staging only, per task.

## The idea

A third diversification: solve each cube under a different phase-1 axis by
whole-cube rotation — rotate so the FB axis (or LR axis) becomes "up",
solve with the same two-phase solver, rotate the moves back, keep the best
of the three axes (each also solved inverted, as in the staged build).

## Correctness of the rotation (one real bug found and fixed)

The first implementation physically rotated the cube state (permuted
facelets, loose parse). It FAILED every check: rotating the solved cube did
not stay solved and mapped-back solutions did not solve the original. The
reason: a physical rotation of the state does not commute with solving to
identity, because the identity state is not rotation-invariant as a
cubie state.

The fix: implement the rotation as a FACE RELABELLING — permute facelet
positions AND rename colours by the rotation's face map sigma. Relabelling
is an automorphism of the cube group that fixes the solved state, so
solving the relabelled cube and mapping moves back through sigma^-1
genuinely solves the original. After the fix, all rotation tests pass:
solved cube stays solved, 4x rotation is identity, the relabel/move
property holds on 200 random cases per axis, and solve-rotate-map-back
solves the original (both axes, both as-is and inverted) on a real
practice cube. Test script: `/tmp/axis3-test.mjs` (kept outside the repo).

Rotations used: `'x'` — 90 deg about the R/L axis, sigma(U)=B, sigma(F)=U,
so the relabelled cube's UD axis is the original's FB axis; `'z'` — 90 deg
about the F/B axis, sigma(R)=U, so it targets the LR axis.

## Probe results (before choosing the allocation)

All probes on the same 20261129 practice set (10 cubes), per-side node
budgets as stated, best of orig/inv per axis:

| cube | staged (UD 15M) | FB @5M | FB @10M | LR @5M | LR @10M |
|------|------|------|------|------|------|
| i001 | 16 | 18 | 18 | 18 | 18 |
| i002 | 18 | 19 | 19 | 21 | 20 |
| i003 | 18 | 20 | 20 | 20 | **16** |
| i004 | 20 | 21 | 20 | 20 | 20 |
| i005 | 19 | **17** | 17 | 19 | 18 |
| i006 | 19 | 20 | 19 | 20 | 20 |
| i007 | 20 | 20 | 20 | 20 | 20 |
| i008 | 19 | 19 | 19 | 19 | 19 |
| i009 | 20 | 20 | 20 | 20 | 20 |
| i010 | 20 | **17** | 17 | 21 | 21 |
| total | 189* | 191 | 189 | 192 | 192 |

\* staged final total is 189 (pass-2 top-up moved i004 21 → 20); its
pass-1-only total at UD 15M is 190.

Also measured: all 6 sides @5M (300M nodes) → per-cube best total 186
(mean 18.60); UD sides @10M → 193 (UD needs 15M to reach its staged
lengths — i002's 18 and i006's 19 only appear at 15M). So a UD-heavy split
must keep UD at 15M, and the FB wins on i005/i010 already appear at 5M.

Rejected allocations (general rules, not per-cube hardcoding): 6 sides
@5M + worst-first incumbent top-ups gains ~0 — the stuck 20-cubes burn
the pass-2 budget while the gains sit on 19/18-cubes, and topping up one
side often picks the wrong side (i006's 15M winner is UD-inv although
UD-orig was better at 5M). A UD@10M + FB/LR@5M split also lands at 186.

## Final allocation (implemented in main.ts)

- Pass 1 (400M nodes): UD sides @15M each, FB sides @5M each.
- Pass 2 (remaining ~20M): LR sides @10M each, worst cubes first
  (bestLen > 17, one side per round, orig before inv).
- TOTAL_NODES 420M. No per-cube hardcoding anywhere; every budget is
  node-counted, so the run is deterministic.

## Results on the 20261129 practice set (10 cubes)

| cube | par | staged len | axis3 len | delta | winning side |
|------|-----|-----------|-----------|-------|--------------|
| i001 | 14  | 16 | 16 | 0 | UD |
| i002 | 15  | 18 | 18 | 0 | UD |
| i003 | 14  | 18 | 18 | 0 | UD |
| i004 | 14  | 20 | 20 | 0 | LR (pass 2; pass 1 best was 21) |
| i005 | 16  | 19 | 17 | −2 | FB |
| i006 | 14  | 19 | 19 | 0 | UD |
| i007 | 14  | 20 | 20 | 0 | UD/LR |
| i008 | 15  | 19 | 19 | 0 | UD |
| i009 | 16  | 20 | 20 | 0 | UD/LR |
| i010 | 15  | 20 | 17 | −3 | FB |
| **mean** | **14.7** | **18.90** | **18.40** | **−0.50** | |

- All 10 solved; every solution independently verified with the geometric
  verifier (`rubiks-test/score.mjs`): solved=10/10, score 721246
  (staged build: 689828). 10/10.
- Total wall for the set: **18.74 s** (run 1), **18.40 s** (run 2) —
  target ≤ ~20 s. ✓
- Determinism: two full runs produced **byte-identical** outputs
  (`diff -r` clean). ✓
- Repo size: **35,839 bytes** total (main.ts 5,341 + solver.ts 28,183 +
  LICENSE + README), far under the 1 MiB cap. Node stdlib only. ✓
- Gate (a) mean ≤ 18.60: **18.40** ✓ (total 184 vs 186 required).

## Honest gaps / what was left on the table

- i003's LR 16 (measured in the probe at 10M/side) was NOT captured: pass 2
  spent its 20M on i004's two LR sides (21 → 20, then no gain) before any
  18-cube got an LR run, because worst-first prioritises the 20-cubes.
  Capturing it would need a different pass-2 priority (e.g. most-promising
  first) or a bigger budget — not attempted: the idea passed all gates as
  built, and the task forbids burning more time on variants of the same
  idea. A later run may revisit pass-2 ordering if it wants the extra ~2
  moves.
- i004/i007/i009 stay at 20 under every axis at every budget tried; they
  need a different search, not a different axis.
- The FB wins (i005, i010) carry the whole improvement; the LR axis
  contributed only i004's 21 → 20 in the final run.

## Files

- `~/workspace/tools/makefun/work/rubiks-20261206-axis3/main.ts`
- `~/workspace/tools/makefun/work/rubiks-20261206-axis3/solver.ts`
  (staged solver + `rotateCube` / `rotateMoves` / `buildRotation`)
- `~/workspace/tools/makefun/work/rubiks-20261206-axis3/AXIS3-REPORT.md`
  (this file), `BUILD-REPORT.md`, `LICENSE`, `README.md`
- Probe/test scripts (outside the repo): `/tmp/axis3-test.mjs`,
  `/tmp/axis3-probe.mjs`, `/tmp/axis3-probe5m.mjs`,
  `/tmp/axis3-ud10m.mjs`, `/tmp/axis3-ud15-lr10.mjs`

## Submission readiness

The repo dir contains only `main.ts` + `solver.ts` (+ reports, LICENSE,
README). A later run can create the GitHub repo
(`gh repo create mellow-beacon-37/rubiks-cube-solver-20261206 --public`),
push, and submit with a v2 signature. Do NOT submit this run — staging
only.
