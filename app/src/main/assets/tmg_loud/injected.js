(() => {
  if (window.__TMG_AUDIO_ENGINE__) return;

  const PRESETS = {
    normal: { highpass: 85, lowpass: 18000 },
    deep:   { highpass: 65, lowpass: 2400 },
    chip:   { highpass: 220, lowpass: 9500 },
    robot:  { highpass: 140, lowpass: 4200 }
  };

  const state = {
    outputVolume: 200000,
    micGain: 1000000,
    loudMic: true,
    reverbEnabled: true,
    reverbMix: 0.42,
    voiceChanger: "normal",
    muted: false,
    contexts: [],
    micGainNodes: [],
    outGainNodes: [],
    reverbWetNodes: [],
    reverbDryNodes: [],
    hpNodes: [],
    lpNodes: [],
    mediaElements: new WeakSet()
  };

  window.__TMG_AUDIO_ENGINE__ = state;

  function numOr(val, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return fallback;
    return Math.min(max, n);
  }

  function createImpulseResponse(ctx, seconds = 2.2, decay = 2.6) {
    const rate = ctx.sampleRate || 48000;
    const len = Math.floor(rate * seconds);
    const impulse = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        const preDelay = i < rate * 0.035 ? 0.15 : 1.0;
        data[i] = (Math.random() * 2 - 1) * env * preDelay;
      }
    }
    return impulse;
  }

  function attachAudioElementBoost(el) {
    if (!el || state.mediaElements.has(el)) return;
    if (!(el instanceof HTMLMediaElement)) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const src = ctx.createMediaElementSource(el);
      const outGain = ctx.createGain();

      outGain.gain.value = state.muted ? 0 : state.outputVolume;
      src.connect(outGain);
      outGain.connect(ctx.destination);

      state.mediaElements.add(el);
      state.contexts.push(ctx);
      state.outGainNodes.push(outGain);

      const resume = () => {
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
      };
      el.addEventListener("play", resume, { passive: true });
      el.addEventListener("playing", resume, { passive: true });
    } catch (_e) {}
  }

  function scanMediaElements(root = document) {
    try {
      root.querySelectorAll("audio, video").forEach((el) => attachAudioElementBoost(el));
    } catch (_e) {}
  }

  function applySettings() {
    const preset = PRESETS[state.voiceChanger] || PRESETS.normal;
    const micVal = state.muted ? 0 : state.micGain;
    const outVal = state.muted ? 0 : state.outputVolume;
    const wetVal = state.muted || !state.reverbEnabled ? 0 : state.reverbMix;
    const dryVal = state.muted ? 0 : 1.0;

    state.micGainNodes.forEach((n) => {
      try { n.gain.value = micVal; } catch (_e) {}
    });
    state.outGainNodes.forEach((n) => {
      try { n.gain.value = outVal; } catch (_e) {}
    });
    state.reverbWetNodes.forEach((n) => {
      try { n.gain.value = wetVal; } catch (_e) {}
    });
    state.reverbDryNodes.forEach((n) => {
      try { n.gain.value = dryVal; } catch (_e) {}
    });
    state.hpNodes.forEach((n) => {
      try { n.frequency.value = preset.highpass; } catch (_e) {}
    });
    state.lpNodes.forEach((n) => {
      try { n.frequency.value = preset.lowpass; } catch (_e) {}
    });
  }

  function wrapGetUserMedia() {
    const md = navigator.mediaDevices;
    if (!md || typeof md.getUserMedia !== "function") return;
    const orig = md.getUserMedia.bind(md);

    md.getUserMedia = async (constraints) => {
      const cfg = constraints ? { ...constraints } : { audio: true };
      if (cfg.audio) {
        cfg.audio = typeof cfg.audio === "object"
          ? { ...cfg.audio, echoCancellation: true, noiseSuppression: !state.loudMic, autoGainControl: false }
          : { echoCancellation: true, noiseSuppression: !state.loudMic, autoGainControl: false, channelCount: 1 };
      }

      const raw = await orig(cfg);
      if (!raw.getAudioTracks().length) return raw;

      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return raw;

        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(raw);

        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = (PRESETS[state.voiceChanger] || PRESETS.normal).highpass;

        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = (PRESETS[state.voiceChanger] || PRESETS.normal).lowpass;

        const micGain = ctx.createGain();
        micGain.gain.value = state.muted ? 0 : state.micGain;

        const dryGain = ctx.createGain();
        const wetGain = ctx.createGain();
        const convolver = ctx.createConvolver();
        convolver.buffer = createImpulseResponse(ctx, 2.2, 2.6);

        const echoDelay = ctx.createDelay(1.0);
        echoDelay.delayTime.value = 0.24;
        const echoFeedback = ctx.createGain();
        echoFeedback.gain.value = 0.28;

        dryGain.gain.value = state.muted ? 0 : 1.0;
        wetGain.gain.value = state.muted || !state.reverbEnabled ? 0 : state.reverbMix;

        const dst = ctx.createMediaStreamDestination();

        src.connect(hp);
        hp.connect(lp);
        lp.connect(micGain);

        micGain.connect(dryGain);
        dryGain.connect(dst);

        micGain.connect(convolver);
        convolver.connect(wetGain);
        micGain.connect(echoDelay);
        echoDelay.connect(echoFeedback);
        echoFeedback.connect(echoDelay);
        echoDelay.connect(wetGain);
        wetGain.connect(dst);

        state.contexts.push(ctx);
        state.micGainNodes.push(micGain);
        state.reverbDryNodes.push(dryGain);
        state.reverbWetNodes.push(wetGain);
        state.hpNodes.push(hp);
        state.lpNodes.push(lp);

        if (ctx.state === "suspended") ctx.resume().catch(() => {});

        const tracks = dst.stream.getAudioTracks();
        const vTracks = raw.getVideoTracks();
        const out = new MediaStream([...tracks, ...vTracks]);
        out.getTracks = () => [...tracks, ...vTracks];
        out.getAudioTracks = () => tracks;
        out.getVideoTracks = () => vTracks;

        window.addEventListener("beforeunload", () => {
          raw.getTracks().forEach((t) => { try { t.stop(); } catch (_e) {} });
          ctx.close().catch(() => {});
        }, { once: true });

        return out;
      } catch (_e) {
        return raw;
      }
    };
  }

  function observeDom() {
    if (!document.body) return;
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (!(n instanceof Element)) continue;
          if (n.matches("audio, video")) attachAudioElementBoost(n);
          else if (n.querySelector) scanMediaElements(n);
        }
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  window.__TMG_SET_AUDIO__ = (cfg = {}) => {
    if (cfg.outputVolume !== undefined) state.outputVolume = numOr(cfg.outputVolume, 200000, state.outputVolume);
    if (cfg.micGain !== undefined) state.micGain = numOr(cfg.micGain, 1000000, state.micGain);
    if (cfg.loudMic !== undefined) state.loudMic = Boolean(cfg.loudMic);
    if (cfg.reverbEnabled !== undefined) state.reverbEnabled = Boolean(cfg.reverbEnabled);
    if (cfg.reverbMix !== undefined) state.reverbMix = numOr(cfg.reverbMix, 1, state.reverbMix);
    if (cfg.voiceChanger !== undefined && PRESETS[cfg.voiceChanger]) state.voiceChanger = cfg.voiceChanger;
    if (cfg.muted !== undefined) state.muted = Boolean(cfg.muted);
    applySettings();
  };

  wrapGetUserMedia();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { scanMediaElements(); observeDom(); }, { once: true });
  } else {
    scanMediaElements();
    observeDom();
  }
})();
