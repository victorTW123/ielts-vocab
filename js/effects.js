// Lightweight GPU-Accelerated Particle Effects Engine (60fps, auto-cleanup)
// Learned (left swipe): ⭐✨💚 star + heart fireworks
// Learning (right swipe): 🔥👍 fire + thumbs-up boost
// Daily Goal reached: 🎉🎊✨ celebration burst

window.EffectsEngine = (function () {
  function spawnBurst(emojis, originXRatio, originYRatio, count, spread) {
    const appEl = document.getElementById("app");
    if (!appEl) return;

    const rect = appEl.getBoundingClientRect();
    const ox = rect.width * originXRatio;
    const oy = rect.height * originYRatio;

    const container = document.createElement("div");
    container.className = "fx-layer";
    appEl.appendChild(container);

    for (let i = 0; i < count; i++) {
      const p = document.createElement("span");
      p.className = "fx-particle";
      p.textContent = emojis[i % emojis.length];
      p.style.left = ox + "px";
      p.style.top = oy + "px";

      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const dist = spread * (0.45 + Math.random() * 0.75);
      const tx = Math.cos(angle) * dist;
      const ty = Math.sin(angle) * dist - 36;
      const rot = (Math.random() - 0.5) * 90;
      const scale = 0.8 + Math.random() * 0.55;

      p.style.setProperty("--tx", `${tx.toFixed(1)}px`);
      p.style.setProperty("--ty", `${ty.toFixed(1)}px`);
      p.style.setProperty("--rot", `${rot.toFixed(0)}deg`);
      p.style.setProperty("--sc", scale.toFixed(2));
      p.style.animationDelay = `${(Math.random() * 0.08).toFixed(2)}s`;

      container.appendChild(p);
    }

    setTimeout(() => {
      container.remove();
    }, 850);
  }

  function playLearned() {
    spawnBurst(["⭐", "✨", "💚", "🌟", "💖"], 0.25, 0.45, 14, 115);
  }

  function playLearning() {
    spawnBurst(["🔥", "👍", "✨", "💪", "🔥"], 0.75, 0.45, 14, 115);
  }

  function playGoalReached() {
    spawnBurst(["🎉", "🎊", "⭐", "✨", "🏆", "💚"], 0.5, 0.35, 22, 160);
  }

  return {
    playLearned,
    playLearning,
    playGoalReached
  };
})();
