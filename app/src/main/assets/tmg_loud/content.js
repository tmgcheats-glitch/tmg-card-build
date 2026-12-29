(function () {
  'use strict';
  if (window.__TMG_CONTENT_LOADED__) return;
  window.__TMG_CONTENT_LOADED__ = true;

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
  var STORE_KEY = '__TMG_LOUD_STORE__';
  var listeners = [];

  function readStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      var merged = Object.assign({}, DEFAULTS, parsed);
      return merged;
    } catch (e) {
      return Object.assign({}, DEFAULTS);
    }
  }

  function writeStore(patch, cb) {
    var cur = readStore();
    Object.keys(patch).forEach(function (k) { cur[k] = patch[k]; });
    try { localStorage.setItem(STORE_KEY, JSON.stringify(cur)); } catch (e) {}
    listeners.forEach(function (fn) { try { fn(); } catch (e) {} });
    if (cb) cb();
  }

  var storagePolyfill = {
    local: {
      get: function (keys, cb) {
        var cur = readStore();
        if (typeof cb === 'function') cb(cur);
      },
      set: function (patch, cb) {
        writeStore(patch, cb);
      }
    },
    onChanged: {
      addListener: function (fn) { listeners.push(fn); }
    }
  };

  var ext = (typeof chrome !== 'undefined' && chrome.storage) ? chrome : { storage: storagePolyfill };

  function pushSettings() {
    ext.storage.local.get(KEYS, function (s) {
      window.postMessage({ type: 'TMG_SETTINGS', settings: s }, '*');
    });
  }
  pushSettings();
  ext.storage.onChanged.addListener(pushSettings);

  window.addEventListener('message', function (e) {
    if (e.source !== window) return;
    if (e.data && e.data.type === 'TMG_REQUEST_SETTINGS') pushSettings();
    if (e.data && e.data.type === 'TMG_SET') {
      var patch = {};
      patch[e.data.key] = e.data.value;
      ext.storage.local.set(patch);
    }
  });

  var BAR_ID = '__tmg_bar__';
  var CSS = [
    '#__tmg_bar__{position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:2147483647;font-family:Inter,"Segoe UI",system-ui,sans-serif;pointer-events:auto;max-width:96vw}',
    '#__tmg_bar__ *{box-sizing:border-box}',
    '@keyframes tmgGlow{0%,100%{box-shadow:0 0 8px 1px rgba(255,45,61,.55)}50%{box-shadow:0 0 18px 4px rgba(255,45,61,.85)}}',
    '@keyframes tmgSlide{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}',
    '.tmg-btn{display:flex;align-items:center;gap:9px;margin:0 auto;padding:7px 18px;background:linear-gradient(135deg,#1b0a0d,#0a0a0b);border:1px solid rgba(255,45,61,.75);border-top:none;border-radius:0 0 12px 12px;cursor:pointer;outline:none;touch-action:manipulation;-webkit-tap-highlight-color:transparent;animation:tmgGlow 2.4s ease-in-out infinite}',
    '.tmg-dot{width:8px;height:8px;border-radius:50%;background:#ff2d3d;box-shadow:0 0 8px #ff2d3d}',
    '.tmg-lbl{font-size:12px;font-weight:900;letter-spacing:.16em;color:#fff;text-shadow:0 0 8px rgba(255,45,61,.9)}',
    '.tmg-arr{font-size:10px;color:#ff2d3d;transition:transform .2s}',
    '.tmg-panel{display:none;width:320px;max-width:96vw;max-height:82vh;overflow-y:auto;margin-top:0;background:#08080a;border:1px solid rgba(255,45,61,.4);border-top:none;border-radius:0 0 16px 16px;padding:10px;box-shadow:0 12px 40px rgba(0,0,0,.8);animation:tmgSlide .2s ease-out}',
    '.tmg-card{background:#121215;border:1px solid #26262c;border-radius:14px;padding:11px;margin-bottom:9px;display:flex;flex-direction:column;gap:10px;transition:border-color .2s,box-shadow .2s}',
    '.tmg-card.on{border-color:rgba(255,45,61,.55);background:linear-gradient(160deg,#1a1215,#121215);box-shadow:0 4px 16px rgba(255,45,61,.12)}',
    '.tmg-row{display:flex;align-items:center;gap:10px}',
    '.tmg-chip{width:34px;height:34px;border-radius:10px;background:#18181c;border:1px solid #26262c;display:flex;align-items:center;justify-content:center;font-size:17px;flex-shrink:0}',
    '.tmg-card.on .tmg-chip{background:rgba(255,45,61,.14);border-color:rgba(255,45,61,.4)}',
    '.tmg-info{flex:1;min-width:0}',
    '.tmg-name{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:700;color:#f5f5f7}',
    '.tmg-desc{font-size:10px;color:#8b8b96;margin-top:2px}',
    '.tmg-badge{font-size:9px;font-weight:800;letter-spacing:.06em;padding:2px 6px;border-radius:999px;background:#202026;color:#6c6c76;border:1px solid #26262c}',
    '.tmg-card.on .tmg-badge{background:rgba(255,45,61,.18);color:#ff7b86;border-color:rgba(255,45,61,.5)}',
    '.tmg-tog{position:relative;width:46px;height:26px;border-radius:13px;background:#26262c;border:none;cursor:pointer;flex-shrink:0;outline:none;transition:background .25s,box-shadow .25s;touch-action:manipulation}',
    '.tmg-tog.act{background:linear-gradient(90deg,#c4111f,#ff2d3d);box-shadow:0 0 12px rgba(255,45,61,.55)}',
    '.tmg-knob{position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.5);transition:left .25s}',
    '.tmg-tog.act .tmg-knob{left:23px}',
    '.tmg-srow{display:flex;align-items:center;gap:12px}',
    '.tmg-slider{-webkit-appearance:none;appearance:none;flex:1;height:6px;border-radius:3px;outline:none;cursor:pointer;background:#26262c;margin:0}',
    '.tmg-slider::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;border-radius:50%;background:#fff;border:3px solid #ff2d3d;box-shadow:0 0 8px rgba(255,45,61,.6)}',
    '.tmg-slider::-moz-range-thumb{width:16px;height:16px;border-radius:50%;background:#fff;border:3px solid #ff2d3d}',
    '.tmg-slider::-moz-range-track{background:transparent}',
    '.tmg-val{font-size:11px;font-weight:800;font-family:monospace;min-width:42px;text-align:right;color:#8b8b96}',
    '.tmg-val.on{color:#ff6b77}.tmg-val.max{color:#fff;text-shadow:0 0 8px #ff2d3d}',
    '.tmg-hint{font-size:10.5px;color:#8b8b96;padding:7px 10px;border-radius:9px;background:#18181c;border:1px dashed #26262c;text-align:center}',
    '.tmg-card.on .tmg-hint{color:#ff9aa2;background:rgba(255,45,61,.1);border-color:rgba(255,45,61,.4)}',
    '.tmg-foot{text-align:center;font-size:9.5px;color:#5d5d68;padding:2px 0 4px}'
  ].join('');

  var features = [
    { key:'loudMic',    icon:'🎙️', label:'Loud Mic',        desc:'Ultra boost up to ×100',          min:1, max:100, step:1,   badgeOn:'BOOSTED' },
    { key:'voiceLock',  icon:'🔒', label:'Voice Lock',      desc:'Every word loud & steady',        noSlider:true, badgeOn:'LOCKED' },
    { key:'rawMic',     icon:'🛡️', label:'Raw Mic (Anti-Cut)', desc:'Stops voice cutting. Applies when mic restarts', noSlider:true, badgeOn:'ON' },
    { key:'priority',   icon:'🎯', label:'Talk Priority',   desc:'Lowers others on your side while you talk', min:0, max:1, step:.01, badgeOn:'ACTIVE' },
    { key:'distortion', icon:'⚡',  label:'Distorted Sound', desc:'Heavy distortion',                min:0, max:1, step:.01, badgeOn:'ACTIVE' },
    { key:'bass',       icon:'🥁', label:'Bass Boost',      desc:'Deep, heavy voice',               min:0, max:1, step:.01, badgeOn:'ACTIVE' },
    { key:'echo',       icon:'🔊', label:'Echo',            desc:'Repeating echo',                  min:0, max:1, step:.01, badgeOn:'ACTIVE' },
    { key:'reverb',     icon:'🌊', label:'Reverb',          desc:'Room / hall effect',              min:0, max:1, step:.01, badgeOn:'ACTIVE' },
    { key:'repeater',   icon:'🔁', label:'Repeater',        desc:'Loops your voice forever',        noSlider:true, hint:true, badgeOn:'LOOPING' }
  ];

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function buildBar() {
    if (document.getElementById(BAR_ID)) return;

    var wrap = el('div');
    wrap.id = BAR_ID;

    var style = document.createElement('style');
    style.textContent = CSS;
    wrap.appendChild(style);

    var btn = el('button', 'tmg-btn');
    var arr = el('span', 'tmg-arr', '▾');
    btn.appendChild(el('span', 'tmg-dot'));
    btn.appendChild(el('span', 'tmg-lbl', 'TMG LOUD'));
    btn.appendChild(arr);

    var panel = el('div', 'tmg-panel');
    var refs = {};

    features.forEach(function (f) {
      var activeKey = f.key + 'Active';
      var levelKey  = f.key + 'Level';

      var card = el('div', 'tmg-card');
      var row = el('div', 'tmg-row');
      var info = el('div', 'tmg-info');
      var nameLine = el('div', 'tmg-name', f.label);
      var badge = el('span', 'tmg-badge', 'OFF');
      nameLine.appendChild(badge);
      info.appendChild(nameLine);
      info.appendChild(el('div', 'tmg-desc', f.desc));

      var tog = el('button', 'tmg-tog');
      tog.appendChild(el('span', 'tmg-knob'));

      row.appendChild(el('div', 'tmg-chip', f.icon));
      row.appendChild(info);
      row.appendChild(tog);
      card.appendChild(row);

      var slider = null, valSpan = null, hint = null;
      if (f.noSlider) {
        if (f.hint) { hint = el('div', 'tmg-hint', 'Speak a word → silence → it loops endlessly'); card.appendChild(hint); }
      } else {
        var srow = el('div', 'tmg-srow');
        slider = el('input', 'tmg-slider');
        slider.type = 'range'; slider.min = f.min; slider.max = f.max; slider.step = f.step;
        slider.value = DEFAULTS[f.key + 'Level'];
        valSpan = el('span', 'tmg-val', f.key === 'loudMic' ? '×1' : '0%');
        srow.appendChild(slider); srow.appendChild(valSpan);
        card.appendChild(srow);
      }

      panel.appendChild(card);
      refs[f.key] = { card:card, tog:tog, badge:badge, slider:slider, valSpan:valSpan, hint:hint, f:f };

      tog.addEventListener('click', function () {
        var next = tog.dataset.active !== 'true';
        window.postMessage({ type:'TMG_SET', key:activeKey, value:next }, '*');
        render(f.key, next, slider ? parseFloat(slider.value) : 0);
      });
      if (slider) {
        slider.addEventListener('input', function () {
          var val = parseFloat(this.value);
          window.postMessage({ type:'TMG_SET', key:levelKey, value:val }, '*');
          render(f.key, tog.dataset.active === 'true', val);
        });
      }
    });

    function render(key, active, val) {
      var r = refs[key]; if (!r) return;
      var f = r.f;
      r.card.className = 'tmg-card' + (active ? ' on' : '');
      r.tog.className = 'tmg-tog' + (active ? ' act' : '');
      r.tog.dataset.active = active ? 'true' : 'false';
      r.badge.textContent = active ? f.badgeOn : 'OFF';
      if (r.slider) {
        var pct = Math.round(((val - f.min) / (f.max - f.min)) * 100);
        r.slider.value = val;
        r.slider.style.background = 'linear-gradient(90deg,' + (active ? '#ff2d3d' : '#4a4a54') + ' ' + pct + '%,#26262c ' + pct + '%)';
        r.valSpan.className = 'tmg-val' + (active ? (pct >= 90 ? ' max' : ' on') : '');
        r.valSpan.textContent = key === 'loudMic' ? '×' + Math.round(val) : (active ? pct + '%' : '0%');
      }
      if (r.hint) r.hint.textContent = active ? 'Speak → be quiet → loops forever!' : 'Speak a word → silence → it loops endlessly';
    }

    function syncFromStorage() {
      ext.storage.local.get(KEYS, function (s) {
        features.forEach(function (f) {
          var ak = f.key + 'Active', lk = f.key + 'Level';
          var act = s[ak] !== undefined ? !!s[ak] : DEFAULTS[ak];
          var level = s[lk] !== undefined ? s[lk] : DEFAULTS[lk];
          render(f.key, act, level);
        });
      });
    }

    panel.appendChild(el('div', 'tmg-foot', 'TMG LOUD v1.4'));

    var open = false;
    btn.addEventListener('click', function () {
      open = !open;
      panel.style.display = open ? 'block' : 'none';
      arr.style.transform = open ? 'rotate(180deg)' : '';
      if (open) syncFromStorage();
    });

    wrap.appendChild(btn);
    wrap.appendChild(panel);
    document.body.appendChild(wrap);
    syncFromStorage();
  }

  if (document.body) buildBar();
  else document.addEventListener('DOMContentLoaded', buildBar);

  var observer = new MutationObserver(function () {
    if (document.body && !document.getElementById(BAR_ID)) buildBar();
  });
  observer.observe(document.documentElement, { childList: true, subtree: false });
})();
