(() => {
  if (window.__TMG_PANEL_LOADED__) return;
  window.__TMG_PANEL_LOADED__ = true;

  const STORAGE_KEY = "tmg_audio_panel_v3";
  const defaults = {
    outputVolume: 200000,
    micGain: 1000000,
    loudMic: true,
    reverbEnabled: true,
    reverbMix: 0.42,
    voiceChanger: "normal",
    muted: false,
    minimized: true
  };

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? { ...defaults, ...JSON.parse(raw) } : { ...defaults };
    } catch (_e) {
      return { ...defaults };
    }
  }

  function savePrefs(p) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch (_e) {}
  }

  const prefs = loadPrefs();

  function syncEngine() {
    if (typeof window.__TMG_SET_AUDIO__ === "function") {
      window.__TMG_SET_AUDIO__({
        outputVolume: prefs.outputVolume,
        micGain: prefs.micGain,
        loudMic: prefs.loudMic,
        reverbEnabled: prefs.reverbEnabled,
        reverbMix: prefs.reverbMix,
        voiceChanger: prefs.voiceChanger,
        muted: prefs.muted
      });
    }
    savePrefs(prefs);
  }

  function buildUi() {
    if (!document.body) return;
    document.getElementById("tmg-audio-root")?.remove();

    const root = document.createElement("div");
    root.id = "tmg-audio-root";
    root.innerHTML = `
      <style>
        #tmg-audio-root {
          position: fixed;
          right: 12px;
          bottom: 84px;
          z-index: 2147483647;
          font-family: system-ui, -apple-system, sans-serif;
          color: #f4f6fb;
          user-select: none;
        }
        #tmg-fab {
          width: 48px;
          height: 48px;
          border-radius: 999px;
          border: 1px solid rgba(255,255,255,0.3);
          background: rgba(20, 24, 34, 0.88);
          color: #fff;
          font-size: 12px;
          font-weight: 700;
          box-shadow: 0 8px 24px rgba(0,0,0,0.45);
          cursor: pointer;
        }
        #tmg-card {
          width: 262px;
          padding: 12px;
          border-radius: 16px;
          border: 1px solid rgba(255,255,255,0.22);
          background: rgba(15, 18, 27, 0.94);
          box-shadow: 0 12px 32px rgba(0,0,0,0.55);
          display: none;
        }
        #tmg-card.open { display: block; }
        .tmg-top {
          display: flex;
          justify-content: flex-end;
          margin-bottom: 6px;
        }
        .tmg-close {
          border: none;
          background: transparent;
          color: #94a3b8;
          font-size: 16px;
          cursor: pointer;
        }
        .tmg-slider {
          margin-bottom: 10px;
          font-size: 12px;
        }
        .tmg-slider input[type="range"] {
          width: 100%;
          accent-color: #60a5fa;
        }
        .tmg-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 6px;
          margin-bottom: 6px;
        }
        .tmg-btn {
          padding: 7px 6px;
          border-radius: 10px;
          border: 1px solid rgba(255,255,255,0.18);
          background: rgba(255,255,255,0.08);
          color: #f8fafc;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
        }
        .tmg-btn.active {
          background: rgba(59, 130, 246, 0.38);
          border-color: rgba(147, 197, 253, 0.75);
        }
        .tmg-btn.danger.active {
          background: rgba(239, 68, 68, 0.42);
          border-color: rgba(252, 165, 165, 0.8);
        }
      </style>
      <button id="tmg-fab" type="button">MIC</button>
      <div id="tmg-card">
        <div class="tmg-top">
          <button id="tmg-close" class="tmg-close" type="button">✕</button>
        </div>
        <div class="tmg-slider">
          <div>Output Volume</div>
          <input id="tmg-out-range" type="range" min="0" max="200000" step="1000" />
        </div>
        <div class="tmg-slider">
          <div>Gain</div>
          <input id="tmg-gain-range" type="range" min="0" max="1000000" step="1000" />
        </div>
        <div class="tmg-slider">
          <div>Reverb / Echo</div>
          <input id="tmg-rev-range" type="range" min="0" max="1" step="0.02" />
        </div>
        <div class="tmg-grid">
          <button id="tmg-loud" class="tmg-btn" type="button">Loud Mic</button>
          <button id="tmg-rev-toggle" class="tmg-btn" type="button">Reverb</button>
        </div>
        <div class="tmg-grid">
          <button class="tmg-btn tmg-vc" data-vc="normal" type="button">Normal</button>
          <button class="tmg-btn tmg-vc" data-vc="deep" type="button">Deep</button>
          <button class="tmg-btn tmg-vc" data-vc="chip" type="button">Chipmunk</button>
          <button class="tmg-btn tmg-vc" data-vc="robot" type="button">Robot</button>
        </div>
        <div class="tmg-grid">
          <button id="tmg-mute" class="tmg-btn danger" type="button">Mute</button>
          <button id="tmg-reset" class="tmg-btn" type="button">Reset</button>
        </div>
      </div>
    `;

    document.body.appendChild(root);

    const fab = root.querySelector("#tmg-fab");
    const card = root.querySelector("#tmg-card");
    const closeBtn = root.querySelector("#tmg-close");
    const outRange = root.querySelector("#tmg-out-range");
    const gainRange = root.querySelector("#tmg-gain-range");
    const revRange = root.querySelector("#tmg-rev-range");
    const loudBtn = root.querySelector("#tmg-loud");
    const revBtn = root.querySelector("#tmg-rev-toggle");
    const muteBtn = root.querySelector("#tmg-mute");
    const resetBtn = root.querySelector("#tmg-reset");
    const vcBtns = [...root.querySelectorAll(".tmg-vc")];

    function render() {
      outRange.value = String(prefs.outputVolume);
      gainRange.value = String(prefs.micGain);
      revRange.value = String(prefs.reverbMix);

      loudBtn.classList.toggle("active", prefs.loudMic);
      revBtn.classList.toggle("active", prefs.reverbEnabled);
      muteBtn.classList.toggle("active", prefs.muted);
      vcBtns.forEach((b) => b.classList.toggle("active", b.dataset.vc === prefs.voiceChanger));

      if (prefs.minimized) {
        card.classList.remove("open");
        fab.style.display = "block";
      } else {
        card.classList.add("open");
        fab.style.display = "none";
      }
    }

    fab.addEventListener("click", () => { prefs.minimized = false; render(); savePrefs(prefs); });
    closeBtn.addEventListener("click", () => { prefs.minimized = true; render(); savePrefs(prefs); });

    outRange.addEventListener("input", () => { prefs.outputVolume = Number(outRange.value); syncEngine(); });
    gainRange.addEventListener("input", () => { prefs.micGain = Number(gainRange.value); syncEngine(); });
    revRange.addEventListener("input", () => { prefs.reverbMix = Number(revRange.value); syncEngine(); });

    loudBtn.addEventListener("click", () => { prefs.loudMic = !prefs.loudMic; render(); syncEngine(); });
    revBtn.addEventListener("click", () => { prefs.reverbEnabled = !prefs.reverbEnabled; render(); syncEngine(); });

    vcBtns.forEach((b) => {
      b.addEventListener("click", () => {
        prefs.voiceChanger = b.dataset.vc || "normal";
        render();
        syncEngine();
      });
    });

    muteBtn.addEventListener("click", () => { prefs.muted = !prefs.muted; render(); syncEngine(); });
    resetBtn.addEventListener("click", () => {
      Object.assign(prefs, defaults, { minimized: false });
      render();
      syncEngine();
    });

    render();
    syncEngine();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", buildUi, { once: true });
  } else {
    buildUi();
  }
})();
