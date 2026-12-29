(() => {
  if (window.__TMG_AUDIO_ENGINE__) return;

  const state = {
    micGain: 2.0,
    outputGain: 1.5,
    compressorEnabled: true,
    noiseGateEnabled: true,
    muted: false,
    contexts: [],
    gainNodes: [],
    compressorNodes: [],
    outputGainNodes: [],
    mediaElements: new WeakSet()
  };

  window.__TMG_AUDIO_ENGINE__ = state;

  function clamp(num, min, max, fallback) {
    const n = Number(num);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function createCompressor(ctx) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 18;
    comp.ratio.value = 8;
    comp.attack.value = 0.003;
    comp.release.value = 0.18;
    return comp;
  }

  function createLimiter(ctx) {
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -1.5;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.001;
    lim.release.value = 0.08;
    return lim;
  }

  function attachAudioElementBoost(el) {
    if (!el || state.mediaElements.has(el)) return;
    if (!(el instanceof HTMLMediaElement)) return;

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(el);
      const outGain = ctx.createGain();
      const limiter = createLimiter(ctx);

      outGain.gain.value = state.muted ? 0 : state.outputGain;

      source.connect(outGain);
      outGain.connect(limiter);
      limiter.connect(ctx.destination);

      state.mediaElements.add(el);
      state.contexts.push(ctx);
      state.outputGainNodes.push(outGain);

      const resume = () => {
        if (ctx.state === "suspended") {
          ctx.resume().catch(() => {});
        }
      };
      el.addEventListener("play", resume, { passive: true });
      el.addEventListener("playing", resume, { passive: true });
    } catch (_err) {
      // Ignore CORS/media element errors on restricted streams
    }
  }

  function scanMediaElements(root = document) {
    try {
      const items = root.querySelectorAll("audio, video");
      items.forEach((item) => attachAudioElementBoost(item));
    } catch (_err) {}
  }

  function applyAllSettings() {
    const effectiveMic = state.muted ? 0 : state.micGain;
    const effectiveOut = state.muted ? 0 : state.outputGain;

    state.gainNodes.forEach((node) => {
      try {
        node.gain.setTargetAtTime(effectiveMic, node.context.currentTime, 0.02);
      } catch (_e) {}
    });

    state.compressorNodes.forEach((comp) => {
      try {
        if (state.compressorEnabled) {
          comp.threshold.setTargetAtTime(-18, comp.context.currentTime, 0.02);
          comp.ratio.setTargetAtTime(8, comp.context.currentTime, 0.02);
        } else {
          comp.threshold.setTargetAtTime(0, comp.context.currentTime, 0.02);
          comp.ratio.setTargetAtTime(1, comp.context.currentTime, 0.02);
        }
      } catch (_e) {}
    });

    state.outputGainNodes.forEach((outNode) => {
      try {
        outNode.gain.setTargetAtTime(effectiveOut, outNode.context.currentTime, 0.02);
      } catch (_e) {}
    });
  }

  function wrapGetUserMedia() {
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices || typeof mediaDevices.getUserMedia !== "function") return;

    const origGetUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);

    mediaDevices.getUserMedia = async (constraints) => {
      const normalized = constraints ? { ...constraints } : { audio: true };

      if (normalized.audio) {
        if (normalized.audio === true) {
          normalized.audio = {
            echoCancellation: true,
            noiseSuppression: state.noiseGateEnabled,
            autoGainControl: false,
            channelCount: 1
          };
        } else if (typeof normalized.audio === "object") {
          normalized.audio = {
            ...normalized.audio,
            noiseSuppression: state.noiseGateEnabled,
            autoGainControl: false
          };
        }
      }

      const rawStream = await origGetUserMedia(normalized);
      const audioTracks = rawStream.getAudioTracks();
      if (!audioTracks.length) return rawStream;

      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return rawStream;

        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(rawStream);

        const highPass = ctx.createBiquadFilter();
        highPass.type = "highpass";
        highPass.frequency.value = 85;

        const gainNode = ctx.createGain();
        gainNode.gain.value = state.muted ? 0 : state.micGain;

        const compressor = createCompressor(ctx);
        const limiter = createLimiter(ctx);
        const destination = ctx.createMediaStreamDestination();

        source.connect(highPass);
        highPass.connect(gainNode);
        gainNode.connect(compressor);
        compressor.connect(limiter);
        limiter.connect(destination);

        state.contexts.push(ctx);
        state.gainNodes.push(gainNode);
        state.compressorNodes.push(compressor);

        if (ctx.state === "suspended") {
          ctx.resume().catch(() => {});
        }

        const boostedTracks = destination.stream.getAudioTracks();
        const videoTracks = rawStream.getVideoTracks();
        const combined = new MediaStream([...boostedTracks, ...videoTracks]);

        const origStop = rawStream.getTracks.bind(rawStream);
        combined.getTracks = () => [...boostedTracks, ...videoTracks];
        combined.getAudioTracks = () => boostedTracks;
        combined.getVideoTracks = () => videoTracks;

        // Keep raw tracks alive while stopping original references cleanly on cleanup
        window.addEventListener("beforeunload", () => {
          origStop().forEach((t) => {
            try { t.stop(); } catch (_e) {}
          });
          ctx.close().catch(() => {});
        }, { once: true });

        return combined;
      } catch (_err) {
        return rawStream;
      }
    };
  }

  function observeDomForMedia() {
    if (!document.body) return;
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches("audio, video")) {
            attachAudioElementBoost(node);
          } else if (node.querySelector) {
            scanMediaElements(node);
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  window.__TMG_SET_AUDIO__ = (cfg = {}) => {
    if (cfg.micGain !== undefined) state.micGain = clamp(cfg.micGain, 0.2, 5.0, state.micGain);
    if (cfg.outputGain !== undefined) state.outputGain = clamp(cfg.outputGain, 0.2, 4.0, state.outputGain);
    if (cfg.compressorEnabled !== undefined) state.compressorEnabled = Boolean(cfg.compressorEnabled);
    if (cfg.noiseGateEnabled !== undefined) state.noiseGateEnabled = Boolean(cfg.noiseGateEnabled);
    if (cfg.muted !== undefined) state.muted = Boolean(cfg.muted);
    applyAllSettings();
  };

  wrapGetUserMedia();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      scanMediaElements(document);
      observeDomForMedia();
    }, { once: true });
  } else {
    scanMediaElements(document);
    observeDomForMedia();
  }
})();
