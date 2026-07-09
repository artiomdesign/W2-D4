// Motore di ripetizione dilazionata (SRS) a "box", stile Leitner/Anki semplificato.
// Stato salvato in localStorage, un dispositivo, nessun account.

const STORAGE_KEY = "hiragana-srs-v1";

// Intervallo (ms) prima della prossima revisione, indicizzato per box (0..MAX_BOX).
const BOX_INTERVALS_MS = [
  0, // box 0: subito, torna nella stessa sessione
  10 * 60 * 1000, // box 1: 10 minuti
  60 * 60 * 1000, // box 2: 1 ora
  8 * 60 * 60 * 1000, // box 3: 8 ore
  24 * 60 * 60 * 1000, // box 4: 1 giorno
  3 * 24 * 60 * 60 * 1000, // box 5: 3 giorni
  7 * 24 * 60 * 60 * 1000, // box 6: 7 giorni
  14 * 24 * 60 * 60 * 1000, // box 7: 14 giorni
  30 * 24 * 60 * 60 * 1000, // box 8: 30 giorni (padroneggiato)
];
const MAX_BOX = BOX_INTERVALS_MS.length - 1;
const MASTERED_BOX = MAX_BOX;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { cards: {}, settings: { tiers: ["base"] } };
    const parsed = JSON.parse(raw);
    if (!parsed.settings) parsed.settings = { tiers: ["base"] };
    return parsed;
  } catch (e) {
    console.warn("Stato SRS corrotto, reset.", e);
    return { cards: {}, settings: { tiers: ["base"] } };
  }
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function cardKey(kana) {
  return kana;
}

function getCardState(state, kana) {
  const key = cardKey(kana);
  if (!state.cards[key]) {
    state.cards[key] = {
      box: 0,
      dueAt: 0, // 0 = mai studiata, sempre "dovuta"
      seenCount: 0,
      correctCount: 0,
      lastResult: null,
    };
  }
  return state.cards[key];
}

// rating: "again" | "hard" | "good" | "easy"
function rateCard(state, kana, rating) {
  const card = getCardState(state, kana);
  const now = Date.now();
  card.seenCount += 1;

  switch (rating) {
    case "again":
      card.box = 0;
      card.lastResult = "wrong";
      break;
    case "hard":
      card.box = Math.max(0, card.box - 1);
      card.lastResult = "hard";
      card.correctCount += 1;
      break;
    case "good":
      card.box = Math.min(MAX_BOX, card.box + 1);
      card.lastResult = "correct";
      card.correctCount += 1;
      break;
    case "easy":
      card.box = Math.min(MAX_BOX, card.box + 2);
      card.lastResult = "correct";
      card.correctCount += 1;
      break;
  }

  card.dueAt = now + BOX_INTERVALS_MS[card.box];
  saveState(state);
  return card;
}

function isDue(card, now = Date.now()) {
  return card.dueAt <= now;
}

// Restituisce le kana selezionate (per tier attivi) pronte per essere studiate,
// ordinate: prima le mai viste, poi le dovute per scadenza più vecchia.
function getDueQueue(state, allKana, limit = 20) {
  const now = Date.now();
  const activeTiers = new Set(state.settings.tiers);
  const candidates = allKana
    .filter((k) => activeTiers.has(k.tier))
    .map((k) => ({ item: k, card: getCardState(state, k.kana) }))
    .filter(({ card }) => isDue(card, now));

  candidates.sort((a, b) => {
    const aNew = a.card.seenCount === 0;
    const bNew = b.card.seenCount === 0;
    if (aNew !== bNew) return aNew ? -1 : 1;
    return a.card.dueAt - b.card.dueAt;
  });

  return candidates.slice(0, limit).map((c) => c.item);
}

function getStats(state, allKana) {
  const activeTiers = new Set(state.settings.tiers);
  const inScope = allKana.filter((k) => activeTiers.has(k.tier));
  const now = Date.now();

  let due = 0;
  let mastered = 0;
  let learning = 0;
  let untouched = 0;
  const boxCounts = new Array(MAX_BOX + 1).fill(0);

  for (const k of inScope) {
    const card = getCardState(state, k.kana);
    boxCounts[card.box] += 1;
    if (card.seenCount === 0) untouched += 1;
    else if (card.box >= MASTERED_BOX) mastered += 1;
    else learning += 1;
    if (isDue(card, now)) due += 1;
  }

  return {
    total: inScope.length,
    due,
    mastered,
    learning,
    untouched,
    boxCounts,
  };
}

function resetProgress() {
  localStorage.removeItem(STORAGE_KEY);
}
