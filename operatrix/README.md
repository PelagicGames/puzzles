<!-- Copyright (C) 2026 Pelagic Games -->

# Operatrix

A maths-machine puzzle prototype. Open [index.html](./index.html), arrange
tiles on the square board and satisfy its marked goals. Operators run
automatically while editing; Pause and Step allow inspection. Reset restores
the level. Workbench supplies unlimited tiles. Prototype progress is not saved.
Full goal expressions appear above the board and inside target cells.
Collapsers reserve separate rows for their button and goal, which remains
visible when selected. On narrow screens the board scrolls horizontally
to keep square cells large enough for readable controls and goals.
Drag a movable board tile anywhere outside the board to return it to the tray.
Inputs shrink into their operator before results grow out into output spaces.
Collapse gathers its construction into the collapser, then grows the result.
Manual placement and returns to the tray also animate. All involved tiles and
spaces are blocked from editing and further machine activity for the entire
animation, while unrelated parts of the board remain usable. Goal completion
waits for the result's animation to finish. Reset cancels active animations;
reduced-motion preferences skip them.

## Rules

- Blue arrows are inputs; orange arrows are outputs. Ports are numbered only
  when there is more than one input or output. Input order matters.
- All inputs and all empty outputs must be available before a machine fires.
  Inputs are consumed and outputs are produced atomically. Each tick uses a
  snapshot: chains advance one stage per tick. Conflicting actions are resolved
  in stable cell order; no input can be consumed twice.
- Locked spaces prohibit manual placement/removal, not operator activity.
  Fixed tiles cannot be moved, rotated or reconfigured manually. Operators can
  consume inputs in fixed/locked positions; fixed producing machines stay put.
- Generators advance only when they emit successfully. Patterns include
  counting, odd numbers (starting at 1), squares, triangle numbers and primes.
  Constants and variables can also be generated.
- Nullifiers have one input and zero outputs. Copy has one input and two
  outputs; both output spaces must be empty.
- Collapse is explicit: put a collapser in an output space, then press Collapse.
  It consumes the upstream construction and replaces itself with a value,
  partially applied operator, or generator. Missing inputs become parameters
  in input traversal order. Generators with parameters consume a fresh argument
  set for each emitted term.
- Collapsed operator and generator bodies preserve operand order. Their goals
  use ordered structural comparison (ignoring bound parameter names), not
  commutative polynomial equivalence. For example, `a -> 2 + a` and
  `a -> a + 2` are different operators, even though their finite rational
  applications agree. Closed numeric subexpressions may still be evaluated.
- Collapse rejects the entire action if it includes a fixed tile, highlighting
  the fixed tiles in red. Cycles, ambiguous producers and constructions needing
  more ports than the result cell supports are also rejected without mutation.
- Intermediate values retain the unevaluated symbolic computation and
  references to producing machines, even after their inputs are consumed.
  Collapse follows surviving references, never unrelated replacement tiles.
  A generator's sampled term preserves its index offset: collapse restarts a
  sequence from the represented term, not necessarily from the original first
  term. The internal index symbol is displayed as `n` and is reserved.
- Pass can deliver an operator or generator as a tile. Apply evaluates a
  one-input operator; Compose combines two one-input operators (first after
  second). These support functions as values without adding a text language.

## Maths scope

Exact rational arithmetic, variables, addition, subtraction, multiplication,
division, integer powers, integer remainder, successor and square are supported.
Division/modulo by zero and unsupported numeric domains report errors without
consuming inputs. Finite value goals use exact polynomial equivalence within a bounded
normaliser (degree 12, at most 128 terms, expanded powers up to 8); other
expressions compare structurally after simplification. Numeric exponents are
limited to -64 through 64, and prime generators to their first 1,000 terms.

Infinite values and domain-specific ordinal/cardinal arithmetic are not yet
implemented. Preserving operator order avoids assuming commutativity for
future domains.

Derivatives, integrals and logarithms are intentionally deferred. A future
logarithm operator should use `log_y(x)`, not `y^x`.

## Geometry

[engine.js](./engine.js) knows only cell IDs and ordered adjacency ports.
It does not use rows, columns, directions, distances or a four-neighbour limit.
[geometry.js](./geometry.js) creates the initial square topology.
[game.js](./game.js) renders that topology and its port angles. Hexagonal,
3D or specialised layouts will need different topology/rendering adapters, not
Cartesian rewrites of the execution and collapse rules.
The engine's `step(machine, blockedCells)` returns committed `actions`, including
producer IDs and input/output tile references, alongside `changed` and `errors`.
Both step and collapse accept an optional set of unavailable cell IDs; the UI
owns animation timing and releases those cells when the animation finishes.

## Validation

```sh
node operatrix/engine.test.js
```

GitHub Copilot assisted with development and testing.
