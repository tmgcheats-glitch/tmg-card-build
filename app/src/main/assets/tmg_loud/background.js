var ext = (typeof chrome !== 'undefined' && chrome.storage) ? chrome : browser;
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
ext.runtime.onInstalled.addListener(function () {
  ext.storage.local.get(Object.keys(DEFAULTS), function (s) {
    var patch = {};
    Object.keys(DEFAULTS).forEach(function (k) { if (s[k] === undefined) patch[k] = DEFAULTS[k]; });
    ext.storage.local.set(patch);
  });
});
