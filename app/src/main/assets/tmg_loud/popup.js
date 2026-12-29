(function () {
  'use strict';
  var ext = (typeof chrome !== 'undefined' && chrome.storage) ? chrome : browser;

  var state = {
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

  var features = [
    { key:'loudMic',    icon:'🎙️', label:'Loud Mic',        desc:'Ultra boost up to ×100',   min:1, max:100, step:1,   badgeOn:'BOOSTED' },
    { key:'voiceLock',  icon:'🔒', label:'Voice Lock',      desc:'Every word loud & steady', noSlider:true, badgeOn:'LOCKED' },
    { key:'rawMic',     icon:'🛡️', label:'Raw Mic (Anti-Cut)', desc:'Stops voice cutting. Applies when mic restarts', noSlider:true, badgeOn:'ON' },
    { key:'priority',   icon:'🎯', label:'Talk Priority',   desc:'Lowers others on your side while you talk', min:0, max:1, step:.01, badgeOn:'ACTIVE' },
    { key:'distortion', icon:'⚡',  label:'Distorted Sound', desc:'Heavy distortion',         min:0, max:1, step:.01, badgeOn:'ACTIVE' },
    { key:'bass',       icon:'🥁', label:'Bass Boost',      desc:'Deep, heavy voice',        min:0, max:1, step:.01, badgeOn:'ACTIVE' },
    { key:'echo',       icon:'🔊', label:'Echo',            desc:'Repeating echo',           min:0, max:1, step:.01, badgeOn:'ACTIVE' },
    { key:'reverb',     icon:'🌊', label:'Reverb',          desc:'Room / space effect',      min:0, max:1, step:.01, badgeOn:'ACTIVE' },
    { key:'repeater',   icon:'🔁', label:'Repeater',        desc:'Loops your voice forever', noSlider:true, hint:true, badgeOn:'WAITING' }
  ];

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  var list = document.getElementById('list');

  features.forEach(function (f) {
    var card = el('div', 'card');
    var row = el('div', 'row');
    var info = el('div', 'info');
    var name = el('div', 'name', f.label);
    f.badge = el('span', 'badge', 'OFF');
    name.appendChild(f.badge);
    info.appendChild(name);
    info.appendChild(el('div', 'desc', f.desc));
    f.tog = el('button', 'toggle');
    f.tog.appendChild(el('span', 'knob'));
    row.appendChild(el('div', 'icon-chip', f.icon));
    row.appendChild(info);
    row.appendChild(f.tog);
    card.appendChild(row);

    if (f.noSlider) {
      if (f.hint) { f.hintEl = el('div', 'repeater-hint', 'Speak a word → silence → it loops endlessly'); card.appendChild(f.hintEl); }
    } else {
      var sr = el('div', 'slider-row');
      f.slider = el('input', 'tmg-slider');
      f.slider.type = 'range'; f.slider.min = f.min; f.slider.max = f.max; f.slider.step = f.step;
      f.valSpan = el('span', 'slider-value', '0%');
      sr.appendChild(f.slider); sr.appendChild(f.valSpan);
      card.appendChild(sr);
      f.slider.addEventListener('input', function () {
        state[f.key + 'Level'] = parseFloat(f.slider.value);
        save(); render();
      });
    }
    f.card = card;
    list.appendChild(card);

    f.tog.addEventListener('click', function () {
      state[f.key + 'Active'] = !state[f.key + 'Active'];
      save(); render();
    });
  });

  function render() {
    features.forEach(function (f) {
      var active = state[f.key + 'Active'];
      var val = state[f.key + 'Level'];
      f.card.className = 'card' + (active ? ' on' : '');
      f.tog.className = 'toggle' + (active ? ' active' : '');
      f.badge.className = 'badge' + (active ? ' on' : '');
      f.badge.textContent = active ? f.badgeOn : 'OFF';
      if (f.slider) {
        var pct = Math.round(((val - f.min) / (f.max - f.min)) * 100);
        f.slider.value = val;
        f.slider.style.background = 'linear-gradient(90deg,' + (active ? 'var(--red)' : '#4a4a54') + ' ' + pct + '%,#26262c ' + pct + '%)';
        f.valSpan.className = 'slider-value' + (active ? (pct >= 90 ? ' max' : ' on') : '');
        f.valSpan.textContent = f.key === 'loudMic' ? '×' + Math.round(val) : (active ? pct + '%' : '0%');
      }
      if (f.hintEl) {
        f.hintEl.className = 'repeater-hint' + (active ? ' active' : '');
        f.hintEl.textContent = active ? 'Speak → be quiet → loops forever!' : 'Speak a word → silence → it loops endlessly';
      }
    });
  }

  function save() { ext.storage.local.set(state); }

  ext.storage.local.get(Object.keys(state), function (saved) {
    Object.keys(saved).forEach(function (k) { if (state[k] !== undefined) state[k] = saved[k]; });
    render();
  });
  render();
})();
