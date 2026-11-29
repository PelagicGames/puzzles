// Copyright (C) 2026 Pelagic Games

(() => {
  const root = typeof window !== "undefined" ? window : globalThis;

  function square(width, height) {
    const nodes = [];
    const positions = new Map();
    for (let row = 0; row < height; row += 1) for (let column = 0; column < width; column += 1) {
      const id = String(row * width + column);
      positions.set(id, { row, column });
      nodes.push({ id, links: [
        row > 0 ? String((row - 1) * width + column) : null,
        column + 1 < width ? String(row * width + column + 1) : null,
        row + 1 < height ? String((row + 1) * width + column) : null,
        column > 0 ? String(row * width + column - 1) : null
      ] });
    }
    return { nodes, positions, width, height,
      ports: [{ name: "North", angle: -90 }, { name: "East", angle: 0 },
        { name: "South", angle: 90 }, { name: "West", angle: 180 }] };
  }

  root.OperatrixGeometry = { square };
  if (typeof module !== "undefined") module.exports = root.OperatrixGeometry;
})();
