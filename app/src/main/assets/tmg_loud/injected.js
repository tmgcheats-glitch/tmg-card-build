(function () {
  'use strict';

  var MIC_EXTRA_MULT = 100;

  var settings = {
    loudMicActive:false, loudMicLevel:1,
    voiceLockActive:true,
    rawMicActive:true,
    priorityActive:false, priorityLevel:0.8,
    distortionActive:false, distortionLevel:0,
    bassActive:false, bassLevel:0.5,
    echoActive:false, echoLevel:0,
    reverbActive:false, reverbLevel:0,
    repeaterActive:false, repeaterLevel:0
  };

  var ctx = null;
  var gainNode = null, waveShaperNode = null, bassNode = null, compNode = null, tapNode = null;
  var echoMixNode = null, reverbMixNode = null, masterGain = null, speakAnalyser = null;
  var echoDelayNode = null, echoFeedbackNode = null, convolverNode = null;

  var repeaterScriptProc = null, repeaterSourceNode = null, repeaterChunks = [];
  var repeaterSilenceTimer = null, repeaterRecording = false, repeaterLooping = false;

  function makeDistortionCurve(amount) {
    var samples = 256, curve = new Float32Array(samples);
    for (var i = 0; i < samples; i++) {
      var x = (i * 2) / samples - 1;
      curve[i] = amount === 0 ? x : ((Math.PI + amount) * x) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  function createReverbIR(c, duration, decay) {
    var rate = c.sampleRate, length = Math.round(rate * duration);
    var buf = c.createBuffer(2, length, rate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
    return buf;
  }

  function stopRepeaterLoop() {
    if (repeaterSourceNode) {
      try { repeaterSourceNode.stop(); } catch (e) {}
      try { repeaterSourceNode.disconnect(); } catch (e) {}
      repeaterSourceNode = null;
    }
    repeaterLooping = false;
  }

  function stopRepeaterCapture() {
    clearTimeout(repeaterSilenceTimer);
    repeaterSilenceTimer = null;
    repeaterRecording = false;
    if (repeaterScriptProc) {
      repeaterScriptProc.onaudioprocess = null;
      try { repeaterScriptProc.disconnect(); } catch (e) {}
      repeaterScriptProc = null;
    }
    repeaterChunks = [];
  }

  function loopRecordedAudio() {
    if (repeaterChunks.length === 0) { startRepeaterCapture(); return; }
    var total = repeaterChunks.reduce(function (s, c) { return s + c.length; }, 0);
    var buffer = ctx.createBuffer(1, total, ctx.sampleRate);
    var channel = buffer.getChannelData(0), offset = 0;
    for (var i = 0; i < repeaterChunks.length; i++) { channel.set(repeaterChunks[i], offset); offset += repeaterChunks[i].length; }
    stopRepeaterLoop();
    repeaterSourceNode = ctx.createBufferSource();
    repeaterSourceNode.buffer = buffer;
    repeaterSourceNode.loop = true;
    repeaterSourceNode.connect(masterGain);
    repeaterSourceNode.start();
    repeaterLooping = true;
    stopRepeaterCapture();
  }

  function startRepeaterCapture() {
    if (repeaterRecording || !ctx || !tapNode) return;
    repeaterRecording = true;
    repeaterChunks = [];
    repeaterScriptProc = ctx.createScriptProcessor(4096, 1, 1);
    tapNode.connect(repeaterScriptProc);
    var silentGain = ctx.createGain();
    silentGain.gain.value = 0;
    repeaterScriptProc.connect(silentGain);
    silentGain.connect(ctx.destination);
    repeaterScriptProc.onaudioprocess = function (e) {
      var input = e.inputBuffer.getChannelData(0);
      var chunk = new Float32Array(input.length);
      chunk.set(input);
      repeaterChunks.push(chunk);
      var sum = 0;
      for (var i = 0; i < input.length; i++) sum += input[i] * input[i];
      var rms = Math.sqrt(sum / input.length);
      if (rms > 0.005) {
        clearTimeout(repeaterSilenceTimer);
        repeaterSilenceTimer = null;
      } else if (!repeaterSilenceTimer && repeaterChunks.length > 3) {
        repeaterSilenceTimer = setTimeout(function () { repeaterSilenceTimer = null; loopRecordedAudio(); }, 350);
      }
    };
  }

  function updateRepeater() {
    if (settings.repeaterActive) {
      if (!repeaterLooping && !repeaterRecording) startRepeaterCapture();
    } else {
      stopRepeaterCapture();
      stopRepeaterLoop();
    }
  }

  var speaking = false, lastVoiceAt = 0;

  function remoteMediaEls() {
    var out = [], els = document.querySelectorAll('audio,video');
    for (var i = 0; i < els.length; i++) if (els[i].srcObject) out.push(els[i]);
    return out;
  }

  function setDuck(on) {
    var els = remoteMediaEls();
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (on) {
        if (el.__tmgVol === undefined) el.__tmgVol = el.volume;
        el.volume = Math.max(0, el.__tmgVol * (1 - settings.priorityLevel));
      } else if (el.__tmgVol !== undefined) {
        el.volume = el.__tmgVol;
        delete el.__tmgVol;
      }
    }
  }

  var monitorBuf = null;
  setInterval(function () {
    if (!settings.priorityActive || !speakAnalyser) {
      if (speaking) { speaking = false; setDuck(false); }
      return;
    }
    if (!monitorBuf || monitorBuf.length !== speakAnalyser.fftSize) monitorBuf = new Float32Array(speakAnalyser.fftSize);
    speakAnalyser.getFloatTimeDomainData(monitorBuf);
    var sum = 0;
    for (var i = 0; i < monitorBuf.length; i++) sum += monitorBuf[i] * monitorBuf[i];
    var rms = Math.sqrt(sum / monitorBuf.length);
    var now = Date.now();
    if (rms > 0.012) lastVoiceAt = now;
    var shouldDuck = (now - lastVoiceAt) < 700;
    if (shouldDuck) setDuck(true);
    else if (speaking) setDuck(false);
    speaking = shouldDuck;
  }, 160);

  function applySettings() {
    if (!gainNode || !ctx) return;
    var now = ctx.currentTime;
    var targetGain = settings.loudMicActive ? (settings.loudMicLevel * MIC_EXTRA_MULT) : 1;
    gainNode.gain.setTargetAtTime(targetGain, now, 0.012);
    waveShaperNode.curve = makeDistortionCurve(settings.distortionActive ? settings.distortionLevel * 3000 : 0);
    bassNode.gain.setTargetAtTime(settings.bassActive ? settings.bassLevel * 18 : 0, now, 0.012);
    if (settings.voiceLockActive) {
      compNode.threshold.value = -50; compNode.knee.value = 24; compNode.ratio.value = 14;
      compNode.attack.value = 0.003;  compNode.release.value = 0.25;
      tapNode.gain.value = 1.6;
    } else {
      compNode.threshold.value = 0; compNode.knee.value = 0; compNode.ratio.value = 1;
      tapNode.gain.value = 1;
    }
    echoMixNode.gain.setTargetAtTime(settings.echoActive ? settings.echoLevel : 0, now, 0.012);
    reverbMixNode.gain.setTargetAtTime(settings.reverbActive ? settings.reverbLevel : 0, now, 0.012);
    updateRepeater();
    if (!settings.priorityActive && speaking) { speaking = false; setDuck(false); }
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window) return;
    if (event.data && event.data.type === 'TMG_SETTINGS') {
      var s = event.data.settings || {};
      Object.keys(s).forEach(function (k) { if (s[k] !== undefined) settings[k] = s[k]; });
      applySettings();
    }
  });
  window.postMessage({ type: 'TMG_REQUEST_SETTINGS' }, '*');

  var AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;

  var originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);

  setInterval(function () { if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} } }, 2000);
  ['click', 'keydown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, function () { if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} } }, true);
  });

  navigator.mediaDevices.getUserMedia = async function (constraints) {
    var c = constraints;

    if (c && c.audio && settings.rawMicActive) {
      var a = (c.audio === true) ? {} : Object.assign({}, c.audio);
      a.echoCancellation = false;
      a.noiseSuppression = false;
      a.autoGainControl = false;
      c = Object.assign({}, c, { audio: a });
    }

    var stream = await originalGetUserMedia(c);
    if (!c || !c.audio) return stream;

    try {
      stopRepeaterCapture(); stopRepeaterLoop();
      var prevCtx = ctx;
      ctx = new AudioCtx({ latencyHint: 'interactive' });
      if (prevCtx) setTimeout(function () { try { prevCtx.close(); } catch (e) {} }, 4000);
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      if (!ctx.createMediaStreamDestination) throw new Error('MediaStreamDestination not supported');

      var source = ctx.createMediaStreamSource(stream);

      speakAnalyser = ctx.createAnalyser();
      speakAnalyser.fftSize = 512;
      source.connect(speakAnalyser);

      gainNode = ctx.createGain();
      waveShaperNode = ctx.createWaveShaper();
      waveShaperNode.oversample = 'none';

      bassNode = ctx.createBiquadFilter();
      bassNode.type = 'lowshelf';
      bassNode.frequency.value = 220;

      compNode = ctx.createDynamicsCompressor();
      tapNode = ctx.createGain();

      var dryGain = ctx.createGain();
      dryGain.gain.value = 1;

      echoDelayNode = ctx.createDelay(2.0);
      echoDelayNode.delayTime.value = 0.28;
      echoFeedbackNode = ctx.createGain();
      echoFeedbackNode.gain.value = 0.45;
      echoMixNode = ctx.createGain();

      convolverNode = ctx.createConvolver();
      convolverNode.buffer = createReverbIR(ctx, 1.4, 3.0);
      reverbMixNode = ctx.createGain();

      masterGain = ctx.createGain();
      masterGain.gain.value = 1;

      var dest = ctx.createMediaStreamDestination();

      source.connect(gainNode);
      gainNode.connect(waveShaperNode);
      waveShaperNode.connect(bassNode);
      bassNode.connect(compNode);
      compNode.connect(tapNode);
      tapNode.connect(dryGain);
      tapNode.connect(echoMixNode);
      tapNode.connect(reverbMixNode);
      dryGain.connect(masterGain);
      echoMixNode.connect(echoDelayNode);
      echoDelayNode.connect(echoFeedbackNode);
      echoFeedbackNode.connect(echoDelayNode);
      echoDelayNode.connect(masterGain);
      reverbMixNode.connect(convolverNode);
      convolverNode.connect(masterGain);
      masterGain.connect(dest);

      applySettings();

      var processedStream = dest.stream;
      stream.getVideoTracks().forEach(function (t) { processedStream.addTrack(t); });
      return processedStream;
    } catch (err) {
      return stream;
    }
  };
})();
