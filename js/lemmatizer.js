// Smart English Lemmatizer & Vocabulary Matcher
// Maps inflected forms in example sentences (e.g. "conducted", "subsidies", "approaches")
// back to their base headword cards without creating redundant cards.

window.VocabIndex = (function () {
  const byId = new Map();
  const byWord = new Map(); // lowercase word -> array of cards
  const byFamily = new Map(); // lowercase family key -> array of cards (meanings + phrases)

  const IRREGULAR_MAP = {
    bore: "bear",
    borne: "bear",
    withstood: "withstand",
    led: "lead",
    held: "hold",
    drawn: "draw",
    driven: "drive",
    grown: "grow",
    arose: "arise",
    arisen: "arise",
    sought: "seek",
    undergone: "undergo",
    measurements: "measure",
    measurement: "measure",
    subsidies: "subsidy",
    disparities: "disparity",
    discrepancies: "discrepancy",
    varies: "vary",
    varied: "vary",
    varying: "vary"
  };

  function getFamilyKey(card) {
    if (!card) return "";
    return (card.family || card.word || "").toLowerCase();
  }

  function init(vocabList) {
    byId.clear();
    byWord.clear();
    byFamily.clear();
    vocabList.forEach((card) => {
      byId.set(card.id, card);
      const key = card.word.toLowerCase();
      if (!byWord.has(key)) byWord.set(key, []);
      byWord.get(key).push(card);

      const fam = getFamilyKey(card);
      if (!byFamily.has(fam)) byFamily.set(fam, []);
      byFamily.get(fam).push(card);
    });
  }

  function getCard(id) {
    return byId.get(id) || null;
  }

  function getCardsByWord(word) {
    if (!word) return [];
    return byWord.get(word.toLowerCase()) || [];
  }

  function getSiblingCards(card) {
    if (!card) return [];
    return getCardsByWord(card.word).filter((c) => c.id !== card.id);
  }

  function getFamilyGroup(card) {
    if (!card) return { meanings: [], phrases: [], all: [] };
    const all = byFamily.get(getFamilyKey(card)) || [card];
    const meanings = all.filter((c) => !c.isPhrase);
    const phrases = all.filter((c) => c.isPhrase);
    return { meanings, phrases, all };
  }

  // Generate candidate lemmas for an English word token
  function getCandidateLemmas(rawToken) {
    const w = rawToken.toLowerCase().replace(/^['’]+|['’]+$/g, "");
    if (!w || w.length < 3) return [];

    const candidates = [w];
    if (IRREGULAR_MAP[w]) candidates.push(IRREGULAR_MAP[w]);

    // Possessive 's
    if (w.endsWith("'s") || w.endsWith("’s")) {
      candidates.push(w.slice(0, -2));
    }

    // Plurals & 3rd-person singular
    if (w.endsWith("ies") && w.length > 4) {
      candidates.push(w.slice(0, -3) + "y");
    }
    if (w.endsWith("es") && w.length > 4) {
      candidates.push(w.slice(0, -2));
      candidates.push(w.slice(0, -1));
    }
    if (w.endsWith("s") && !w.endsWith("ss") && w.length > 3) {
      candidates.push(w.slice(0, -1));
    }

    // Past tense / past participle (-ed, -ied, -d, doubled consonant)
    if (w.endsWith("ied") && w.length > 4) {
      candidates.push(w.slice(0, -3) + "y");
    }
    if (w.endsWith("ed") && w.length > 4) {
      candidates.push(w.slice(0, -2));
      candidates.push(w.slice(0, -1)); // e.g. allocated -> allocate
      const stem = w.slice(0, -2);
      if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
        candidates.push(stem.slice(0, -1));
      }
    }

    // Present participle (-ing)
    if (w.endsWith("ing") && w.length > 5) {
      candidates.push(w.slice(0, -3));
      candidates.push(w.slice(0, -3) + "e"); // e.g. allocating -> allocate
      const stem = w.slice(0, -3);
      if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
        candidates.push(stem.slice(0, -1));
      }
    }

    // Comparatives / adverbs
    if (w.endsWith("ly") && w.length > 5) {
      candidates.push(w.slice(0, -2));
    }
    if (w.endsWith("er") && w.length > 4) {
      candidates.push(w.slice(0, -2));
      candidates.push(w.slice(0, -1));
    }

    return [...new Set(candidates)];
  }

  // Match a token against the vocabulary; returns { baseWord, matchedToken, isInflected, cards } or null
  function lookupToken(rawToken, excludeWord) {
    const clean = rawToken.toLowerCase().replace(/^['’]+|['’]+$/g, "");
    if (!clean) return null;
    const candidates = getCandidateLemmas(clean);
    for (const cand of candidates) {
      if (byWord.has(cand)) {
        if (excludeWord && cand === excludeWord.toLowerCase()) {
          return null; // Don't underline the card's own headword
        }
        return {
          baseWord: cand,
          matchedToken: rawToken,
          isInflected: cand !== clean,
          cards: byWord.get(cand)
        };
      }
    }
    return null;
  }

  // Tokenize an English sentence into clickable vocab spans and plain text segments
  function tokenizeSentence(sentence, excludeWord) {
    // Split keeping English words (including apostrophes) separate from punctuation/spaces
    const parts = sentence.split(/([A-Za-z]+(?:['’][A-Za-z]+)?)/g);
    return parts.map((part) => {
      if (!part) return { text: "", match: null };
      if (/^[A-Za-z]/.test(part)) {
        const match = lookupToken(part, excludeWord);
        return { text: part, match };
      }
      return { text: part, match: null };
    });
  }

  return {
    init,
    getCard,
    getCardsByWord,
    getSiblingCards,
    getFamilyKey,
    getFamilyGroup,
    lookupToken,
    tokenizeSentence
  };
})();
