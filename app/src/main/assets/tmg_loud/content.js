(() => {
  if (window.__TMG_PANEL_LOADED__) return;
  window.__TMG_PANEL_LOADED__ = true;

  const STORAGE_KEY = "tmg_audio_panel_prefs_v1";
  const defaults = {
    micGain: 2.0,
    outputGain: 1.5,
    compressorEnabled: true,
    noiseGateEnabled: true,
    muted: false,
    minimized: true
  };

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...defaults };
      return { ...defaults, ...JSON.parse(raw) };
    } catch (_e) {
      return { ...defaults };
    }
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch (_e) {}
  }

  const prefs = loadPrefs();

  function syncEngine() {
    if (typeof window.__TMG_SET_AUDIO__ === "function") {
      window.__TMG_SET_AUDIO__({
        micGain: prefs.micGain,
        outputGain: prefs.outputGain,
        compressorEnabled: prefs.compressorEnabled,
        noiseGateEnabled: prefs.noiseGateEnabled,
        muted: prefs.muted
      });
    }
    savePrefs(prefs);
  }

  function buildUi() {
    if (!document.body) return;

    const existing = document.getElementById("tmg-audio-root");
    if (existing) existing.remove();

    const root = document.createElement("div");
    root.id = "tmg-audio-root";
    root.innerHTML = `
      <style>
        #tmg-audio-root {
          position: fixed;
          right: 12px;
          bottom: 84px;
          z-index: 2147483647;
          font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
          color: #f4f6fb;
          user-select: none;
        }
        #tmg-fab {
          width: 46px;
          height: 46px;
          border-radius: 999px;
          border: 1px solid rgba(255,255,255,0.28);
          background: rgba(20, 24, 34, 0.85);
          backdrop-filter: blur(10px);
          color: #fff;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.5px;
          box-shadow: 0 8px 24px rgba(0,0,0,0.45);
          cursor: pointer;
        }
        #tmg-card {
          width: 248px;
          padding: 12px;
          border-radius: 16px;
          border: 1px solid rgba(255,255,255,0.22);
          background: rgba(15, 18, 27, 0.92);
          backdrop-filter: blur(14px);
          box-shadow: 0 12px 32px rgba(0,0,0,0.55);
          display: none;
        }
        #tmg-card.open { display: block; }
        .tmg-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 10px;
          font-size: 13px;
          font-weight: 700;
        }
        .tmg-row {
          margin-bottom: 10px;
          font-size: 12px;
        }
        .tmg-row label {
          display: flex;
          justify-content: space-between;
          margin-bottom: 4px;
          color: #cbd5e1;
        }
        .tmg-row input[type="range"] {
          width: 100%;
          accent-color: #60a5fa;
        }
        .tmg-toggles {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 6px;
          margin-bottom: 8px;
        }
        .tmg-btn {
          padding: 7px 8px;
          border-radius: 10px;
          border: 1px solid rgba(255,255,255,0.18);
          background: rgba(255,255,255,0.08);
          color: #f8fafc;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
        }
        .tmg-btn.active {
          background: rgba(59, 130, 246, 0.35);
          border-color: rgba(147, 197, 253, 0.7);
        }
        .tmg-btn.danger.active {
          background: rgba(239, 68, 68, 0.38);
          border-color: rgba(252, 165, 165, 0.75);
        }
        .tmg-mini-close {
          border: none;
          background: transparent;
          color: #94a3b8;
          font-size: 15px;
          cursor: pointer;
        }
      </style>
      <button id="tmg-fab" type="button" title="TMG Audio">MIC</button>
      <div id="tmg-card">
        <div class="tmg-head">
          <span>TMG Audio Boost</span>
          <button id="tmg-close" class="tmg-mini-close" type="button">✕</button>
        </div>
        <div class="tmg-row">
          <label><span>Mic Gain</span><span id="tmg-mic-val"></span></label>
          <input id="tmg-mic-range" type="range" min="0.5" max="4.0" step="0.1" />
        </div>
        <div class="tmg-row">
          <label><span>Output Gain</span><span id="tmg-out-val"></span></label>
          <input id="tmg-out-range" type="range" min="0.5" max="3.0" step="0.1" />
        </div>
        <div class="tmg-toggles">
          <button id="tmg-comp" class="tmg-btn" type="button">Compressor</button>
          <button id="tmg-gate" class="tmg-btn" type="button">Noise Suppr.</button>
        </div>
        <div class="tmg-toggles">
          <button id="tmg-mute" class="tmg-btn danger" type="button">Mute All</button>
          <button id="tmg-reset" class="tmg-btn" type="button">Reset</button>
        </div>
      </div>
    `;

    document.body.appendChild(root);

    const fab = root.querySelector("#tmg-fab");
    const card = root.querySelector("#tmg-card");
    const closeBtn = root.querySelector("#tmg-close");
    const micRange = root.querySelector("#tmg-mic-range");
    const outRange = root.querySelector("#tmg-out-range");
    const micVal = root.querySelector("#tmg-mic-val");
    const outVal = root.querySelector("#tmg-out-val");
    const compBtn = root.querySelector("#tmg-comp");
    const gateBtn = root.querySelector("#tmg-gate");
    const muteBtn = root.querySelector("#tmg-mute");
    const resetBtn = root.querySelector("#tmg-reset");

    function render() {
      micRange.value = String(prefs.micGain);
      outRange.value = String(prefs.outputGain);
      micVal.textContent = `${prefs.micGain.toFixed(1)}x`;
      outVal.textContent = `${prefs.outputGain.toFixed(1)}x`;

      compBtn.classList.toggle("active", prefs.compressorEnabled);
      gateBtn.classList.toggle("active", prefs.noiseGateEnabled);
      muteBtn.classList.toggle("active", prefs.muted);
      muteBtn.textContent = prefs.muted ? "Unmute" : "Mute All";

      if (prefs.minimized) {
        card.classList.remove("open");
        fab.style.display = "block";
      } else {
        card.classList.add("open");
        fab.style.display = "none";
      }
    }

    fab.addEventListener("click", () => {
      prefs.minimized = false;
      render();
      savePrefs(prefs);
    });

    closeBtn.addEventListener("click", () => {
      prefs.minimized = true;
      render();
      savePrefs(prefs);
    });

    micRange.addEventListener("input", () => {
      prefs.micGain = Number(micRange.value);
      render();
      syncEngine();
    });

    outRange.addEventListener("input", () => {
      prefs.outputGain = Number(outRange.value);
      render();
      syncEngine();
    });

    compBtn.addEventListener("click", () => {
      prefs.compressorEnabled = !prefs.compressorEnabled;
      render();
      syncEngine();
    });

    gateBtn.addEventListener("click", () => {
      prefs.noiseGateEnabled = !prefs.noiseGateEnabled;
      render();
      syncEngine();
    });

    muteBtn.addEventListener("click", () => {
      prefs.muted = !prefs.muted;
      render();
      syncEngine();
    });

    resetBtn.addEventListener("click", () => {
      Object.assign(prefs, defaults, { minimized: false });
      render();
      syncEngine();
    });

    render();
    syncEngine();
  }

  window.setTmgMicGain = (value) => {
    prefs.micGain = Number(value) || defaults.micGain;
    syncEngine();
    const micRange = document.getElementById("tmg-mic-range");
    const micVal = document.getElementById("tmg-mic-val");
    if (micRange) micRange.value = String(prefs.micGain);
    if (micVal) micVal.textContent = `${prefs.micGain.toFixed(1)}x`;
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", buildUi, { once: true });
  } else {
    buildUi();
  }
})();
