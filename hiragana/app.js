(function () {
  const state = loadState();
  const allKana = getAllKana();
  const TIER_LABELS = {
    base: "Base (46)",
    dakuten: "Dakuten / Handakuten (25)",
    yoon: "Combinazioni ゃゅょ (33)",
  };
  const TIER_ORDER = ["base", "dakuten", "yoon"];

  let studiaQueue = null;
  let quizQueue = null;
  let quizCorrect = null; // kana attualmente corretta nel quiz
  let studiaInitialTotal = 0;
  let quizInitialTotal = 0;

  // ---------- Tabs ----------
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  function switchTab(tab) {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tab}`));
    if (tab === "studia") renderStudia();
    if (tab === "quiz") renderQuiz();
    if (tab === "tabella") renderTabella();
    if (tab === "stats") renderStats();
  }

  // ---------- Impostazioni gruppi ----------
  function renderTierToggles() {
    const container = document.getElementById("tier-toggles");
    container.innerHTML = "";
    TIER_ORDER.forEach((tier) => {
      const label = document.createElement("label");
      label.className = "tier-toggle";
      const checked = state.settings.tiers.includes(tier);
      label.innerHTML = `<input type="checkbox" data-tier="${tier}" ${checked ? "checked" : ""}/> ${TIER_LABELS[tier]}`;
      container.appendChild(label);
    });
    container.querySelectorAll("input[type=checkbox]").forEach((input) => {
      input.addEventListener("change", () => {
        const tier = input.dataset.tier;
        const set = new Set(state.settings.tiers);
        if (input.checked) set.add(tier);
        else set.delete(tier);
        if (set.size === 0) {
          set.add(tier); // non permettere di disattivare tutto
          input.checked = true;
        }
        state.settings.tiers = Array.from(set);
        saveState(state);
        studiaQueue = null;
        quizQueue = null;
        renderStudia();
      });
    });
  }

  document.getElementById("btn-reset").addEventListener("click", () => {
    if (confirm("Azzerare tutto il progresso salvato su questo dispositivo?")) {
      resetProgress();
      location.reload();
    }
  });

  // ---------- Audio ----------
  function speak(text) {
    if (!("speechSynthesis" in window)) return;
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "ja-JP";
    const voices = speechSynthesis.getVoices();
    const jaVoice = voices.find((v) => v.lang && v.lang.startsWith("ja"));
    if (jaVoice) utter.voice = jaVoice;
    speechSynthesis.cancel();
    speechSynthesis.speak(utter);
  }

  // ---------- STUDIA (flashcard) ----------
  function ensureStudiaQueue() {
    if (studiaQueue === null) {
      studiaQueue = getDueQueue(state, allKana, 20);
      studiaInitialTotal = studiaQueue.length;
    }
  }

  function renderStudia() {
    renderTierToggles();
    ensureStudiaQueue();

    const emptyEl = document.getElementById("studia-empty");
    const sessionEl = document.getElementById("studia-session");

    if (studiaQueue.length === 0) {
      emptyEl.classList.remove("hidden");
      sessionEl.classList.add("hidden");
      return;
    }
    emptyEl.classList.add("hidden");
    sessionEl.classList.remove("hidden");

    const current = studiaQueue[0];
    const done = studiaInitialTotal - studiaQueue.length;
    document.getElementById("studia-progress").textContent = `${done + 1} / ${studiaInitialTotal}`;
    document.getElementById("flashcard-kana").textContent = current.kana;
    document.getElementById("flashcard-romaji").textContent = current.romaji;
    document.getElementById("flashcard-romaji").classList.add("hidden");
    document.getElementById("btn-show").classList.remove("hidden");
    document.getElementById("rate-buttons").classList.add("hidden");
  }

  document.getElementById("btn-show").addEventListener("click", revealAnswer);
  document.getElementById("flashcard").addEventListener("click", revealAnswer);

  function revealAnswer() {
    document.getElementById("flashcard-romaji").classList.remove("hidden");
    document.getElementById("btn-show").classList.add("hidden");
    document.getElementById("rate-buttons").classList.remove("hidden");
    speak(studiaQueue[0].kana);
  }

  document.getElementById("btn-speak").addEventListener("click", (e) => {
    e.stopPropagation();
    if (studiaQueue && studiaQueue.length) speak(studiaQueue[0].kana);
  });

  document.getElementById("rate-buttons").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-rating]");
    if (!btn) return;
    const rating = btn.dataset.rating;
    const current = studiaQueue.shift();
    rateCard(state, current.kana, rating);
    if (rating === "again" || rating === "hard") {
      const reinsertAt = Math.min(3, studiaQueue.length);
      studiaQueue.splice(reinsertAt, 0, current);
    }
    renderStudia();
  });

  // ---------- QUIZ ----------
  function ensureQuizQueue() {
    if (quizQueue === null) {
      quizQueue = getDueQueue(state, allKana, 20);
      quizInitialTotal = quizQueue.length;
    }
  }

  function renderQuiz() {
    ensureQuizQueue();
    const emptyEl = document.getElementById("quiz-empty");
    const sessionEl = document.getElementById("quiz-session");

    if (quizQueue.length === 0) {
      emptyEl.classList.remove("hidden");
      sessionEl.classList.add("hidden");
      return;
    }
    emptyEl.classList.add("hidden");
    sessionEl.classList.remove("hidden");

    const current = quizQueue[0];
    quizCorrect = current;
    const done = quizInitialTotal - quizQueue.length;
    document.getElementById("quiz-progress").textContent = `${done + 1} / ${quizInitialTotal}`;
    document.getElementById("quiz-kana").textContent = current.kana;
    document.getElementById("quiz-feedback").textContent = "";

    const activeTiers = new Set(state.settings.tiers);
    const pool = allKana.filter((k) => activeTiers.has(k.tier) && k.romaji !== current.romaji);
    const distractors = shuffle(pool).slice(0, 3).map((k) => k.romaji);
    const options = shuffle([current.romaji, ...distractors]);

    const optionsEl = document.getElementById("quiz-options");
    optionsEl.innerHTML = "";
    options.forEach((romaji) => {
      const btn = document.createElement("button");
      btn.className = "quiz-option";
      btn.textContent = romaji;
      btn.addEventListener("click", () => answerQuiz(romaji, btn));
      optionsEl.appendChild(btn);
    });
  }

  function answerQuiz(chosenRomaji, btnEl) {
    const optionsEl = document.getElementById("quiz-options");
    const isCorrect = chosenRomaji === quizCorrect.romaji;
    optionsEl.querySelectorAll(".quiz-option").forEach((b) => {
      b.disabled = true;
      if (b.textContent === quizCorrect.romaji) b.classList.add("correct");
      else if (b === btnEl) b.classList.add("wrong");
    });

    document.getElementById("quiz-feedback").textContent = isCorrect
      ? "Corretto!"
      : `Sbagliato — era "${quizCorrect.romaji}"`;

    speak(quizCorrect.kana);

    const current = quizQueue.shift();
    rateCard(state, current.kana, isCorrect ? "good" : "again");
    if (!isCorrect) {
      const reinsertAt = Math.min(3, quizQueue.length);
      quizQueue.splice(reinsertAt, 0, current);
    }

    setTimeout(renderQuiz, 900);
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---------- TABELLA ----------
  function boxColor(box) {
    const ratio = box / MAX_BOX;
    // grigio (#3a3f4b) -> verde (#3ecf8e)
    const from = [58, 63, 75];
    const to = [62, 207, 142];
    const rgb = from.map((c, i) => Math.round(c + (to[i] - c) * ratio));
    return `rgb(${rgb.join(",")})`;
  }

  function renderTabella() {
    const container = document.getElementById("kana-table");
    container.innerHTML = "";
    const activeTiers = new Set(state.settings.tiers);

    HIRAGANA_GROUPS.filter((g) => activeTiers.has(g.tier)).forEach((group) => {
      const title = document.createElement("div");
      title.className = "kana-group-title";
      title.textContent = group.label;
      container.appendChild(title);

      group.items.forEach((item) => {
        const card = getCardState(state, item.kana);
        const cell = document.createElement("div");
        cell.className = "kana-cell";
        cell.style.background = boxColor(card.box);
        cell.innerHTML = `<div>${item.kana}</div><div class="romaji">${item.romaji}</div>`;
        cell.addEventListener("click", () => speak(item.kana));
        container.appendChild(cell);
      });
    });
  }

  // ---------- STATISTICHE ----------
  function renderStats() {
    const stats = getStats(state, allKana);
    const cardsEl = document.getElementById("stats-cards");
    cardsEl.innerHTML = "";
    const entries = [
      ["Totale in studio", stats.total],
      ["Da ripassare ora", stats.due],
      ["Padroneggiate", stats.mastered],
      ["In apprendimento", stats.learning],
      ["Mai viste", stats.untouched],
    ];
    entries.forEach(([label, value]) => {
      const div = document.createElement("div");
      div.className = "stat-card";
      div.innerHTML = `<div class="value">${value}</div><div class="label">${label}</div>`;
      cardsEl.appendChild(div);
    });

    const boxesEl = document.getElementById("stats-boxes");
    boxesEl.innerHTML = "";
    stats.boxCounts.forEach((count, box) => {
      const row = document.createElement("div");
      row.className = "box-row";
      const pct = stats.total ? (count / stats.total) * 100 : 0;
      row.innerHTML = `
        <span>Box ${box}</span>
        <div class="box-bar-track"><div class="box-bar-fill" style="width:${pct}%; background:${boxColor(box)}"></div></div>
        <span>${count}</span>`;
      boxesEl.appendChild(row);
    });
  }

  // ---------- Init ----------
  if ("speechSynthesis" in window) {
    speechSynthesis.onvoiceschanged = () => {};
  }
  renderTierToggles();
  renderStudia();
})();
