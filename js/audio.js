// Web Speech API Pronunciation Engine (supports UK/US accent & speed toggle)

window.AudioEngine = (function () {
  let cachedVoices = [];

  function loadVoices() {
    if (!("speechSynthesis" in window)) return;
    cachedVoices = window.speechSynthesis.getVoices() || [];
  }

  if ("speechSynthesis" in window) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  function pickVoice(lang) {
    if (!cachedVoices.length) loadVoices();
    const prefix = lang.toLowerCase();
    // Prefer Google / Microsoft / Natural voices matching the target locale
    const exact = cachedVoices.filter((v) => v.lang.toLowerCase() === prefix);
    if (exact.length) {
      const preferred = exact.find((v) =>
        /google|natural|neural|daniel|serena|samantha|libby|sonia/i.test(v.name)
      );
      return preferred || exact[0];
    }
    const fallback = cachedVoices.find((v) =>
      v.lang.toLowerCase().startsWith(prefix.slice(0, 2))
    );
    return fallback || null;
  }

  function speak(text, accent, rate) {
    if (!text) return false;
    if (!("speechSynthesis" in window)) {
      alert("您的瀏覽器不支援內建語音朗讀功能。");
      return false;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const targetLang = accent || "en-GB";
    utter.lang = targetLang;
    utter.rate = rate || 1.0;
    const voice = pickVoice(targetLang);
    if (voice) utter.voice = voice;
    window.speechSynthesis.speak(utter);
    return true;
  }

  function stop() {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  return { speak, stop };
})();
