// Copyright (C) 2026 Pelagic Games

/**
 * Run with node wordquiz/game-logic.test.js from the repository root.
 * Loads the browser modules in Node with in-memory storage and verifies answer
 * checking against Node's own PBKDF2, solved-progress storage (including the
 * page-only fallback when storage is blocked or full), random unsolved selection
 * and share messages, without writing browser or disk state.
 */

const assert = require("assert");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// The storage stub preserves missing-key semantics using string-keyed values.
const values = new Map();
global.window = {
  crypto: globalThis.crypto || crypto.webcrypto,
  localStorage: {
    /**
     * @param {string} key - Storage key.
     * @returns {string|null} Stored value or null when absent.
     */
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    /**
     * @param {string} key - Storage key.
     * @param {string} value - Serialised value.
     * @returns {void} Replaces the in-memory entry.
     */
    setItem(key, value) {
      values.set(key, value);
    },
    /**
     * @param {string} key - Storage key.
     * @returns {void} Deletes the in-memory entry.
     */
    removeItem(key) {
      values.delete(key);
    }
  }
};
["word-check.js", "progress.js", "share.js", "hints.js"].forEach((file) => {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, file), "utf8"), { filename: file });
});

const check = window.WordQuizCheck;
const progress = window.WordQuizProgress;
const share = window.WordQuizShare;
const hints = window.WordQuizHints;

/**
 * @param {string} id - Puzzle ID.
 * @param {string} answer - Answer to encode.
 * @param {number} iterations - PBKDF2 iterations.
 * @returns {string} Reference digest computed with Node's crypto module.
 */
function referenceDigest(id, answer, iterations) {
  return crypto.pbkdf2Sync(answer.toUpperCase(), `wordquiz:${id}`, iterations, 16, "sha256").toString("base64");
}

/**
 * @returns {Promise<void>} Runs the asynchronous answer-check assertions.
 */
async function testAnswerCheck() {
  const iterations = 1000;
  const puzzle = { id: "0123456789", check: referenceDigest("0123456789", "LANTERN", iterations) };
  assert.strictEqual(await check.answerDigest(puzzle.id, "lantern", iterations), puzzle.check);
  assert.strictEqual(await check.isCorrect(puzzle, "LANTERN", iterations), true);
  assert.strictEqual(await check.isCorrect(puzzle, "lantern", iterations), true);
  assert.strictEqual(await check.isCorrect(puzzle, "LANTERNS", iterations), false);
  assert.strictEqual(await check.isCorrect(puzzle, "RANTLEN", iterations), false);
  // The ID salts the digest, so the same answer elsewhere does not match.
  assert.notStrictEqual(await check.answerDigest("9876543210", "LANTERN", iterations), puzzle.check);
}

/**
 * @returns {void} Runs the progress and selection assertions.
 */
function testProgress() {
  const puzzles = ["aaaaaaaaaa", "bbbbbbbbbb", "cccccccccc"].map((id) => ({ id }));
  assert.deepStrictEqual(progress.solvedIds(), []);
  assert.strictEqual(progress.solvedCount(puzzles), 0);

  progress.markSolved("bbbbbbbbbb");
  progress.markSolved("bbbbbbbbbb");
  progress.markSolved("retired000");
  assert.deepStrictEqual(progress.solvedIds(), ["bbbbbbbbbb", "retired000"]);
  assert.strictEqual(progress.isSolved("bbbbbbbbbb"), true);
  // IDs no longer in the bank do not count towards progress.
  assert.strictEqual(progress.solvedCount(puzzles), 1);

  assert.strictEqual(progress.randomUnsolved(puzzles, undefined, () => 0).id, "aaaaaaaaaa");
  assert.strictEqual(progress.randomUnsolved(puzzles, undefined, () => 0.99).id, "cccccccccc");
  assert.strictEqual(progress.randomUnsolved(puzzles, "aaaaaaaaaa", () => 0).id, "cccccccccc");
  progress.markSolved("aaaaaaaaaa");
  assert.strictEqual(progress.randomUnsolved(puzzles, "cccccccccc"), null);
  progress.markSolved("cccccccccc");
  assert.strictEqual(progress.randomUnsolved(puzzles), null);
  assert.strictEqual(progress.solvedCount(puzzles), 3);

  values.set(progress.storageKey, "{\"not\":\"a list\"}");
  assert.throws(() => progress.solvedIds(), /Invalid Word Quiz progress data/);
  values.delete(progress.storageKey);
  values.delete(progress.walletKey);
  assert.strictEqual(progress.storageAvailable, true);
  assert.strictEqual(progress.createStorageNotice(), null);
}

/**
 * @param {Object} sandboxWindow - Window stand-in for an isolated context.
 * @returns {Object} WordQuizProgress loaded against that window.
 */
function loadIsolatedProgress(sandboxWindow) {
  const context = vm.createContext({ window: sandboxWindow });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "progress.js"), "utf8"), context, { filename: "progress.js" });
  return sandboxWindow.WordQuizProgress;
}

/**
 * @returns {void} Checks that blocked or full storage keeps solves page-only.
 */
function testUnavailableStorage() {
  const puzzles = ["aaaaaaaaaa", "bbbbbbbbbb"].map((id) => ({ id }));
  const blocked = loadIsolatedProgress({
    get localStorage() {
      throw new Error("SecurityError: storage is blocked");
    }
  });
  assert.strictEqual(blocked.storageAvailable, false);
  assert.strictEqual(blocked.solvedCount(puzzles), 0);
  assert.strictEqual(blocked.markSolved("aaaaaaaaaa"), false);
  assert.strictEqual(blocked.isSolved("aaaaaaaaaa"), true);
  assert.strictEqual(blocked.randomUnsolved(puzzles).id, "bbbbbbbbbb");
  assert.match(blocked.storageNoticeText, /local browser storage must be enabled/);

  let quotaFull = false;
  const quotaValues = new Map();
  const quota = loadIsolatedProgress({
    localStorage: {
      getItem: (key) => (quotaValues.has(key) ? quotaValues.get(key) : null),
      setItem: (key, value) => {
        if (quotaFull) throw new Error("QuotaExceededError");
        quotaValues.set(key, value);
      },
      removeItem: (key) => quotaValues.delete(key)
    }
  });
  assert.strictEqual(quota.storageAvailable, true);
  assert.strictEqual(quota.markSolved("aaaaaaaaaa", 20), true);
  quotaFull = true;
  assert.strictEqual(quota.markSolved("bbbbbbbbbb", 10), false);
  assert.strictEqual(quota.solvedCount(puzzles), 2);
  assert.deepStrictEqual(JSON.parse(quotaValues.get(quota.walletKey)).completed, ["aaaaaaaaaa"]);
  assert.strictEqual(quota.coins(), 30);
  assert.strictEqual(quota.buyHint("bbbbbbbbbb", 5, { removed: [4], fixed: [null, null, null, null] }), false);
  assert.strictEqual(quota.coins(), 25);
  assert.strictEqual(quota.markSolved("bbbbbbbbbb", 10), false);
  assert.strictEqual(quota.coins(), 25, "failed writes must not allow repeated rewards");
  assert.strictEqual(JSON.parse(quotaValues.get(quota.walletKey)).coins, 20, "persistent wallet must not be partially updated");
}

function testCoins() {
  const expected = [1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 4, 5, 5, 5];
  expected.forEach((coins, index) => assert.strictEqual(progress.coinReward(index + 4, 4), coins));
  assert.strictEqual(progress.coinReward(8, 6), 2);
  assert.throws(() => progress.coinReward(3, 4), /Invalid/);
  values.set(progress.storageKey, JSON.stringify(["old"]));
  progress.markSolved("old", 9);
  assert.strictEqual(progress.coins(), 0, "old solves receive no retrospective coins");
  progress.markSolved("new", 20);
  progress.markSolved("new", 20);
  assert.strictEqual(progress.coins(), 20, "replays receive no additional coins");
  assert.strictEqual(progress.buyHint("new", 10, { removed: [4], fixed: [0, null, null, null] }), true);
  assert.strictEqual(progress.coins(), 10);
  const reloaded = loadIsolatedProgress(window);
  assert.strictEqual(reloaded.coins(), 10);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(reloaded.purchasedHints("new", 8, 4))),
    { removed: [4], fixed: [0, null, null, null] });
  assert.strictEqual(reloaded.isSolved("new"), true);
  assert.throws(() => reloaded.buyHint("new", 50, { removed: [], fixed: [] }), /Not enough coins/);
  assert.strictEqual(reloaded.coins(), 10);
  values.set(progress.walletKey, '{"coins":-1,"completed":[],"hints":{}}');
  assert.throws(() => progress.coins(), /Invalid Word Quiz wallet/);
  values.clear();

  const blocked = loadIsolatedProgress({});
  blocked.markSolved("new", 20);
  assert.strictEqual(blocked.buyHint("new", 5, { removed: [4], fixed: [null, null, null, null] }), false);
  assert.strictEqual(blocked.coins(), 15);
  assert.strictEqual(blocked.markSolved("new", 20), false);
  assert.strictEqual(blocked.coins(), 15);
}

async function testHints() {
  const id = "hint-test", answer = "BOOK", iterations = 1000;
  const puzzle = { id, tiles: "BOOKBOXY", check: referenceDigest(id, answer, iterations),
    hints: await Promise.all([...answer].map((letter, position) => check.hintDigest(id, position, letter))) };
  assert.strictEqual(await hints.decode(puzzle, iterations), answer);
  await assert.rejects(hints.decode({ ...puzzle, hints: ["invalid", ...puzzle.hints.slice(1)] }, iterations), /Invalid/);
  await assert.rejects(hints.decode({ ...puzzle, check: referenceDigest(id, "BOOM", iterations) }, iterations), /do not match/);

  const tiles = [...puzzle.tiles], empty = [null, null, null, null];
  const removal = hints.plan("remove", answer, tiles, [0, 1, null, null], [], empty);
  assert.strictEqual(removal.removed.length, 1);
  assert.ok(!removal.slots.includes(removal.removed[0]), "removed tiles cannot remain in slots");
  let next = { slots: [0, 1, 2, 3], removed: [], fixed: [0, 1, 2, 3] };
  for (let i = 0; i < 4; i++) next = hints.plan("remove", answer, tiles, next.slots, next.removed, next.fixed);
  assert.deepStrictEqual(next.slots, [0, 1, 2, 3], "removing repeated extras preserves fixed letters");
  assert.strictEqual(hints.plan("remove", answer, tiles, next.slots, next.removed, next.fixed), null);

  const place = (slots, fixed = empty, letters = tiles) => hints.plan("place", answer, letters, slots, [], fixed);
  assert.strictEqual(place([0, null, 6, 7]).fixed[1], 1, "prefer an unplaced tile in an empty space");
  assert.strictEqual(place([1, 3, 0, null], [null, null, null, null], [..."BOOK"]).fixed[3], 3,
    "prefer a placed tile in an empty space over filling an occupied one");
  assert.strictEqual(place([6, 1, 2, 3], [null, 1, 2, 3]).fixed[0], 0,
    "replace an occupied space with an unplaced tile");
  assert.deepStrictEqual(place([1, 0, 2, 3], [null, null, 2, 3], [..."BOOK"]).slots, [0, null, 2, 3],
    "move a placed tile into an occupied space when necessary");
  assert.strictEqual(place([0, 1, 2, 3], [null, 1, 2, 3], [..."BOOK"]).fixed[0], 0,
    "confirm an already correct tile as a last resort");
  assert.strictEqual(place([0, 1, 2, 3], [0, 1, 2, 3]), null);

  const solved = hints.plan("solve", answer, tiles, [7, 1, 6, null], [4, 5], [null, 1, null, null]);
  assert.strictEqual(solved.slots.map((tile) => tiles[tile]).join(""), answer);
  assert.strictEqual(new Set(solved.slots).size, answer.length);
  assert.deepStrictEqual(solved.fixed, solved.slots);
  const onlyExtrasPlaced = hints.plan("remove", "ABCD", [..."ABCDX"], [4, null, null, null], [], empty);
  assert.deepStrictEqual(onlyExtrasPlaced.slots, empty, "an excess tile already placed is removed too");
  assert.deepStrictEqual(onlyExtrasPlaced.removed, [4]);
}

/**
 * @returns {void} Runs the share message and link assertions.
 */
function testShare() {
  const puzzle = { pos: "n", clue: "a light enclosed in a protective {} case" };
  const url = "https://example.com/wordquiz/puzzle.html?id=0123456789";
  const help = share.shareMessage({ puzzle, length: 7, solved: false, url });
  assert.match(help.text, /help me/);
  assert.match(help.text, /7-letter noun: \u201ca light enclosed in a protective ___ case\u201d/);
  assert.strictEqual(help.url, url);

  const challenge = share.shareMessage({ puzzle, length: 7, solved: true, attempts: 2, url });
  assert.match(challenge.text, /I solved this Word Quiz in 2 tries\. Can you\?/);
  assert.match(share.shareMessage({ puzzle, length: 7, solved: true, attempts: 1, url }).text, /in 1 try\./);

  const long = share.clueSnippet("word ".repeat(40));
  assert.ok(long.length <= 91 && long.endsWith("\u2026"));

  const targets = share.shareTargets(challenge);
  const ids = targets.map(({ id }) => id);
  ["whatsapp", "facebook", "x", "teams", "email", "copy"].forEach((id) => assert.ok(ids.includes(id), id));
  targets.filter(({ href }) => href).forEach(({ id, href }) => {
    assert.ok(href.includes(encodeURIComponent(url)), `${id} link should carry the puzzle URL`);
  });
  assert.ok(targets.filter(({ copy }) => copy).every(({ note }) => note), "copy targets explain what was copied");
}

testAnswerCheck()
  .then(testHints)
  .then(() => {
    testProgress();
    testUnavailableStorage();
    testCoins();
    testShare();
    console.log("Word Quiz game logic tests passed.");
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
