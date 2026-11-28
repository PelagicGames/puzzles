<!-- Copyright (C) 2026 Pelagic Games -->

# Word Quiz

A quiz game where the player reads a dictionary definition and has to work out
which word matches the definitions, using the letters provided.
There are some extra letters to make things a bit trickier.

I originally developed this game as a mobile app using
[Corona SDK](https://en.wikipedia.org/wiki/Solar2D) (now
[Solar2D](https://solar2d.com/)).
I never got around to publishing it, because I had not found an appropriate
source of definiions, and due to feature-creep with social sharing and
implementing a points system.

## Playing

- Open `index.html` for the menu, or `puzzle.html` to start a random unsolved
  word. `puzzle.html?id=<id>` opens a particular puzzle, solved or not, which
  is the link used for sharing.
- Click a tile to place it in the leftmost empty space, drag it to a chosen
  space, or type its letter. Click or drag a placed tile to send it back.
  Backspace removes the last placed letter.
- The answer is checked automatically once every space is filled, with success
  or failure indicated to the user.
- "Ask for help" (unsolved) and "Challenge a friend" (solved) open a share
  overlay with a direct link to various different social media sites/apps.
  On phones the "Share…" button opens the system share sheet.

### Coins and hints

The first completion of each puzzle awards coins, including hint-assisted
completions. Replays do not award coins, and puzzles completed before this
feature receive no retrospective credit. For a word of length `L`, with
minimum bank word length `m`, the reward is the largest integer `N` such that
`N(N+1)/2 + m - 1 <= L`. With `m = 4`, lengths 4–5 earn 1 coin,
6–8 earn 2, 9–12 earn 3, 13–17 earn 4, and 18–23 earn 5.

Click the top-right coin counter to buy a hint:

- **5 coins:** remove an excess letter tile, accounting for repeated letters.
- **10 coins:** place and fix a correct tile. Empty spaces and unplaced tiles
  are preferred; otherwise a placed tile can move into an occupied space.
  Confirming an already correct tile is the last resort.
- **50 coins:** fill the word correctly.

Removed tiles and fixed letters survive reloads and returning to a puzzle.
Fixed letters cannot be clicked, dragged, overwritten, cleared or backspaced.
Unavailable or unaffordable hints are disabled.

Coins, new solved IDs and purchased hints are stored together in this browser's
`localStorage` under `wordquiz.wallet`. Legacy `wordquiz.solvedPuzzleIds`
progress remains readable. When storage is blocked or a write fails, changes
last only for the current page and the game reports that they were not saved.
"Next word" picks at random from the puzzles not
yet solved;, if there are any.

## Files

| File | Purpose |
| --- | --- |
| `index.html`, `menu.js` | Menu with progress and rules |
| `puzzle.html`, `puzzle.js` | Play page: clue, spaces, tray, drag and keyboard input, feedback |
| `puzzle-bank.js` | Puzzle data: ID, part of speech, clue (`{}` marks a blank), tiles, answer check and hint hashes |
| `word-check.js` | Answer checking against the stored digest |
| `hints.js` | Decoding hint hashes and choosing tile removals and placements |
| `progress.js` | Coin, hint and solved-puzzle storage; random unsolved selection |
| `share.js` | Share messages, app links and the share overlay |
| `styles.css`, `assets/wordquiz.svg` | Presentation and matching wooden-tile logo |
| `assets/coin.svg` | Gold coin image for the counter and hint overlay |
| `assets/tiles/a.svg` … `z.svg` | Scalable wooden letter faces for tray, answer and drag tiles |
| `tiles.test.js` | Tile asset and SVG structure checks (`node wordquiz/tiles.test.js`) |
| `ATTRIBUTION.md` | Dictionary source and licence notice |

## Answers

The bank contains no answers. Each puzzle stores a PBKDF2-SHA-256 digest of
its upper-case answer, salted with the puzzle ID, and a guess is accepted
when it produces the same digest. This keeps answers out of the page source
and developer console, but it is not encryption: a script that tries
dictionary words against a digest can still find the answer.

Hints store one truncated SHA-256 hash per answer position, salted with the
puzzle ID and position. No plaintext answers or correct-tile lists are shipped.
The browser matches these hashes against the available letters only when a
hint is purchased, then verifies the resulting word against the whole-word
PBKDF2 check before spending coins. Because letters have few candidates,
hint hashes are easy for a determined script to reverse: this is obfuscation,
not strong secrecy. Strong protection would require a server. Coins and saved
hints are also client-side state, not a tamper-proof economy.

Puzzle IDs are stable, so shared links and saved progress survive future
additions to the bank.

## Tests

```sh
node wordquiz/bank.test.js
node wordquiz/game-logic.test.js
```

## Social Sharing

I just went with adding **all** the social networks, for the prototype, as a
way to work out what works well and what doesn't.
Ultimately, I expect that I'll reduce the number, and if I ever pulish the
mobile app, then I may just use built-in share support, rather than using
specific links.

## Attribution

Definitions are adapted from Open English WordNet (CC BY 4.0), which derives
from Princeton WordNet 3.1. See [ATTRIBUTION.md](./ATTRIBUTION.md).
