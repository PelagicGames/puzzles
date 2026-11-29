// Copyright (C) 2026 Pelagic Games

(() => {
  const m = window.OperatrixMath;
  const e = window.OperatrixEngine;
  const catalogue = window.OperatrixLevels;
  const elements = Object.fromEntries(["board", "tray", "level", "level-title", "description", "status",
    "pause", "step", "clock", "completion", "selection", "inspector", "provenance", "port-controls",
    "rotate", "return", "fix", "lock", "sandbox-value", "next", "goals"].map((id) => [id, document.getElementById(id)]));
  let state;
  let running = true;
  let selection = null;
  let dragging = false;
  let drag = null;
  let suppressClick = false;
  let levelIndex = 0;
  let completed = false;
  const flashes = new Map();
  const cellElements = new Map();
  const blockedCells = new Set();
  const animatedTiles = new Set();
  const animationGroups = new Set();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const FLOW_DURATION = 280;

  function cellRect(id) {
    return cellElements.get(id).button.getBoundingClientRect();
  }

  function finishAnimation(group, refresh = true) {
    group.animations.forEach((animation) => animation.cancel());
    group.ghosts.forEach((ghost) => ghost.remove());
    group.cells.forEach((id) => blockedCells.delete(id));
    group.tiles.forEach((tile) => animatedTiles.delete(tile));
    animationGroups.delete(group);
    if (refresh) {
      renderBoard();
      renderTray();
      if (selection?.kind === "cell" && group.cells.has(selection.id)) inspect();
    }
  }

  function cancelAnimations() {
    for (const group of [...animationGroups]) {
      group.cancelled = true;
      finishAnimation(group, false);
    }
  }

  function failAnimation(group, error) {
    group.cancelled = true;
    console.error("Operatrix animation failed.", error);
    finishAnimation(group);
    status("An animation could not complete. The tiles have been unlocked.", "error");
  }

  function animateFlow(cells, tiles, hidden, motions) {
    if (reducedMotion.matches || !motions.length) return;
    const group = { cells: new Set(cells), tiles: new Set(tiles), hidden: new Set(hidden),
      ghosts: [], animations: [], cancelled: false };
    group.cells.forEach((id) => blockedCells.add(id));
    group.tiles.forEach((tile) => animatedTiles.add(tile));
    animationGroups.add(group);
    const finished = [];
    try {
      for (const motion of motions) {
        const ghost = document.createElement("div");
        ghost.className = `motion-tile motion-${motion.tile.kind}`;
        ghost.textContent = label(motion.tile);
        ghost.setAttribute("aria-hidden", "true");
        document.body.append(ghost);
        group.ghosts.push(ghost);
        const frame = (rect, scale) => ({
          width: `${rect.width}px`, height: `${rect.height}px`,
          transform: `translate(${rect.x}px, ${rect.y}px) scale(${scale})`
        });
        const animation = ghost.animate([frame(motion.from, motion.start ?? 1), frame(motion.to, motion.end ?? 1)], {
          duration: FLOW_DURATION, delay: motion.delay || 0, fill: "both", easing: "cubic-bezier(.3, 0, .2, 1)"
        });
        group.animations.push(animation);
        finished.push(animation.finished.catch((error) => {
          if (!group.cancelled) failAnimation(group, error);
        }));
      }
    } catch (error) {
      failAnimation(group, error);
      return;
    }
    renderBoard();
    renderTray();
    if (selection?.kind === "cell" && group.cells.has(selection.id)) inspect();
    Promise.all(finished).then(() => {
      if (!group.cancelled) finishAnimation(group);
    }).catch((error) => {
      if (group.cancelled) return;
      failAnimation(group, error);
    });
  }

  function requireIdle(id, tile) {
    if (blockedCells.has(id) || animatedTiles.has(tile)) throw new Error("Wait for this tile's animation to finish.");
  }

  function status(message, tone = "") {
    elements.status.textContent = message;
    elements.status.className = `status ${tone ? `is-${tone}` : ""}`;
  }

  function label(tile) {
    if (tile.kind === "value") return m.format(tile.value);
    if (tile.kind === "operator") return tile.op === "custom" ? m.format(e.asFunction(tile)) : m.names[tile.op];
    if (tile.kind === "generator") return `Gen: ${m.format(tile.body)}`;
    if (tile.kind === "nullifier") return "Null";
    return "\u25c7";
  }

  function goalLabel(goal) {
    if (goal.kind === "generator") return `Gen ${m.format(m.fn(goal.parameters, goal.body))}`;
    return m.format(goal);
  }

  function palette() {
    return [
      ...[0, 1, 2, 3].map(catalogue.constant), ...["x", "y"].map(catalogue.variable),
      ...Object.keys(m.arities).map((op) => e.operator(op, [3, 0], op === "duplicate" ? [1, 2] : [1])),
      ...["count", "odd", "squares", "triangles", "primes"].map((name) => e.generator(m.pattern(name))),
      e.generator(m.number(1)), e.generator(m.symbol("x")),
      { kind: "nullifier", inputs: [3], outputs: [] }, catalogue.collapser()
    ];
  }

  function buildBoard() {
    cellElements.clear();
    elements.board.style.setProperty("--columns", String(state.geometry.width));
    elements.board.replaceChildren();
    for (const cell of state.machine.cells.values()) {
      const wrapper = document.createElement("div");
      wrapper.className = "cell";
      wrapper.dataset.cell = cell.id;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cell-select";
      const text = document.createElement("span");
      text.className = "tile-label";
      const badges = document.createElement("span");
      badges.className = "cell-badges";
      badges.setAttribute("aria-hidden", "true");
      button.append(text, badges);
      const goal = document.createElement("span");
      goal.className = "goal-label";
      const collapse = document.createElement("button");
      collapse.type = "button";
      collapse.className = "collapse-button";
      collapse.textContent = "Collapse";
      collapse.hidden = true;
      wrapper.append(button, goal, collapse);
      elements.board.append(wrapper);
      cellElements.set(cell.id, { wrapper, button, text, badges, goal, collapse });
    }
  }

  function renderPorts(cell, wrapper) {
    wrapper.querySelector(".ports")?.remove();
    const tile = cell.tile;
    if (!tile || tile.kind === "value") return;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.classList.add("ports");
    svg.setAttribute("aria-hidden", "true");
    for (const [type, ports] of [["input", tile.inputs], ["output", tile.outputs]]) {
      const colour = type === "input" ? "#85bfff" : "#f4b65f";
      ports.forEach((port, index) => {
        const angle = state.geometry.ports[port].angle * Math.PI / 180;
        const dx = Math.cos(angle), dy = Math.sin(angle);
        const start = type === "input" ? 53 : 33, end = type === "input" ? 33 : 53;
        const x = 50 + end * dx, y = 50 + end * dy;
        const direction = type === "input" ? -1 : 1;
        const path = document.createElementNS(ns, "path");
        path.setAttribute("d", `M${50 + start * dx} ${50 + start * dy}L${x} ${y}M${x - 7 * direction * dx - 4 * dy} ${y - 7 * direction * dy + 4 * dx}L${x} ${y}L${x - 7 * direction * dx + 4 * dy} ${y - 7 * direction * dy - 4 * dx}`);
        path.setAttribute("stroke", colour);
        path.setAttribute("stroke-width", "2.5");
        path.setAttribute("fill", "none");
        svg.append(path);
        if (ports.length > 1) {
          const number = document.createElementNS(ns, "text");
          number.setAttribute("x", String(50 + 40 * dx - 10 * dy));
          number.setAttribute("y", String(54 + 40 * dy + 10 * dx));
          number.setAttribute("text-anchor", "middle");
          number.setAttribute("fill", colour);
          number.textContent = String(index + 1);
          svg.append(number);
        }
      });
    }
    wrapper.append(svg);
  }

  function renderBoard() {
    for (const cell of state.machine.cells.values()) {
      const dom = cellElements.get(cell.id);
      const tile = cell.tile;
      const goal = state.level.goals.find((item) => item.id === cell.id);
      const busy = blockedCells.has(cell.id);
      const met = goal && !busy && e.matches(tile, goal.expression);
      dom.wrapper.className = `cell${tile ? ` is-${tile.kind}` : ""}${goal ? " is-goal" : ""}${met ? " is-met" : ""}`;
      if (busy) dom.wrapper.classList.add("is-busy");
      if ([...animationGroups].some((group) => group.hidden.has(cell.id))) dom.wrapper.classList.add("is-flow-hidden");
      if (selection?.kind === "cell" && selection.id === cell.id) dom.wrapper.classList.add("is-selected");
      if ((flashes.get(cell.id) || 0) > Date.now()) dom.wrapper.classList.add("is-invalid");
      dom.text.textContent = tile ? label(tile) : "";
      dom.badges.textContent = `${cell.locked ? "\u{1f512}" : ""}${tile?.fixed ? "\u25c6" : ""}`;
      dom.goal.textContent = goal ? `Goal: ${goalLabel(goal.expression)}` : "";
      dom.collapse.hidden = tile?.kind !== "collapser";
      dom.collapse.disabled = dom.button.disabled = busy;
      dom.button.setAttribute("aria-busy", String(busy));
      dom.collapse.setAttribute("aria-label", `Collapse construction at space ${Number(cell.id) + 1}`);
      const portText = tile && tile.kind !== "value"
        ? [...tile.inputs.map((port, i) => `input ${i + 1} ${state.geometry.ports[port].name}`),
          ...tile.outputs.map((port, i) => `output ${i + 1} ${state.geometry.ports[port].name}`)].join(", ") : "";
      dom.button.setAttribute("aria-label", `Space ${Number(cell.id) + 1}: ${tile ? label(tile) : "empty"}${cell.locked ? ", locked" : ""}${tile?.fixed ? ", fixed" : ""}${goal ? `, goal ${goalLabel(goal.expression)}` : ""}${portText ? `, ${portText}` : ""}`);
      dom.button.dataset.movable = String(Boolean(tile && !tile.fixed && !cell.locked && !busy));
      renderPorts(cell, dom.wrapper);
    }
    elements.clock.textContent = `Tick ${state.machine.ticks}`;
    const met = state.level.goals.length > 0 && state.level.goals.every((goal) =>
      !blockedCells.has(goal.id) && e.matches(state.machine.cells.get(goal.id).tile, goal.expression));
    if (met && !completed) {
      completed = true;
      elements.completion.hidden = false;
      status("Level complete! Your machine meets every goal.", "success");
    }
  }

  function renderTray() {
    if (drag?.source.kind === "tray") return;
    elements.tray.replaceChildren(...state.tray.map((tile, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.tray = String(index);
      button.textContent = label(tile);
      button.disabled = animatedTiles.has(tile);
      button.classList.toggle("is-busy", button.disabled);
      button.setAttribute("aria-pressed", String(selection?.kind === "tray" && selection.index === index));
      return button;
    }));
    if (!state.tray.length) elements.tray.textContent = "No spare tiles. Inspect a board tile or press Collapse.";
  }

  function inspect() {
    const cell = selection?.kind === "cell" ? state.machine.cells.get(selection.id) : null;
    const tile = cell?.tile;
    elements.inspector.hidden = !cell;
    if (!cell) {
      elements.selection.textContent = selection?.kind === "tray" ? "Now select an empty, unlocked space." : "Select a board tile to inspect its computation.";
      return;
    }
    elements.selection.textContent = `Space ${Number(cell.id) + 1}${tile ? `: ${label(tile)}` : ": empty"}`;
    const busy = blockedCells.has(cell.id);
    const movable = tile && !tile.fixed && !cell.locked && !busy;
    elements.return.disabled = !movable;
    elements.rotate.disabled = !movable || tile.kind === "value";
    elements.fix.hidden = elements.lock.hidden = !state.level.sandbox;
    elements.fix.disabled = !tile || busy;
    elements.lock.disabled = busy;
    elements.fix.textContent = tile?.fixed ? "Unfix tile" : "Fix tile";
    elements.lock.textContent = cell.locked ? "Unlock space" : "Lock space";
    let computation = "";
    if (tile?.kind === "value") computation = `Computation: ${m.format(tile.expression)}${tile.generated ? " (n = 1 for this sampled term)" : ""}`;
    if (tile?.kind === "operator") computation = `Operator: ${m.format(e.asFunction(tile))}`;
    if (tile?.kind === "generator") computation = `Generator: ${m.format(m.fn(tile.parameters, tile.body))}; next index ${tile.index}`;
    if (tile?.kind === "collapser") computation = "Collapse the upstream graph. Empty inputs become parameters. Fixed tiles reject collapse.";
    elements.provenance.textContent = computation;
    elements["port-controls"].replaceChildren();
    if (!tile || tile.kind === "value") return;
    for (const [type, ports] of [["inputs", tile.inputs], ["outputs", tile.outputs]]) {
      ports.forEach((port, index) => {
        const label = document.createElement("label");
        label.textContent = `${type === "inputs" ? "Input" : "Output"} ${index + 1}`;
        const select = document.createElement("select");
        select.dataset.portType = type;
        select.dataset.portIndex = String(index);
        select.disabled = !movable;
        state.geometry.ports.forEach((item, value) => {
          const option = document.createElement("option");
          option.value = String(value);
          option.textContent = item.name;
          select.append(option);
        });
        select.value = String(port);
        label.append(select);
        elements["port-controls"].append(label);
      });
    }
  }

  function start(index) {
    cancelAnimations();
    endDrag();
    levelIndex = index;
    state = catalogue.create(index);
    if (state.level.sandbox) state.tray = palette();
    selection = null;
    completed = false;
    flashes.clear();
    elements.level.value = String(index);
    elements["level-title"].textContent = state.level.title;
    elements.description.textContent = state.level.description;
    elements.goals.replaceChildren(...state.level.goals.map((goal) => {
      const item = document.createElement("li");
      item.textContent = `Space ${Number(goal.id) + 1}: ${goalLabel(goal.expression)}`;
      return item;
    }));
    elements.goals.hidden = state.level.goals.length === 0;
    elements["sandbox-value"].hidden = !state.level.sandbox;
    elements.completion.hidden = true;
    elements.next.disabled = index === catalogue.levels.length - 1;
    window.history.replaceState(null, "", `?level=${state.level.id}`);
    buildBoard();
    renderBoard();
    renderTray();
    inspect();
    status("Operators run automatically. Select a tile, then an empty space.");
  }

  function tick() {
    const selected = selection?.kind === "cell" ? state.machine.cells.get(selection.id) : null;
    const previousTile = selected?.tile;
    const previous = new Map([...state.machine.cells].map(([id, cell]) => [id, cell.tile]));
    const result = e.step(state.machine, blockedCells);
    for (const action of result.actions) {
      const center = cellRect(action.operator);
      const delay = action.inputs.length ? FLOW_DURATION : 0;
      const motions = [
        ...action.inputs.map((input) => ({ tile: input.tile, from: cellRect(input.id), to: center, end: 0 })),
        ...action.outputs.map((output) => ({ tile: output.tile, from: center, to: cellRect(output.id), start: 0, delay }))
      ];
      animateFlow([action.operator, ...action.inputs.map((input) => input.id), ...action.outputs.map((output) => output.id)],
        [previous.get(action.operator), ...action.inputs.map((input) => input.tile), ...action.outputs.map((output) => output.tile)],
        [...action.inputs, ...action.outputs].map((space) => space.id), motions);
    }
    renderBoard();
    if (selected && selected.tile !== previousTile) inspect();
    else if (selected?.tile?.kind === "generator") {
      elements.provenance.textContent = `Generator: ${m.format(m.fn(selected.tile.parameters, selected.tile.body))}; next index ${selected.tile.index}`;
    }
    if (result.errors.length) status(result.errors.map((error) => error.message).filter((message, index, all) => all.indexOf(message) === index).join(" "), "error");
  }

  function perform(action) {
    try {
      action();
      renderBoard();
      renderTray();
      inspect();
    } catch (error) {
      console.error("Operatrix action failed.", error);
      status(error.message, "error");
    }
  }

  function place(source, id, fromRect) {
    const target = state.machine.cells.get(id);
    requireIdle(id, target.tile);
    const original = source.kind === "tray" ? state.tray[source.index] : state.machine.cells.get(source.id).tile;
    requireIdle(source.kind === "cell" ? source.id : null, original);
    if (source.kind === "cell" && source.id === id) { selection = source; return; }
    if (target.locked || target.tile) throw new Error(target.locked ? "This space is locked." : "This space is occupied.");
    let tile;
    const from = fromRect || (source.kind === "tray"
      ? elements.tray.querySelector(`[data-tray="${source.index}"]`).getBoundingClientRect() : cellRect(source.id));
    if (source.kind === "tray") {
      if (!original) throw new Error("That tray tile is no longer available.");
      tile = { ...original, sources: original.sources ? [...original.sources] : undefined };
      e.put(state.machine, id, tile);
      if (!state.level.sandbox) state.tray.splice(source.index, 1);
    } else {
      tile = e.take(state.machine, source.id);
      e.put(state.machine, id, tile);
    }
    selection = { kind: "cell", id };
    status("Tile placed. The machine will use it when its inputs and outputs are ready.");
    animateFlow(source.kind === "cell" ? [source.id, id] : [id], [original, tile], [id],
      [{ tile, from, to: cellRect(id) }]);
  }

  function returnToTray(id, fromRect) {
    const tile = state.machine.cells.get(id).tile;
    requireIdle(id, tile);
    const from = fromRect || cellRect(id);
    state.tray.push(e.take(state.machine, id));
    selection = null;
    renderTray();
    const to = elements.tray.querySelector(`[data-tray="${state.tray.length - 1}"]`).getBoundingClientRect();
    status("Tile returned to the tray.");
    animateFlow([id], [tile], [id], [{ tile, from, to }]);
  }

  elements.board.addEventListener("click", (event) => {
    if (suppressClick) return;
    const wrapper = event.target.closest("[data-cell]");
    if (!wrapper) return;
    const id = wrapper.dataset.cell;
    if (blockedCells.has(id)) return;
    if (event.target.closest(".collapse-button")) {
      const previous = new Map([...state.machine.cells].map(([cellId, cell]) => [cellId, cell.tile]));
      const center = cellRect(id);
      const result = e.collapse(state.machine, id, blockedCells);
      if (result.error) {
        result.invalid.forEach((cellId) => flashes.set(cellId, Date.now() + 1600));
        status(result.error, "error");
      } else {
        selection = { kind: "cell", id };
        status(`Collapsed into ${label(result.result)}.`, "success");
        const inputs = result.changed;
        animateFlow(result.changed, [...result.changed.map((cellId) => previous.get(cellId)), result.result], result.changed, [
          ...inputs.map((cellId) => ({ tile: previous.get(cellId), from: cellRect(cellId), to: center, end: 0 })),
          { tile: result.result, from: center, to: center, start: 0, delay: FLOW_DURATION }
        ]);
      }
      renderBoard();
      inspect();
      return;
    }
    perform(() => {
      if (selection?.kind === "tray") place(selection, id);
      else { selection = { kind: "cell", id }; }
    });
  });
  elements.tray.addEventListener("click", (event) => {
    if (suppressClick) return;
    const button = event.target.closest("[data-tray]");
    if (!button || button.disabled) return;
    const index = Number(button.dataset.tray);
    selection = selection?.kind === "tray" && selection.index === index ? null : { kind: "tray", index };
    renderTray();
    renderBoard();
    inspect();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    selection = null;
    renderTray();
    renderBoard();
    inspect();
  });

  document.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || drag) return;
    const tray = event.target.closest("[data-tray]");
    const button = event.target.closest(".cell-select");
    if (tray?.disabled || (!tray && button?.dataset.movable !== "true")) return;
    const source = tray ? { kind: "tray", index: Number(tray.dataset.tray) }
      : { kind: "cell", id: button.closest("[data-cell]").dataset.cell };
    const tile = source.kind === "tray" ? state.tray[source.index] : state.machine.cells.get(source.id).tile;
    const element = tray || button;
    drag = { source, element, pointerId: event.pointerId, x: event.clientX, y: event.clientY, label: label(tile), ghost: null };
    dragging = true;
    element.setPointerCapture(event.pointerId);
  });
  document.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.ghost) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
      drag.ghost = document.createElement("div");
      drag.ghost.className = "drag-ghost";
      drag.ghost.textContent = drag.label;
      document.body.append(drag.ghost);
    }
    drag.ghost.style.left = `${event.clientX + 12}px`;
    drag.ghost.style.top = `${event.clientY + 12}px`;
  });

  function endDrag() {
    if (!drag) return;
    if (drag.element.hasPointerCapture(drag.pointerId)) drag.element.releasePointerCapture(drag.pointerId);
    drag.ghost?.remove();
    drag = null;
    dragging = false;
    window.setTimeout(renderTray, 0);
  }

  document.addEventListener("pointerup", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const { source, ghost } = drag;
    const fromRect = ghost?.getBoundingClientRect();
    const target = document.elementFromPoint(event.clientX, event.clientY);
    endDrag();
    if (!ghost) return;
    suppressClick = true;
    window.setTimeout(() => { suppressClick = false; }, 0);
    const cell = target?.closest("[data-cell]");
    if (cell) perform(() => place(source, cell.dataset.cell, fromRect));
    else if (source.kind === "cell") {
      perform(() => returnToTray(source.id, fromRect));
    }
  });
  document.addEventListener("pointercancel", endDrag);
  window.addEventListener("blur", endDrag);
  document.addEventListener("visibilitychange", () => { if (document.hidden) endDrag(); });

  elements.rotate.addEventListener("click", () => perform(() => {
    const cell = state.machine.cells.get(selection.id);
    requireIdle(cell.id, cell.tile);
    if (cell.locked || cell.tile.fixed) throw new Error("This tile cannot be rotated.");
    cell.tile = e.rotate(cell.tile, cell.links.length);
  }));
  elements.return.addEventListener("click", () => perform(() => {
    returnToTray(selection.id);
  }));
  elements.fix.addEventListener("click", () => perform(() => {
    if (!state.level.sandbox) throw new Error("Only Workbench can change fixed tiles.");
    const cell = state.machine.cells.get(selection.id);
    requireIdle(cell.id, cell.tile);
    cell.tile.fixed = !cell.tile.fixed;
  }));
  elements.lock.addEventListener("click", () => perform(() => {
    if (!state.level.sandbox) throw new Error("Only Workbench can change locks.");
    const cell = state.machine.cells.get(selection.id);
    requireIdle(cell.id, cell.tile);
    cell.locked = !cell.locked;
  }));
  elements["port-controls"].addEventListener("change", (event) => perform(() => {
    const select = event.target.closest("select");
    if (!select) return;
    const cell = state.machine.cells.get(selection.id);
    requireIdle(cell.id, cell.tile);
    if (cell.locked || cell.tile.fixed) throw new Error("This tile's ports cannot be changed.");
    const tile = { ...cell.tile, inputs: [...cell.tile.inputs], outputs: [...cell.tile.outputs] };
    tile[select.dataset.portType][Number(select.dataset.portIndex)] = Number(select.value);
    const used = [...tile.inputs, ...tile.outputs];
    if (new Set(used).size !== used.length) {
      inspect();
      throw new Error("Each input and output needs its own edge.");
    }
    cell.tile = tile;
  }));
  document.getElementById("add-value").addEventListener("click", () => perform(() => {
    const text = document.getElementById("custom-value").value.trim();
    let expression;
    if (/^-?\d+(\/-?\d+)?$/.test(text)) {
      const [n, d = "1"] = text.split("/");
      expression = m.number(n, d);
    } else if (/^[a-z]$/i.test(text) && text.toLowerCase() !== "n") {
      expression = m.symbol(text);
    } else throw new Error("Enter an integer, a fraction such as 3/2, or a single-letter variable other than reserved n.");
    state.tray.push(e.value(expression));
    selection = { kind: "tray", index: state.tray.length - 1 };
  }));
  elements.pause.addEventListener("click", () => {
    running = !running;
    elements.pause.textContent = running ? "Pause" : "Resume";
    elements.pause.setAttribute("aria-pressed", String(!running));
  });
  elements.step.addEventListener("click", () => {
    running = false;
    elements.pause.textContent = "Resume";
    elements.pause.setAttribute("aria-pressed", "true");
    tick();
  });
  document.getElementById("reset").addEventListener("click", () => start(levelIndex));
  elements.level.addEventListener("change", () => start(Number(elements.level.value)));
  elements.next.addEventListener("click", () => start(levelIndex + 1));
  catalogue.levels.forEach((level, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = `${index + 1}. ${level.title}`;
    elements.level.append(option);
  });
  const requested = new URLSearchParams(window.location.search).get("level");
  const index = requested === null ? 0 : catalogue.levels.findIndex((level) => level.id === requested);
  start(index < 0 ? 0 : index);
  if (index < 0) status("Unknown level. Showing the first level instead.", "error");
  window.setInterval(() => {
    if (running && !dragging && !document.hidden) tick();
  }, 650);
})();
