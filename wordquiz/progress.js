// Copyright (C) 2026 Pelagic Games

/**
 * Solved-puzzle storage and random puzzle selection shared by the menu and puzzle
 * pages. Reads legacy solved IDs and saves coins, new solves and purchased hints
 * together in a wallet record. Storage
 * is probed once on load: when the browser blocks it (or a write fails), reads see
 * no saved IDs, wallet updates are kept in memory for the current page only and
 * createStorageNotice() supplies a "Not saved" indicator for progress displays.
 * Malformed stored data still throws rather than silently discarding progress.
 * Publishes WordQuizProgress in browsers and exports it under Node for tests.
 */

(() => {
  const root = typeof window !== "undefined" ? window : globalThis;
  const storageKey = "wordquiz.solvedPuzzleIds";
  const walletKey = "wordquiz.wallet";
  const storageNoticeText = "Progress and coins are not being saved: local browser storage must be enabled to track progress.";
  const storageAvailable = probeStorage();
  // A wallet transaction that could not be written; forgotten on page unload.
  let unsavedWallet = null;
  let noticeCount = 0;

  /**
   * @returns {boolean} Whether a test key can be written, read back and removed.
   */
  function probeStorage() {
    const probeKey = `${storageKey}.probe`;
    try {
      const storage = root.localStorage;
      storage.setItem(probeKey, "1");
      const readable = storage.getItem(probeKey) === "1";
      storage.removeItem(probeKey);
      return readable;
    } catch {
      return false;
    }
  }

  /**
   * @returns {string[]} Legacy solved IDs plus completed IDs from the wallet,
   * or an empty array when absent. Throws for malformed stored data.
   */
  function solvedIds() {
    const stored = storageAvailable ? root.localStorage.getItem(storageKey) : null;
    const parsed = stored === null ? [] : JSON.parse(stored);
    if (!Array.isArray(parsed) || parsed.some((id) => typeof id !== "string")) {
      throw new Error(`Invalid Word Quiz progress data in "${storageKey}".`);
    }
    return [...new Set([...parsed, ...wallet().completed])];
  }

  function wallet() {
    if (unsavedWallet) return unsavedWallet;
    const stored = storageAvailable ? root.localStorage.getItem(walletKey) : null;
    const data = stored === null ? { coins: 0, completed: [], hints: {} } : JSON.parse(stored);
    const indices = (list) => Array.isArray(list) && list.every((index) => Number.isSafeInteger(index) && index >= 0);
    if (!data || !Number.isSafeInteger(data.coins) || data.coins < 0
      || !Array.isArray(data.completed) || data.completed.some((id) => typeof id !== "string")
      || !data.hints || typeof data.hints !== "object" || Array.isArray(data.hints)
      || Object.values(data.hints).some((hint) => !hint || !indices(hint.removed)
        || !Array.isArray(hint.fixed) || !indices(hint.fixed.filter((index) => index !== null)))) {
      throw new Error(`Invalid Word Quiz wallet data in "${walletKey}".`);
    }
    return data;
  }

  function saveWallet(data) {
    if (storageAvailable && !unsavedWallet) {
      try {
        root.localStorage.setItem(walletKey, JSON.stringify(data));
        return true;
      } catch {
        // Keep the whole transaction page-only if storage becomes unavailable.
      }
    }
    unsavedWallet = data;
    return false;
  }

  function coinReward(length, minimum) {
    if (!Number.isInteger(length) || !Number.isInteger(minimum) || minimum < 1 || length < minimum) {
      throw new Error("Invalid Word Quiz word length.");
    }
    return Math.floor((Math.sqrt(8 * (length - minimum + 1) + 1) - 1) / 2);
  }

  function coins() {
    return wallet().coins;
  }

  function purchasedHints(id, tileCount, length) {
    const data = wallet().hints;
    const hint = Object.hasOwn(data, id) ? data[id] : { removed: [], fixed: Array(length).fill(null) };
    const fixedTiles = hint.fixed.filter((index) => index !== null);
    if (hint.fixed.length !== length || [...hint.removed, ...fixedTiles].some((index) => index >= tileCount)
      || new Set([...hint.removed, ...fixedTiles]).size !== hint.removed.length + fixedTiles.length) {
      throw new Error("Invalid saved Word Quiz hints.");
    }
    return { removed: [...hint.removed], fixed: [...hint.fixed] };
  }

  function buyHint(id, cost, hint) {
    if (!Number.isSafeInteger(cost) || cost <= 0) throw new Error("Invalid Word Quiz hint cost.");
    const data = wallet();
    if (data.coins < cost) throw new Error("Not enough coins for this hint.");
    return saveWallet({
      ...data, coins: data.coins - cost,
      hints: { ...data.hints, [id]: { removed: [...hint.removed], fixed: [...hint.fixed] } }
    });
  }

  /**
   * @param {string} id - Puzzle ID.
   * @returns {boolean} Whether the puzzle has been solved on this device.
   */
  function isSolved(id) {
    return solvedIds().includes(id);
  }

  /**
   * Record the first solve and its reward atomically, with a page-only fallback.
   * @param {string} id - Puzzle ID just solved.
   * @param {number} [reward] - Coins awarded for a first completion.
   * @returns {boolean} Whether the solve is held in persistent storage.
   */
  function markSolved(id, reward = 0) {
    if (!Number.isSafeInteger(reward) || reward < 0) throw new Error("Invalid Word Quiz coin reward.");
    const solved = solvedIds();
    if (solved.includes(id)) return storageAvailable && !unsavedWallet;
    const data = wallet();
    if (!Number.isSafeInteger(data.coins + reward)) throw new Error("Word Quiz coin balance is too large.");
    return saveWallet({ ...data, coins: data.coins + reward, completed: [...data.completed, id] });
  }

  /**
   * Build a focusable "Not saved" pill whose tooltip explains why progress is
   * not tracked; styled by .storage-notice rules in styles.css.
   * @returns {HTMLElement|null} New pill, or null when storage is available.
   */
  function createStorageNotice() {
    if (storageAvailable && !unsavedWallet) return null;
    noticeCount += 1;
    const notice = root.document.createElement("span");
    const icon = root.document.createElement("span");
    const label = root.document.createElement("span");
    const tip = root.document.createElement("span");
    notice.className = "storage-notice";
    notice.tabIndex = 0;
    notice.title = storageNoticeText;
    notice.setAttribute("role", "note");
    icon.className = "storage-notice-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "\u26a0";
    label.textContent = "Not saved";
    tip.id = `storage-notice-tip-${noticeCount}`;
    tip.className = "storage-notice-tip";
    tip.setAttribute("role", "tooltip");
    tip.textContent = storageNoticeText;
    notice.setAttribute("aria-describedby", tip.id);
    notice.append(icon, label, tip);
    notice.addEventListener("keydown", (event) => {
      if (event.key === "Escape") notice.blur();
    });
    return notice;
  }

  /**
   * @param {Object[]} puzzles - Bank entries.
   * @returns {number} Bank entries solved; IDs no longer in the bank are ignored.
   */
  function solvedCount(puzzles) {
    const solved = new Set(solvedIds());
    return puzzles.filter(({ id }) => solved.has(id)).length;
  }

  /**
   * @param {Object[]} puzzles - Bank entries.
   * @param {string} [excludeId] - Puzzle to leave out, normally the one on screen.
   * @param {() => number} [random] - Source of floats in [0, 1).
   * @returns {Object|null} A random unsolved entry, or null when everything is solved.
   */
  function randomUnsolved(puzzles, excludeId, random = Math.random) {
    const solved = new Set(solvedIds());
    const candidates = puzzles.filter(({ id }) => id !== excludeId && !solved.has(id));
    if (!candidates.length) return null;
    return candidates[Math.floor(random() * candidates.length)];
  }

  root.WordQuizProgress = {
    buyHint,
    coinReward,
    coins,
    purchasedHints,
    createStorageNotice,
    isSolved,
    markSolved,
    randomUnsolved,
    solvedCount,
    solvedIds,
    get storageAvailable() { return storageAvailable && !unsavedWallet; },
    storageKey,
    storageNoticeText,
    walletKey
  };
  if (typeof module !== "undefined") module.exports = root.WordQuizProgress;
})();
