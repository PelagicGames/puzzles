// Copyright (C) 2026 Pelagic Games

(() => {
  const root = typeof window !== "undefined" ? window : globalThis;
  const m = root.OperatrixMath;
  const e = root.OperatrixEngine;
  const constant = (n) => e.value(m.number(n));
  const variable = (name) => e.value(m.symbol(name));
  const fixed = (tile) => ({ ...tile, fixed: true });
  const collapser = () => ({ kind: "collapser", inputs: [], outputs: [1] });
  const levels = [
    {
      id: "first-sum", title: "A place for everything", width: 5, height: 3,
      description: "Make 5 in the locked goal. Place 2 and 3 beside the + tile's inward arrows. Both inputs are consumed together.",
      placed: { 7: fixed(e.operator("add")) }, locked: ["8"],
      tray: [constant(2), constant(3)], goals: [{ id: "8", expression: m.number(5) }]
    },
    {
      id: "chain", title: "A small chain", width: 5, height: 3,
      description: "Make 9. Successor adds 1; square multiplies a value by itself. Each operation waits for an empty output space.",
      placed: { 6: fixed(e.operator("successor", [3])), 8: fixed(e.operator("square", [3])) },
      locked: ["7", "9"], tray: [constant(2)], goals: [{ id: "9", expression: m.number(9) }]
    },
    {
      id: "symbols", title: "Numbers meet symbols", width: 7, height: 3,
      description: "Make 2x + y. Symbols are values too. Multiplication feeds addition through the locked middle space.",
      placed: { 8: fixed(e.operator("multiply")), 10: fixed(e.operator("add")) },
      locked: ["9", "11"], tray: [constant(2), variable("x"), variable("y")],
      goals: [{ id: "11", expression: m.call("add", [m.call("multiply", [m.number(2), m.symbol("x")]), m.symbol("y")]) }]
    },
    {
      id: "two-outputs", title: "One becomes two", width: 5, height: 5,
      description: "Copy x into both goals. Copy has one input and two numbered outputs. It fires only when BOTH output spaces are empty.",
      placed: { 12: fixed(e.operator("duplicate", [3], [0, 2])) },
      locked: ["7", "17"], tray: [variable("x")],
      goals: [{ id: "7", expression: m.symbol("x") }, { id: "17", expression: m.symbol("x") }]
    },
    {
      id: "partial", title: "Leave a question open", width: 5, height: 3,
      description: "Press Collapse on the diamond. The missing SECOND input becomes a parameter: a reusable '2 + a' operator. Input order is preserved. Pass delivers that operator to the goal.",
      placed: { 5: constant(2), 6: e.operator("add"), 7: collapser(), 8: fixed(e.operator("identity", [3])) },
      locked: ["9"], tray: [],
      goals: [{ id: "9", expression: m.fn(["$a"], m.call("add", [m.number(2), m.symbol("$a")])) }]
    },
    {
      id: "sequence", title: "Collapse a sequence", width: 7, height: 3,
      description: "This pipeline generates 2n + 1. Collapse it into a single generator at the goal. Generated values retain their symbolic computation even after intermediate inputs are consumed.",
      placed: { 7: e.generator(m.pattern("count")), 2: constant(2), 9: e.operator("multiply", [0, 3]),
        4: constant(1), 11: e.operator("add"), 12: collapser() },
      locked: ["8", "10", "12"], tray: [],
      goals: [{ id: "12", expression: { kind: "generator", parameters: [], body: m.call("add", [
        m.call("multiply", [m.number(2), m.symbol("$n")]), m.number(1)]) } }]
    },
    {
      id: "generator-parameter", title: "A generator with a question", width: 5, height: 3,
      description: "Collapse n plus a missing input. The result is a generator with one input: it consumes a new argument for each term it produces.",
      placed: { 5: e.generator(m.pattern("count")), 7: e.operator("add"), 8: collapser() },
      locked: ["6", "8"], tray: [],
      goals: [{ id: "8", expression: { kind: "generator", parameters: ["$a"],
        body: m.call("add", [m.symbol("$n"), m.symbol("$a")]) } }]
    },
    {
      id: "sandbox", title: "Workbench", width: 7, height: 5,
      description: "Experiment freely. Add tiles, change numbered ports, rotate machines, or lock spaces. Collapse preserves computation; fixed tiles reject collapse and flash red.",
      placed: {}, locked: [], tray: [], goals: [], sandbox: true
    }
  ];

  function create(index) {
    const level = levels[index];
    const geometry = root.OperatrixGeometry.square(level.width, level.height);
    geometry.nodes.forEach((node) => {
      node.locked = level.locked.includes(node.id);
      const tile = level.placed[node.id];
      node.tile = tile ? { ...tile, sources: tile.sources ? [] : undefined } : null;
    });
    return { level, geometry, machine: e.board(geometry.nodes), tray: level.tray.map((tile) => ({ ...tile, sources: [] })) };
  }

  root.OperatrixLevels = { levels, create, constant, variable, collapser };
  if (typeof module !== "undefined") module.exports = root.OperatrixLevels;
})();
