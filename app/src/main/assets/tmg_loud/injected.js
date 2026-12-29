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
    repeaterActive:false, repeaterLevel:0,
    outputVolumeActive:false, outputVolumeLevel:80000,
    outputGainActive:false, outputGainLevel:10000
  };

  var ctx = null;
  var gainNode = null, waveShaperNode = null, bassNode = null, compNode = null, tapNode = null;
  var outGainNode = null, outVolGain = null, limiterNode = null;
  var echoMixNode = null, reverbMixNode = null, masterGain = null, speakAnalyser = null;
  var echoDelayNode = null, echoFeedbackNode = null, convolverNode = null;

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

  function applySettings() {
    if (!gainNode || !ctx) return;
    var now = ctx.currentTime;
    var targetGain = settings.loudMicActive ? (settings.loudMicLevel * MIC_EXTRA_MULT) : 1;
    gainNode.gain.setTargetAtTime(targetGain, now, 0.012);
    waveShaperNode.curve = makeDistortionCurve(settings.distortionActive ? settings.distortionLevel * 3000 : 0);
    bassNode.gain.setTargetAtTime(settings.bassActive ? settings.bassLevel * 18 : 0, now, 0.012);

    if (settings.voiceLockActive) {
      compNode.threshold.value = -50; compNode.knee.value = 24; compNode.ratio.value = 14;
      compNode.attack.value = 0.003; compNode.release.value = 0.25;
      tapNode.gain.value = 1.6;
    } else {
      compNode.threshold.value = 0; compNode.knee.value = 0; compNode.ratio.value = 1;
      tapNode.gain.value = 1;
    }

    // Scale huge 10k/80k sliders safely inside Web Audio graph while keeping outgoing routing intact
    var gScale = settings.outputGainActive ? Math.max(1, (settings.outputGainLevel / 10000) * 64) : 1;
    var vScale = settings.outputVolumeActive ? Math.max(1, (settings.outputVolumeLevel / 80000) * 64) : 1;
    outGainNode.gain.setTargetAtTime(gScale, now, 0.012);
    outVolGain.gain.setTargetAtTime(vScale, now, 0.012);

    echoMixNode.gain.setTargetAtTime(settings.echoActive ? settings.echoLevel : 0, now, 0.012);
    reverbMixNode.gain.setTargetAtTime(settings.reverbActive ? settings.reverbLevel : 0, now, 0.012);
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
      ctx = new AudioCtx({ latencyHint: 'interactive' });
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();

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

      outGainNode = ctx.createGain();
      outVolGain = ctx.createGain();

      limiterNode = ctx.createDynamicsCompressor();
      limiterNode.threshold.value = -1;
      limiterNode.ratio.value = 20;

      var dryGain = ctx.createGain();
      dryGain.gain.value = 1;

      echoDelayNode = ctx.createDelay(2.0);
      echoDelayNode.delayTime.value = 0.28;
      echoFeedbackNode = ctx.createGain();
      echoFeedbackNode.gain.value = 0.45;
      echoMixNode = ctx.createGain();

      convolverNode = ctx.createConvolver();
      convolverNode.buffer = createReverbIR(ctx, 1.2, 3.0);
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

      masterGain.connect(outGainNode);
      outGainNode.connect(outVolGain);
      outVolGain.connect(limiterNode);
      limiterNode.connect(dest);

      applySettings();

      var processedStream = dest.stream;
      stream.getVideoTracks().forEach(function (t) { processedStream.addTrack(t); });
      return processedStream;
    } catch (_e) {
      return stream;
    }
  };
})();
