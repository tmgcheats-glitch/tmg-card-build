(() => {
  if (window.__TMG_LOUD_V2__) return;
  window.__TMG_LOUD_V2__ = true;

  const BOOST_BASE = 10000;
  const MAX_MULTIPLIER = 90000;

  const state = {
    micBoost: BOOST_BASE,
    disturbanceBoost: BOOST_BASE,
    smoothing: 0.015,
    nodes: new Set(),
    ctx: null,
    masterGain: null,
    noiseGain: null
  };

  function ensureAudioEngine() {
    if (state.ctx) return state.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.value = state.micBoost;

    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0;

    noiseSource.connect(noiseGain);
    noiseGain.connect(masterGain);
    masterGain.connect(ctx.destination);
    noiseSource.start();

    state.ctx = ctx;
    state.masterGain = masterGain;
    state.noiseGain = noiseGain;
    return ctx;
  }

  function applySmoothLevels() {
    const ctx = state.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;

    const micTarget = Math.min(Math.max(state.micBoost, 1), MAX_MULTIPLIER * BOOST_BASE);
    const distTarget = Math.min(Math.max(state.disturbanceBoost, 0), MAX_MULTIPLIER * BOOST_BASE);

    state.masterGain?.gain.setTargetAtTime(micTarget, now, state.smoothing);
    state.noiseGain?.gain.setTargetAtTime(distTarget > 0 ? distTarget / BOOST_BASE : 0, now, state.smoothing);

    state.nodes.forEach((gainNode) => {
      try {
        gainNode.gain.setTargetAtTime(micTarget, now, state.smoothing);
      } catch (_) {}
    });
  }

  const origGetUserMedia = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
  if (origGetUserMedia) {
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await origGetUserMedia(constraints);
      try {
        const ctx = ensureAudioEngine();
        if (ctx && stream.getAudioTracks().length) {
          if (ctx.state === "suspended") await ctx.resume();
          const src = ctx.createMediaStreamSource(stream);
          const gain = ctx.createGain();
          gain.gain.value = state.micBoost;
          src.connect(gain);
          gain.connect(state.masterGain);
          state.nodes.add(gain);
        }
      } catch (_) {}
      return stream;
    };
  }

  window.TMG_LOUD = {
    setMicMultiplier(mult) {
      state.micBoost = Math.max(1, Number(mult) || 1) * BOOST_BASE;
      ensureAudioEngine();
      applySmoothLevels();
    },
    setDisturbanceMultiplier(mult) {
      state.disturbanceBoost = Math.max(0, Number(mult) || 0) * BOOST_BASE;
      ensureAudioEngine();
      applySmoothLevels();
    },
    getState() {
      return {
        micBoost: state.micBoost,
        disturbanceBoost: state.disturbanceBoost,
        base: BOOST_BASE
      };
    }
  };
})();
