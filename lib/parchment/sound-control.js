// Sound control: one volume for everything this page plays, with a small control
// that floats over the game (ifhub#148).
//
// Load it before the player. It puts a master volume between the page's audio and
// the speakers, at the browser's audio layer, so the player itself is not edited:
// whatever connects to an AudioContext's destination is routed through one gain node.
// The control draws itself the first time that happens, so a game without sound
// never shows it. It works at the game's own address as well as inside the hub.
//
// The setting is kept in localStorage (ifhub-audio-volume 0..100, ifhub-audio-muted),
// so it carries from one game to the next on the same site.

(function() {
  if (typeof AudioNode === 'undefined' || window.SoundControl) return;

  var KEY_VOLUME = 'ifhub-audio-volume', KEY_MUTED = 'ifhub-audio-muted';
  var DEFAULT_VOLUME = 70;

  function stored(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function store(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* private mode: not kept */ }
  }

  var volume = parseInt(stored(KEY_VOLUME), 10);
  if (isNaN(volume) || volume < 0 || volume > 100) volume = DEFAULT_VOLUME;
  var muted = stored(KEY_MUTED) === '1';

  // ── the master volume ────────────────────────────────────────────────────
  var masters = [];   // one gain node per AudioContext
  var connect = AudioNode.prototype.connect;

  // The slider is a position, not a multiplier: squared, the lower half is usable.
  function level() {
    return muted ? 0 : (volume / 100) * (volume / 100);
  }

  function masterFor(context) {
    for (var i = 0; i < masters.length; i++) {
      if (masters[i].context === context) return masters[i];
    }
    var gain = context.createGain();
    gain.gain.value = level();
    connect.call(gain, context.destination);
    masters.push(gain);
    draw();
    return gain;
  }

  AudioNode.prototype.connect = function(target) {
    var args = Array.prototype.slice.call(arguments);
    if (typeof AudioDestinationNode !== 'undefined' && target instanceof AudioDestinationNode) {
      args[0] = masterFor(target.context);
    }
    return connect.apply(this, args);
  };

  function apply() {
    masters.forEach(function(gain) {
      gain.gain.setTargetAtTime(level(), gain.context.currentTime, 0.02);
    });
    render();
  }

  // ── the control ──────────────────────────────────────────────────────────
  var box, button, panel, slider;

  var CSS =
    '#sound-control { position: fixed; top: 38px; right: 14px; z-index: 2147483000;' +
    ' font: 13px/1 system-ui, sans-serif; color: #ccc; opacity: .4; transition: opacity .2s; }' +
    '#sound-control:hover, #sound-control:focus-within, #sound-control.open { opacity: 1; }' +
    '#sound-control button { all: unset; box-sizing: border-box; width: 30px; height: 30px;' +
    ' display: flex; align-items: center; justify-content: center; cursor: pointer;' +
    ' color: inherit; background: var(--sc-bg, #111); border: 1px solid currentColor; border-radius: 4px; }' +
    '#sound-control button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }' +
    '#sound-control svg { width: 18px; height: 18px; fill: none; stroke: currentColor;' +
    ' stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }' +
    '#sound-control .sc-body { fill: currentColor; }' +
    '#sound-control .sc-x { display: none; }' +
    '#sound-control.muted .sc-x { display: inline; }' +
    '#sound-control.muted .sc-wave { display: none; }' +
    '#sound-control .sc-panel { position: absolute; top: 0; right: 36px; height: 30px; box-sizing: border-box;' +
    ' display: none; align-items: center; gap: 8px; padding: 0 10px;' +
    ' background: var(--sc-bg, #111); border: 1px solid currentColor; border-radius: 4px; }' +
    '#sound-control.open .sc-panel { display: flex; }' +
    '#sound-control input[type=range] { width: 120px; margin: 0; accent-color: currentColor; cursor: pointer; }' +
    '#sound-control .sc-mute { width: auto; height: 22px; padding: 0 6px; font: inherit; }';

  var ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path class="sc-body" d="M4 9.5h3.5L12 6v12l-4.500-3.500H4z"/>' +
    '<path class="sc-wave" d="M15 9.500c.8.8 1.200 1.600 1.200 2.500s-.4 1.700-1.200 2.500"/>' +
    '<path class="sc-wave" d="M17.500 7.500c1.300 1.400 2 2.900 2 4.500s-.7 3.100-2 4.500"/>' +
    '<path class="sc-x" d="M16 9.500l5 5M21 9.500l-5 5"/>' +
    '</svg>';

  function draw() {
    if (box) return;
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', draw);
      return;
    }
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    box = document.createElement('div');
    box.id = 'sound-control';
    box.innerHTML =
      '<div class="sc-panel">' +
      '<input type="range" min="0" max="100" step="1" aria-label="Volume">' +
      '<button type="button" class="sc-mute"></button>' +
      '</div>' +
      '<button type="button" class="sc-toggle" aria-expanded="false">' + ICON + '</button>';
    document.body.appendChild(box);

    button = box.querySelector('.sc-toggle');
    panel = box.querySelector('.sc-panel');
    slider = box.querySelector('input');
    var mute = box.querySelector('.sc-mute');

    button.addEventListener('click', function() { setOpen(!box.classList.contains('open')); });
    slider.addEventListener('input', function() {
      volume = parseInt(slider.value, 10);
      store(KEY_VOLUME, String(volume));
      if (muted && volume > 0) setMuted(false); else apply();
    });
    mute.addEventListener('click', function() { setMuted(!muted); });
    // a click back in the game, or Escape, puts the slider away
    document.addEventListener('mousedown', function(e) {
      if (!box.contains(e.target)) setOpen(false);
    }, true);
    box.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') { setOpen(false); button.blur(); }
      e.stopPropagation();   // arrow keys move the slider, not the game's input line
    });
    render();
  }

  function setOpen(open) {
    if (open) matchGame();
    box.classList.toggle('open', open);
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function setMuted(value) {
    muted = value;
    store(KEY_MUTED, muted ? '1' : '0');
    apply();
  }

  // Wear the game's own colors, whatever theme or mood it is in right now.
  function matchGame() {
    var el = document.querySelector('.BufferWindow') || document.body;
    var look = getComputedStyle(el);
    box.style.color = look.color;
    var bg = look.backgroundColor;
    if (!bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') bg = getComputedStyle(document.body).backgroundColor;
    box.style.setProperty('--sc-bg', bg);
  }

  function render() {
    if (!box) return;
    var silent = muted || volume === 0;
    box.classList.toggle('muted', silent);
    slider.value = volume;
    button.title = silent ? 'Sound is off' : 'Volume ' + volume + '%';
    button.setAttribute('aria-label', 'Sound: ' + (silent ? 'off' : volume + ' percent'));
    box.querySelector('.sc-mute').textContent = muted ? 'Unmute' : 'Mute';
    if (!box.classList.contains('open')) matchGame();
  }

  window.SoundControl = {
    get volume() { return volume; },
    get muted() { return muted; },
    setVolume: function(v) { volume = Math.max(0, Math.min(100, Math.round(v))); store(KEY_VOLUME, String(volume)); apply(); },
    setMuted: setMuted
  };
})();
