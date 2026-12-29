(function () {
  'use strict';

  var ext = (typeof chrome !== 'undefined' && chrome.storage) ? chrome : (typeof browser !== 'undefined' ? browser : null);
  var BAR_ID = '__tmg_bar__';

  var DEFAULTS = {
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
  var KEYS = Object.keys(DEFAULTS);

  if (ext && ext.runtime && ext.runtime.getURL) {
    var script = document.createElement('script');
    script.src = ext.runtime.getURL('injected.js');
    (document.head || document.documentElement).appendChild(script);
    script.onload = function () { this.remove(); };
  }

  function pushSettings() {
    if (ext && ext.storage && ext.storage.local) {
      ext.storage.local.get(KEYS, function (s) {
        window.postMessage({ type: 'TMG_SETTINGS', settings: s }, '*');
      });
    } else {
      window.postMessage({ type: 'TMG_SETTINGS', settings: DEFAULTS }, '*');
    }
  }
  pushSettings();
  if (ext && ext.storage && ext.storage.onChanged) {
    ext.storage.onChanged.addListener(pushSettings);
  }

  window.addEventListener('message', function (e) {
    if (e.source !== window) return;
    if (e.data && e.data.type === 'TMG_REQUEST_SETTINGS') pushSettings();
    if (e.data && e.data.type === 'TMG_SET') {
      var patch = {};
      patch[e.data.key] = e.data.value;
      if (ext && ext.storage && ext.storage.local) ext.storage.local.set(patch);
      window.postMessage({ type: 'TMG_SETTINGS', settings: patch }, '*');
    }
  });

  var CSS = [
    '#__tmg_bar__{position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:2147483647;font-family:system-ui,sans-serif;max-width:96vw}',
    '#__tmg_bar__ *{box-sizing:border-box}',
    '.tmg-btn{display:flex;align-items:center;gap:8px;margin:0 auto;padding:6px 16px;background:#14090c;border:1px solid rgba(255,45,61,.75);border-top:none;border-radius:0 0 12px 12px;color:#fff;font-size:12px;font-weight:800;letter-spacing:.14em}',
    '.tmg-dot{width:8px;height:8px;border-radius:50%;background:#ff2d3d}',
    '.tmg-panel{display:none;width:300px;max-width:95vw;max-height:75vh;overflow-y:auto;background:#08080a;border:1px solid rgba(255,45,61,.4);border-top:none;border-radius:0 0 14px 14px;padding:10px}',
    '.tmg-card{background:#121215;border:1px solid #26262c;border-radius:12px;padding:10px;margin-bottom:8px}',
    '.tmg-row{display:flex;align-items:center;justify-content:space-between;gap:8px}',
    '.tmg-name{font-size:12px;font-weight:700;color:#f5f5f7}',
    '.tmg-desc{font-size:10px;color:#8b8b96}',
    '.tmg-tog{padding:4px 10px;border-radius:999px;border:1px solid #3a3a44;background:#222228;color:#fff;font-size:10px;font-weight:700}',
    '.tmg-tog.act{background:#d41828;border-color:#ff2d3d}',
    '.tmg-srow{display:flex;align-items:center;gap:10px;margin-top:8px}',
    '.tmg-slider{flex:1;accent-color:#ff2d3d}',
    '.tmg-val{font-size:11px;font-family:monospace;color:#ff8a93;min-width:52px;text-align:right}'
  ].join('');

  var features = [
    { key:'loudMic',    label:'Loud Mic',         desc:'Ultra boost up to ×10000', min:1, max:100, step:1 },
    { key:'voiceLock',  label:'Voice Lock',       desc:'Steady voice', noSlider:true },
    { key:'rawMic',     label:'Raw Mic',          desc:'Anti-cut', noSlider:true },
    { key:'priority',   label:'Talk Priority',    desc:'Duck others', min:0, max:1, step:.01 },
    { key:'distortion', label:'Distorted Sound',  desc:'Heavy distortion', min:0, max:1, step:.01 },
    { key:'bass',       label:'Bass Boost',       desc:'Deep voice', min:0, max:1, step:.01 },
    { key:'echo',       label:'Echo',             desc:'Repeating echo', min:0, max:1, step:.01 },
    { key:'reverb',     label:'Reverb',           desc:'Hall effect', min:0, max:1, step:.01 },
    { key:'repeater',   label:'Repeater',         desc:'Loop voice', noSlider:true }
  ];

  function buildBar() {
    if (document.getElementById(BAR_ID)) return;
    var wrap = document.createElement('div');
    wrap.id = BAR_ID;

    var style = document.createElement('style');
    style.textContent = CSS;
    wrap.appendChild(style);

    var btn = document.createElement('button');
    btn.className = 'tmg-btn';
    btn.innerHTML = '<span class="tmg-dot"></span><span>TMG LOUD</span>';

    var panel = document.createElement('div');
    panel.className = 'tmg-panel';

    var rafId = null;
    var pendingPatch = {};
    function flushPatch() {
      rafId = null;
      window.postMessage({ type: 'TMG_SETTINGS', settings: pendingPatch }, '*');
      if (ext && ext.storage && ext.storage.local) ext.storage.local.set(pendingPatch);
      pendingPatch = {};
    }
    function schedulePatch(key, val) {
      pendingPatch[key] = val;
      if (!rafId) rafId = requestAnimationFrame(flushPatch);
    }

    features.forEach(function (f) {
      var ak = f.key + 'Active';
      var lk = f.key + 'Level';
      var card = document.createElement('div');
      card.className = 'tmg-card';

      var row = document.createElement('div');
      row.className = 'tmg-row';
      row.innerHTML = '<div><div class="tmg-name">' + f.label + '</div><div class="tmg-desc">' + f.desc + '</div></div>';

      var tog = document.createElement('button');
      tog.className = 'tmg-tog';
      tog.textContent = 'OFF';
      tog.addEventListener('click', function () {
        var next = tog.dataset.on !== 'true';
        tog.dataset.on = next ? 'true' : 'false';
        tog.className = 'tmg-tog' + (next ? ' act' : '');
        tog.textContent = next ? 'ON' : 'OFF';
        schedulePatch(ak, next);
      });
      row.appendChild(tog);
      card.appendChild(row);

      if (!f.noSlider) {
        var srow = document.createElement('div');
        srow.className = 'tmg-srow';
        var slider = document.createElement('input');
        slider.type = 'range';
        slider.className = 'tmg-slider';
        slider.min = f.min;
        slider.max = f.max;
        slider.step = f.step;
        slider.value = DEFAULTS[lk];

        var valSpan = document.createElement('span');
        valSpan.className = 'tmg-val';
        valSpan.textContent = f.key === 'loudMic' ? '×100' : '0%';

        slider.addEventListener('input', function () {
          var v = parseFloat(slider.value) || 0;
          valSpan.textContent = f.key === 'loudMic' ? ('×' + Math.round(v * 100)) : (Math.round(v * 100) + '%');
          schedulePatch(lk, v);
        }, { passive: true });

        srow.appendChild(slider);
        srow.appendChild(valSpan);
        card.appendChild(srow);
      }

      panel.appendChild(card);
    });

    var open = false;
    btn.addEventListener('click', function () {
      open = !open;
      panel.style.display = open ? 'block' : 'none';
    });

    wrap.appendChild(btn);
    wrap.appendChild(panel);
    document.body.appendChild(wrap);
  }

  if (document.body) buildBar();
  else document.addEventListener('DOMContentLoaded', buildBar);
})();
