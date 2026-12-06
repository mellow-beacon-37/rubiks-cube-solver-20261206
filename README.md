# Rubik's Cube solver — make.fun entry

An original implementation of Kociemba's two-phase algorithm, written for
the make.fun competition `rubiks-cube-solver-01-run-20261206`.

## Run

```
node main.ts
```

Reads `$MAKEFUN_INPUT_DIR/<id>/cube.txt` (default `/input`), writes
`$MAKEFUN_OUTPUT_DIR/<id>/solution.txt` (default `/output`) — one run
answers all 10 cubes in ~18 s, deterministically (the search budget counts
nodes, never wall-clock time, so two runs write identical bytes).

## How it works

- Phase 1 brings the cube into the subgroup H = <U, D, R2, F2, L2, B2>,
  guided by sliceFlip / sliceTwist pruning tables; phase 2 finishes inside
  H. The search keeps going after its first solution and returns the
  shortest found inside a fixed node budget.
- Every cube is solved under THREE phase-1 axes — UD as-is, FB and LR via
  whole-cube relabelling — each both as-is and inverted, and the shortest
  answer is kept. The FB axis alone finds 17-move solutions where UD
  needs 19-20.
- Pass 1 gives the UD sides 15M nodes each and the FB sides 5M each; a
  second pass spends the remaining budget on the LR sides of the worst
  cubes first.

## Results (practice set)

Mean solution length **18.40** moves over the 10 practice cubes
(staged build: 18.90; baseline entry: 20.10), all 10 solved and
independently verified. See `AXIS3-REPORT.md` / `BUILD-REPORT.md` for the
per-cube table and the experiments behind it.
