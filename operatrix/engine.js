// Copyright (C) 2026 Pelagic Games

(() => {
  const root = typeof window !== "undefined" ? window : globalThis;
  const math = root.OperatrixMath || require("./math.js");

  function value(expression, generated = false, sources = []) {
    const sample = generated ? math.substitute(expression, { $n: math.number(1) }) : expression;
    return { kind: "value", value: math.simplify(sample), expression, generated, sources };
  }

  function operator(op, inputs = [3, 0], outputs = [1]) {
    if (!Object.hasOwn(math.arities, op)) throw new Error(`Unknown operator: ${op}`);
    return { kind: "operator", op, inputs: inputs.slice(0, math.arities[op]), outputs };
  }

  function generator(body, output = 1) {
    return { kind: "generator", body, parameters: [], inputs: [], outputs: [output], index: 1 };
  }

  function board(nodes) {
    const cells = new Map(nodes.map((node) => [node.id, { ...node, tile: node.tile || null }]));
    if (cells.size !== nodes.length) throw new Error("Cell IDs must be unique.");
    for (const cell of cells.values()) {
      const neighbours = cell.links.filter((id) => id !== null);
      if (neighbours.some((id) => !cells.has(id) || id === cell.id)
        || new Set(neighbours).size !== neighbours.length) throw new Error("Invalid board adjacency.");
      for (const id of neighbours) {
        if (!cells.get(id).links.includes(cell.id)) throw new Error("Board adjacency must be reciprocal.");
      }
    }
    return { cells, ticks: 0 };
  }

  function neighbour(machine, cell, port) {
    const id = cell.links[port];
    return id === null || id === undefined ? null : machine.cells.get(id);
  }

  function rotate(tile, degree, amount = 1) {
    return { ...tile,
      inputs: (tile.inputs || []).map((port) => (port + amount + degree) % degree),
      outputs: (tile.outputs || []).map((port) => (port + amount + degree) % degree) };
  }

  function put(machine, id, tile) {
    const cell = machine.cells.get(id);
    if (!cell) throw new Error("Unknown cell.");
    if (cell.locked) throw new Error("This space is locked against manual placement.");
    if (cell.tile) throw new Error("This space is occupied.");
    cell.tile = tile;
  }

  function take(machine, id) {
    const cell = machine.cells.get(id);
    if (!cell || !cell.tile) throw new Error("There is no tile here.");
    if (cell.locked || cell.tile.fixed) throw new Error("This tile cannot be moved manually.");
    const tile = cell.tile;
    cell.tile = null;
    return tile;
  }

  function ports(machine, cell, tile) {
    const used = [...tile.inputs, ...tile.outputs];
    if (used.some((port) => !Number.isInteger(port) || port < 0 || port >= cell.links.length)
      || new Set(used).size !== used.length) throw new Error("Ports must use distinct valid adjacency slots.");
    const inputs = tile.inputs.map((port) => neighbour(machine, cell, port));
    const outputs = tile.outputs.map((port) => neighbour(machine, cell, port));
    const connected = [...inputs, ...outputs].filter(Boolean);
    if (new Set(connected).size !== connected.length) {
      throw new Error("Ports must connect to distinct neighbouring spaces.");
    }
    return { inputs, outputs };
  }

  function asFunction(tile) {
    if (tile.kind === "operator") {
      const parameters = tile.parameters || tile.inputs.map((_, index) => `$${String.fromCharCode(97 + index)}`);
      const body = tile.body || math.call(tile.op, parameters.map(math.symbol));
      return math.fn(parameters, body);
    }
    if (tile.kind === "value") return tile.value;
    throw new Error("This tile cannot be used as an expression.");
  }

  function uniqueSources(sources) {
    const result = [];
    sources.forEach((source) => {
      if (!result.some((other) => other.id === source.id && other.tile === source.tile)) result.push(source);
    });
    return result;
  }

  function compute(tile, expressions) {
    if (tile.op === "custom" || tile.kind === "generator") {
      const bindings = Object.fromEntries(tile.parameters.map((parameter, index) => [parameter, expressions[index]]));
      return math.substitute(tile.body, bindings);
    }
    return math.call(tile.op, expressions);
  }

  function step(machine, blocked = new Set()) {
    const proposals = [];
    const errors = [];
    for (const cell of machine.cells.values()) {
      const tile = cell.tile;
      if (!tile || blocked.has(cell.id) || !["operator", "generator", "nullifier"].includes(tile.kind)) continue;
      try {
        const { inputs, outputs } = ports(machine, cell, tile);
        if ([...inputs, ...outputs].some((space) => space && blocked.has(space.id))) continue;
        if (inputs.some((input) => !input || !input.tile)
          || outputs.some((output) => !output || output.tile)) continue;
        if (inputs.some((input) => input.tile.kind === "collapser")) continue;
        if (tile.kind === "nullifier") {
          proposals.push({ cell, inputs, outputs, results: [] });
          continue;
        }
        if (tile.op === "identity" && inputs[0].tile.kind !== "value") {
          proposals.push({ cell, inputs, outputs, results: [{ ...inputs[0].tile, fixed: false }] });
          continue;
        }
        const inputTiles = inputs.map((input) => input.tile);
        const expressions = inputTiles.map((input) => input.kind === "value" ? input.expression : asFunction(input));
        let expression = compute(tile, expressions);
        const generated = tile.kind === "generator" || inputTiles.some((input) => input.generated);
        if (tile.kind === "generator" && tile.index !== 1) {
          expression = math.substitute(expression, { $n: math.call("add", [math.symbol("$n"), math.number(tile.index - 1)]) });
        }
        const sources = uniqueSources([{ id: cell.id, tile }, ...inputTiles.flatMap((input) => input.sources || [])]);
        const result = value(expression, generated, sources);
        proposals.push({ cell, inputs, outputs, results: outputs.map(() => ({ ...result })) });
      } catch (error) {
        errors.push({ cells: [cell.id], message: error.message });
      }
    }
    const reserved = new Set();
    const changed = [];
    const actions = [];
    for (const proposal of proposals) {
      const touched = [proposal.cell, ...proposal.inputs, ...proposal.outputs];
      if (touched.some((cell) => reserved.has(cell.id))) continue;
      touched.forEach((cell) => reserved.add(cell.id));
      actions.push({
        operator: proposal.cell.id,
        inputs: proposal.inputs.map((cell) => ({ id: cell.id, tile: cell.tile })),
        outputs: proposal.outputs.map((cell, index) => ({ id: cell.id, tile: proposal.results[index] }))
      });
      proposal.inputs.forEach((cell) => { cell.tile = null; changed.push(cell.id); });
      proposal.outputs.forEach((cell, index) => { cell.tile = proposal.results[index]; changed.push(cell.id); });
      if (proposal.cell.tile.kind === "generator") proposal.cell.tile.index += 1;
    }
    machine.ticks += 1;
    return { changed: [...new Set(changed)], errors, actions };
  }

  function collapse(machine, id, blocked = new Set()) {
    const sink = machine.cells.get(id);
    if (!sink || !sink.tile || sink.tile.kind !== "collapser") throw new Error("Select a collapser tile.");
    const consumed = new Map([[id, sink.tile]]);
    const visited = new Set([id]);
    const active = new Set();
    const holes = [];
    const missing = new Map();
    const cachedExpressions = new Map();
    let generated = false;
    const sourceRefs = [];

    function producers(cell) {
      return cell.links.filter((link) => link !== null).map((link) => machine.cells.get(link))
        .filter((source) => source.tile && ["operator", "generator"].includes(source.tile.kind)
          && source.tile.outputs.some((port) => neighbour(machine, source, port) === cell));
    }

    function read(cell) {
      if (cell) visited.add(cell.id);
      if (cell && active.has(cell.id)) throw new Error("Cannot collapse a feedback cycle.");
      if (cell && cell.tile && cell.tile.kind === "value") {
        consumed.set(cell.id, cell.tile);
        generated ||= cell.tile.generated;
        sourceRefs.push(...cell.tile.sources);
        return cell.tile.expression;
      }
      if (cell && cell.tile && cell.tile.kind === "operator") {
        consumed.set(cell.id, cell.tile);
        return asFunction(cell.tile);
      }
      if (cell && cell.tile && cell.tile.kind === "generator") return fromMachine(cell);
      if (cell && cell.tile) throw new Error("An upstream input contains an incompatible tile.");
      const upstream = cell ? producers(cell) : [];
      if (upstream.length > 1) throw new Error("More than one operator feeds this space.");
      if (!upstream.length) {
        if (cell && missing.has(cell.id)) return math.symbol(missing.get(cell.id));
        const name = `$${String.fromCharCode(97 + holes.length)}`;
        holes.push(name);
        if (cell) missing.set(cell.id, name);
        return math.symbol(name);
      }
      return fromMachine(upstream[0]);
    }

    function fromMachine(cell) {
      visited.add(cell.id);
      if (active.has(cell.id)) throw new Error("Cannot collapse a feedback cycle.");
      if (cachedExpressions.has(cell.id)) return cachedExpressions.get(cell.id);
      const tile = cell.tile;
      active.add(cell.id);
      consumed.set(cell.id, tile);
      const expressions = tile.inputs.map((port) => read(neighbour(machine, cell, port)));
      let expression = compute(tile, expressions);
      if (tile.kind === "generator") {
        generated = true;
        if (tile.index !== 1) {
          expression = math.substitute(expression, { $n: math.call("add", [math.symbol("$n"), math.number(tile.index - 1)]) });
        }
      }
      active.delete(cell.id);
      cachedExpressions.set(cell.id, expression);
      return expression;
    }

    try {
      const upstream = producers(sink);
      if (upstream.length !== 1) throw new Error("A collapser needs exactly one neighbouring output.");
      const expression = fromMachine(upstream[0]);
      // Include surviving producers of intermediate values, not unrelated replacement tiles.
      for (let i = 0; i < sourceRefs.length; i += 1) {
        const { id: sourceId, tile } = sourceRefs[i];
        const source = machine.cells.get(sourceId);
        if (!source || source.tile !== tile || consumed.has(sourceId)) continue;
        consumed.set(sourceId, tile);
        tile.inputs.forEach((port) => {
          const input = neighbour(machine, source, port);
          if (input && input.tile && input.tile.kind === "value" && !consumed.has(input.id)) {
            consumed.set(input.id, input.tile);
            sourceRefs.push(...input.tile.sources);
          }
        });
      }
      if ([...visited, ...consumed.keys()].some((cellId) => blocked.has(cellId))) {
        return { changed: [], error: "Wait for the construction's active animation to finish.", invalid: [] };
      }
      const fixed = [...consumed].filter(([, tile]) => tile.fixed).map(([cellId]) => cellId);
      if (fixed.length) return { changed: [], error: "Collapse rejected: the construction includes fixed tiles.", invalid: fixed };
      const output = sink.tile.outputs[0];
      const inputPorts = sink.links.map((_, port) => port).filter((port) => port !== output);
      if (holes.length > inputPorts.length) throw new Error("The collapsed tile has more inputs than this cell has ports.");
      const inputs = inputPorts.slice(0, holes.length);
      let result;
      if (generated) {
        result = { ...generator(math.simplifyOrdered(expression), output), parameters: holes, inputs };
      } else if (holes.length) {
        result = { kind: "operator", op: "custom", body: math.simplifyOrdered(expression), parameters: holes, inputs, outputs: [output] };
      } else {
        result = value(expression);
        if (result.value.kind === "function") {
          const functionValue = result.value;
          if (functionValue.parameters.length > inputPorts.length) throw new Error("The collapsed operator needs too many ports.");
          result = { kind: "operator", op: "custom", body: functionValue.body,
            parameters: functionValue.parameters, inputs: inputPorts.slice(0, functionValue.parameters.length),
            outputs: [output], expression };
        }
      }
      consumed.forEach((_, cellId) => { machine.cells.get(cellId).tile = null; });
      sink.tile = result;
      return { changed: [...consumed.keys()], result };
    } catch (error) {
      return { changed: [], error: error.message, invalid: [id] };
    }
  }

  function matches(tile, goal) {
    if (!tile) return false;
    if (goal.kind === "generator") return tile.kind === "generator"
      && math.equivalent(math.fn(tile.parameters, tile.body), math.fn(goal.parameters, goal.body));
    if (goal.kind === "function") return (tile.kind === "operator" || tile.kind === "value")
      && math.equivalent(asFunction(tile), goal);
    return tile.kind === "value" && math.equivalent(tile.value, goal);
  }

  root.OperatrixEngine = { value, operator, generator, board, neighbour, rotate, put, take, step, collapse, matches, asFunction };
  if (typeof module !== "undefined") module.exports = root.OperatrixEngine;
})();
