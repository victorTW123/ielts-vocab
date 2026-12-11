// LocalStorage Persistence & State Manager (v1.2)
// Supports custom cards, theme customization, daily goal tracking, and JSON export/import.

window.AppStorage = (function () {
  const STORAGE_KEY = "ielts_vocabdeck_demo_v1";

  const DEFAULT_STATE = {
    status: {},
    learnedOrder: [],
    learningOrder: [],
    pendingQueue: [],
    memos: {},
    customCards: [],
    selectedLevels: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    selectedPhraseGroups: ["phrase_a", "phrase_b", "phrase_c"],
    includeCustom: true,
    effectsEnabled: true,
    accent: "en-GB",
    rate: 1.0,
    theme: "paper", // 'paper' | 'warm' | 'dark' | 'sage' | 'custom'
    customColors: {
      bg: "#f5f7fb",
      card: "#ffffff"
    },
    dailyGoal: 20,
    dailyProgress: {
      date: "",
      count: 0,
      streak: 0
    }
  };

  let state = load();
  const undoStack = [];

  function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function structuredCloneCompat(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredCloneCompat(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        ...structuredCloneCompat(DEFAULT_STATE),
        ...parsed,
        customColors: {
          ...DEFAULT_STATE.customColors,
          ...(parsed.customColors || {})
        },
        dailyProgress: {
          ...DEFAULT_STATE.dailyProgress,
          ...(parsed.dailyProgress || {})
        }
      };
    } catch {
      return structuredCloneCompat(DEFAULT_STATE);
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn("Failed to save state:", e);
    }
  }

  function getState() {
    return state;
  }

  function bumpDailyCount() {
    const today = todayStr();
    const dp = state.dailyProgress;
    if (dp.date !== today) {
      // Check if yesterday to maintain streak
      const yest = new Date();
      yest.setDate(yest.getDate() - 1);
      const yStr = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, "0")}-${String(yest.getDate()).padStart(2, "0")}`;
      dp.streak = dp.date === yStr && dp.count > 0 ? dp.streak + 1 : 1;
      dp.date = today;
      dp.count = 1;
    } else {
      dp.count += 1;
      if (dp.streak === 0) dp.streak = 1;
    }
  }

  function getDailyStats() {
    const today = todayStr();
    const dp = state.dailyProgress;
    const count = dp.date === today ? dp.count : 0;
    const streak = dp.date === today ? dp.streak : dp.streak || 0;
    return {
      count,
      goal: state.dailyGoal || 20,
      streak
    };
  }

  function setCardStatus(cardId, newStatus, recordUndo = true, meta = null) {
    const prevStatus = state.status[cardId] || null;
    const wasPending = state.pendingQueue.includes(cardId);

    if (recordUndo) {
      undoStack.push({
        type: "status",
        cardId,
        meta,
        prevStatus,
        wasPending,
        prevLearnedOrder: [...state.learnedOrder],
        prevLearningOrder: [...state.learningOrder],
        prevPendingQueue: [...state.pendingQueue]
      });
      if (undoStack.length > 30) undoStack.shift();
    }

    state.learnedOrder = state.learnedOrder.filter((id) => id !== cardId);
    state.learningOrder = state.learningOrder.filter((id) => id !== cardId);
    state.pendingQueue = state.pendingQueue.filter((id) => id !== cardId);

    if (newStatus === "learned") {
      state.status[cardId] = "learned";
      state.learnedOrder.unshift(cardId);
      bumpDailyCount();
    } else if (newStatus === "learning") {
      state.status[cardId] = "learning";
      state.learningOrder.unshift(cardId);
      bumpDailyCount();
    } else {
      delete state.status[cardId];
    }

    save();
  }

  function recordNavUndo(cardId, meta = null) {
    undoStack.push({
      type: "nav",
      cardId,
      meta
    });
    if (undoStack.length > 30) undoStack.shift();
  }

  function canUndo() {
    return undoStack.length > 0;
  }

  function undoLastStatus() {
    if (!undoStack.length) return null;
    const entry = undoStack.pop();
    if (entry.type === "status") {
      if (entry.prevStatus) {
        state.status[entry.cardId] = entry.prevStatus;
      } else {
        delete state.status[entry.cardId];
      }
      state.learnedOrder = entry.prevLearnedOrder;
      state.learningOrder = entry.prevLearningOrder;
      state.pendingQueue = entry.prevPendingQueue;
      save();
    }
    return {
      cardId: entry.cardId,
      meta: entry.meta || null,
      wasStatusChange: entry.type === "status"
    };
  }

  function addToPending(cardId) {
    if (!state.pendingQueue.includes(cardId)) {
      state.pendingQueue.push(cardId);
      save();
      return true;
    }
    return false;
  }

  function removeFromPending(cardId) {
    if (state.pendingQueue.includes(cardId)) {
      state.pendingQueue = state.pendingQueue.filter((id) => id !== cardId);
      save();
      return true;
    }
    return false;
  }

  function togglePending(cardId) {
    if (state.pendingQueue.includes(cardId)) {
      removeFromPending(cardId);
      return false; // removed
    }
    addToPending(cardId);
    return true; // added
  }

  function isPending(cardId) {
    return state.pendingQueue.includes(cardId);
  }

  function setMemo(cardId, text) {
    const trimmed = (text || "").trim();
    if (!trimmed) {
      delete state.memos[cardId];
    } else {
      state.memos[cardId] = {
        text: trimmed,
        updatedAt: Date.now()
      };
    }
    save();
  }

  function getMemo(cardId) {
    return state.memos[cardId] || null;
  }

  function getAllMemos() {
    return Object.entries(state.memos)
      .map(([cardId, data]) => ({ cardId, ...data }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  // Custom Cards
  function getCustomCards() {
    return state.customCards || [];
  }

  function addCustomCard(card) {
    const newCard = {
      ...card,
      id: "custom_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      isCustom: true
    };
    state.customCards.unshift(newCard);
    save();
    return newCard;
  }

  function updateCustomCard(cardId, updates) {
    const idx = state.customCards.findIndex((c) => c.id === cardId);
    if (idx === -1) return null;
    state.customCards[idx] = {
      ...state.customCards[idx],
      ...updates,
      id: cardId,
      isCustom: true
    };
    save();
    return state.customCards[idx];
  }

  function deleteCustomCard(cardId) {
    state.customCards = state.customCards.filter((c) => c.id !== cardId);
    delete state.status[cardId];
    delete state.memos[cardId];
    state.learnedOrder = state.learnedOrder.filter((id) => id !== cardId);
    state.learningOrder = state.learningOrder.filter((id) => id !== cardId);
    state.pendingQueue = state.pendingQueue.filter((id) => id !== cardId);
    save();
  }

  // Theme & Settings
  function setTheme(themeName, customColors) {
    state.theme = themeName;
    if (customColors) {
      state.customColors = { ...state.customColors, ...customColors };
    }
    save();
  }

  function setSelectedLevels(levels) {
    state.selectedLevels = [...levels].sort();
    save();
  }

  function setSelectedPhraseGroups(groups) {
    state.selectedPhraseGroups = [...groups];
    save();
  }

  function setIncludeCustom(flag) {
    state.includeCustom = Boolean(flag);
    save();
  }

  function setEffectsEnabled(flag) {
    state.effectsEnabled = Boolean(flag);
    save();
  }

  function toggleAccent() {
    state.accent = state.accent === "en-GB" ? "en-US" : "en-GB";
    save();
    return state.accent;
  }

  function toggleRate() {
    state.rate = state.rate === 1.0 ? 0.8 : 1.0;
    save();
    return state.rate;
  }

  // Export & Import JSON Backup
  function exportBackupJson() {
    return JSON.stringify(
      {
        app: "IELTS_VocabDeck",
        version: "1.2",
        exportedAt: new Date().toISOString(),
        data: state
      },
      null,
      2
    );
  }

  function importBackupJson(jsonText) {
    const parsed = JSON.parse(jsonText);
    const incoming = parsed && parsed.data ? parsed.data : parsed;
    if (!incoming || typeof incoming !== "object" || !("status" in incoming)) {
      throw new Error("備份檔格式不正確");
    }
    state = {
      ...structuredCloneCompat(DEFAULT_STATE),
      ...incoming,
      customColors: {
        ...DEFAULT_STATE.customColors,
        ...(incoming.customColors || {})
      },
      dailyProgress: {
        ...DEFAULT_STATE.dailyProgress,
        ...(incoming.dailyProgress || {})
      }
    };
    undoStack.length = 0;
    save();
  }

  function resetAll() {
    state = structuredCloneCompat(DEFAULT_STATE);
    undoStack.length = 0;
    save();
  }

  return {
    getState,
    getDailyStats,
    setCardStatus,
    recordNavUndo,
    canUndo,
    undoLastStatus,
    addToPending,
    removeFromPending,
    togglePending,
    isPending,
    setMemo,
    getMemo,
    getAllMemos,
    getCustomCards,
    addCustomCard,
    updateCustomCard,
    deleteCustomCard,
    setTheme,
    setSelectedLevels,
    setSelectedPhraseGroups,
    setIncludeCustom,
    setEffectsEnabled,
    toggleAccent,
    toggleRate,
    exportBackupJson,
    importBackupJson,
    resetAll
  };
})();
