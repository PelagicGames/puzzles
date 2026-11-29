// Copyright (C) 2026 Pelagic Games
// Run with node operatrix/engine.test.js.

const assert = require("assert");
const m = require("./math.js");
const e = require("./engine.js");
const geometry = require("./geometry.js");
const catalogue = require("./levels.js");
const n = m.number;
const s = m.symbol;
const c = m.call;
const tile = (number) => e.value(n(number));
const diamond = () => ({ kind: "collapser", inputs: [], outputs: [1] });

function square(width = 5, height = 3) {
  return e.board(geometry.square(width, height).nodes);
}
function set(machine, id, value) { machine.cells.get(String(id)).tile = value; }
function get(machine, id) { return machine.cells.get(String(id)).tile; }

assert.strictEqual(m.format(m.simplify(c("divide", [n(1), n(3)]))), "1/3");
assert.ok(m.equivalent(c("add", [s("x"), s("x")]), c("multiply", [n(2), s("x")])));
assert.ok(m.equivalent(c("square", [c("add", [s("x"), n(1)])]),
  c("add", [c("add", [c("square", [s("x")]), c("multiply", [n(2), s("x")])]), n(1)])));
assert.ok(!m.equivalent(s("x"), s("y")));
assert.throws(() => m.simplify(c("divide", [s("x"), n(0)])), /zero/);
assert.throws(() => m.simplify(c("modulo", [n(3, 2), n(2)])), /integer/);
assert.throws(() => m.simplify(c("power", [n(2), n(65)])), /exponent/);
assert.throws(() => m.simplify(c("divide", [s("y"), c("subtract", [s("x"), s("x")])])), /zero/);
assert.ok(m.equivalent(c("divide", [s("y"), c("add", [c("subtract", [s("x"), s("x")]), n(2)])]),
  c("divide", [s("y"), n(2)])));
const plusOne = m.fn(["$a"], c("add", [s("$a"), n(1)]));
const addTwoLeft = m.fn(["$a"], c("add", [n(2), s("$a")]));
const addTwoRight = m.fn(["$a"], c("add", [s("$a"), n(2)]));
assert.strictEqual(m.format(m.simplify(addTwoLeft)), "(a) \u21a6 2 + a", "function simplification must preserve input order");
assert.ok(!m.equivalent(addTwoLeft, addTwoRight), "operator equality must not assume commutative addition");
assert.ok(m.equivalent(addTwoLeft, m.fn(["$b"], c("add", [n(2), s("$b")]))),
  "ordered operator comparison still ignores bound parameter names");
assert.ok(!m.equivalent(m.fn(["$a"], c("multiply", [n(2), s("$a")])),
  m.fn(["$a"], c("multiply", [s("$a"), n(2)]))), "multiplication order must also be preserved");
assert.ok(m.equivalent(c("add", [n(2), s("x")]), c("add", [s("x"), n(2)])),
  "finite value goals retain commutative polynomial equivalence");
const squared = m.fn(["$b"], c("square", [s("$b")]));
assert.ok(m.equivalent(m.simplify(c("apply", [plusOne, n(4)])), n(5)));
const composed = m.simplify(c("compose", [squared, plusOne]));
assert.ok(m.equivalent(m.simplify(c("apply", [composed, n(2)])), n(9)));
const captureSafe = m.substitute(m.fn(["$b"], c("add", [s("$a"), s("$b")])), { $a: s("$b") });
assert.ok(m.equivalent(captureSafe, m.fn(["$c"], c("add", [s("$b"), s("$c")]))),
  "substitution must not capture free variables inside returned functions");
assert.ok(!m.equivalent(m.fn(["$a"], s("$b")), m.fn(["$b"], s("$b"))),
  "function comparison must distinguish free and bound variables");
assert.deepStrictEqual([1, 2, 3, 4].map((index) => m.format(m.simplify(m.substitute(m.pattern("primes"), { $n: n(index) })))),
  ["2", "3", "5", "7"]);
assert.ok(m.equivalent(m.pattern("primes"), c("prime", [c("add", [s("$n"), n(0)])])),
  "a generator's zero phase offset must simplify inside a non-polynomial expression");

{
  const machine = square();
  set(machine, 7, e.operator("add"));
  set(machine, 6, tile(2));
  assert.deepStrictEqual(e.step(machine).changed, [], "missing inputs must block consumption");
  set(machine, 2, tile(3));
  set(machine, 8, tile(99));
  assert.deepStrictEqual(e.step(machine).changed, [], "occupied output must block all consumption");
  assert.ok(get(machine, 6) && get(machine, 2));
  set(machine, 8, null);
  machine.cells.get("8").locked = true;
  assert.throws(() => e.put(machine, "8", tile(1)), /locked/);
  e.step(machine);
  assert.ok(m.equivalent(get(machine, 8).value, n(5)), "operators may write to locked spaces");
  assert.strictEqual(get(machine, 6), null);
  assert.strictEqual(get(machine, 2), null);
  assert.throws(() => e.take(machine, "8"), /manually/);
}
{
  const machine = square();
  set(machine, 7, e.operator("add"));
  const left = tile(2);
  const top = tile(3);
  set(machine, 6, left);
  set(machine, 2, top);
  for (const id of ["7", "6", "8"]) {
    assert.deepStrictEqual(e.step(machine, new Set([id])).actions, [], "blocked producers, inputs and outputs must wait");
    assert.strictEqual(get(machine, 6), left);
    assert.strictEqual(get(machine, 2), top);
    assert.strictEqual(get(machine, 8), null);
  }
  const result = e.step(machine);
  assert.deepStrictEqual(result.actions, [{
    operator: "7", inputs: [{ id: "6", tile: left }, { id: "2", tile: top }],
    outputs: [{ id: "8", tile: get(machine, 8) }]
  }], "flows retain consumed tiles and the actual produced tile for animation");
  set(machine, 9, { kind: "nullifier", inputs: [3], outputs: [] });
  assert.deepStrictEqual(e.step(machine, new Set(["8"])).actions, [], "an output cannot be consumed while it is growing");
  const consumed = e.step(machine).actions[0];
  assert.strictEqual(consumed.operator, "9");
  assert.strictEqual(consumed.inputs[0].id, "8");
  assert.deepStrictEqual(consumed.outputs, []);
}
{
  const machine = square();
  set(machine, 7, e.operator("duplicate", [3], [0, 2]));
  set(machine, 6, tile(4));
  set(machine, 12, tile(99));
  assert.deepStrictEqual(e.step(machine).changed, []);
  set(machine, 12, null);
  e.step(machine);
  assert.ok(m.equivalent(get(machine, 2).value, n(4)) && m.equivalent(get(machine, 12).value, n(4)));
  assert.strictEqual(get(machine, 6), null);
}
{
  const machine = e.board([
    { id: "a", links: ["input", "out-a"], tile: e.operator("successor", [0], [1]) },
    { id: "b", links: ["input", "out-b"], tile: e.operator("square", [0], [1]) },
    { id: "input", links: ["a", "b"], tile: tile(3) },
    { id: "out-a", links: ["a"] }, { id: "out-b", links: ["b"] }
  ]);
  e.step(machine);
  assert.ok(m.equivalent(get(machine, "out-a").value, n(4)));
  assert.strictEqual(get(machine, "out-b"), null, "two machines cannot consume the same input in one tick");
}
{
  const machine = square();
  set(machine, 6, e.generator(m.pattern("triangles")));
  set(machine, 7, tile(99));
  e.step(machine);
  assert.strictEqual(get(machine, 6).index, 1, "blocked generators must not advance");
  set(machine, 7, null);
  assert.deepStrictEqual(e.step(machine, new Set(["7"])).actions, []);
  assert.strictEqual(get(machine, 6).index, 1, "animation-blocked generators must not advance");
  const emitted = e.step(machine).actions[0];
  assert.deepStrictEqual(emitted.inputs, []);
  assert.strictEqual(emitted.outputs[0].tile, get(machine, 7));
  assert.ok(m.equivalent(get(machine, 7).value, n(1)));
  assert.strictEqual(get(machine, 6).index, 2);
  set(machine, 8, { kind: "nullifier", inputs: [3], outputs: [] });
  machine.cells.get("7").locked = true;
  e.step(machine);
  assert.strictEqual(get(machine, 7), null, "nullifiers consume locked-space inputs without needing output space");
  e.step(machine);
  assert.ok(m.equivalent(get(machine, 7).value, n(3)));
}
{
  const machine = square();
  set(machine, 0, e.generator(m.pattern("count"), 0));
  const result = e.step(machine);
  assert.deepStrictEqual(result.changed, []);
  assert.deepStrictEqual(result.errors, [], "an unconnected boundary port waits rather than firing");
  assert.strictEqual(get(machine, 0).index, 1);
}
{
  const machine = e.board([
    { id: "source-a", links: ["machine"] },
    { id: "source-b", links: ["machine"] },
    { id: "destination", links: ["machine"] },
    { id: "spare", links: ["machine"] },
    { id: "extra", links: ["machine"] },
    { id: "machine", links: ["spare", "source-b", "extra", "destination", "source-a"] }
  ]);
  set(machine, "machine", e.operator("subtract", [4, 1], [3]));
  set(machine, "source-a", tile(8));
  set(machine, "source-b", tile(3));
  e.step(machine);
  assert.ok(m.equivalent(get(machine, "destination").value, n(5)), "execution uses adjacency slots, not Cartesian coordinates");
  assert.deepStrictEqual(e.rotate(get(machine, "machine"), 5).inputs, [0, 2]);
}
{
  const machine = square();
  set(machine, 6, e.operator("add"));
  set(machine, 5, tile(2));
  set(machine, 1, tile(3));
  set(machine, 7, diamond());
  const before = [...machine.cells.values()].map((cell) => cell.tile);
  for (const id of ["7", "6", "5"]) {
    assert.match(e.collapse(machine, "7", new Set([id])).error, /animation/);
    assert.deepStrictEqual([...machine.cells.values()].map((cell) => cell.tile), before,
      "collapse must reject animating sinks and upstream tiles without mutation");
  }
  const result = e.collapse(machine, "7");
  assert.ok(m.equivalent(result.result.value, n(5)));
  assert.strictEqual(get(machine, 6), null);
  assert.strictEqual(get(machine, 5), null);
  assert.ok(m.equivalent(result.result.expression, c("add", [n(2), n(3)])));
}
{
  const machine = square();
  set(machine, 6, e.operator("add"));
  set(machine, 5, tile(2));
  set(machine, 7, diamond());
  assert.match(e.collapse(machine, "7", new Set(["1"])).error, /animation/,
    "a temporarily empty, animating input must not become a missing parameter");
  assert.ok(get(machine, 5) && get(machine, 6) && get(machine, 7));
  assert.strictEqual(e.collapse(machine, "7").result.kind, "operator");
}
{
  const { machine, level } = catalogue.create(4);
  const result = e.collapse(machine, "7");
  assert.strictEqual(m.format(e.asFunction(result.result)), "(a) \u21a6 2 + a");
  assert.ok(e.matches(result.result, level.goals[0].expression));
  assert.ok(!e.matches(result.result, addTwoRight), "Level 5 rejects an operator with reversed inputs");
  assert.strictEqual(m.format(e.value(addTwoLeft).value), "(a) \u21a6 2 + a",
    "first-class operator values must not reorder their bodies");
}
{
  const machine = square();
  set(machine, 6, e.operator("subtract"));
  set(machine, 5, tile(10));
  set(machine, 7, diamond());
  const result = e.collapse(machine, "7");
  assert.strictEqual(result.result.kind, "operator");
  assert.ok(m.equivalent(e.asFunction(result.result), m.fn(["$x"], c("subtract", [n(10), s("$x")]))));
  set(machine, 2, tile(4));
  e.step(machine);
  assert.ok(m.equivalent(get(machine, 8).value, n(6)), "collapsed missing input becomes an executable parameter");
}
{
  const machine = square();
  const fixed = { ...e.operator("add"), fixed: true };
  set(machine, 6, fixed);
  set(machine, 5, tile(2));
  set(machine, 7, diamond());
  const result = e.collapse(machine, "7");
  assert.match(result.error, /fixed/);
  assert.deepStrictEqual(result.invalid, ["6"]);
  assert.strictEqual(get(machine, 6), fixed, "rejected collapse must leave the whole board unchanged");
  assert.ok(get(machine, 5) && get(machine, 7));
}
{
  const { machine, level } = catalogue.create(5);
  e.step(machine);
  e.step(machine);
  e.step(machine);
  assert.ok(get(machine, "10").generated, "intermediate generated values keep symbolic provenance");
  const result = e.collapse(machine, "12");
  assert.strictEqual(result.result.kind, "generator");
  assert.ok(e.matches(result.result, level.goals[0].expression), "collapse retains 2n+1, not only its sampled value");
  assert.strictEqual(get(machine, 7), null, "collapse consumes surviving generators in intermediate provenance");
  assert.strictEqual(get(machine, 9), null, "collapse consumes surviving producing operators");
  assert.strictEqual(get(machine, 8), null, "collapse consumes pending inputs in the same construction");
  e.step(machine);
  assert.ok(m.equivalent(get(machine, 13).value, n(3)));
  set(machine, 13, null);
  e.step(machine);
  assert.ok(m.equivalent(get(machine, 13).value, n(5)));
}
{
  const { machine, level } = catalogue.create(6);
  e.step(machine);
  const result = e.collapse(machine, "8");
  assert.ok(e.matches(result.result, level.goals[0].expression));
  assert.strictEqual(result.result.parameters.length, 1);
  e.step(machine);
  assert.strictEqual(result.result.index, 1, "parameterised generators wait for missing inputs");
  set(machine, 3, tile(4));
  e.step(machine);
  assert.ok(m.equivalent(get(machine, 9).value, n(5)));
  assert.strictEqual(get(machine, 3), null);
}
{
  const { machine } = catalogue.create(5);
  get(machine, 9).fixed = true;
  e.step(machine);
  e.step(machine);
  e.step(machine);
  const result = e.collapse(machine, "12");
  assert.match(result.error, /fixed/);
  assert.deepStrictEqual(result.invalid, ["9"], "fixed ancestors in intermediate provenance still reject collapse");
  assert.ok(get(machine, 10) && get(machine, 12));
}
{
  const { machine } = catalogue.create(5);
  e.step(machine);
  e.step(machine);
  e.step(machine);
  const replacement = { ...e.generator(m.pattern("primes")), fixed: true };
  set(machine, 7, replacement);
  const result = e.collapse(machine, "12");
  assert.ok(result.result);
  assert.strictEqual(get(machine, 7), replacement, "stale provenance must not consume unrelated replacement machines");
}
{
  const machine = square();
  set(machine, 6, e.operator("divide"));
  set(machine, 5, tile(4));
  set(machine, 1, tile(0));
  const result = e.step(machine);
  assert.match(result.errors[0].message, /zero/);
  assert.ok(get(machine, 5) && get(machine, 1));
  assert.strictEqual(get(machine, 7), null);
}
{
  const machine = square();
  set(machine, 7, e.operator("apply"));
  set(machine, 6, e.operator("square", [3]));
  set(machine, 2, tile(3));
  e.step(machine);
  assert.ok(m.equivalent(get(machine, 8).value, n(9)));
  assert.strictEqual(get(machine, 6), null, "operators can be consumed as first-class inputs");
}
{
  const machine = square();
  set(machine, 6, e.operator("compose"));
  set(machine, 5, e.value(squared));
  set(machine, 1, e.value(plusOne));
  set(machine, 7, diamond());
  const result = e.collapse(machine, "7");
  assert.strictEqual(result.result.kind, "operator", "collapsing a function-valued result produces a reusable operator");
  assert.ok(m.equivalent(e.asFunction(result.result), composed));
}
{
  const machine = square(5, 5);
  set(machine, 6, e.operator("successor", [1], [2]));
  set(machine, 12, e.operator("duplicate", [3], [0, 1]));
  set(machine, 13, diamond());
  const result = e.collapse(machine, "13");
  assert.match(result.error, /cycle/);
  assert.ok(get(machine, 6) && get(machine, 12) && get(machine, 13));
}

console.log("Operatrix symbolic and adjacency engine tests passed.");
