// Copyright (C) 2026 Pelagic Games

(() => {
  const root = typeof window !== "undefined" ? window : globalThis;
  const costs = { remove: 5, place: 10, solve: 50 };

  async function decode(puzzle, iterations) {
    const letters = [...new Set(puzzle.tiles)];
    const answer = (await Promise.all(puzzle.hints.map(async (hash, position) => {
      const matches = await Promise.all(letters.map(async (letter) =>
        await root.WordQuizCheck.hintDigest(puzzle.id, position, letter) === hash ? letter : null));
      const found = matches.filter(Boolean);
      if (found.length !== 1) throw new Error("Invalid Word Quiz hint data.");
      return found[0];
    }))).join("");
    if (!await root.WordQuizCheck.isCorrect(puzzle, answer, iterations)) {
      throw new Error("Word Quiz hints do not match the answer check.");
    }
    return answer;
  }

  function plan(kind, answer, tiles, slots, removed, fixed) {
    const next = { slots: [...slots], removed: [...removed], fixed: [...fixed] };
    const available = tiles.map((_, index) => index).filter((index) => !removed.includes(index));
    if (kind === "remove") {
      const candidates = available.filter((index) => !fixed.includes(index)
        && available.filter((other) => tiles[other] === tiles[index]).length
          > [...answer].filter((letter) => letter === tiles[index]).length);
      candidates.sort((a, b) => Number(slots.includes(a)) - Number(slots.includes(b)));
      if (!candidates.length) return null;
      const tile = candidates[0];
      next.removed.push(tile);
      next.slots = next.slots.map((index) => index === tile ? null : index);
    } else if (kind === "place") {
      const candidates = [];
      [...answer].forEach((letter, position) => {
        if (fixed[position] !== null) return;
        available.forEach((tile) => {
          if (tiles[tile] !== letter || fixed.includes(tile)) return;
          const source = slots.indexOf(tile);
          const rank = source === position ? 4
            : (slots[position] === null ? 0 : 2) + (source < 0 ? 0 : 1);
          candidates.push({ tile, position, source, rank });
        });
      });
      candidates.sort((a, b) => a.rank - b.rank);
      if (!candidates.length) return null;
      const { tile, position, source } = candidates[0];
      if (source >= 0) next.slots[source] = null;
      next.slots[position] = tile;
      next.fixed[position] = tile;
    } else if (kind === "solve") {
      next.slots = [...fixed];
      [...answer].forEach((letter, position) => {
        if (next.slots[position] !== null) return;
        const candidates = available.filter((tile) => tiles[tile] === letter && !next.slots.includes(tile));
        candidates.sort((a, b) => {
          const rank = (tile) => slots[position] === tile ? 0 : slots.includes(tile) ? 2 : 1;
          return rank(a) - rank(b);
        });
        if (!candidates.length) throw new Error("Not enough tiles to solve this word.");
        next.slots[position] = candidates[0];
      });
      next.fixed = [...next.slots];
    } else {
      throw new Error(`Unknown Word Quiz hint: ${kind}`);
    }
    return next;
  }

  root.WordQuizHints = { costs, decode, plan };
  if (typeof module !== "undefined") module.exports = root.WordQuizHints;
})();
