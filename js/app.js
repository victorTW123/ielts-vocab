// IELTS VocabDeck v1.2 — Main Application Controller

(function () {
  "use strict";

  const APP_VERSION = "v2.0.6";
  const APP_UPDATED = "2026-12-11";
  const BUILTIN_CARDS = window.VOCAB_DATA || [];
  let ALL_CARDS = [];

  function syncVocabCatalog() {
    ALL_CARDS = [...AppStorage.getCustomCards(), ...BUILTIN_CARDS];
    VocabIndex.init(ALL_CARDS);
  }
  syncVocabCatalog();

  // Runtime UI State
  const ui = {
    tab: "home", // 'search' | 'learned' | 'home' | 'learning' | 'memo'
    homeDeckIds: [],
    isFlipped: false,
    exampleRevealed: false,
    animateNextCard: true,

    libraryMode: {
      learning: "list",
      learned: "list",
      memo: "list"
    },
    studyIndex: {
      learning: 0,
      learned: 0,
      memo: 0
    },
    studyShuffle: {
      learning: false,
      learned: false,
      memo: false
    },
    shuffledStudyIds: {
      learning: [],
      learned: [],
      memo: []
    },

    familyQueue: [],
    familyCurrentId: null,
    externalJumpCardId: null,

    searchQuery: "",
    memoSearchQuery: "",
    searchDetailCardId: null,
    searchUndoInfo: null,

    // Home sub-tab: 'deck' (swipe sort) | 'catalog' (category shelf browser)
    homeSubTab: "deck",
    catalogCategory: null, // null | 'lv1'..'lv20' | 'phrase_a' | 'phrase_b' | 'phrase_c' | 'custom'
    catalogQuery: "",
    catalogDetailCardId: null,
    // Pagination limit for fast rendering of 11,472-card lists
    listLimit: 60,

    // Active card action hooks for keyboard shortcuts
    activeCardActions: null,
    toastTimer: null
  };

  // DOM References
  const mainEl = document.getElementById("main-content");
  const headerTitleEl = document.getElementById("header-title");
  const headerSubEl = document.getElementById("header-subtitle");
  const btnAccent = document.getElementById("btn-accent");
  const btnRate = document.getElementById("btn-rate");
  const btnAddCard = document.getElementById("btn-add-card");
  const btnLevels = document.getElementById("btn-levels");
  const navLearningCount = document.getElementById("nav-learning-count");
  const navLearnedCount = document.getElementById("nav-learned-count");
  const navMemoCount = document.getElementById("nav-memo-count");
  const navPendingDot = document.getElementById("nav-pending-dot");
  const modalBackdrop = document.getElementById("modal-backdrop");
  const modalSheet = document.getElementById("modal-sheet");
  const toastEl = document.getElementById("toast");

  // ---------------------------------------------------------------------------
  // Helpers & Theme Engine
  // ---------------------------------------------------------------------------
  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function vibrateTap(ms) {
    if (navigator.vibrate) {
      try {
        navigator.vibrate(ms || 12);
      } catch {
        // ignore
      }
    }
  }

  function applyTheme() {
    const st = AppStorage.getState();
    const theme = st.theme || "paper";
    document.body.dataset.theme = theme;
    const rootStyle = document.documentElement.style;
    if (theme === "custom" && st.customColors) {
      rootStyle.setProperty("--bg-app", st.customColors.bg || "#f5f7fb");
      rootStyle.setProperty("--surface", st.customColors.card || "#ffffff");
    } else {
      rootStyle.removeProperty("--bg-app");
      rootStyle.removeProperty("--surface");
    }
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(ui.toastTimer);
    ui.toastTimer = setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 2100);
  }

  function getMemoText(cardId) {
    const m = AppStorage.getMemo(cardId);
    return m ? m.text : "";
  }

  function clearLoopState() {
    ui.familyQueue = [];
    ui.familyCurrentId = null;
    ui.externalJumpCardId = null;
  }

  function resetCardState(withEnterAnim = true) {
    ui.isFlipped = false;
    ui.exampleRevealed = false;
    ui.animateNextCard = withEnterAnim;
    AudioEngine.stop();
  }

  function levelTierClass(lv) {
    const n = Number(lv) || 1;
    if (n <= 5) return "level-tier-1";
    if (n <= 10) return "level-tier-2";
    if (n <= 15) return "level-tier-3";
    return "level-tier-4";
  }

  function levelBadgeHtml(lv) {
    return `<span class="level-badge ${levelTierClass(lv)}">Lv.${lv}</span>`;
  }

  function levelOptionsHtml(selectedLv) {
    let html = "";
    for (let i = 1; i <= 20; i++) {
      html += `<option value="${i}" ${Number(selectedLv) === i ? "selected" : ""}>Lv.${i}</option>`;
    }
    return html;
  }

  function matchesHomeFilter(card, st) {
    if (!card) return false;
    if (card.isCustom) return Boolean(st.includeCustom);
    if (card.isPhrase) {
      const cat = card.category || "phrase_a";
      return Array.isArray(st.selectedPhraseGroups) && st.selectedPhraseGroups.includes(cat);
    }
    return st.selectedLevels.includes(card.level);
  }

  function rebuildHomeDeck() {
    const st = AppStorage.getState();
    const unseen = ALL_CARDS.filter((c) => {
      if (!matchesHomeFilter(c, st)) return false;
      if (st.status[c.id]) return false;
      if (st.pendingQueue.includes(c.id)) return false;
      return true;
    }).map((c) => c.id);
    ui.homeDeckIds = shuffle(unseen);
  }

  function getHomeQueue() {
    const st = AppStorage.getState();
    ui.homeDeckIds = ui.homeDeckIds.filter((id) => {
      const c = VocabIndex.getCard(id);
      if (!matchesHomeFilter(c, st)) return false;
      return !st.status[id] && !st.pendingQueue.includes(id);
    });
    return [...st.pendingQueue, ...ui.homeDeckIds];
  }

  function speakText(text) {
    const st = AppStorage.getState();
    AudioEngine.speak(text, st.accent, st.rate);
  }

  function renderExampleHtml(sentence, excludeWord) {
    const tokens = VocabIndex.tokenizeSentence(sentence, excludeWord);
    return tokens
      .map((t) => {
        if (t.match) {
          return `<span class="vocab-link" data-token="${escapeHtml(t.text)}" data-base="${escapeHtml(t.match.baseWord)}">${escapeHtml(t.text)}</span>`;
        }
        return escapeHtml(t.text);
      })
      .join("");
  }

  function formatStatusBadge(cardId) {
    const st = AppStorage.getState();
    if (st.pendingQueue.includes(cardId)) {
      return `<span class="status-pill status-pending">📌 待處理</span>`;
    }
    if (st.status[cardId] === "learned") {
      return `<span class="status-pill status-learned">已學會</span>`;
    }
    if (st.status[cardId] === "learning") {
      return `<span class="status-pill status-learning">學習中</span>`;
    }
    return "";
  }

  function formatPhraseBadge(card) {
    if (!card || !card.isPhrase) return "";
    return `<span class="phrase-badge">${escapeHtml(card.phraseType || "片語")}</span>`;
  }

  function formatCustomBadge(card) {
    if (!card || !card.isCustom) return "";
    return `<span class="custom-badge">✨ 自建</span>`;
  }

  // Word Family Mini-Loop Queue
  function switchToFamilyCard(currentCardId, targetCardId) {
    if (currentCardId === targetCardId) return;
    if (ui.familyQueue.length === 0) {
      ui.familyQueue = [currentCardId];
    }
    if (!ui.familyQueue.includes(targetCardId)) {
      ui.familyQueue.push(targetCardId);
    }
    ui.familyCurrentId = targetCardId;
    resetCardState(true);
    render();
  }

  function consumeFromFamilyQueue(classifiedCardId) {
    if (ui.familyQueue.length === 0) return false;
    ui.familyQueue = ui.familyQueue.filter((id) => id !== classifiedCardId);
    if (ui.familyQueue.length > 0) {
      ui.familyCurrentId = ui.familyQueue[0];
      return true;
    }
    ui.familyCurrentId = null;
    return false;
  }

  // ---------------------------------------------------------------------------
  // Header & Bottom Nav Sync
  // ---------------------------------------------------------------------------
  function syncChrome() {
    const st = AppStorage.getState();
    btnAccent.textContent = st.accent === "en-GB" ? "🇬🇧 UK" : "🇺🇸 US";
    btnRate.textContent = `${st.rate.toFixed(1)}x`;

    const memoCount = AppStorage.getAllMemos().length;
    navLearningCount.textContent = String(st.learningOrder.length);
    navLearnedCount.textContent = String(st.learnedOrder.length);
    navMemoCount.textContent = String(memoCount);
    navPendingDot.classList.toggle("hidden", st.pendingQueue.length === 0);

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === ui.tab);
    });

    const parts = [];
    if (st.selectedLevels.length === 20) parts.push("Lv.1–20");
    else if (st.selectedLevels.length > 3) parts.push(`已選 ${st.selectedLevels.length} 級`);
    else if (st.selectedLevels.length > 0) parts.push(st.selectedLevels.map((l) => `Lv.${l}`).join("+"));
    const pg = st.selectedPhraseGroups || [];
    if (pg.length === 3) parts.push("片語 A/B/C");
    else if (pg.length > 0) parts.push("片語 " + pg.map((p) => p.slice(-1).toUpperCase()).join("/"));
    if (st.includeCustom) parts.push("自建");
    const homeSummary = parts.length ? parts.join(" · ") : "未選來源";

    if (ui.tab === "home") {
      headerTitleEl.textContent = "雅思單字卡";
      headerSubEl.textContent = ui.homeSubTab === "catalog" ? "字庫分類總覽" : homeSummary;
    } else if (ui.tab === "learning") {
      headerTitleEl.textContent = "學習中單字庫";
      headerSubEl.textContent = `共 ${st.learningOrder.length} 張 · 依加入順序`;
    } else if (ui.tab === "learned") {
      headerTitleEl.textContent = "已學會單字庫";
      headerSubEl.textContent = `共 ${st.learnedOrder.length} 張 · 依加入順序`;
    } else if (ui.tab === "memo") {
      headerTitleEl.textContent = "備忘錄單字庫";
      headerSubEl.textContent = `共 ${memoCount} 張筆記 · 支援同音模糊搜尋`;
    } else if (ui.tab === "search") {
      headerTitleEl.textContent = "單字搜尋字典";
      headerSubEl.textContent = "支援英文拼錯容錯、詞形還原與中文同音";
    }
  }

  // ---------------------------------------------------------------------------
  // Flashcard Renderer & Gesture Binder
  // ---------------------------------------------------------------------------
  function buildFlashcardHtml(ctx) {
    const { card, isExternalJump, originCard, progressText, isPendingCard, pendingCount, hasStackUnderlay, showDailyBar } = ctx;
    const familyGroup = VocabIndex.getFamilyGroup(card);
    const hasFamilyOthers = familyGroup.all.length > 1;
    const memo = AppStorage.getMemo(card.id);
    const memImg = ImageDB.getCachedImage(card.id);
    const statusPill = formatStatusBadge(card.id);
    const phraseBadge = formatPhraseBadge(card);
    const customBadge = formatCustomBadge(card);

    let dailyHtml = "";
    if (showDailyBar) {
      const ds = AppStorage.getDailyStats();
      const pct = Math.min(100, Math.round((ds.count / ds.goal) * 100));
      dailyHtml = `
        <div class="daily-progress-wrap">
          <div class="daily-progress-meta">
            <span>今日已刷：${ds.count} / ${ds.goal} 張${ds.count >= ds.goal ? " 🎉 達標！" : ""}</span>
            <span>${ds.streak > 0 ? `🔥 連續 ${ds.streak} 天` : "開始今日練習"}</span>
          </div>
          <div class="daily-bar-track">
            <div class="daily-bar-fill" style="width:${pct}%"></div>
          </div>
        </div>
      `;
    }

    let topBannerHtml = "";
    if (isExternalJump) {
      topBannerHtml = `
        <div class="back-jump-bar">
          <span>🔗 外部單字預覽${originCard ? `（原卡：${escapeHtml(originCard.word)}）` : ""}</span>
          <button class="btn-back-card" id="btn-return-origin">← 返回原卡</button>
        </div>
      `;
    } else if (ctx.mode === "search-detail") {
      topBannerHtml = `
        <div class="back-jump-bar">
          <span>🔍 搜尋字卡檢視</span>
          <button class="btn-back-card" id="btn-return-search">← 返回搜尋</button>
        </div>
      `;
    } else if (ctx.mode === "catalog-detail") {
      topBannerHtml = `
        <div class="back-jump-bar">
          <span>📂 分類字卡檢視</span>
          <button class="btn-back-card" id="btn-return-catalog">← 返回分類</button>
        </div>
      `;
    }

    const topBarHtml = !isExternalJump && ctx.mode !== "search-detail" && ctx.mode !== "catalog-detail"
      ? `
        <div class="deck-topbar">
          <span class="deck-progress">${escapeHtml(progressText || "")}</span>
          ${
            isPendingCard
              ? `<span class="pending-banner">📌 待處理單字（剩餘 ${pendingCount}）</span>`
              : `<span class="deck-progress">← 已學會 ｜ 學習中 →</span>`
          }
        </div>
      `
      : "";

    const exampleEnHtml = renderExampleHtml(card.exampleEn, card.word);

    const familyBtnLabel =
      familyGroup.phrases.length > 0 && familyGroup.meanings.length > 1
        ? `📚 義項與片語 (${familyGroup.all.length})`
        : familyGroup.phrases.length > 0
        ? `🔗 相關片語 (${familyGroup.all.length})`
        : `📚 其他意思 (${familyGroup.meanings.length - 1})`;

    const enterCls = ui.animateNextCard ? "card-enter" : "";
    ui.animateNextCard = false;

    return `
      ${dailyHtml}
      ${topBannerHtml}
      ${topBarHtml}
      <div class="card-stage">
        <div class="card-wrapper" id="card-wrapper">
          ${hasStackUnderlay ? `<div class="card-stack-underlay-2"></div><div class="card-stack-underlay"></div>` : ""}
          <div class="flashcard ${ui.isFlipped ? "flipped" : ""} ${enterCls}" id="flashcard">
            <div class="swipe-stamp learned" id="stamp-learned">已學會 ✓</div>
            <div class="swipe-stamp learning" id="stamp-learning">學習中 ↻</div>

            <div class="card-inner">
              <!-- FRONT FACE -->
              <div class="card-face card-front" data-flip-zone="true">
                <div class="card-top-row" data-flip-zone="true">
                  <div class="card-top-left">
                    <button class="memo-trigger-btn ${memo || memImg ? "has-memo" : ""}" data-action="open-memo">
                      📝 ${memo || memImg ? "便條／圖" : "便條"}
                    </button>
                    ${customBadge}
                    ${phraseBadge}
                    ${statusPill}
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;">
                    ${card.isCustom ? `<button class="custom-gear-btn" data-action="edit-custom" title="編輯或刪除自建字卡">⚙️</button>` : ""}
                    ${levelBadgeHtml(card.level)}
                  </div>
                </div>

                <div class="card-front-body" data-flip-zone="true">
                  <div class="word-row">
                    <span class="headword" style="${card.word.length > 14 ? "font-size:26px;" : ""}">${escapeHtml(card.word)}</span>
                    <button class="speak-btn" data-action="speak-word" title="朗讀 (S)">🔊</button>
                  </div>

                  <div class="front-example-section">
                    ${
                      ui.exampleRevealed
                        ? `
                          <div class="example-box">
                            <div class="example-en-row">
                              <div class="example-en">${exampleEnHtml}</div>
                              <button class="speak-btn small" data-action="speak-example" title="朗讀例句">🔊</button>
                            </div>
                          </div>
                          <button class="btn-reveal-example" data-action="toggle-example">隱藏例句</button>
                        `
                        : `<button class="btn-reveal-example" data-action="toggle-example">💡 點擊顯示例句提示</button>`
                    }
                  </div>
                </div>

                <div class="card-flip-footer" data-flip-zone="true">
                  點擊空白處翻面 · 長按文字可選取複製
                </div>
              </div>

              <!-- BACK FACE -->
              <div class="card-face card-back" data-flip-zone="true">
                <div class="card-top-row" data-flip-zone="true">
                  <div class="card-top-left">
                    <button class="memo-trigger-btn ${memo || memImg ? "has-memo" : ""}" data-action="open-memo">
                      📝 ${memo || memImg ? "編輯便條" : "便條"}
                    </button>
                    ${customBadge}
                    ${phraseBadge}
                    ${statusPill}
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;">
                    ${card.isCustom ? `<button class="custom-gear-btn" data-action="edit-custom" title="編輯或刪除自建字卡">⚙️</button>` : ""}
                    ${levelBadgeHtml(card.level)}
                  </div>
                </div>

                <div class="card-back-body" data-flip-zone="true">
                  <div class="back-headword-row">
                    <span class="back-headword">${escapeHtml(card.word)}</span>
                    <span class="pos-tag">${escapeHtml(card.pos)}</span>
                    <button class="speak-btn small" data-action="speak-word" title="朗讀">🔊</button>
                  </div>

                  <div class="meaning-row">
                    <span class="zh-meaning">${escapeHtml(card.zh)}</span>
                    ${
                      hasFamilyOthers
                        ? `<button class="polysemy-btn" data-action="open-family" title="查看同字族的其他意思與相關片語">${familyBtnLabel}</button>`
                        : ""
                    }
                  </div>

                  ${
                    card.literalHint
                      ? `<div class="literal-hint-box">💡 ${escapeHtml(card.literalHint)}</div>`
                      : ""
                  }

                  <div class="example-box">
                    <div class="example-en-row">
                      <div class="example-en">${exampleEnHtml}</div>
                      <button class="speak-btn small" data-action="speak-example" title="朗讀例句">🔊</button>
                    </div>
                    <div class="example-zh">${escapeHtml(card.exampleZh)}</div>
                  </div>

                  ${
                    memImg
                      ? `
                        <div class="card-memory-img-wrap">
                          <img src="${memImg}" alt="記憶圖片" class="card-memory-img" />
                        </div>
                      `
                      : ""
                  }

                  ${
                    memo
                      ? `<div class="memo-preview-box"><span class="memo-preview-icon">📝</span><span class="memo-preview-text">${escapeHtml(memo.text)}</span></div>`
                      : ""
                  }
                </div>

                <div class="card-flip-footer" data-flip-zone="true">
                  點擊空白處翻回正面 · 點底線字查意思
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="swipe-controls">
        <button class="ctrl-btn learned" id="btn-swipe-left">← 已學會</button>
        <button class="ctrl-btn undo" id="btn-undo" title="復原上一次分類 (Z)" ${AppStorage.canUndo() ? "" : "disabled"}>↩</button>
        <button class="ctrl-btn learning" id="btn-swipe-right">學習中 →</button>
      </div>
    `;
  }

  function bindCardInteractions(ctx) {
    const { card, mode, isExternalJump, onClassify } = ctx;
    const flashcardEl = document.getElementById("flashcard");
    const stampLearned = document.getElementById("stamp-learned");
    const stampLearning = document.getElementById("stamp-learning");

    if (!flashcardEl) return;

    const btnReturnOrigin = document.getElementById("btn-return-origin");
    if (btnReturnOrigin) {
      btnReturnOrigin.addEventListener("click", () => {
        ui.externalJumpCardId = null;
        resetCardState(true);
        render();
      });
    }

    const btnReturnSearch = document.getElementById("btn-return-search");
    if (btnReturnSearch) {
      btnReturnSearch.addEventListener("click", () => {
        ui.searchDetailCardId = null;
        clearLoopState();
        resetCardState(true);
        render();
      });
    }

    const btnReturnCatalog = document.getElementById("btn-return-catalog");
    if (btnReturnCatalog) {
      btnReturnCatalog.addEventListener("click", () => {
        ui.catalogDetailCardId = null;
        clearLoopState();
        resetCardState(true);
        render();
      });
    }

    const btnLeft = document.getElementById("btn-swipe-left");
    const btnRight = document.getElementById("btn-swipe-right");
    const btnUndo = document.getElementById("btn-undo");

    function animateSwipeOut(direction) {
      vibrateTap(12);
      const st = AppStorage.getState();
      if (st.effectsEnabled && window.EffectsEngine) {
        if (direction === "learned") EffectsEngine.playLearned();
        else EffectsEngine.playLearning();
      }
      const prevDaily = AppStorage.getDailyStats().count;
      const targetX = direction === "learned" ? -420 : 420;
      const rot = direction === "learned" ? -16 : 16;
      flashcardEl.style.transition = "transform 0.25s ease-out, opacity 0.25s ease-out";
      flashcardEl.style.transform = `translateX(${targetX}px) rotate(${rot}deg)`;
      flashcardEl.style.opacity = "0";
      setTimeout(() => {
        onClassify(direction);
        const nextDaily = AppStorage.getDailyStats();
        if (st.effectsEnabled && window.EffectsEngine && prevDaily < nextDaily.goal && nextDaily.count >= nextDaily.goal) {
          EffectsEngine.playGoalReached();
          showToast(`🎉 恭喜達成今日目標 ${nextDaily.goal} 張！`);
        }
      }, 210);
    }

    function performUndo() {
      const undone = AppStorage.undoLastStatus();
      if (!undone) return;
      const restoredId = undone.cardId;
      const meta = undone.meta || {};
      const st = AppStorage.getState();

      if (ui.tab === "home") {
        // If card was NOT restored into pendingQueue (which already sits at index 0), put it at index 0 of homeDeckIds
        if (!st.pendingQueue.includes(restoredId)) {
          ui.homeDeckIds = [restoredId, ...ui.homeDeckIds.filter((id) => id !== restoredId)];
        }
      } else if (ui.tab === "learning" || ui.tab === "learned" || ui.tab === "memo") {
        const libType = ui.tab;
        const baseList =
          libType === "learning"
            ? st.learningOrder
            : libType === "learned"
            ? st.learnedOrder
            : AppStorage.getAllMemos().map((m) => m.cardId);

        if (ui.studyShuffle[libType]) {
          // Ensure restored card is placed right back at its previous shuffle slot so it appears immediately
          const prevIdx = typeof meta.prevIndex === "number" ? meta.prevIndex : ui.studyIndex[libType];
          const filtered = ui.shuffledStudyIds[libType].filter((id) => id !== restoredId);
          const safeIdx = Math.max(0, Math.min(prevIdx, filtered.length));
          filtered.splice(safeIdx, 0, restoredId);
          ui.shuffledStudyIds[libType] = filtered;
          ui.studyIndex[libType] = safeIdx;
        } else {
          const foundIdx = baseList.indexOf(restoredId);
          if (foundIdx >= 0) {
            ui.studyIndex[libType] = foundIdx;
          } else if (typeof meta.prevIndex === "number") {
            ui.studyIndex[libType] = Math.max(0, meta.prevIndex);
          }
        }
      }

      clearLoopState();
      resetCardState(true);
      showToast("已復原上一次操作");
      render();
    }

    function flipCard() {
      ui.isFlipped = !ui.isFlipped;
      flashcardEl.classList.toggle("flipped", ui.isFlipped);
    }

    // Register keyboard shortcut hooks for the active card
    ui.activeCardActions = {
      swipeLeft: () => animateSwipeOut("learned"),
      swipeRight: () => animateSwipeOut("learning"),
      flip: flipCard,
      toggleExample: () => {
        ui.exampleRevealed = !ui.exampleRevealed;
        ui.animateNextCard = false;
        render();
      },
      speak: () => speakText(card.word),
      undo: performUndo
    };

    if (btnLeft) btnLeft.addEventListener("click", () => animateSwipeOut("learned"));
    if (btnRight) btnRight.addEventListener("click", () => animateSwipeOut("learning"));
    if (btnUndo) btnUndo.addEventListener("click", performUndo);

    // Swipe gesture handling (works smoothly anywhere on card including example sentences & underlined words)
    let startX = 0;
    let startY = 0;
    let currentX = 0;
    let isDragging = false;
    let pointerActive = false;
    let suppressNextClick = false;

    flashcardEl.addEventListener("click", (e) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        e.stopPropagation();
        return;
      }
      const selection = window.getSelection ? window.getSelection().toString() : "";
      if (selection && selection.trim().length > 0) return;

      const vocabLink = e.target.closest(".vocab-link");
      if (vocabLink) {
        e.stopPropagation();
        const token = vocabLink.dataset.token;
        const base = vocabLink.dataset.base;
        const inFamilyLoop = ui.familyQueue.length > 0;
        const canJumpExternal =
          (mode === "study" || mode === "search-detail" || mode === "catalog-detail") &&
          !isExternalJump &&
          !inFamilyLoop;
        openWordPreviewModal(token, base, canJumpExternal);
        return;
      }

      const actionEl = e.target.closest("[data-action]");
      if (actionEl) {
        e.stopPropagation();
        const action = actionEl.dataset.action;
        if (action === "speak-word") {
          speakText(card.word);
        } else if (action === "speak-example") {
          speakText(card.exampleEn);
        } else if (action === "toggle-example") {
          ui.exampleRevealed = !ui.exampleRevealed;
          ui.animateNextCard = false;
          render();
        } else if (action === "open-memo") {
          openMemoEditorModal(card);
        } else if (action === "edit-custom") {
          openEditCustomCardModal(card);
        } else if (action === "open-family") {
          const canSwitchFamily =
            (mode === "study" || mode === "search-detail" || mode === "catalog-detail") && !isExternalJump;
          openFamilyModal(card, canSwitchFamily);
        }
        return;
      }

      if (e.target.closest("[data-flip-zone]") && !e.target.closest("button")) {
        flipCard();
      }
    });

    flashcardEl.addEventListener("pointerdown", (e) => {
      // Only ignore drags starting directly on dedicated buttons; allow swiping over example text & underlined words!
      if (e.target.closest("button")) return;
      pointerActive = true;
      isDragging = false;
      suppressNextClick = false;
      startX = e.clientX;
      startY = e.clientY;
      currentX = 0;
      // Always clear any leftover inline transition from a previous snap-back!
      flashcardEl.style.transition = "";
    });

    flashcardEl.addEventListener("pointermove", (e) => {
      if (!pointerActive) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (!isDragging) {
        if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          isDragging = true;
          suppressNextClick = true;
          flashcardEl.classList.add("dragging");
          flashcardEl.style.transition = "none";
          if (flashcardEl.setPointerCapture) {
            try { flashcardEl.setPointerCapture(e.pointerId); } catch {}
          }
        } else if (Math.abs(dy) > 18) {
          pointerActive = false;
          return;
        } else {
          return;
        }
      }

      currentX = dx;
      const rot = dx * 0.045;
      flashcardEl.style.transform = `translateX(${dx}px) rotate(${rot}deg)`;

      const progress = Math.min(Math.abs(dx) / 90, 1);
      if (dx < 0) {
        stampLearned.style.opacity = String(progress);
        stampLearning.style.opacity = "0";
      } else {
        stampLearning.style.opacity = String(progress);
        stampLearned.style.opacity = "0";
      }
    });

    function endDrag(e) {
      if (!pointerActive) return;
      pointerActive = false;
      if (e && flashcardEl.releasePointerCapture) {
        try { flashcardEl.releasePointerCapture(e.pointerId); } catch {}
      }
      if (!isDragging) {
        flashcardEl.style.transition = "";
        return;
      }
      isDragging = false;
      flashcardEl.classList.remove("dragging");

      const threshold = 85;
      if (currentX < -threshold) {
        animateSwipeOut("learned");
      } else if (currentX > threshold) {
        animateSwipeOut("learning");
      } else {
        flashcardEl.style.transition = "transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)";
        flashcardEl.style.transform = "";
        stampLearned.style.opacity = "0";
        stampLearning.style.opacity = "0";
        setTimeout(() => {
          if (!isDragging) flashcardEl.style.transition = "";
        }, 230);
      }
    }

    flashcardEl.addEventListener("pointerup", endDrag);
    flashcardEl.addEventListener("pointercancel", endDrag);
  }

  // ---------------------------------------------------------------------------
  // Views: Home (Deck + Category Catalog) / Libraries / Search
  // ---------------------------------------------------------------------------
  function buildHomeSubTabBar() {
    return `
      <div class="home-subtab-bar">
        <div class="mode-switch">
          <button class="mode-btn ${ui.homeSubTab === "deck" ? "active" : ""}" data-home-subtab="deck">🃏 刷卡分類</button>
          <button class="mode-btn ${ui.homeSubTab === "catalog" ? "active" : ""}" data-home-subtab="catalog">📂 字庫總覽</button>
        </div>
      </div>
    `;
  }

  function bindHomeSubTabBar() {
    mainEl.querySelectorAll("[data-home-subtab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.homeSubTab = btn.dataset.homeSubtab;
        ui.catalogCategory = null;
        ui.catalogDetailCardId = null;
        clearLoopState();
        resetCardState(true);
        render();
      });
    });
  }

  function getCatalogCards(catKey) {
    if (catKey === "custom") return ALL_CARDS.filter((c) => c.isCustom);
    if (catKey === "phrase_a" || catKey === "phrase_b" || catKey === "phrase_c") {
      return ALL_CARDS.filter((c) => !c.isCustom && c.category === catKey);
    }
    if (catKey && catKey.startsWith("lv")) {
      const lv = Number(catKey.slice(2));
      return ALL_CARDS.filter((c) => !c.isCustom && !c.isPhrase && c.level === lv);
    }
    return [];
  }

  function getCatalogTitle(catKey) {
    if (catKey === "custom") return "✨ 我的自建單字";
    if (catKey === "phrase_a") return "🔗 片語 A（動詞片語）";
    if (catKey === "phrase_b") return "💬 片語 B（口說慣用語）";
    if (catKey === "phrase_c") return "🎓 片語 C（學術搭配）";
    if (catKey && catKey.startsWith("lv")) return `Level ${catKey.slice(2)}`;
    return catKey;
  }

  function renderHomeCatalog() {
    const subTabHtml = buildHomeSubTabBar();
    const st = AppStorage.getState();

    // Viewing a specific card opened from a category
    if (ui.catalogDetailCardId) {
      const originCard = VocabIndex.getCard(ui.catalogDetailCardId);
      if (!originCard) {
        ui.catalogDetailCardId = null;
        renderHomeCatalog();
        return;
      }
      const isExternalJump = Boolean(ui.externalJumpCardId);
      const activeCard = isExternalJump
        ? VocabIndex.getCard(ui.externalJumpCardId)
        : ui.familyCurrentId
        ? VocabIndex.getCard(ui.familyCurrentId)
        : originCard;

      const ctx = {
        mode: "catalog-detail",
        card: activeCard,
        isExternalJump,
        originCard,
        progressText: "",
        isPendingCard: false,
        pendingCount: 0,
        hasStackUnderlay: ui.familyQueue.length > 1,
        showDailyBar: false,
        onClassify: (direction) => {
          AppStorage.setCardStatus(activeCard.id, direction, true);
          if (isExternalJump) {
            showToast(
              `已將「${activeCard.word}」加入【${direction === "learned" ? "已學會" : "學習中"}】，返回原卡`
            );
            ui.externalJumpCardId = null;
            resetCardState(true);
            render();
            return;
          }
          if (ui.familyQueue.length > 0) {
            const hasMore = consumeFromFamilyQueue(activeCard.id);
            if (hasMore) {
              const nextCard = VocabIndex.getCard(ui.familyCurrentId);
              showToast(`已分類「${activeCard.word}」→ 下一張：${nextCard.word}`);
              resetCardState(true);
              render();
              return;
            }
          }
          ui.catalogDetailCardId = null;
          clearLoopState();
          resetCardState(true);
          showToast(
            `已加入【${direction === "learned" ? "已學會" : "學習中"}】：${activeCard.word}`
          );
          render();
        }
      };

      mainEl.innerHTML = buildFlashcardHtml(ctx);
      bindCardInteractions(ctx);
      return;
    }

    ui.activeCardActions = null;

    // Inside a specific category folder
    if (ui.catalogCategory) {
      const catCards = getCatalogCards(ui.catalogCategory);
      const { exact, fuzzy } = FuzzySearch.searchCards(catCards, ui.catalogQuery, { getMemoText });

      const renderRow = (c, fuzzyReason) => {
        const memoText = getMemoText(c.id);
        const hasImg = Boolean(ImageDB.getCachedImage(c.id));
        return `
          <div class="word-list-item" data-cat-card="${c.id}">
            <div class="word-item-main">
              <div class="word-item-top">
                <span class="word-item-en">${escapeHtml(c.word)}</span>
                <span class="pos-tag">${escapeHtml(c.pos)}</span>
                ${levelBadgeHtml(c.level)}
                ${formatCustomBadge(c)}
                ${formatPhraseBadge(c)}
                ${formatStatusBadge(c.id)}
                ${memoText ? `<span title="有備忘錄">📝</span>` : ""}
                ${hasImg ? `<span title="有記憶圖片">🖼️</span>` : ""}
                ${fuzzyReason ? `<span class="fuzzy-reason-tag">${escapeHtml(fuzzyReason)}</span>` : ""}
              </div>
              <div class="word-item-zh">${escapeHtml(c.zh)}</div>
            </div>
            <div class="word-item-actions">
              <button class="speak-btn small" data-cat-speak="${escapeHtml(c.word)}" title="發音">🔊</button>
              ${c.isCustom ? `<button class="custom-gear-btn" data-cat-edit="${c.id}" title="編輯或刪除自建卡">⚙️</button>` : ""}
            </div>
          </div>
        `;
      };

      let listHtml = "";
      if (catCards.length === 0) {
        listHtml = `
          <div class="empty-state">
            <div class="empty-icon">✨</div>
            <div class="empty-title">這個分類目前還沒有單字卡</div>
            <div class="empty-desc">點擊右上角「＋」即可新增你的專屬單字卡或片語！</div>
          </div>
        `;
      } else if (exact.length === 0 && fuzzy.length === 0) {
        listHtml = `
          <div class="empty-state">
            <div class="empty-icon">🔎</div>
            <div class="empty-title">此分類找不到「${escapeHtml(ui.catalogQuery)}」</div>
          </div>
        `;
      } else {
        const shownExact = exact.slice(0, ui.listLimit);
        const remaining = exact.length - shownExact.length;
        const exactHtml = shownExact.map((c) => renderRow(c, null)).join("");
        const moreBtnHtml =
          remaining > 0
            ? `<button class="btn-load-more" id="btn-cat-load-more">顯示更多（還有 ${remaining} 張）</button>`
            : "";
        const fuzzyHtml = fuzzy.length
          ? `<div class="search-section-header">💡 相近搜尋結果</div>` +
            fuzzy.map((f) => renderRow(f.card, f.reason)).join("")
          : "";
        listHtml = `<div class="word-list">${exactHtml}${moreBtnHtml}${fuzzyHtml}</div>`;
      }

      mainEl.innerHTML = `
        ${subTabHtml}
        <div class="back-jump-bar" style="margin-top:4px;">
          <span>${getCatalogTitle(ui.catalogCategory)}（共 ${catCards.length} 張）</span>
          <button class="btn-back-card" id="btn-cat-back">← 全部書架</button>
        </div>
        <div class="search-bar-wrap" style="padding:8px 14px;">
          <div class="search-input-box" style="height:38px;">
            <span>🔍</span>
            <input id="cat-search-input" class="search-input" type="text" placeholder="篩選本分類單字、中文或同音..." value="${escapeHtml(ui.catalogQuery)}" />
            ${ui.catalogQuery ? `<button id="cat-search-clear" class="search-clear" aria-label="清除">✕</button>` : ""}
          </div>
        </div>
        ${listHtml}
      `;

      bindHomeSubTabBar();
      document.getElementById("btn-cat-back").addEventListener("click", () => {
        ui.catalogCategory = null;
        ui.catalogQuery = "";
        ui.listLimit = 60;
        render();
      });

      const moreBtn = document.getElementById("btn-cat-load-more");
      if (moreBtn) {
        moreBtn.addEventListener("click", () => {
          ui.listLimit += 80;
          renderHomeCatalog();
        });
      }

      const catInput = document.getElementById("cat-search-input");
      if (catInput) {
        catInput.addEventListener("input", (e) => {
          ui.catalogQuery = e.target.value;
          ui.listLimit = 60;
          const pos = e.target.selectionStart;
          renderHomeCatalog();
          const fresh = document.getElementById("cat-search-input");
          if (fresh) {
            fresh.focus();
            fresh.setSelectionRange(pos, pos);
          }
        });
      }
      const catClear = document.getElementById("cat-search-clear");
      if (catClear) {
        catClear.addEventListener("click", () => {
          ui.catalogQuery = "";
          ui.listLimit = 60;
          renderHomeCatalog();
        });
      }

      mainEl.querySelectorAll("[data-cat-speak]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          speakText(btn.dataset.catSpeak);
        });
      });

      mainEl.querySelectorAll("[data-cat-edit]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const c = VocabIndex.getCard(btn.dataset.catEdit);
          if (c) openEditCustomCardModal(c);
        });
      });

      mainEl.querySelectorAll("[data-cat-card]").forEach((row) => {
        row.addEventListener("click", () => {
          ui.catalogDetailCardId = row.dataset.catCard;
          clearLoopState();
          resetCardState(true);
          render();
        });
      });
      return;
    }

    // Category Shelf Grid: Custom + Phrase A/B/C + Lv.1..Lv.20
    const categories = [
      { key: "custom", badge: `<span class="custom-badge">✨ 自建</span>`, title: "我的自建單字與片語", wide: true },
      { key: "phrase_a", badge: `<span class="phrase-badge">片語 A</span>`, title: "核心動詞片語", wide: false },
      { key: "phrase_b", badge: `<span class="phrase-badge">片語 B</span>`, title: "口說高分慣用語", wide: false },
      { key: "phrase_c", badge: `<span class="phrase-badge">片語 C</span>`, title: "寫作閱讀學術搭配", wide: true }
    ];
    for (let lv = 1; lv <= 20; lv++) {
      const bandHint = lv <= 6 ? "5.0–6.0" : lv <= 12 ? "6.0–7.0" : lv <= 18 ? "7.0–8.0" : "8.0–9.0";
      categories.push({
        key: `lv${lv}`,
        badge: levelBadgeHtml(lv),
        title: `Level ${lv} (${bandHint})`,
        wide: false
      });
    }

    const gridHtml = categories
      .map((cat) => {
        const cards = getCatalogCards(cat.key);
        const learnedCount = cards.filter((c) => st.status[c.id] === "learned").length;
        const pct = cards.length ? Math.round((learnedCount / cards.length) * 100) : 0;
        return `
          <div class="catalog-card ${cat.wide ? "wide" : ""}" data-open-cat="${cat.key}">
            <div class="catalog-card-top">
              ${cat.badge}
              <span class="catalog-card-meta">${cards.length} 張</span>
            </div>
            <div class="catalog-card-title">${cat.title}</div>
            <div class="catalog-card-meta">已學會 ${learnedCount} / ${cards.length}（${pct}%）</div>
            <div class="catalog-bar-track">
              <div class="catalog-bar-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join("");

    mainEl.innerHTML = `${subTabHtml}<div class="catalog-grid">${gridHtml}</div>`;
    bindHomeSubTabBar();

    mainEl.querySelectorAll("[data-open-cat]").forEach((el) => {
      el.addEventListener("click", () => {
        ui.catalogCategory = el.dataset.openCat;
        ui.catalogQuery = "";
        ui.listLimit = 60;
        render();
      });
    });
  }

  function renderHome() {
    if (ui.homeSubTab === "catalog") {
      renderHomeCatalog();
      return;
    }

    const st = AppStorage.getState();
    const queue = getHomeQueue();
    const subTabHtml = buildHomeSubTabBar();

    if (queue.length === 0) {
      ui.activeCardActions = null;
      mainEl.innerHTML = `
        ${subTabHtml}
        <div class="empty-state">
          <div class="empty-icon">🎉</div>
          <div class="empty-title">目前勾選條件的單字都分類完畢！</div>
          <div class="empty-desc">
            你可以切換到上方「📂 字庫總覽」、底部單字庫複習，或按右上角 ⚙️ 調整出題來源，或按 ＋ 自建新單字！
          </div>
          <button class="btn-primary" id="btn-open-levels-empty">調整出題設定</button>
        </div>
      `;
      bindHomeSubTabBar();
      document.getElementById("btn-open-levels-empty").addEventListener("click", openSettingsModal);
      return;
    }

    const currentId = queue[0];
    const card = VocabIndex.getCard(currentId);
    const isPendingCard = st.pendingQueue.includes(currentId);

    const ctx = {
      mode: "home",
      card,
      isExternalJump: false,
      originCard: null,
      progressText: `待分類：${queue.length} 張`,
      isPendingCard,
      pendingCount: st.pendingQueue.length,
      hasStackUnderlay: queue.length > 1,
      showDailyBar: true,
      onClassify: (direction) => {
        AppStorage.setCardStatus(card.id, direction, true);
        resetCardState(true);
        showToast(direction === "learned" ? `已加入【已學會】：${card.word}` : `已加入【學習中】：${card.word}`);
        render();
      }
    };

    mainEl.innerHTML = subTabHtml + buildFlashcardHtml(ctx);
    bindHomeSubTabBar();
    bindCardInteractions(ctx);
  }

  function renderLibrary(libType) {
    const st = AppStorage.getState();
    let baseListIds = [];
    if (libType === "learning") {
      baseListIds = st.learningOrder;
    } else if (libType === "learned") {
      baseListIds = st.learnedOrder;
    } else if (libType === "memo") {
      baseListIds = AppStorage.getAllMemos().map((m) => m.cardId);
    }

    const mode = ui.libraryMode[libType];

    let exactCards = baseListIds.map((id) => VocabIndex.getCard(id)).filter(Boolean);
    let fuzzyHits = [];
    if (libType === "memo" && ui.memoSearchQuery.trim()) {
      const res = FuzzySearch.searchCards(exactCards, ui.memoSearchQuery, { getMemoText });
      exactCards = res.exact;
      fuzzyHits = res.fuzzy;
    }

    const orderedStudyIds = [...exactCards.map((c) => c.id), ...fuzzyHits.map((f) => f.card.id)];
    let studyIds = orderedStudyIds;
    if (ui.studyShuffle[libType]) {
      // Keep valid shuffled subset synchronized with current list
      const validSet = new Set(orderedStudyIds);
      ui.shuffledStudyIds[libType] = ui.shuffledStudyIds[libType].filter((id) => validSet.has(id));
      orderedStudyIds.forEach((id) => {
        if (!ui.shuffledStudyIds[libType].includes(id)) {
          ui.shuffledStudyIds[libType].push(id);
        }
      });
      studyIds = ui.shuffledStudyIds[libType];
    }

    const toolbarHtml = `
      <div class="library-toolbar">
        <div class="mode-switch">
          <button class="mode-btn ${mode === "list" ? "active" : ""}" data-lib-mode="list">📋 清單 (${orderedStudyIds.length})</button>
          <button class="mode-btn ${mode === "study" ? "active" : ""}" data-lib-mode="study">🃏 背單字模式</button>
        </div>
        ${
          mode === "study"
            ? `<button class="shuffle-pill ${ui.studyShuffle[libType] ? "active" : ""}" id="btn-toggle-shuffle">🔀 ${ui.studyShuffle[libType] ? "已洗牌" : "順序"}</button>`
            : `<span style="font-size:11px;color:var(--text-muted);">${libType === "memo" ? "最新筆記在最上" : "最新加入在最上"}</span>`
        }
      </div>
    `;

    const memoSearchBarHtml =
      libType === "memo" && mode === "list"
        ? `
          <div class="search-bar-wrap">
            <div class="search-input-box">
              <span>🔍</span>
              <input id="memo-search-input" class="search-input" type="text" placeholder="搜尋備忘錄關鍵字、諧音（如阿濁斯）或英文..." value="${escapeHtml(ui.memoSearchQuery)}" />
              ${ui.memoSearchQuery ? `<button id="memo-search-clear" class="search-clear" aria-label="清除">✕</button>` : ""}
            </div>
          </div>
        `
        : "";

    if (baseListIds.length === 0) {
      ui.activeCardActions = null;
      const emptyMeta = {
        learning: { icon: "📖", title: "學習中單字庫目前是空的", desc: "回到「主頁」向右滑動單字卡，將不熟的字加入這裡！" },
        learned: { icon: "✅", title: "已學會單字庫目前是空的", desc: "回到「主頁」向左滑動單字卡，將已經會的字加入這裡！" },
        memo: { icon: "📝", title: "備忘錄單字庫目前是空的", desc: "在任一張單字卡左上角點擊「📝 便條」記下聯想、諧音或圖片，就會自動出現在這裡！" }
      }[libType];

      mainEl.innerHTML = `
        ${toolbarHtml}
        <div class="empty-state">
          <div class="empty-icon">${emptyMeta.icon}</div>
          <div class="empty-title">${emptyMeta.title}</div>
          <div class="empty-desc">${emptyMeta.desc}</div>
        </div>
      `;
      bindLibraryToolbar(libType, orderedStudyIds);
      return;
    }

    if (mode === "list") {
      ui.activeCardActions = null;
      const renderRow = (c, fuzzyReason) => {
        const memoText = getMemoText(c.id);
        const hasImg = Boolean(ImageDB.getCachedImage(c.id));
        const showQuickMove = libType === "learning" || libType === "learned";
        const targetLabel = libType === "learning" ? "→ 已學會" : "→ 學習中";
        const targetCls = libType === "learning" ? "to-learned" : "to-learning";
        return `
          <div class="word-list-item" data-open-study-id="${c.id}">
            <div class="word-item-main">
              <div class="word-item-top">
                <span class="word-item-en">${escapeHtml(c.word)}</span>
                <span class="pos-tag">${escapeHtml(c.pos)}</span>
                ${levelBadgeHtml(c.level)}
                ${formatCustomBadge(c)}
                ${formatPhraseBadge(c)}
                ${libType === "memo" ? formatStatusBadge(c.id) : memoText ? `<span title="有備忘錄">📝</span>` : ""}
                ${hasImg ? `<span title="有記憶圖片">🖼️</span>` : ""}
                ${fuzzyReason ? `<span class="fuzzy-reason-tag">${escapeHtml(fuzzyReason)}</span>` : ""}
              </div>
              <div class="word-item-zh">${escapeHtml(c.zh)}</div>
              ${libType === "memo" && memoText ? `<div class="memo-snippet-line">📝 ${escapeHtml(memoText)}</div>` : ""}
            </div>
            <div class="word-item-actions">
              <button class="speak-btn small" data-list-speak="${escapeHtml(c.word)}" title="發音">🔊</button>
              ${showQuickMove ? `<button class="mini-move-btn ${targetCls}" data-move-id="${c.id}">${targetLabel}</button>` : ""}
            </div>
          </div>
        `;
      };

      let listBodyHtml = "";
      if (exactCards.length === 0 && fuzzyHits.length === 0) {
        listBodyHtml = `
          <div class="empty-state">
            <div class="empty-icon">🔎</div>
            <div class="empty-title">備忘錄中找不到「${escapeHtml(ui.memoSearchQuery)}」</div>
            <div class="empty-desc">試試其他關鍵字、同音字或清除搜尋條件。</div>
          </div>
        `;
      } else {
        const exactHtml = exactCards.map((c) => renderRow(c, null)).join("");
        const fuzzyHtml = fuzzyHits.length
          ? `<div class="search-section-header">💡 相近搜尋結果（拼字相近／同音近音）</div>` +
            fuzzyHits.map((f) => renderRow(f.card, f.reason)).join("")
          : "";
        listBodyHtml = `<div class="word-list">${exactHtml}${fuzzyHtml}</div>`;
      }

      mainEl.innerHTML = `${toolbarHtml}${memoSearchBarHtml}${listBodyHtml}`;
      bindLibraryToolbar(libType, orderedStudyIds);

      const memoInput = document.getElementById("memo-search-input");
      if (memoInput) {
        memoInput.addEventListener("input", (e) => {
          ui.memoSearchQuery = e.target.value;
          const pos = e.target.selectionStart;
          renderLibrary("memo");
          const fresh = document.getElementById("memo-search-input");
          if (fresh) {
            fresh.focus();
            fresh.setSelectionRange(pos, pos);
          }
        });
      }
      const memoClear = document.getElementById("memo-search-clear");
      if (memoClear) {
        memoClear.addEventListener("click", () => {
          ui.memoSearchQuery = "";
          renderLibrary("memo");
        });
      }

      mainEl.querySelectorAll("[data-list-speak]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          speakText(btn.dataset.listSpeak);
        });
      });

      mainEl.querySelectorAll("[data-move-id]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const cid = btn.dataset.moveId;
          const targetStatus = libType === "learning" ? "learned" : "learning";
          AppStorage.setCardStatus(cid, targetStatus, true);
          const card = VocabIndex.getCard(cid);
          showToast(`已移至【${targetStatus === "learned" ? "已學會" : "學習中"}】：${card.word}`);
          render();
        });
      });

      mainEl.querySelectorAll("[data-open-study-id]").forEach((row) => {
        row.addEventListener("click", () => {
          const cid = row.dataset.openStudyId;
          const idx = studyIds.indexOf(cid);
          ui.studyIndex[libType] = idx >= 0 ? idx : 0;
          ui.libraryMode[libType] = "study";
          clearLoopState();
          resetCardState(true);
          render();
        });
      });
      return;
    }

    // Study Mode inside Library
    if (studyIds.length === 0) {
      ui.libraryMode[libType] = "list";
      renderLibrary(libType);
      return;
    }
    if (ui.studyIndex[libType] >= studyIds.length) {
      ui.studyIndex[libType] = 0;
    }

    const originCard = VocabIndex.getCard(studyIds[ui.studyIndex[libType]]);
    const isExternalJump = Boolean(ui.externalJumpCardId);
    const activeCard = isExternalJump
      ? VocabIndex.getCard(ui.externalJumpCardId)
      : ui.familyCurrentId
      ? VocabIndex.getCard(ui.familyCurrentId)
      : originCard;

    const ctx = {
      mode: "study",
      card: activeCard,
      isExternalJump,
      originCard,
      progressText: `複習進度：${ui.studyIndex[libType] + 1} / ${studyIds.length}`,
      isPendingCard: false,
      pendingCount: 0,
      hasStackUnderlay: studyIds.length > 1 && !isExternalJump,
      showDailyBar: false,
      onClassify: (direction) => {
        if (isExternalJump) {
          AppStorage.setCardStatus(activeCard.id, direction, true);
          showToast(
            `已將「${activeCard.word}」加入【${direction === "learned" ? "已學會" : "學習中"}】，返回原卡`
          );
          ui.externalJumpCardId = null;
          resetCardState(true);
          render();
          return;
        }

        if (ui.familyQueue.length > 0) {
          AppStorage.setCardStatus(activeCard.id, direction, true);
          const hasMoreInFamily = consumeFromFamilyQueue(activeCard.id);
          if (hasMoreInFamily) {
            const nextCard = VocabIndex.getCard(ui.familyCurrentId);
            showToast(`已分類「${activeCard.word}」→ 下一張：${nextCard.word}`);
            resetCardState(true);
            render();
            return;
          }
          ui.studyIndex[libType] = (ui.studyIndex[libType] + 1) % Math.max(studyIds.length, 1);
          showToast(`已完成此字族，進到下一張`);
          resetCardState(true);
          render();
          return;
        }

        const studyMeta = { tab: libType, prevIndex: ui.studyIndex[libType] };
        if (libType === "memo") {
          AppStorage.setCardStatus(activeCard.id, direction, true, studyMeta);
          ui.studyIndex.memo = (ui.studyIndex.memo + 1) % studyIds.length;
          showToast(
            direction === "learned"
              ? `已標記【已學會】：${activeCard.word}，下一張`
              : `已標記【學習中】：${activeCard.word}，下一張`
          );
        } else if (direction === libType) {
          // Record nav undo so even same-side swipes can be undone back to this exact card!
          AppStorage.recordNavUndo(activeCard.id, studyMeta);
          ui.studyIndex[libType] = (ui.studyIndex[libType] + 1) % studyIds.length;
          showToast(direction === "learned" ? "保持在【已學會】，下一張" : "繼續留在【學習中】，下一張");
        } else {
          AppStorage.setCardStatus(activeCard.id, direction, true, studyMeta);
          showToast(`已移至【${direction === "learned" ? "已學會" : "學習中"}】：${activeCard.word}`);
        }
        resetCardState(true);
        render();
      }
    };

    mainEl.innerHTML = toolbarHtml + buildFlashcardHtml(ctx);
    bindLibraryToolbar(libType, orderedStudyIds);
    bindCardInteractions(ctx);
  }

  function bindLibraryToolbar(libType, orderedIds) {
    mainEl.querySelectorAll("[data-lib-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.libraryMode[libType] = btn.dataset.libMode;
        clearLoopState();
        resetCardState(true);
        render();
      });
    });

    const shuffleBtn = document.getElementById("btn-toggle-shuffle");
    if (shuffleBtn) {
      shuffleBtn.addEventListener("click", () => {
        ui.studyShuffle[libType] = !ui.studyShuffle[libType];
        if (ui.studyShuffle[libType]) {
          ui.shuffledStudyIds[libType] = shuffle(orderedIds);
          ui.studyIndex[libType] = 0;
          showToast("已切換為隨機洗牌複習");
        } else {
          ui.studyIndex[libType] = 0;
          showToast("已恢復依加入順序複習");
        }
        clearLoopState();
        resetCardState(true);
        render();
      });
    }
  }

  function renderSearch() {
    if (ui.searchDetailCardId) {
      const originCard = VocabIndex.getCard(ui.searchDetailCardId);
      if (!originCard) {
        ui.searchDetailCardId = null;
        renderSearch();
        return;
      }
      const isExternalJump = Boolean(ui.externalJumpCardId);
      const activeCard = isExternalJump
        ? VocabIndex.getCard(ui.externalJumpCardId)
        : ui.familyCurrentId
        ? VocabIndex.getCard(ui.familyCurrentId)
        : originCard;

      const ctx = {
        mode: "search-detail",
        card: activeCard,
        isExternalJump,
        originCard,
        progressText: "",
        isPendingCard: false,
        pendingCount: 0,
        hasStackUnderlay: ui.familyQueue.length > 1,
        showDailyBar: false,
        onClassify: (direction) => {
          AppStorage.setCardStatus(activeCard.id, direction, true);

          if (isExternalJump) {
            showToast(
              `已將「${activeCard.word}」加入【${direction === "learned" ? "已學會" : "學習中"}】，返回原卡`
            );
            ui.externalJumpCardId = null;
            resetCardState(true);
            render();
            return;
          }

          if (ui.familyQueue.length > 0) {
            const hasMoreInFamily = consumeFromFamilyQueue(activeCard.id);
            if (hasMoreInFamily) {
              const nextCard = VocabIndex.getCard(ui.familyCurrentId);
              showToast(`已分類「${activeCard.word}」→ 下一張：${nextCard.word}`);
              resetCardState(true);
              render();
              return;
            }
          }

          ui.searchUndoInfo = {
            cardId: activeCard.id,
            word: activeCard.word,
            direction
          };
          ui.searchDetailCardId = null;
          clearLoopState();
          resetCardState(true);
          showToast(
            `已加入【${direction === "learned" ? "已學會" : "學習中"}】：${activeCard.word}`
          );
          render();
        }
      };

      mainEl.innerHTML = buildFlashcardHtml(ctx);
      bindCardInteractions(ctx);
      return;
    }

    ui.activeCardActions = null;
    const { exact, fuzzy } = FuzzySearch.searchCards(ALL_CARDS, ui.searchQuery, { getMemoText });

    const renderSearchRow = (c, fuzzyReason) => {
      const memoText = getMemoText(c.id);
      const hasImg = Boolean(ImageDB.getCachedImage(c.id));
      return `
        <div class="word-list-item" data-search-card="${c.id}">
          <div class="word-item-main">
            <div class="word-item-top">
              <span class="word-item-en">${escapeHtml(c.word)}</span>
              <span class="pos-tag">${escapeHtml(c.pos)}</span>
              ${levelBadgeHtml(c.level)}
              ${formatCustomBadge(c)}
              ${formatPhraseBadge(c)}
              ${formatStatusBadge(c.id)}
              ${memoText ? `<span title="有備忘錄">📝</span>` : ""}
              ${hasImg ? `<span title="有記憶圖片">🖼️</span>` : ""}
              ${fuzzyReason ? `<span class="fuzzy-reason-tag">${escapeHtml(fuzzyReason)}</span>` : ""}
            </div>
            <div class="word-item-zh">${escapeHtml(c.zh)}</div>
            ${memoText && ui.searchQuery.trim() ? `<div class="memo-snippet-line">📝 ${escapeHtml(memoText)}</div>` : ""}
          </div>
          <div class="word-item-actions">
            <button class="speak-btn small" data-search-speak="${escapeHtml(c.word)}" title="發音">🔊</button>
          </div>
        </div>
      `;
    };

    let listHtml = "";
    if (exact.length === 0 && fuzzy.length === 0) {
      listHtml = `
        <div class="empty-state">
          <div class="empty-icon">🔎</div>
          <div class="empty-title">找不到符合「${escapeHtml(ui.searchQuery)}」的單字</div>
          <div class="empty-desc">你可以按右上角「＋」直接把這個字自建進你的專屬字庫！</div>
        </div>
      `;
    } else {
      const exactShown = exact.slice(0, ui.listLimit);
      const remaining = exact.length - exactShown.length;
      const exactHtml = exactShown.map((c) => renderSearchRow(c, null)).join("");
      const moreBtnHtml =
        remaining > 0
          ? `<button class="btn-load-more" id="btn-search-load-more">顯示更多（共 ${exact.length} 筆，還有 ${remaining} 筆）</button>`
          : "";
      const fuzzyHtml = fuzzy.length
        ? `<div class="search-section-header">💡 相近搜尋結果（拼字相近／同音近音）</div>` +
          fuzzy.map((f) => renderSearchRow(f.card, f.reason)).join("")
        : "";
      listHtml = `<div class="word-list">${exactHtml}${moreBtnHtml}${fuzzyHtml}</div>`;
    }

    const undoBarHtml =
      ui.searchUndoInfo && AppStorage.canUndo()
        ? `
          <div class="search-undo-bar">
            <span>剛將「<strong>${escapeHtml(ui.searchUndoInfo.word)}</strong>」加入【${
              ui.searchUndoInfo.direction === "learned" ? "已學會" : "學習中"
            }】</span>
            <button class="btn-undo-inline" id="btn-search-undo">↩ 復原</button>
          </div>
        `
        : "";

    mainEl.innerHTML = `
      <div class="search-bar-wrap">
        <div class="search-input-box">
          <span>🔍</span>
          <input id="search-input" class="search-input" type="text" placeholder="搜尋英文（可容錯）、片語、中文或備忘錄同音..." value="${escapeHtml(ui.searchQuery)}" />
          ${ui.searchQuery ? `<button id="search-clear" class="search-clear" aria-label="清除">✕</button>` : ""}
        </div>
      </div>
      ${undoBarHtml}
      ${listHtml}
    `;

    const inputEl = document.getElementById("search-input");
    if (inputEl) {
      inputEl.addEventListener("input", (e) => {
        ui.searchQuery = e.target.value;
        ui.listLimit = 60;
        const pos = e.target.selectionStart;
        renderSearch();
        const freshInput = document.getElementById("search-input");
        if (freshInput) {
          freshInput.focus();
          freshInput.setSelectionRange(pos, pos);
        }
      });
    }

    const moreSearchBtn = document.getElementById("btn-search-load-more");
    if (moreSearchBtn) {
      moreSearchBtn.addEventListener("click", () => {
        ui.listLimit += 80;
        renderSearch();
      });
    }

    const clearBtn = document.getElementById("search-clear");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        ui.searchQuery = "";
        renderSearch();
      });
    }

    const searchUndoBtn = document.getElementById("btn-search-undo");
    if (searchUndoBtn) {
      searchUndoBtn.addEventListener("click", () => {
        const undone = AppStorage.undoLastStatus();
        ui.searchUndoInfo = null;
        if (undone) showToast("已復原上一次分類");
        render();
      });
    }

    mainEl.querySelectorAll("[data-search-speak]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        speakText(btn.dataset.searchSpeak);
      });
    });

    mainEl.querySelectorAll("[data-search-card]").forEach((row) => {
      row.addEventListener("click", () => {
        ui.searchUndoInfo = null;
        ui.searchDetailCardId = row.dataset.searchCard;
        clearLoopState();
        resetCardState(true);
        render();
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Modals: Preview / Family / Memo+Image / Create Custom Card / Settings+Theme+Backup
  // ---------------------------------------------------------------------------
  let modalBeforeCloseGuard = null;
  let modalImagePasteHandler = null;

  function openModal(html, beforeCloseGuard) {
    modalBeforeCloseGuard = beforeCloseGuard || null;
    modalImagePasteHandler = null;
    modalSheet.innerHTML = html;
    modalBackdrop.classList.remove("hidden");
    modalBackdrop.setAttribute("aria-hidden", "false");
    modalSheet.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => requestCloseModal(false));
    });
    modalSheet.querySelectorAll("[data-force-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => requestCloseModal(true));
    });
  }

  function requestCloseModal(force) {
    if (!force && modalBeforeCloseGuard && !modalBeforeCloseGuard()) {
      return;
    }
    closeModal();
  }

  function closeModal() {
    modalBeforeCloseGuard = null;
    modalImagePasteHandler = null;
    modalBackdrop.classList.add("hidden");
    modalBackdrop.setAttribute("aria-hidden", "true");
    modalSheet.innerHTML = "";
  }

  modalBackdrop.addEventListener("click", (e) => {
    if (e.target === modalBackdrop) requestCloseModal(false);
  });

  modalSheet.addEventListener("paste", (e) => {
    if (!modalImagePasteHandler) return;
    if (e.target && e.target.classList && e.target.classList.contains("img-paste-zone")) return;
    const imgFile = extractImageFromClipboardEvent(e);
    if (imgFile) {
      e.preventDefault();
      modalImagePasteHandler(imgFile);
    }
  });

  // Unified helper for binding compact ＋📌 / ✓ 📌 pending toggle buttons
  function renderMiniPendingBtn(cardId) {
    const isAdded = AppStorage.isPending(cardId);
    return `<button type="button" class="mini-pending-btn ${isAdded ? "added" : ""}" data-toggle-pending="${escapeHtml(cardId)}" title="加入或取消待處理單字">${isAdded ? "✓ 📌" : "＋📌"}</button>`;
  }

  function bindMiniPendingButtons(rootEl) {
    rootEl.querySelectorAll("[data-toggle-pending]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const cid = btn.dataset.togglePending;
        const added = AppStorage.togglePending(cid);
        btn.classList.toggle("added", added);
        btn.textContent = added ? "✓ 📌" : "＋📌";
        syncChrome();
        showToast(added ? "已加入待處理單字" : "取消加入待處理單字");
      });
    });
  }

  function openWordPreviewModal(matchedToken, baseWord, canJumpExternal) {
    const cards = VocabIndex.getCardsByWord(baseWord);
    if (!cards.length) return;
    const primaryCard = cards[0];
    const isInflected = matchedToken.toLowerCase() !== baseWord.toLowerCase();

    const meaningsHtml = cards
      .map(
        (c) => `
          <div class="preview-meaning-item" style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <div style="flex:1;min-width:0;">
              <span class="pos-tag">${escapeHtml(c.pos)}</span>
              ${levelBadgeHtml(c.level)}
              <strong style="margin-left:4px;">${escapeHtml(c.zh)}</strong>
            </div>
            ${renderMiniPendingBtn(c.id)}
          </div>
        `
      )
      .join("");

    openModal(`
      <div class="modal-header">
        <div style="display:flex;align-items:center;gap:8px;">
          <h2 class="modal-title">${escapeHtml(baseWord)}</h2>
          <button class="speak-btn small" id="preview-speak-btn" title="朗讀單字">🔊</button>
        </div>
        <button class="modal-close" data-close-modal aria-label="關閉">✕</button>
      </div>
      <div class="modal-body">
        <div class="${canJumpExternal ? "modal-clickable-card" : ""}" id="preview-card-body">
          ${
            isInflected
              ? `<div class="lemma-note">詞形還原：${escapeHtml(matchedToken)} → 原形 ${escapeHtml(baseWord)}</div>`
              : ""
          }
          ${meaningsHtml}
          ${canJumpExternal ? `<div class="jump-hint">點擊此處查看完整單字卡 →</div>` : ""}
        </div>

        ${
          !canJumpExternal
            ? `<div class="modal-notice">目前不直接跳往外部單字，可點右側「＋📌」加入待處理單字（主頁優先出題）。</div>`
            : ""
        }
      </div>
    `);

    document.getElementById("preview-speak-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      speakText(baseWord);
    });

    bindMiniPendingButtons(modalSheet);

    if (canJumpExternal) {
      document.getElementById("preview-card-body").addEventListener("click", (e) => {
        if (e.target.closest("[data-toggle-pending]")) return;
        closeModal();
        ui.externalJumpCardId = primaryCard.id;
        resetCardState(true);
        render();
      });
    }
  }

  function openFamilyModal(currentCard, canSwitchFamily) {
    const fam = VocabIndex.getFamilyGroup(currentCard);
    const famKey = VocabIndex.getFamilyKey(currentCard);

    const renderItem = (c) => {
      const isCurrent = c.id === currentCard.id;
      const clickable = canSwitchFamily && !isCurrent;
      return `
        <div class="poly-card-item ${isCurrent ? "current" : ""} ${clickable ? "clickable" : ""}" data-family-id="${c.id}">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;min-width:0;">
              <strong>${escapeHtml(c.word)}</strong>
              <span class="pos-tag">${escapeHtml(c.pos)}</span>
              ${formatCustomBadge(c)}
              ${formatPhraseBadge(c)}
            </div>
            <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
              ${!isCurrent ? renderMiniPendingBtn(c.id) : ""}
              ${levelBadgeHtml(c.level)}
            </div>
          </div>
          <div style="font-size:13.5px;font-weight:700;color:var(--text-primary);margin-top:2px;">${escapeHtml(c.zh)}</div>
          <div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(c.exampleEn)}</div>
          ${
            isCurrent
              ? `<div style="font-size:11px;color:var(--primary);font-weight:700;">目前檢視中</div>`
              : clickable
              ? `<div style="font-size:11px;color:var(--accent);font-weight:700;text-align:right;">點擊切換至此卡 →</div>`
              : ""
          }
        </div>
      `;
    };

    const meaningsSection = fam.meanings.length
      ? `<div class="family-section-title">📖 單字意思 (${fam.meanings.length})</div>${fam.meanings.map(renderItem).join("")}`
      : "";
    const phrasesSection = fam.phrases.length
      ? `<div class="family-section-title">🔗 相關片語與用法 (${fam.phrases.length})</div>${fam.phrases.map(renderItem).join("")}`
      : "";

    openModal(`
      <div class="modal-header">
        <h2 class="modal-title">📚「${escapeHtml(famKey)}」字族總覽 (${fam.all.length})</h2>
        <button class="modal-close" data-close-modal aria-label="關閉">✕</button>
      </div>
      <div class="modal-body">
        ${
          !canSwitchFamily
            ? `<div class="modal-notice">目前模式僅供預覽，可點右上角「＋📌」將其他意思或片語加入主頁待處理佇列。</div>`
            : `<div class="modal-notice">可點擊切換各意思與片語（自動串接小輪迴），或點右上角「＋📌」加入待處理。</div>`
        }
        ${meaningsSection}
        ${phrasesSection}
      </div>
    `);

    bindMiniPendingButtons(modalSheet);

    if (canSwitchFamily) {
      modalSheet.querySelectorAll(".poly-card-item.clickable").forEach((el) => {
        el.addEventListener("click", (e) => {
          if (e.target.closest("[data-toggle-pending]")) return;
          const targetId = el.dataset.familyId;
          closeModal();
          switchToFamilyCard(currentCard.id, targetId);
        });
      });
    }
  }

  // Helper: extract image File from a ClipboardEvent (returns File or null)
  function extractImageFromClipboardEvent(e) {
    const dt = e.clipboardData || window.clipboardData;
    if (!dt || !dt.items) return null;
    for (let i = 0; i < dt.items.length; i++) {
      if (dt.items[i].type && dt.items[i].type.startsWith("image/")) {
        return dt.items[i].getAsFile();
      }
    }
    return null;
  }

  // Helper: bind an image-only paste zone (supports mobile long-press Paste & desktop Ctrl+V)
  function bindImagePasteZone(zoneEl, pasteBtnEl, onImageFile) {
    const PLACEHOLDER = "📋 手機長按此處「貼上圖片」（電腦按 Ctrl+V，僅支援圖片）";

    function resetZoneText() {
      zoneEl.textContent = PLACEHOLDER;
    }
    resetZoneText();

    // Prevent typing or pasting plain text into the image-only paste zone
    zoneEl.addEventListener("beforeinput", (e) => {
      if (e.inputType !== "insertFromPaste") {
        e.preventDefault();
      }
    });

    zoneEl.addEventListener("input", () => {
      resetZoneText();
    });

    zoneEl.addEventListener("paste", (e) => {
      e.preventDefault();
      const imgFile = extractImageFromClipboardEvent(e);
      resetZoneText();
      if (imgFile) {
        onImageFile(imgFile);
      } else {
        showToast("此處僅支援貼上圖片（剪貼簿中沒有圖片）");
      }
    });

    if (pasteBtnEl) {
      pasteBtnEl.addEventListener("click", async () => {
        if (!navigator.clipboard || !navigator.clipboard.read) {
          zoneEl.focus();
          showToast("請長按下方虛線框選「貼上」，或按 Ctrl+V");
          return;
        }
        try {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            const imgType = item.types.find((t) => t.startsWith("image/"));
            if (imgType) {
              const blob = await item.getType(imgType);
              onImageFile(blob);
              return;
            }
          }
          showToast("剪貼簿中沒有圖片");
        } catch {
          zoneEl.focus();
          showToast("請直接長按下方虛線框選「貼上」（或按 Ctrl+V）");
        }
      });
    }
  }

  // Memo + Memory Image Editor Modal (sticky footer only shown when dirty!)
  function openMemoEditorModal(card) {
    const existing = AppStorage.getMemo(card.id);
    const initialText = existing ? existing.text : "";
    const initialImg = ImageDB.getCachedImage(card.id);
    let pendingImgDataUrl = initialImg;
    let imgChanged = false;
    let imgRemoved = false;

    const isDirty = () => {
      const taEl = document.getElementById("memo-textarea");
      const currText = taEl ? taEl.value.trim() : initialText.trim();
      return currText !== initialText.trim() || imgChanged || imgRemoved;
    };

    const guardUnsaved = () => {
      if (!isDirty()) return true;
      return confirm("便條或圖片尚未儲存，確定要放棄修改並離開嗎？");
    };

    openModal(`
      <div class="modal-header">
        <h2 class="modal-title">📝 便條與記憶圖片：${escapeHtml(card.word)}</h2>
        <button class="modal-close" data-close-modal aria-label="關閉">✕</button>
      </div>
      <div class="modal-body">
        <div style="font-size:12.5px;color:var(--text-secondary);">
          ${escapeHtml(card.pos)} ${escapeHtml(card.zh)}
        </div>
        <textarea id="memo-textarea" class="memo-textarea" placeholder="記下好背的諧音（例：阿啄思）、字根字首或易混淆字...">${escapeHtml(initialText)}</textarea>

        <div class="form-group">
          <label class="form-label">🖼️ 記憶輔助圖片（完整顯示，自動壓縮存於本機）</label>
          <div id="memo-img-preview-area">
            ${
              pendingImgDataUrl
                ? `<div class="card-memory-img-wrap"><img src="${pendingImgDataUrl}" class="memo-modal-img" /></div>`
                : `<div class="modal-notice">尚未附上記憶圖片，可選擇圖片或梗圖幫助聯想！</div>`
            }
          </div>
          <div style="display:flex;gap:8px;margin-top:4px;flex-wrap:wrap;">
            <label class="btn-secondary" style="cursor:pointer;display:inline-flex;align-items:center;gap:4px;">
              📷 選擇圖片
              <input type="file" id="memo-img-input" accept="image/*" style="display:none;" />
            </label>
            <button class="btn-secondary" id="btn-memo-paste-img" type="button">📋 貼上圖片</button>
            <button class="btn-secondary ${pendingImgDataUrl ? "" : "hidden"}" id="btn-remove-img" style="color:#dc2626;">移除圖片</button>
          </div>
          <div id="memo-img-paste-zone" class="img-paste-zone" contenteditable="true" inputmode="none" spellcheck="false" style="margin-top:6px;"></div>
        </div>
      </div>
      <div id="memo-sticky-footer" class="modal-sticky-footer hidden">
        <button class="btn-secondary" data-close-modal>取消</button>
        <button class="btn-primary" id="btn-memo-save" style="margin-top:0;">儲存</button>
      </div>
    `, guardUnsaved);

    const ta = document.getElementById("memo-textarea");
    const imgInput = document.getElementById("memo-img-input");
    const imgPreviewArea = document.getElementById("memo-img-preview-area");
    const btnRemoveImg = document.getElementById("btn-remove-img");
    const stickyFooter = document.getElementById("memo-sticky-footer");

    const syncFooterVisibility = () => {
      stickyFooter.classList.toggle("hidden", !isDirty());
    };

    ta.addEventListener("input", syncFooterVisibility);

    async function handleMemoImageBlob(fileOrBlob) {
      try {
        pendingImgDataUrl = await ImageDB.compressImageFile(fileOrBlob);
        imgChanged = true;
        imgRemoved = false;
        imgPreviewArea.innerHTML = `<div class="card-memory-img-wrap"><img src="${pendingImgDataUrl}" class="memo-modal-img" /></div>`;
        btnRemoveImg.classList.remove("hidden");
        syncFooterVisibility();
        showToast("圖片已載入，按下方「儲存」即可套用");
      } catch {
        showToast("圖片讀取失敗，請換一張試試");
      }
    }

    imgInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handleMemoImageBlob(file);
    });

    bindImagePasteZone(
      document.getElementById("memo-img-paste-zone"),
      document.getElementById("btn-memo-paste-img"),
      handleMemoImageBlob
    );

    modalImagePasteHandler = handleMemoImageBlob;

    btnRemoveImg.addEventListener("click", () => {
      pendingImgDataUrl = null;
      imgChanged = false;
      imgRemoved = Boolean(initialImg);
      imgPreviewArea.innerHTML = `<div class="modal-notice">已標記移除圖片（按下方「儲存」生效）</div>`;
      btnRemoveImg.classList.add("hidden");
      syncFooterVisibility();
    });

    document.getElementById("btn-memo-save").addEventListener("click", async () => {
      AppStorage.setMemo(card.id, ta.value);
      if (pendingImgDataUrl) {
        await ImageDB.saveImage(card.id, pendingImgDataUrl);
      } else if (imgRemoved) {
        await ImageDB.deleteImage(card.id);
      }
      closeModal();
      ui.animateNextCard = false;
      showToast("便條與圖片已儲存");
      render();
    });
  }

  // Dedicated Confirmation Modal before deleting a custom card
  function openConfirmDeleteModal(card) {
    openModal(`
      <div class="modal-header">
        <h2 class="modal-title" style="color:#dc2626;">⚠️ 確認刪除自建單字卡</h2>
        <button class="modal-close" data-close-modal aria-label="關閉">✕</button>
      </div>
      <div class="modal-body">
        <div style="font-size:14px;line-height:1.55;">
          確定要永久刪除自建單字卡「<strong>${escapeHtml(card.word)}</strong>（${escapeHtml(card.zh)}）」嗎？<br/>
          <span style="font-size:12px;color:var(--text-muted);">其相關便條與記憶圖片也會一併移除，此操作無法復原。</span>
        </div>
        <div class="modal-footer-row" style="margin-top:8px;">
          <button class="btn-secondary" id="btn-cancel-del">返回</button>
          <button class="danger-btn" id="btn-confirm-del">確定刪除</button>
        </div>
      </div>
    `);

    document.getElementById("btn-cancel-del").addEventListener("click", () => {
      openEditCustomCardModal(card);
    });

    document.getElementById("btn-confirm-del").addEventListener("click", async () => {
      AppStorage.deleteCustomCard(card.id);
      await ImageDB.deleteImage(card.id);
      syncVocabCatalog();
      rebuildHomeDeck();
      clearLoopState();
      if (ui.searchDetailCardId === card.id) ui.searchDetailCardId = null;
      if (ui.catalogDetailCardId === card.id) ui.catalogDetailCardId = null;
      closeModal();
      showToast(`已刪除自建卡：${card.word}`);
      render();
    });
  }

  // Edit / Delete Custom Card Modal (opened via corner ⚙️ on custom cards; text editing only, images stay in Memo)
  function openEditCustomCardModal(card) {
    const currentType = card.isPhrase ? card.phraseType || "常用搭配" : "word";
    openModal(`
      <div class="modal-header">
        <h2 class="modal-title">⚙️ 編輯自建單字卡</h2>
        <button class="modal-close" data-close-modal aria-label="關閉">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label class="form-label">英文單字／片語 *</label>
          <input id="ec-word" class="form-input" type="text" value="${escapeHtml(card.word)}" />
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label">類型</label>
            <select id="ec-type" class="form-select">
              <option value="word" ${currentType === "word" ? "selected" : ""}>純單字</option>
              <option value="動詞片語" ${currentType === "動詞片語" ? "selected" : ""}>動詞片語</option>
              <option value="常用搭配" ${currentType === "常用搭配" ? "selected" : ""}>常用搭配</option>
              <option value="慣用語" ${currentType === "慣用語" ? "selected" : ""}>慣用語</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">詞性</label>
            <input id="ec-pos" class="form-input" type="text" value="${escapeHtml(card.pos)}" />
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label">中文意思 *</label>
            <input id="ec-zh" class="form-input" type="text" value="${escapeHtml(card.zh)}" />
          </div>
          <div class="form-group">
            <label class="form-label">難度等級</label>
            <select id="ec-level" class="form-select">
              ${levelOptionsHtml(card.level)}
            </select>
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label">歸屬字族</label>
            <input id="ec-family" class="form-input" type="text" value="${escapeHtml(card.family || card.word)}" />
          </div>
          <div class="form-group">
            <label class="form-label">字面／用法提示</label>
            <input id="ec-literal" class="form-input" type="text" value="${escapeHtml(card.literalHint || "")}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">英文例句 *</label>
          <input id="ec-ex-en" class="form-input" type="text" value="${escapeHtml(card.exampleEn)}" />
        </div>
        <div class="form-group">
          <label class="form-label">例句中文翻譯</label>
          <input id="ec-ex-zh" class="form-input" type="text" value="${escapeHtml(card.exampleZh)}" />
        </div>
        <div class="modal-notice">💡 記憶圖片請由卡片左上角「📝 便條」進行管理。</div>
      </div>
      <div class="modal-sticky-footer" style="justify-content:space-between;">
        <button class="danger-btn" id="btn-ec-delete">🗑 刪除字卡</button>
        <div id="ec-dirty-actions" class="hidden" style="display:flex;gap:8px;">
          <button class="btn-secondary" data-close-modal>取消</button>
          <button class="btn-primary" id="btn-ec-save" style="margin-top:0;">儲存修改</button>
        </div>
      </div>
    `, () => {
      if (!isCustomDirty()) return true;
      return confirm("自建單字卡修改尚未儲存，確定要放棄修改並離開嗎？");
    });

    const initialSnap = JSON.stringify({
      word: card.word,
      type: currentType,
      pos: card.pos,
      zh: card.zh,
      level: String(card.level),
      family: card.family || card.word,
      literal: card.literalHint || "",
      exEn: card.exampleEn,
      exZh: card.exampleZh
    });

    function isCustomDirty() {
      const el = document.getElementById("ec-word");
      if (!el) return false;
      const curr = JSON.stringify({
        word: document.getElementById("ec-word").value,
        type: document.getElementById("ec-type").value,
        pos: document.getElementById("ec-pos").value,
        zh: document.getElementById("ec-zh").value,
        level: document.getElementById("ec-level").value,
        family: document.getElementById("ec-family").value,
        literal: document.getElementById("ec-literal").value,
        exEn: document.getElementById("ec-ex-en").value,
        exZh: document.getElementById("ec-ex-zh").value
      });
      return curr !== initialSnap;
    }

    const ecDirtyActions = document.getElementById("ec-dirty-actions");
    modalSheet.querySelectorAll("input, select").forEach((inp) => {
      inp.addEventListener("input", () => {
        ecDirtyActions.classList.toggle("hidden", !isCustomDirty());
      });
      inp.addEventListener("change", () => {
        ecDirtyActions.classList.toggle("hidden", !isCustomDirty());
      });
    });

    document.getElementById("btn-ec-delete").addEventListener("click", () => {
      openConfirmDeleteModal(card);
    });

    document.getElementById("btn-ec-save").addEventListener("click", () => {
      const word = document.getElementById("ec-word").value.trim();
      const zh = document.getElementById("ec-zh").value.trim();
      const exampleEn = document.getElementById("ec-ex-en").value.trim();
      if (!word || !zh || !exampleEn) {
        showToast("請至少填寫：英文、中文意思與英文例句");
        return;
      }
      const typeVal = document.getElementById("ec-type").value;
      const isPhrase = typeVal !== "word";
      AppStorage.updateCustomCard(card.id, {
        word,
        pos: document.getElementById("ec-pos").value.trim() || "n.",
        zh,
        level: Number(document.getElementById("ec-level").value) || 2,
        isPhrase,
        phraseType: isPhrase ? typeVal : undefined,
        literalHint: document.getElementById("ec-literal").value.trim() || undefined,
        family: document.getElementById("ec-family").value.trim().toLowerCase() || word.toLowerCase(),
        exampleEn,
        exampleZh: document.getElementById("ec-ex-zh").value.trim() || "（使用者自建例句）"
      });
      syncVocabCatalog();
      closeModal();
      ui.animateNextCard = false;
      showToast(`已更新自建卡：${word}`);
      render();
    });
  }

  // Create Custom Card Modal (with Real-Time Duplicate Check + Optional Memory Image!)
  function openCreateCardModal() {
    let customImgDataUrl = null;

    openModal(`
      <div class="modal-header">
        <h2 class="modal-title">✨ 新增自建單字卡／片語</h2>
        <button class="modal-close" data-close-modal aria-label="關閉">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label class="form-label">英文單字／片語 *</label>
          <input id="cc-word" class="form-input" type="text" placeholder="例：break the ice / address" />
        </div>

        <div id="cc-dup-warning" class="dup-warning-box hidden"></div>

        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label">類型</label>
            <select id="cc-type" class="form-select">
              <option value="word">純單字</option>
              <option value="動詞片語">動詞片語</option>
              <option value="常用搭配">常用搭配</option>
              <option value="慣用語">慣用語</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">詞性</label>
            <input id="cc-pos" class="form-input" type="text" value="v." placeholder="n. / v. / adj. / idiom" />
          </div>
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label">中文意思 *</label>
            <input id="cc-zh" class="form-input" type="text" placeholder="例：打破僵局" />
          </div>
          <div class="form-group">
            <label class="form-label">難度等級</label>
            <select id="cc-level" class="form-select">
              ${levelOptionsHtml(2)}
            </select>
          </div>
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label">歸屬字族（選填）</label>
            <input id="cc-family" class="form-input" type="text" placeholder="例：address（留空同單字）" />
          </div>
          <div class="form-group">
            <label class="form-label">字面／用法提示（選填）</label>
            <input id="cc-literal" class="form-input" type="text" placeholder="例：字面：把冰敲破" />
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">英文例句 *</label>
          <input id="cc-ex-en" class="form-input" type="text" placeholder="輸入英文例句..." />
        </div>

        <div class="form-group">
          <label class="form-label">例句中文翻譯</label>
          <input id="cc-ex-zh" class="form-input" type="text" placeholder="輸入例句中文..." />
        </div>

        <div class="form-group">
          <label class="form-label">🖼️ 附加記憶圖片（選填）</label>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <label class="btn-secondary" style="cursor:pointer;">
              📷 選擇圖片
              <input type="file" id="cc-img-input" accept="image/*" style="display:none;" />
            </label>
            <button class="btn-secondary" id="btn-cc-paste-img" type="button">📋 貼上圖片</button>
            <span id="cc-img-status" style="font-size:12px;color:var(--text-muted);">未選擇</span>
          </div>
          <div id="cc-img-paste-zone" class="img-paste-zone" contenteditable="true" inputmode="none" spellcheck="false" style="margin-top:6px;"></div>
        </div>

        <div class="modal-footer-row" style="margin-top:4px;">
          <button class="btn-secondary" data-close-modal>取消</button>
          <button class="btn-primary" id="btn-cc-save" style="margin-top:0;">建立單字卡</button>
        </div>
      </div>
    `);

    const wordInput = document.getElementById("cc-word");
    const dupBox = document.getElementById("cc-dup-warning");
    const familyInput = document.getElementById("cc-family");
    const typeSelect = document.getElementById("cc-type");
    const posInput = document.getElementById("cc-pos");
    const imgInput = document.getElementById("cc-img-input");
    const imgStatus = document.getElementById("cc-img-status");

    typeSelect.addEventListener("change", () => {
      if (typeSelect.value === "動詞片語") posInput.value = "phr. v.";
      else if (typeSelect.value === "常用搭配") posInput.value = "phr.";
      else if (typeSelect.value === "慣用語") posInput.value = "idiom";
      else posInput.value = "n.";
    });

    // Real-time duplicate word check!
    wordInput.addEventListener("input", () => {
      const val = wordInput.value.trim();
      if (!val) {
        dupBox.classList.add("hidden");
        return;
      }
      const existing = VocabIndex.getCardsByWord(val);
      if (existing.length > 0) {
        const listText = existing
          .map((c, idx) => `${idx + 1}. (${c.pos}) ${c.zh}`)
          .join(" ／ ");
        dupBox.innerHTML = `
          <strong>⚠️ 字庫中已有「${escapeHtml(val)}」（共 ${existing.length} 張卡）</strong><br/>
          現有意思：${escapeHtml(listText)}<br/>
          <span style="opacity:0.85;">若您要補充新的意思或用法，仍可直接建立，系統會自動歸入同一字族。</span>
        `;
        dupBox.classList.remove("hidden");
        if (!familyInput.value.trim()) {
          familyInput.value = existing[0].family || existing[0].word.toLowerCase();
        }
      } else {
        dupBox.classList.add("hidden");
      }
    });

    async function handleCustomImgBlob(fileOrBlob, label) {
      try {
        customImgDataUrl = await ImageDB.compressImageFile(fileOrBlob);
        imgStatus.textContent = `✓ 已載入：${label || "剪貼簿圖片"}`;
        showToast("已貼上記憶圖片");
      } catch {
        imgStatus.textContent = "讀取失敗";
      }
    }

    imgInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handleCustomImgBlob(file, file.name);
    });

    bindImagePasteZone(
      document.getElementById("cc-img-paste-zone"),
      document.getElementById("btn-cc-paste-img"),
      (blob) => handleCustomImgBlob(blob, "剪貼簿圖片")
    );

    modalImagePasteHandler = (blob) => handleCustomImgBlob(blob, "剪貼簿圖片");

    document.getElementById("btn-cc-save").addEventListener("click", async () => {
      const word = wordInput.value.trim();
      const zh = document.getElementById("cc-zh").value.trim();
      const exampleEn = document.getElementById("cc-ex-en").value.trim();
      const exampleZh = document.getElementById("cc-ex-zh").value.trim();
      if (!word || !zh || !exampleEn) {
        showToast("請至少填寫：英文、中文意思與英文例句");
        return;
      }

      const typeVal = typeSelect.value;
      const isPhrase = typeVal !== "word";
      const created = AppStorage.addCustomCard({
        word,
        pos: posInput.value.trim() || (isPhrase ? "phr." : "n."),
        zh,
        level: Number(document.getElementById("cc-level").value) || 2,
        isPhrase,
        phraseType: isPhrase ? typeVal : undefined,
        literalHint: document.getElementById("cc-literal").value.trim() || undefined,
        family: familyInput.value.trim().toLowerCase() || word.toLowerCase(),
        exampleEn,
        exampleZh: exampleZh || "（使用者自建例句）"
      });

      if (customImgDataUrl) {
        await ImageDB.saveImage(created.id, customImgDataUrl);
      }

      syncVocabCatalog();
      // Put newly created card into pendingQueue so user sees it right away on Home!
      AppStorage.addToPending(created.id);
      rebuildHomeDeck();
      closeModal();
      showToast(`✨ 已建立自建卡「${created.word}」並排入主頁待處理！`);
      render();
    });
  }

  // Settings Modal: 20 Levels + Phrase A/B/C + Custom + Effects + Themes + JSON Backup
  function openSettingsModal() {
    const st = AppStorage.getState();
    const pgSelected = st.selectedPhraseGroups || ["phrase_a", "phrase_b", "phrase_c"];
    const paCount = ALL_CARDS.filter((c) => !c.isCustom && c.category === "phrase_a").length;
    const pbCount = ALL_CARDS.filter((c) => !c.isCustom && c.category === "phrase_b").length;
    const pcCount = ALL_CARDS.filter((c) => !c.isCustom && c.category === "phrase_c").length;
    const customCount = ALL_CARDS.filter((c) => c.isCustom).length;

    let lvGridHtml = "";
    for (let lv = 1; lv <= 20; lv++) {
      const checked = st.selectedLevels.includes(lv);
      lvGridHtml += `<button type="button" class="lv-pill-toggle ${checked ? "checked" : ""}" data-lv-pill="${lv}">Lv.${lv}</button>`;
    }

    const themes = [
      { id: "paper", label: "📄 紙白" },
      { id: "warm", label: "📜 暖米" },
      { id: "sage", label: "🌿 莫蘭迪" },
      { id: "dark", label: "🌙 暗黑" }
    ];

    const themesHtml = themes
      .map(
        (t) =>
          `<button class="theme-chip ${st.theme === t.id ? "active" : ""}" data-pick-theme="${t.id}">${t.label}</button>`
      )
      .join("");

    openModal(`
      <div class="modal-header">
        <h2 class="modal-title">⚙️ 設定、20 等級來源與外觀</h2>
        <button class="modal-close" data-close-modal aria-label="關閉">✕</button>
      </div>
      <div class="modal-body">
        <div class="family-section-title">📚 主頁出題等級（Lv.1–Lv.20 可任意複選）</div>
        <div class="lv-quick-row">
          <button type="button" class="lv-quick-btn" data-lv-preset="all">全選 1–20</button>
          <button type="button" class="lv-quick-btn" data-lv-preset="1-6">基礎 1–6</button>
          <button type="button" class="lv-quick-btn" data-lv-preset="7-12">核心 7–12</button>
          <button type="button" class="lv-quick-btn" data-lv-preset="13-20">高分 13–20</button>
          <button type="button" class="lv-quick-btn" data-lv-preset="none">全取消</button>
        </div>
        <div class="level-grid-20">${lvGridHtml}</div>

        <div class="family-section-title">🔗 片語組別與自建單字（可單獨勾選）</div>
        <label class="level-option" style="padding:8px 11px;">
          <div><span class="phrase-badge">片語 A</span> <span style="font-size:12.5px;font-weight:700;">核心動詞片語 (${paCount})</span></div>
          <input type="checkbox" class="pg-checkbox" value="phrase_a" ${pgSelected.includes("phrase_a") ? "checked" : ""} />
        </label>
        <label class="level-option" style="padding:8px 11px;">
          <div><span class="phrase-badge">片語 B</span> <span style="font-size:12.5px;font-weight:700;">口說慣用語 (${pbCount})</span></div>
          <input type="checkbox" class="pg-checkbox" value="phrase_b" ${pgSelected.includes("phrase_b") ? "checked" : ""} />
        </label>
        <label class="level-option" style="padding:8px 11px;">
          <div><span class="phrase-badge">片語 C</span> <span style="font-size:12.5px;font-weight:700;">寫作學術搭配 (${pcCount})</span></div>
          <input type="checkbox" class="pg-checkbox" value="phrase_c" ${pgSelected.includes("phrase_c") ? "checked" : ""} />
        </label>
        <label class="level-option" style="padding:8px 11px;background:rgba(254,249,195,0.45);border-color:#fde047;">
          <div><span class="custom-badge">✨ 自建</span> <span style="font-size:12.5px;font-weight:700;">我的自建單字 (${customCount})</span></div>
          <input type="checkbox" id="toggle-include-custom" ${st.includeCustom ? "checked" : ""} />
        </label>

        <div class="family-section-title">✨ 互動回饋與外觀主題</div>
        <label class="level-option" style="padding:8px 11px;">
          <div><span style="font-size:12.5px;font-weight:700;">🎆 滑動粒子煙火特效（⭐💚／🔥👍）</span></div>
          <input type="checkbox" id="toggle-effects" ${st.effectsEnabled !== false ? "checked" : ""} />
        </label>
        <div class="theme-grid">${themesHtml}</div>
        <div class="custom-color-row">
          <span>背景色：<input type="color" id="color-bg" value="${st.customColors.bg || "#f5f7fb"}" /></span>
          <span>字卡色：<input type="color" id="color-card" value="${st.customColors.card || "#ffffff"}" /></span>
          <button class="btn-secondary" id="btn-apply-custom-color" style="padding:5px 9px;font-size:11.5px;">套用自訂</button>
        </div>

        <div class="family-section-title">💾 紀錄備份與還原（JSON 檔）</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn-secondary" id="btn-export-json" style="flex:1;">📥 匯出備份檔</button>
          <label class="btn-secondary" style="flex:1;text-align:center;cursor:pointer;">
            📤 匯入還原
            <input type="file" id="input-import-json" accept="application/json,.json" style="display:none;" />
          </label>
        </div>

        <div style="margin-top:8px;padding-top:10px;border-top:1px dashed var(--border);text-align:center;font-size:11.5px;color:var(--text-muted);">
          IELTS VocabDeck <strong>${APP_VERSION}</strong> · 更新日期：${APP_UPDATED}
        </div>
      </div>
      <div class="modal-sticky-footer" style="justify-content:space-between;">
        <button class="btn-secondary" id="btn-reset-demo" style="color:#dc2626;">重設紀錄</button>
        <button class="btn-primary" id="btn-apply-levels" style="margin-top:0;">套用並洗牌</button>
      </div>
    `);

    // Level pill toggles
    const lvPills = modalSheet.querySelectorAll("[data-lv-pill]");
    lvPills.forEach((p) => {
      p.addEventListener("click", () => p.classList.toggle("checked"));
    });

    // Quick preset buttons
    modalSheet.querySelectorAll("[data-lv-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = btn.dataset.lvPreset;
        lvPills.forEach((p) => {
          const lv = Number(p.dataset.lvPill);
          if (preset === "all") p.classList.add("checked");
          else if (preset === "none") p.classList.remove("checked");
          else if (preset === "1-6") p.classList.toggle("checked", lv >= 1 && lv <= 6);
          else if (preset === "7-12") p.classList.toggle("checked", lv >= 7 && lv <= 12);
          else if (preset === "13-20") p.classList.toggle("checked", lv >= 13 && lv <= 20);
        });
      });
    });

    // Effects toggle immediate save
    document.getElementById("toggle-effects").addEventListener("change", (e) => {
      AppStorage.setEffectsEnabled(e.target.checked);
      showToast(e.target.checked ? "✨ 已開啟滑動粒子煙火特效" : "已關閉滑動粒子特效");
    });

    // Theme preset buttons
    modalSheet.querySelectorAll("[data-pick-theme]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = btn.dataset.pickTheme;
        AppStorage.setTheme(t);
        applyTheme();
        modalSheet.querySelectorAll("[data-pick-theme]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        showToast("已切換主題");
      });
    });

    // Custom colors
    document.getElementById("btn-apply-custom-color").addEventListener("click", () => {
      const bg = document.getElementById("color-bg").value;
      const card = document.getElementById("color-card").value;
      AppStorage.setTheme("custom", { bg, card });
      applyTheme();
      modalSheet.querySelectorAll("[data-pick-theme]").forEach((b) => b.classList.remove("active"));
      showToast("已套用自訂背景與字卡顏色");
    });

    // Export JSON
    document.getElementById("btn-export-json").addEventListener("click", () => {
      const jsonStr = AppStorage.exportBackupJson();
      const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const dateTag = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `ielts-vocab-backup-${dateTag}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast("已下載 JSON 備份檔至「下載」資料夾");
    });

    // Import JSON
    document.getElementById("input-import-json").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          AppStorage.importBackupJson(reader.result);
          syncVocabCatalog();
          applyTheme();
          rebuildHomeDeck();
          clearLoopState();
          closeModal();
          showToast("✓ 備份檔匯入還原成功！");
          render();
        } catch (err) {
          showToast("匯入失敗：" + err.message);
        }
      };
      reader.readAsText(file, "utf-8");
    });

    // Apply all source selections
    document.getElementById("btn-apply-levels").addEventListener("click", () => {
      const checkedLvs = Array.from(modalSheet.querySelectorAll("[data-lv-pill].checked")).map((el) =>
        Number(el.dataset.lvPill)
      );
      const checkedPGs = Array.from(modalSheet.querySelectorAll(".pg-checkbox:checked")).map((i) => i.value);
      const includeCustom = document.getElementById("toggle-include-custom").checked;
      if (!checkedLvs.length && !checkedPGs.length && !includeCustom) {
        showToast("請至少勾選一個出題來源");
        return;
      }
      AppStorage.setSelectedLevels(checkedLvs);
      AppStorage.setSelectedPhraseGroups(checkedPGs);
      AppStorage.setIncludeCustom(includeCustom);
      rebuildHomeDeck();
      resetCardState(true);
      closeModal();
      showToast("已套用主頁出題來源並重新洗牌");
      render();
    });

    // Reset All
    document.getElementById("btn-reset-demo").addEventListener("click", async () => {
      if (confirm("確定要清除所有進度、備忘錄、自建單字卡與圖片嗎？")) {
        AppStorage.resetAll();
        await ImageDB.clearAll();
        syncVocabCatalog();
        applyTheme();
        rebuildHomeDeck();
        clearLoopState();
        ui.searchDetailCardId = null;
        ui.searchUndoInfo = null;
        resetCardState(true);
        closeModal();
        showToast("已重設所有紀錄");
        render();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Session Resume (restores exact tab, mode, and card position after reopen)
  // ---------------------------------------------------------------------------
  const SESSION_KEY = "ielts_vocabdeck_session_v1";

  function saveSession() {
    try {
      localStorage.setItem(
        SESSION_KEY,
        JSON.stringify({
          tab: ui.tab,
          homeSubTab: ui.homeSubTab,
          catalogCategory: ui.catalogCategory,
          libraryMode: ui.libraryMode,
          studyIndex: ui.studyIndex
        })
      );
    } catch {
      // ignore
    }
  }

  function restoreSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (["search", "learned", "home", "learning", "memo"].includes(s.tab)) ui.tab = s.tab;
      if (s.homeSubTab === "catalog" || s.homeSubTab === "deck") ui.homeSubTab = s.homeSubTab;
      if (typeof s.catalogCategory === "string" || s.catalogCategory === null) {
        ui.catalogCategory = s.catalogCategory;
      }
      if (s.libraryMode) ui.libraryMode = { ...ui.libraryMode, ...s.libraryMode };
      if (s.studyIndex) ui.studyIndex = { ...ui.studyIndex, ...s.studyIndex };
    } catch {
      // ignore
    }
  }

  // ---------------------------------------------------------------------------
  // Master Render & Global Listeners (including Desktop Keyboard Shortcuts!)
  // ---------------------------------------------------------------------------
  function render() {
    saveSession();
    syncChrome();
    if (ui.tab === "home") {
      renderHome();
    } else if (ui.tab === "learning") {
      renderLibrary("learning");
    } else if (ui.tab === "learned") {
      renderLibrary("learned");
    } else if (ui.tab === "memo") {
      renderLibrary("memo");
    } else if (ui.tab === "search") {
      renderSearch();
    }
  }

  btnAccent.addEventListener("click", () => {
    const next = AppStorage.toggleAccent();
    syncChrome();
    showToast(next === "en-GB" ? "已切換為英式發音 (UK)" : "已切換為美式發音 (US)");
  });

  btnRate.addEventListener("click", () => {
    const next = AppStorage.toggleRate();
    syncChrome();
    showToast(`朗讀語速：${next.toFixed(1)}x`);
  });

  btnAddCard.addEventListener("click", openCreateCardModal);
  btnLevels.addEventListener("click", openSettingsModal);

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextTab = btn.dataset.tab;
      if (nextTab === "home") {
        // Clicking Home ALWAYS returns to the swipe deck screen!
        ui.tab = "home";
        ui.homeSubTab = "deck";
        ui.catalogCategory = null;
        ui.catalogDetailCardId = null;
        clearLoopState();
        resetCardState(true);
        render();
        return;
      }
      if (nextTab === ui.tab && nextTab !== "search") return;
      ui.tab = nextTab;
      clearLoopState();
      if (nextTab !== "search") ui.searchDetailCardId = null;
      resetCardState(true);
      render();
    });
  });

  // Desktop Keyboard Shortcuts (← 已學會 / → 學習中 / Space 翻面 / E 例句 / S 發音 / Z 復原)
  document.addEventListener("keydown", (e) => {
    if (!modalBackdrop.classList.contains("hidden")) {
      if (e.key === "Escape") requestCloseModal(false);
      return;
    }
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (!ui.activeCardActions) return;

    if (e.key === "ArrowLeft") {
      e.preventDefault();
      ui.activeCardActions.swipeLeft();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      ui.activeCardActions.swipeRight();
    } else if (e.code === "Space") {
      e.preventDefault();
      ui.activeCardActions.flip();
    } else if (e.key.toLowerCase() === "e") {
      ui.activeCardActions.toggleExample();
    } else if (e.key.toLowerCase() === "s") {
      ui.activeCardActions.speak();
    } else if (e.key.toLowerCase() === "z") {
      ui.activeCardActions.undo();
    }
  });

  // Android System Back Button Guard (layered back navigation + double-back to exit at 5 root screens)
  let lastRootBackTime = 0;

  function armHistoryGuard() {
    try {
      history.pushState({ appGuard: true }, "");
    } catch {
      // ignore on file:// restrictions if any
    }
  }

  try {
    history.replaceState({ appRoot: true }, "");
    history.pushState({ appGuard: true }, "");
  } catch {
    // ignore
  }

  window.addEventListener("popstate", () => {
    // 1. If any modal is open -> close it (respecting unsaved changes guard!)
    if (!modalBackdrop.classList.contains("hidden")) {
      requestCloseModal(false);
      armHistoryGuard();
      return;
    }

    // 2. If viewing an externally jumped word card -> return to original card
    if (ui.externalJumpCardId) {
      ui.externalJumpCardId = null;
      resetCardState(true);
      render();
      armHistoryGuard();
      return;
    }

    // 3. If viewing a Search detail card -> return to Search list
    if (ui.tab === "search" && ui.searchDetailCardId) {
      ui.searchDetailCardId = null;
      clearLoopState();
      resetCardState(true);
      render();
      armHistoryGuard();
      return;
    }

    // 4. If viewing a Home Catalog detail card -> return to category list
    if (ui.tab === "home" && ui.homeSubTab === "catalog" && ui.catalogDetailCardId) {
      ui.catalogDetailCardId = null;
      clearLoopState();
      resetCardState(true);
      render();
      armHistoryGuard();
      return;
    }

    // 5. If inside a Home Catalog category folder -> return to shelf
    if (ui.tab === "home" && ui.homeSubTab === "catalog" && ui.catalogCategory) {
      ui.catalogCategory = null;
      ui.catalogQuery = "";
      ui.listLimit = 60;
      render();
      armHistoryGuard();
      return;
    }

    // 6. If on Home Catalog shelf -> return to Home swipe deck
    if (ui.tab === "home" && ui.homeSubTab === "catalog") {
      ui.homeSubTab = "deck";
      clearLoopState();
      resetCardState(true);
      render();
      armHistoryGuard();
      return;
    }

    // 7. At one of the 5 top-level screens -> Double-back within 2s to exit!
    const now = Date.now();
    if (now - lastRootBackTime < 2000) {
      saveSession();
      // Do NOT re-arm; allow browser/PWA to exit to home screen
      history.back();
    } else {
      lastRootBackTime = now;
      showToast("再按一次返回鍵退出");
      armHistoryGuard();
    }
  });

  // Boot
  restoreSession();
  applyTheme();
  rebuildHomeDeck();
  render();
  ImageDB.initCache().then(() => {
    ui.animateNextCard = false;
    render();
  });
})();
