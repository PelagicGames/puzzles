<!-- Copyright (C) 2026 Pelagic Games -->

# Multiplayer

This is a generic repository for puzzle game prototypes.

## Games

- **Light Discs** is a colour-and-shape filter puzzle.
- **Crosspath** is a newspaper-style tile puzzle: drag nine 3x3 path
  squares into a 9x9 board to make one route from edge to edge, going
  straight over every crossroads.
- **Word Quiz** is a word game: read a dictionary definition with the
  answer blanked out and spell it from wooden letter tiles, then challenge
  friends or ask them for help with a direct link.
- **Operatrix** is a mathematical machine puzzle: arrange operators and
  generators, manipulate symbolic expressions, and collapse constructions
  into reusable values or operators. Its prototype uses a square grid.

Games with persistent progress save it in local browser storage (Operatrix
does not yet save progress). If the browser blocks local
storage use, the games still play but solves are remembered only for the
current session.

## Acknowledgements

GitHub Copilot assisted with development and testing of the games in this repository.

## License

See [LICENSE.md](./LICENSE.md) and the `ATTRIBUTION.md` files in subdirectories.
