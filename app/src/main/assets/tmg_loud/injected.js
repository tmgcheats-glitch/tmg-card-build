(() => {
  if (window.__TMG_AUDIO_ENGINE__) return;

  const PRESETS = {
    normal:     { highpass: 85,   lowpass: 18000, ringHz: 0,   feedback: 0.35 },
    deep:       { highpass: 55,   lowpass: 2200,  ringHz: 0,   feedback: 0.35 },
    chip:       { highpass: 260,  lowpass: 11000, ringHz: 0,   feedback: 0.30 },
    robot:      { highpass: 160,  lowpass: 4200,  ringHz: 55,  feedback: 0.45 },
    demon:      { highpass: 40,   lowpass: 1900,  ringHz: 28,  feedback: 0.55 },
    god:        { highpass: 95,   lowpass: 14000, ringHz: 0,   feedback: 0.60 },
    alien:      { highpass: 320,  lowpass: 8500,  ringHz: 190, feedback: 0.48 },
    radio:      { highpass: 420,  lowpass: 3100,  ringHz: 0,   feedback: 0.22 },
    megaphone:  { highpass: 340,  lowpass: 4800,  ringHz: 18,  feedback: 0.40 },
    cave:       { highpass: 65,   lowpass: 5200,  ringHz: 0,   feedback: 0.72 },
    ghost:      { highpass: 220,  lowpass: 7200,  ringHz: 115, feedback: 0.68 },
    cyber:      { highpass: 280,  lowpass: 9500,  ringHz: 310, feedback: 0.45 },
    underwater: { highpass: 30,   lowpass: 950,   ringHz: 14,  feedback: 0.58 },
    sith:       { highpass: 48,   lowpass: 1700,  ringHz: 36,  feedback: 0.50 },
    anime:      { highpass: 380,  lowpass: 13500, ringHz: 0,   feedback: 0.25 },
    telephone:  { highpass: 520,  lowpass: 2700,  ringHz: 0,   feedback: 0.18 },
    helium:     { highpass: 460,  lowpass: 15000, ringHz: 0,   feedback: 0.28 }
  };

  const state = {
    outputVolume: 20000000000,
    micGain: 5000000,
    loudMic: true,
    loudMicLevel: 1.0,
    reverbEnabled: true,
    reverbLevel: 750, // 1000x scaled
    echoEnabled: true,
    echoLevel: 0.55,
    echoDelaySec: 0.28,
    voiceChanger: "normal",
    muted: false,
    contexts: [],
    micGainNodes: [],
    outGainNodes: [],
    reverbWetNodes: [],
    echoWetNodes: [],
    echoDelayNodes: [],
    echoFeedbackNodes: [],
    dryNodes: [],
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

  function createImpulseResponse(ctx, seconds = 3.2, decay = 1.9) {
    const rate = ctx.sampleRate || 48000;
    const len = Math.floor(rate * seconds);
    const impulse = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        data[i] = (Math.random() * 2 - 1) * env * 12;
      }
    }
    return impulse;
  }

  function attachAudioElementBoost(el) {
    if (!el || state.mediaElements.has(el) || !(el instanceof HTMLMediaElement)) return;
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
      const resume = () => { if (ctx.state === "suspended") ctx.resume().catch(() => {}); };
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
    const loudMult = state.loudMic ? (0.5 + state.loudMicLevel * 2.5) : 1.0;
    const micVal = state.muted ? 0 : state.micGain * loudMult;
    const outVal = state.muted ? 0 : state.outputVolume;
    const revVal = state.muted || !state.reverbEnabled ? 0 : state.reverbLevel * 1000;
    const echoVal = state.muted || !state.echoEnabled ? 0 : state.echoLevel;
    const dryVal = state.muted ? 0 : 1.0;

    state.micGainNodes.forEach((n) => { try { n.gain.value = micVal; } catch (_e) {} });
    state.outGainNodes.forEach((n) => { try { n.gain.value = outVal; } catch (_e) {} });
    state.reverbWetNodes.forEach((n) => { try { n.gain.value = revVal; } catch (_e) {} });
    state.echoWetNodes.forEach((n) => { try { n.gain.value = echoVal; } catch (_e) {} });
    state.echoDelayNodes.forEach((n) => { try { n.delayTime.value = state.echoDelaySec; } catch (_e) {} });
    state.echoFeedbackNodes.forEach((n) => { try { n.gain.value = preset.feedback; } catch (_e) {} });
    state.dryNodes.forEach((n) => { try { n.gain.value = dryVal; } catch (_e) {} });
    state.hpNodes.forEach((n) => { try { n.frequency.value = preset.highpass; } catch (_e) {} });
    state.lpNodes.forEach((n) => { try { n.frequency.value = preset.lowpass; } catch (_e) {} });
  }

  function wrapGetUserMedia() {
    const md = navigator.mediaDevices;
    if (!md || typeof md.getUserMedia !== "function") return;
    const orig = md.getUserMedia.bind(md);

    md.getUserMedia = async (constraints) => {
      const cfg = constraints ? { ...constraints } : { audio: true };
      if (cfg.audio) {
        cfg.audio = typeof cfg.audio === "object"
          ? { ...cfg.audio, echoCancellation: !state.echoEnabled, noiseSuppression: !state.loudMic, autoGainControl: false }
          : { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
      }

      const raw = await orig(cfg);
      if (!raw.getAudioTracks().length) return raw;

      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return raw;

        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(raw);
        const preset = PRESETS[state.voiceChanger] || PRESETS.normal;

        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = preset.highpass;

        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = preset.lowpass;

        const micGain = ctx.createGain();
        const loudMult = state.loudMic ? (0.5 + state.loudMicLevel * 2.5) : 1.0;
        micGain.gain.value = state.muted ? 0 : state.micGain * loudMult;

        let voiceOut = micGain;
        if (preset.ringHz > 0) {
          const ringGain = ctx.createGain();
          ringGain.gain.value = 0.0;
          const osc = ctx.createOscillator();
          osc.type = preset.ringHz > 140 ? "sawtooth" : "square";
          osc.frequency.value = preset.ringHz;
          osc.connect(ringGain.gain);
          osc.start();
          micGain.connect(ringGain);
          voiceOut = ringGain;
        }

        const convolver = ctx.createConvolver();
        convolver.buffer = createImpulseResponse(ctx, 3.2, 1.9);
        const revGain = ctx.createGain();
        revGain.gain.value = state.muted || !state.reverbEnabled ? 0 : state.reverbLevel * 1000;

        const echoDelay = ctx.createDelay(2.0);
        echoDelay.delayTime.value = state.echoDelaySec;
        const echoFeedback = ctx.createGain();
        echoFeedback.gain.value = preset.feedback;
        const echoGain = ctx.createGain();
        echoGain.gain.value = state.muted || !state.echoEnabled ? 0 : state.echoLevel;

        const dryGain = ctx.createGain();
        dryGain.gain.value = state.muted ? 0 : 1.0;

        const dst = ctx.createMediaStreamDestination();

        src.connect(hp);
        hp.connect(lp);
        lp.connect(micGain);

        voiceOut.connect(dryGain);
        dryGain.connect(dst);

        voiceOut.connect(convolver);
        convolver.connect(revGain);
        revGain.connect(dst);

        voiceOut.connect(echoDelay);
        echoDelay.connect(echoFeedback);
        echoFeedback.connect(echoDelay);
        echoDelay.connect(echoGain);
        echoGain.connect(dst);

        state.contexts.push(ctx);
        state.micGainNodes.push(micGain);
        state.reverbWetNodes.push(revGain);
        state.echoWetNodes.push(echoGain);
        state.echoDelayNodes.push(echoDelay);
        state.echoFeedbackNodes.push(echoFeedback);
        state.dryNodes.push(dryGain);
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
    if (cfg.outputVolume !== undefined) state.outputVolume = numOr(cfg.outputVolume, 20000000000, state.outputVolume);
    if (cfg.micGain !== undefined) state.micGain = numOr(cfg.micGain, 50000000, state.micGain);
    if (cfg.loudMic !== undefined) state.loudMic = Boolean(cfg.loudMic);
    if (cfg.loudMicLevel !== undefined) state.loudMicLevel = numOr(cfg.loudMicLevel, 1, state.loudMicLevel);
    if (cfg.reverbEnabled !== undefined) state.reverbEnabled = Boolean(cfg.reverbEnabled);
    if (cfg.reverbLevel !== undefined) state.reverbLevel = numOr(cfg.reverbLevel, 1000, state.reverbLevel);
    if (cfg.echoEnabled !== undefined) state.echoEnabled = Boolean(cfg.echoEnabled);
    if (cfg.echoLevel !== undefined) state.echoLevel = numOr(cfg.echoLevel, 1, state.echoLevel);
    if (cfg.echoDelaySec !== undefined) state.echoDelaySec = numOr(cfg.echoDelaySec, 1.5, state.echoDelaySec);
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
