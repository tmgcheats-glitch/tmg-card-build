(() => {
  if (document.getElementById("tmg-loud-panel")) return;

  const style = document.createElement("style");
  style.textContent = `
    #tmg-loud-panel {
      position: fixed; right: 12px; bottom: 76px; z-index: 999999;
      width: 240px; padding: 12px; border-radius: 14px;
      background: rgba(10, 10, 10, 0.92); color: #fff;
      border: 1px solid rgba(255,255,255,0.18);
      font-family: system-ui, -apple-system, sans-serif;
      backdrop-filter: blur(6px);
      transform: translateZ(0);
    }
    #tmg-loud-panel .row { margin-bottom: 10px; }
    #tmg-loud-panel .lbl { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 4px; }
    #tmg-loud-panel input[type=range] {
      -webkit-appearance: none; width: 100%; height: 6px; border-radius: 999px;
      background: rgba(255,255,255,0.22); outline: none; touch-action: none;
    }
    #tmg-loud-panel input[type=range]::-webkit-slider-thumb {
      -webkit-appearance: none; width: 18px; height: 18px; border-radius: 50%;
      background: #fff; cursor: pointer; box-shadow: 0 0 8px rgba(255,255,255,0.6);
    }
  `;
  document.head.appendChild(style);

  const panel = document.createElement("div");
  panel.id = "tmg-loud-panel";
  panel.innerHTML = `
    <div class="row">
      <div class="lbl"><span>Loud Mic</span><span id="tmg-mic-val">10,000x</span></div>
      <input id="tmg-mic-slider" type="range" min="1" max="90" step="0.1" value="1">
    </div>
    <div class="row">
      <div class="lbl"><span>Disturbance</span><span id="tmg-dist-val">10,000x</span></div>
      <input id="tmg-dist-slider" type="range" min="0" max="90" step="0.1" value="1">
    </div>
  `;
  document.body.appendChild(panel);

  const micSlider = panel.querySelector("#tmg-mic-slider");
  const distSlider = panel.querySelector("#tmg-dist-slider");
  const micVal = panel.querySelector("#tmg-mic-val");
  const distVal = panel.querySelector("#tmg-dist-val");

  let rafId = null;
  let pendingMic = 1;
  let pendingDist = 1;

  function flushFrame() {
    rafId = null;
    const micTotal = Math.round(pendingMic * 10000);
    const distTotal = Math.round(pendingDist * 10000);
    micVal.textContent = micTotal.toLocaleString() + "x";
    distVal.textContent = distTotal.toLocaleString() + "x";
    window.TMG_LOUD?.setMicMultiplier(pendingMic);
    window.TMG_LOUD?.setDisturbanceMultiplier(pendingDist);
  }

  function scheduleUpdate() {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(flushFrame);
  }

  micSlider.addEventListener("input", (e) => {
    pendingMic = parseFloat(e.target.value) || 1;
    scheduleUpdate();
  }, { passive: true });

  distSlider.addEventListener("input", (e) => {
    pendingDist = parseFloat(e.target.value) || 0;
    scheduleUpdate();
  }, { passive: true });
})();
