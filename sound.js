/* Sound effects and background music, all generated in the browser (no audio files). */
(function () {
'use strict';
var ac = null, sound = true, musicOn = false;
function audio() { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; }
function mf(m) { return 440 * Math.pow(2, (m - 69) / 12); }
function beep(f, d, v, type) {
  if (!sound) return;
  try {
    var a = audio(), o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
    o.type = type || 'sine'; o.frequency.value = f; g.gain.setValueAtTime(v || .12, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + d);
  } catch (e) {}
}
var noiseBuf = null;
function noise(a) { if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return noiseBuf; }
function sweep(f0, f1, dur, vol, q, type) { // filtered noise sweep, used as the curtain swoosh
  if (!sound) return;
  try {
    var a = audio(), s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime;
    s.buffer = noise(a); s.loop = true; f.type = type || 'bandpass'; f.Q.value = q || 3; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * .25); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(a.destination); s.start(t); s.stop(t + dur + .05);
  } catch (e) {}
}
// background music: generated carols, busier while voting
var Mu = { gain: null, next: 0, mood: 'calm', ducked: false, timer: null, song: 0, pos: 0 };
var KEYC = [{ pc: [0, 4, 7], v: [55, 60, 64], r: 48 }, { pc: [5, 9, 0], v: [53, 57, 60], r: 41 }, { pc: [7, 11, 2, 5], v: [55, 59, 62, 65], r: 43 }];
var KEYG = [{ pc: [7, 11, 2], v: [55, 59, 62], r: 43 }, { pc: [0, 4, 7], v: [52, 55, 60], r: 48 }, { pc: [2, 6, 9, 0], v: [54, 57, 60, 62], r: 50 }];
// public-domain carols: Jingle Bells (4/4) and We Wish You a Merry Christmas (3/4); [midi, beats], null = rest
var SONGS = [
  { bpm: 132, bar: 4, key: KEYC, shift: 12, notes: [[64, 1], [64, 1], [64, 2], [64, 1], [64, 1], [64, 2], [64, 1], [67, 1], [60, 1.5], [62, .5], [64, 4],
    [65, 1], [65, 1], [65, 1.5], [65, .5], [65, 1], [64, 1], [64, 1], [64, .5], [64, .5], [67, 1], [67, 1], [65, 1], [62, 1], [60, 4]] },
  { bpm: 116, bar: 3, key: KEYG, shift: 12, notes: [[null, 2], [62, 1], [67, 1], [67, .5], [69, .5], [67, .5], [66, .5], [64, 1], [64, 1], [64, 1],
    [69, 1], [69, .5], [71, .5], [69, .5], [67, .5], [66, 1], [62, 1], [62, 1], [71, 1], [71, .5], [72, .5], [71, .5], [69, .5],
    [67, 1], [64, 1], [62, .5], [62, .5], [64, 1], [69, 1], [66, 1], [67, 3]] }
], PLAY = [0, 0, 1, 1];
function note(f, t, d, type, v, dest) { var a = ac, o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g); g.connect(dest); o.start(t); o.stop(t + d + .02); }
function hat(t, v, dest) { var a = ac, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); s.buffer = noise(a); f.type = 'highpass'; f.frequency.value = 7000; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + .05); s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + .06); }
function kick(t, dest) { var o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + .16); g.gain.setValueAtTime(.55, t); g.gain.exponentialRampToValueAtTime(.0001, t + .22); o.connect(g); g.connect(dest); o.start(t); o.stop(t + .24); }
function prep(s) {
  if (s.ev) return s; var t = 0; s.ev = [];
  s.notes.forEach(function (n) { if (n[0] != null) s.ev.push({ t: t, m: n[0] + s.shift, base: n[0], d: n[1] }); t += n[1]; });
  s.total = Math.ceil(t / s.bar) * s.bar; s.har = [];
  for (var b = 0; b < s.total / s.bar; b++) {
    var best = 0, bs = -1;
    s.key.forEach(function (c, i) { var sc = 0; s.ev.forEach(function (e) { if (e.t >= b * s.bar && e.t < (b + 1) * s.bar && c.pc.indexOf(e.base % 12) >= 0) sc += e.d + (e.t === b * s.bar ? 1 : 0); }); if (sc > bs) { bs = sc; best = i; } });
    s.har.push(best);
  }
  return s;
}
function bell(f, t, dur, v, dest) { note(f, t, dur, 'sine', v, dest); note(f * 2, t, dur * .6, 'sine', v * .4, dest); note(f * 2.76, t, dur * .25, 'sine', v * .18, dest); note(f * 4.1, t, .12, 'sine', v * .08, dest); }
function jingle(t, v, dest) { hat(t, v * 1.6, dest); note(3200 + Math.random() * 500, t, .09, 'sine', v * .5, dest); note(4300, t + .01, .07, 'sine', v * .3, dest); }
function eighth(s, pos, t, spb) {
  var busy = Mu.mood !== 'calm', d = Mu.gain, onBeat = Math.abs(pos % 1) < .01, ch = s.key[s.har[Math.floor(pos / s.bar)]], bp = Math.round(pos % s.bar);
  s.ev.forEach(function (e) { if (Math.abs(e.t - pos) < .01) bell(mf(e.m), t, Math.min(1.4, e.d * spb * 1.1 + .25), busy ? .2 : .15, d); });
  if (onBeat) {
    var oom = bp % 2 === 0;
    if (oom) note(mf(ch.r), t, spb * .9, 'triangle', .45, d); else ch.v.forEach(function (m) { note(mf(m), t, spb * .5, 'triangle', .06, d); });
    if (busy && oom) kick(t, d);
  }
  if (busy || onBeat) jingle(t, onBeat ? .05 : .03, d);
}
function sched() {
  if (!ac || !Mu.gain) return;
  while (Mu.next < ac.currentTime + .35) {
    var s = prep(SONGS[PLAY[Mu.song % PLAY.length]]), spb = 60 / s.bpm;
    if (sound && !Mu.ducked) eighth(s, Mu.pos, Mu.next, spb);
    Mu.pos += .5; Mu.next += spb * .5;
    if (Mu.pos >= s.total) { Mu.pos = 0; Mu.song++; }
  }
}
function musicStart() {
  if (musicOn) return; var a = audio(); musicOn = true;
  Mu.gain = a.createGain(); Mu.gain.gain.value = .0001; Mu.gain.connect(a.destination); Mu.gain.gain.linearRampToValueAtTime(.7, a.currentTime + 2.5);
  Mu.next = a.currentTime + .1; Mu.pos = 0; Mu.song = 0; Mu.timer = setInterval(sched, 100);
}
function setMood(m) { Mu.mood = m; }
function duck(on) { Mu.ducked = on; }
var cel = null;
function stopCelebrate() { if (cel && ac) cel.gain.setTargetAtTime(.0001, ac.currentTime, .12); cel = null; Mu.ducked = false; }
function brass(f, t, d, v, dest) {
  [-4, 5].forEach(function (c) { var o = ac.createOscillator(), fl = ac.createBiquadFilter(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = c;
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(900, t); fl.frequency.linearRampToValueAtTime(3400, t + .07); fl.frequency.linearRampToValueAtTime(1700, t + d);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .035); g.gain.setValueAtTime(v, t + d * .7); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(fl); fl.connect(g); g.connect(dest); o.start(t); o.stop(t + d + .02); });
}
function celebrate() { // winner revealed: applause, brass fanfare and a party groove (~10 s)
  if (!sound) return;
  try {
    var a = audio(), t0 = a.currentTime + .05, g = a.createGain(), i;
    g.gain.value = 1; g.connect(a.destination); stopCelebrate(); cel = g; Mu.ducked = true;
    setTimeout(function () { if (cel === g) { Mu.ducked = false; } }, 10500);
    g.gain.setValueAtTime(1, t0 + 9.4); g.gain.linearRampToValueAtTime(.0001, t0 + 10.4);
    for (i = 0; i < 340; i++) { // applause: many short band-passed noise claps, swelling then fading
      var tt = t0 + .05 + (Math.random() + Math.random()) * 3.6, s = a.createBufferSource(), f = a.createBiquadFilter(), cg = a.createGain();
      s.buffer = noise(a); f.type = 'bandpass'; f.frequency.value = 1300 + Math.random() * 2800; f.Q.value = .9;
      cg.gain.setValueAtTime((.2 + Math.random() * .3) * (.5 + .5 * Math.sin(Math.PI * Math.min(1, (tt - t0) / 7.3))), tt); cg.gain.exponentialRampToValueAtTime(.0001, tt + .05 + Math.random() * .04);
      s.connect(f); f.connect(cg); cg.connect(g); s.start(tt, Math.random() * .9); s.stop(tt + .12);
    }
    [[72, 0, .13], [72, .17, .13], [72, .34, .13], [79, .52, .6], [77, 1.2, .2], [79, 1.45, .2], [84, 1.7, 1]].forEach(function (n) { brass(mf(n[0]), t0 + n[1], n[2], .16, g); });
    [60, 64, 67].forEach(function (m) { brass(mf(m), t0 + 1.7, 1, .08, g); });
    var T = 60 / 126 / 4, t1 = t0 + 2.8, BARS = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]], RIFF = [
      [76, 0, 0, 76, 0, 0, 79, 0, 76, 0, 74, 0, 72, 0, 0, 0], [77, 0, 0, 77, 0, 0, 81, 0, 77, 0, 76, 0, 74, 0, 0, 0],
      [79, 0, 0, 79, 0, 0, 83, 0, 79, 0, 77, 0, 76, 0, 74, 0], [72, 0, 76, 0, 79, 0, 84, 0, 0, 0, 84, 0, 0, 0, 0, 0]];
    for (i = 0; i < 64; i++) {
      var s16 = i % 16, bar = Math.floor(i / 16) % 4, tm = t1 + i * T;
      if (s16 % 8 === 0) kick(tm, g);
      if (s16 === 4 || s16 === 12) note(95, tm, .18, 'sine', .5, g);
      hat(tm, s16 % 4 === 0 ? .09 : .045, g);
      if ([0, 3, 6, 8, 11, 14].indexOf(s16) >= 0) note(3000, tm, .05, 'square', .02, g);
      if (s16 === 2 || s16 === 6 || s16 === 10 || s16 === 14) BARS[bar].forEach(function (m) { brass(mf(m), tm, .14, .045, g); });
      if (RIFF[bar][s16]) brass(mf(RIFF[bar][s16]), tm, .2, .1, g);
    }
  } catch (e) {}
}
var roll = null;
function drumStop() { if (roll && ac) roll.gain.setTargetAtTime(.0001, ac.currentTime, .05); roll = null; }
function drumroll(secs) { // suspense before the envelope opens
  if (!sound) return;
  try {
    var a = audio(), t0 = a.currentTime + .05, g = a.createGain(); g.connect(a.destination); drumStop(); roll = g;
    g.gain.setValueAtTime(.12, t0); g.gain.linearRampToValueAtTime(.6, t0 + secs);
    for (var t = 0; t < secs; t += .055) {
      var s = a.createBufferSource(), f = a.createBiquadFilter(), e = a.createGain();
      s.buffer = noise(a); f.type = 'lowpass'; f.frequency.value = 900 + Math.random() * 500;
      e.gain.setValueAtTime(.8, t0 + t); e.gain.exponentialRampToValueAtTime(.001, t0 + t + .09);
      s.connect(f); f.connect(e); e.connect(g); s.start(t0 + t, Math.random() * .9); s.stop(t0 + t + .1);
    }
  } catch (e) {}
}
var sndEl = null;
function hint(txt, keep) {
  if (!sndEl) { sndEl = document.createElement('div'); sndEl.id = 'snd'; document.body.appendChild(sndEl); }
  sndEl.textContent = txt; sndEl.style.opacity = 1; clearTimeout(hint.t);
  if (!keep) hint.t = setTimeout(function () { sndEl.style.opacity = 0; }, 2600);
}
function toggleSound() {
  sound = !sound;
  if (!sound) { stopCelebrate(); drumStop(); if (Mu.gain) Mu.gain.gain.setTargetAtTime(.0001, ac.currentTime, .1); }
  else { musicStart(); if (Mu.gain) Mu.gain.gain.setTargetAtTime(.7, ac.currentTime, .3); }
  hint(sound ? '\u266a som ligado' : '\u266a som desligado');
}
function firstGesture() { removeEventListener('keydown', firstGesture); removeEventListener('pointerdown', firstGesture); if (sound) { musicStart(); hint('\u266a som ligado \u00b7 M desliga'); } }
addEventListener('keydown', firstGesture); addEventListener('pointerdown', firstGesture);
setTimeout(function () { if (!musicOn) hint('\u266a aperte qualquer tecla para ligar a m\u00fasica', true); }, 600);
window.Snd = { beep: beep, sweep: sweep, drumroll: drumroll, drumStop: drumStop, celebrate: celebrate, stopCelebrate: stopCelebrate, duck: duck, setMood: setMood, toggle: toggleSound, hint: hint };
})();
