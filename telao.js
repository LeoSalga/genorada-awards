/* Big-screen deck: hosts, nominees, live voting, winner reveal and vote bars. */
(function () {
'use strict';
var A = window.AWARDS, S = window.Snd, Q = new URLSearchParams(location.search);
var DEMO = Q.has('demo') || Q.has('fake'), SETTLE = Q.has('settle');
var TOPIC = Q.get('topico') || A.topic; // ?topico= isolates rehearsals and tests from the real event
var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
if (SETTLE) document.body.classList.add('settle');
var $ = function (s, r) { return (r || document).querySelector(s); };
function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function pad(n) { return n < 10 ? '0' + n : '' + n; }
function initials(name) { var p = String(name).replace(/[“”"]/g, "").trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
function face(n) { return '<div class="face">' + (n.img ? '<img alt="" src="' + esc(n.img) + '">' : '<span>' + esc(n.icon || initials(n.name)) + '</span>') + '</div>'; }
function joinNames(list) { return list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' e ' + list[list.length - 1]; }
var CATS = A.categories, NC = CATS.length;
function catOf(cid) { return CATS.filter(function (c) { return c.id === cid; })[0]; }

/* ================= votes ================= */
// One "event" id tags every vote, so votes from an earlier rehearsal stop counting once the event is reset.
var EVENT_TTL = 12 * 3600, GRACE_MS = 3200, SAVE = 'genorada-deck-' + TOPIC;
var ME = Math.random().toString(36).slice(2, 10), lastS = 0, quiet = false;
var votes = {}, frozen = {}, event = null, mq = null, current = null, cancelNow = null, onVote = null;
function nowS() { return Date.now() / 1000; }
function fresh(e) { return !!(e && e.id && nowS() - e.at < EVENT_TTL); }
function save() { if (DEMO) return; try { localStorage.setItem(SAVE, JSON.stringify({ event: event, frozen: frozen, votes: votes })); } catch (e) {} }
function newEvent() { event = { id: Math.random().toString(36).slice(2, 10), at: nowS() }; frozen = {}; votes = {}; save(); }
if (!DEMO) try { var kept = JSON.parse(localStorage.getItem(SAVE)); if (kept && fresh(kept.event)) { event = kept.event; frozen = kept.frozen || {}; votes = kept.votes || {}; } } catch (e) {}
function ingestVote(d) {
  var c = d && catOf(d.c);
  if (!c || !d.v || !d.e || !c.nominees.some(function (n) { return n.id === d.n; })) return;
  var by = votes[d.c] = votes[d.c] || {}, v = String(d.v).slice(0, 64), s = +d.s || 0;
  if (by[v] && by[v].s >= s) return; // a repeat, or an older choice that took the slow relay
  by[v] = { n: d.n, e: d.e, s: s };
  if (event && d.e === event.id) save();
  if (current && !quiet && current.phase === 'open' && d.c === current.c) { clearTimeout(ingestVote.t); ingestVote.t = setTimeout(function () { if (current.phase === 'open' && !quiet) send(); }, 200); }
  if (onVote) onVote();
}
function tally(cid) {
  if (frozen[cid]) return frozen[cid]; // once closed, every screen shows the same numbers
  var counts = {}, total = 0, by = votes[cid] || {};
  catOf(cid).nominees.forEach(function (n) { counts[n.id] = 0; });
  Object.keys(by).forEach(function (v) { if (event && by[v].e === event.id) { counts[by[v].n]++; total++; } });
  return { counts: counts, total: total };
}
function freeze(cid) { if (!frozen[cid]) { frozen[cid] = tally(cid); save(); } return frozen[cid]; }
function ranking(c) {
  var t = tally(c.id);
  return c.nominees.map(function (n, i) { return { n: n, i: i, votes: t.counts[n.id] || 0 }; }).sort(function (a, b) { return b.votes - a.votes || a.i - b.i; });
}
function winners(c) { var r = ranking(c); if (r.length === 1) return [r[0].n]; /* a lone nominee wins by acclamation */ return r[0].votes ? r.filter(function (x) { return x.votes === r[0].votes; }).map(function (x) { return x.n; }) : []; }

// What the phones should show right now: wait | open | closed | result
function announce(phase, c) {
  if (DEMO) return;
  if (!fresh(event)) newEvent();
  lastS = Math.max(Date.now(), lastS + 1); quiet = false;
  current = { e: event, c: c ? c.id : null, phase: phase, s: lastS, by: ME };
  if (phase === 'result') { var t = tally(c.id); current.total = t.total; current.top = ranking(c).slice(0, 6).map(function (x) { return [x.n.id, x.votes]; }); }
  send();
}
// While a ballot is open the phones are told which votes got here, so "registered" means the big screen really has it.
function received(cid) { var by = votes[cid] || {}; return Object.keys(by).filter(function (v) { return by[v].e === event.id; }).map(function (v) { return v.slice(0, 6) + by[v].s.toString(36).slice(-5); }); }
function send() { if (current.phase === 'open') current.got = received(current.c); if (cancelNow) cancelNow(); cancelNow = mq.publish(TOPIC + '/now', current, true); }
setInterval(function () { if (current && !quiet) send(); }, 3000); // newcomers depend on this when only the quick relay is up
function setNet(state, label) { var el = $('#net'); el.className = state; el.lastChild.textContent = label; }
function connect() {
  if (DEMO) { if (!event) newEvent(); setNet('ok', 'modo demonstração'); return; }
  mq = mqttConnect({
    topics: [TOPIC + '/now', TOPIC + '/v/+/+'],
    onStatus: function (on) { setNet(on ? 'ok' : 'bad', on ? 'votos online' : 'sem conexão: tentando de novo'); },
    onMessage: function (topic, d) {
      if (topic !== TOPIC + '/now') return ingestVote(d);
      if (d && d.by !== ME && +d.s > lastS) { lastS = +d.s; quiet = true; } // a newer screen is running the show: do not talk over it
      if (!event && fresh(d && d.e)) { event = d.e; save(); } // another computer took over the show
    }
  });
}
function resetVotes() { newEvent(); announce('wait', null); S.hint('Votos zerados. Pronto para começar!'); }

/* ================= slides ================= */
var stage = $('#stage'), slides = [], cur = -1;
function mk(html, extra) { var el = document.createElement('section'); el.className = 'slide after'; el.innerHTML = html; stage.appendChild(el); extra.el = el; extra.step = 0; extra.max = extra.max || 0; slides.push(extra); }

var TROPHY = '<svg viewBox="0 0 200 220"><defs><linearGradient id="tg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset=".5" stop-color="#ffd36b"/><stop offset="1" stop-color="#b97a14"/></linearGradient></defs>' +
  '<path d="M50 32H22c0 42 14 62 40 66M150 32h28c0 42-14 62-40 66" fill="none" stroke="url(#tg)" stroke-width="11" stroke-linecap="round"/>' +
  '<path d="M46 18h108c0 66-14 106-46 116v26h26v16H66v-16h26v-26C60 124 46 84 46 18z" fill="url(#tg)"/><rect x="50" y="180" width="100" height="28" rx="6" fill="#8f1322" stroke="#ffd36b" stroke-width="3"/>' +
  '<path d="M100 42l9 19 21 2-16 14 5 21-19-11-19 11 5-21-16-14 21-2z" fill="#8f1322"/></svg>';
var ENVELOPE = '<svg viewBox="0 0 420 270"><rect x="4" y="4" width="412" height="262" rx="16" fill="#f3dfae" stroke="#c9962f" stroke-width="4"/><path d="M8 260L170 130M412 260L250 130" stroke="#d9b765" stroke-width="4"/>' +
  '<path d="M6 14Q210 250 414 14" fill="#fbebc3" stroke="#c9962f" stroke-width="4"/><circle cx="210" cy="136" r="42" fill="#a8182a" stroke="#7d0f1e" stroke-width="5"/><text x="210" y="153" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-weight="700" font-size="48" fill="#ffd36b">G</text></svg>';
var BUST = '<svg viewBox="0 0 400 300"><path d="M20 300c0-120 70-170 180-170s180 50 180 170z" fill="rgba(255,211,107,.2)"/></svg>';

function host(i) {
  var h = A.hosts[i];
  var pic = !h.img ? '<div class="frame">' + BUST + '<b>' + esc(h.name[0]) + '</b></div>'
    : h.cutout ? '<div class="cut"><img alt="" src="' + esc(h.img) + '"></div>' : '<div class="frame"><img alt="" src="' + esc(h.img) + '"></div>';
  return '<div class="host h' + i + (A.hosts.length === 1 ? ' solo' : '') + '"><div class="pic">' + pic + '</div><div class="plate">' + esc(h.name) + '</div></div>';
}
function hostSlide(mid, extra) { mk(A.hosts.map(function (h, i) { return host(i); }).join('') + '<div class="bubble"></div><div class="mid">' + mid + '</div>', extra); }
function fill(text, c, names) { return text.replace('{categoria}', c ? c.name : '').replace('{vencedor}', names || ''); }
function say(s, line, c, names) { // line = [host index, text]
  var b = $('.bubble', s.el);
  b.className = 'bubble b' + line[0]; void b.offsetWidth; b.classList.add('pop');
  b.textContent = fill(line[1], c, names); fitText(b, 42, 190);
  $$('.host', s.el).forEach(function (h, i) { h.classList.toggle('talk', i === line[0]); h.classList.toggle('quiet', i !== line[0]); });
  host3d(s, line);
}
var figs = [], figsAsked = false; // one 3D figure per host, by host index
function host3d(s, line) { try { pose3d(s, line); } catch (e) { figs = []; console.warn('3D host stopped:', e.message); } } // the show never depends on the 3D
function pose3d(s, line) { // moves the 3D hosts to this slide and gives them the attitude of the moment
  if ($('.host', s.el)) figs.forEach(function (fig, i) { poseOne(fig, i, s, line); });
}
function poseOne(fig, figHost, s, line) {
  fig.show($('.host.h' + figHost + ' .pic', s.el));
  fig.speak(line && line[0] === figHost ? 900 + line[1].length * 65 : 0);
  if (s.type === 'reveal') { var n = s.step < 2 ? -1 : winners(s.c).length; fig.mood(n < 0 ? (s.step ? 'side' : 'sigh') : n === 1 ? ['roll', 'side', 'sigh'][(s.seg + figHost) % 3] : 'angry', 4.5); }
  else if (line && (line[0] !== figHost || A.hosts.length === 1)) fig.mood(['roll', 'side', 'away'][Math.abs((s.seg || 0) + figHost) % 3], 3.2);
}
function loadHost3d() { // heavy file, so it arrives after the deck is up; without WebGL the photo stays
  if (figsAsked) return; figsAsked = true;
  (function load(i) { // one after the other, so a slow computer is never asked to do both at once
    var h = A.hosts[i], t; if (!h) return;
    if (!h.model) { load(i + 1); return; }
    t = document.createElement('script'); t.src = h.model;
    t.onload = function () { try { figs[i] = window.Host3D.start(); host3d(slides[cur], null); } catch (e) { console.warn('3D host unavailable:', e.message); } setTimeout(function () { load(i + 1); }, 60); };
    t.onerror = function () { load(i + 1); };
    document.body.appendChild(t);
  })(0);
}
function fitText(el, size, maxH) { // shrinks until the text fits the height and no single word is wider than the box
  if (!el) return;
  var pop = el.classList.contains('bubble'); // the bubble tail always sticks out, so its width says nothing
  el.style.fontSize = size + 'px';
  while ((el.scrollHeight > maxH || (!pop && el.scrollWidth > el.clientWidth + 1)) && size > 24) { size -= 2; el.style.fontSize = size + 'px'; }
}
function fitPart(s) { // long names and descriptions: scale the middle block to the room between the hosts
  var mid = $('.mid', s.el), p = $('.part:not([hidden])', mid), cap = $('.caps', mid), z = 1;
  function h(e) { return e ? e.getBoundingClientRect().height : 0; }
  p.style.zoom = 1; p.classList.add('nt');
  while (h(p) + h(cap) * 1.6 > h(mid) && z > .5) { z -= .04; p.style.zoom = z; }
  p.classList.remove('nt');
}
function part(s, name) { $$('.part', s.el).forEach(function (p) { var on = p.dataset.p === name; if (on && p.hidden) p.classList.add('in'); p.hidden = !on; }); }
function pick(list, i) { return list[i % list.length]; }

function qrSvg() { return '<svg viewBox="-2 -2 ' + (A.qr.n + 4) + ' ' + (A.qr.n + 4) + '" shape-rendering="crispEdges"><path d="' + A.qr.d + '" fill="#031a0d"/></svg>'; }
var shortUrl = A.ballotUrl.replace('https://', '').replace(/\/$/, '');

mk((A.cover ? '<div class="cback" style="background-image:url(' + esc(A.cover.back) + ')"></div><div class="cheart"><img alt="" src="' + esc(A.cover.img) + '"></div>' : '') +
  '<div class="center' + (A.cover ? ' covered' : '') + '"><div class="trophy r" style="--d:200">' + TROPHY + '</div><div class="caps r" style="--d:450">' + esc(A.tagline) + '</div>' +
  '<div class="title r" style="--d:650;font-size:150px">Genorada</div><div class="title serif grad r" style="--d:900;font-size:170px;margin-top:-20px">Awards</div>' +
  '<div class="lead mute r" style="--d:1200">' + NC + (NC === 1 ? ' categoria' : ' categorias') + ' · quem escolhe é a família</div></div>', { type: 'title', seg: -1 });

hostSlide('<div class="part" data-p="logo"><div class="trophy">' + TROPHY + '</div><div class="title serif grad" style="font-size:96px">Genorada Awards</div></div>', { type: 'opening', seg: -1, max: 1 });

CATS.forEach(function (c, ci) {
  hostSlide('<div class="caps">Categoria ' + pad(ci + 1) + ' de ' + pad(NC) + '</div>' +
    '<div class="part" data-p="wait"><div class="envelope">' + ENVELOPE + '</div></div>' +
    '<div class="part" data-p="cat" hidden><div class="icon">' + esc(c.icon || '🏆') + '</div><div class="cname grad">' + esc(c.name) + '</div>' + (c.desc ? '<div class="lead" style="font-size:36px">' + esc(c.desc) + '</div>' : '') +
    '<div class="lead mute" style="font-size:32px">' + (c.open ? 'A família inteira concorre' : (c.nominees.length === 1 ? 'Um único indicado' : c.nominees.length + ' indicados')) + '</div></div>', { type: 'intro', seg: ci, c: c, max: 1 });
  (c.open ? [] : c.nominees).forEach(function (n, k) {
    function clip() { mk('<div class="clip"><div class="caps">' + esc(c.name) + ' · ' + (n.videoFirst ? 'indicação ' + (k + 1) + ' de ' + c.nominees.length : esc(n.name)) + '</div><video playsinline preload="auto" src="' + esc(n.video) + '"></video></div>', { type: 'video', seg: ci, c: c }); }
    if (n.video && n.videoFirst) clip(); // the clip introduces the nominee, so it does not give the name away
    mk('<div class="nom' + (n.shot ? ' shot' + (n.shotSize[0] > n.shotSize[1] ? ' wide' : '') : '') + '"' + (n.shot ? ' style="--x:' + Math.round(284 + 740 * n.shotSize[0] / n.shotSize[1]) + 'px"' : '') + '><div class="ncap caps">' + esc(c.name) + (c.nominees.length === 1 ? ' · indicação única' : ' · indicação ' + (k + 1) + ' de ' + c.nominees.length) + '</div>' + (n.shot ? '<img class="pic" alt="" src="' + esc(n.shot) + '">' : face(n)) + '<div class="pname">' + esc(n.name) + '</div>' +
      (n.who ? '<div class="pwho mute">' + esc(n.who) + '</div>' : '') +
      (n.text ? '<div class="sname">' + esc(n.name) + '</div><div class="card ncard"><div class="ntext">' + esc(n.text) + '</div></div>' : '') + '</div>', { type: 'nominee', seg: ci, c: c, max: n.text ? 1 : 0 });
    if (n.video && !n.videoFirst) clip();
  });
  if (!c.elected) // a category decided beforehand goes from the nominee straight to the envelope
  mk('<div class="vote"><div class="qrbox r" style="--d:150">' + qrSvg() + '</div><div class="vcol"><div class="caps r" style="--d:300">Votação aberta</div><div class="cname r" style="--d:400">' + esc(c.name) + '</div>' +
    '<div class="lead mute r" style="--d:550;font-size:38px">Aponte a câmera do celular e escolha. Quem já está na página é só votar.</div>' +
    '<div class="vrow r" style="--d:700"><div class="ring"><svg viewBox="0 0 250 250"><circle cx="125" cy="125" r="110"/><circle class="fg" cx="125" cy="125" r="110"/></svg><b class="tm"></b></div>' +
    '<div><div class="counter grad cn">0</div><div class="lead mute" style="font-size:34px">votos recebidos</div></div></div><div class="url r" style="--d:850">' + esc(shortUrl) + '</div></div></div>' +
    '<div class="closed"><b>Votação encerrada</b><div class="lead mute sub"></div></div>', { type: 'vote', seg: ci, c: c });
  hostSlide('<div class="caps cc">' + esc(c.name) + '</div><div class="part" data-p="env"><div class="envelope">' + ENVELOPE + '</div></div>' +
    '<div class="part" data-p="win" hidden><div class="winpics"></div><div class="cname grad wn"></div><div class="lead mute wv"></div></div>', { type: 'reveal', seg: ci, c: c, max: 2 });
  if (!c.elected)
  mk('<div class="res"><div class="caps r" style="text-align:center">Resultado · ' + esc(c.name) + '</div><div class="rows" style="display:flex;flex-direction:column;gap:16px"></div><div class="lead mute tot" style="text-align:center;font-size:32px"></div></div>', { type: 'result', seg: ci, c: c });
});
hostSlide('<div class="wins"></div>', { type: 'final', seg: NC, max: 1 });

var hud = document.createElement('div'); hud.id = 'hud';
hud.innerHTML = '<span>Genorada</span><div class="segs">' + CATS.map(function () { return '<div class="seg"><i></i></div>'; }).join('') + '</div><span class="hn"></span>';
stage.appendChild(hud);
var segEls = $$('.seg', hud);
segEls.forEach(function (e, i) { e.addEventListener('click', function () { goTo(slides.findIndex(function (s) { return s.type === 'intro' && s.seg === i; })); }); });

/* ================= controllers ================= */
var timers = [];
function later(fn, ms) { timers.push(setTimeout(fn, SETTLE ? 0 : ms)); }
function clearTimers() { timers.forEach(clearTimeout); timers = []; }
var CIRC = 2 * Math.PI * 110, vs = null;

function enterVideo(s) { // the carols stop while the clip plays; P pauses it, and → leaves at any moment
  var v = $('video', s.el); S.duck(true); v.currentTime = 0;
  var p = v.play(); if (p) p.catch(function () { v.muted = true; v.play().catch(function () {}); }); // no key pressed yet: Chrome only allows it silent
}
function leaveVideo() { $$('video').forEach(function (v) { v.pause(); }); }
function enterVote(s) {
  var c = s.c, left = A.voteSeconds, secs = left, closed = $('.closed', s.el), ring = $('.ring', s.el), fg = $('.fg', s.el);
  fitText($('.cname', s.el), 84, 190);
  fg.style.strokeDasharray = CIRC;
  if (frozen[c.id]) { // going back must never reopen a decided category by accident
    closed.classList.add('on'); $('.sub', s.el).textContent = 'Aperte R para abrir de novo ou avance para o resultado.';
    $('.cn', s.el).textContent = tally(c.id).total; $('.tm', s.el).textContent = '0:00'; return;
  }
  closed.classList.remove('on');
  vs = { s: s, c: c, paused: false, done: false };
  vs.paint = function () {
    $('.tm', s.el).textContent = Math.floor(left / 60) + ':' + pad(left % 60);
    fg.style.strokeDashoffset = CIRC * (1 - left / secs); ring.classList.toggle('low', left <= 10);
    $('.cn', s.el).textContent = tally(c.id).total;
  };
  vs.add = function (x) { left += x; secs = Math.max(secs, left); vs.paint(); };
  vs.tick = setInterval(function () {
    if (vs.paused) return;
    left--; vs.paint(); if (left <= 10 && left > 0) S.beep(880, .08, .05, 'square');
    if (left <= 0) closeVote();
  }, 1000);
  onVote = vs.paint; announce('open', c); vs.paint();
  if (DEMO) { var id = 0; vs.demo = setInterval(function () { if (id < 24) ingestVote({ c: c.id, n: c.nominees[Math.floor(Math.pow(Math.random(), 1.6) * c.nominees.length)].id, v: 'demo' + (id++), e: event.id }); }, 350); }
}
function closeVote() { // stop accepting, wait for votes still on the way, then freeze the numbers
  if (!vs || vs.done) return;
  var v = vs; v.done = true; clearInterval(v.tick); clearInterval(v.demo);
  S.beep(220, .5, .15, 'sawtooth'); announce('closed', v.c);
  $('.sub', v.s.el).textContent = 'Contando os votos…'; $('.closed', v.s.el).classList.add('on');
  later(function () { freeze(v.c.id); go(1); }, GRACE_MS);
}
function leaveVote() {
  if (!vs) return;
  clearInterval(vs.tick); clearInterval(vs.demo); onVote = null;
  if (!vs.done) announce('closed', vs.c);
  else freeze(vs.c.id);
  vs = null;
}

function paintReveal(s) {
  var c = s.c, lines = pick(A.lines.reveal, s.seg), root = s.el;
  root.classList.toggle('shake', s.step === 1); S.drumStop();
  if (s.step < 2) {
    S.duck(s.step === 1); part(s, 'env'); say(s, lines[s.step], c);
    if (s.step === 1 && !SETTLE) { S.drumroll(4.2); later(function () { if (slides[cur] === s && s.step === 1) setStep(s, 2); }, 4200); }
    return;
  }
  freeze(c.id);
  var w = winners(c), names = joinNames(w.map(function (n) { return n.name; })), pics = $('.winpics', root), wn = $('.wn', root), v = ranking(c)[0].votes;
  pics.innerHTML = w.length && w.length <= 3 ? w.map(face).join('') : ''; pics.classList.toggle('many', w.length > 1);
  wn.textContent = w.length ? names : 'Sem votos';
  $('.wv', root).textContent = c.elected ? c.elected : w.length && !v ? 'por aclamação' : w.length ? v + (v === 1 ? ' voto' : ' votos') + (w.length > 1 ? ' para cada' : '') : '';
  part(s, 'win'); fitText(wn, 92, w.length > 3 ? 400 : 210); fitPart(s);
  say(s, !w.length ? A.lines.none : w.length > 1 ? A.lines.tie : pick(A.lines.win, s.seg), c, names);
  S.duck(false); announce('result', c);
  if (w.length) { confetti(); S.celebrate(); }
}

function enterResult(s) {
  var c = s.c; freeze(c.id);
  var t = tally(c.id), r = ranking(c), max = Math.max(1, r[0].votes), shown = r.slice(0, 6), rest = r.length - shown.length;
  $('.rows', s.el).innerHTML = shown.map(function (x, k) {
    return '<div class="row r' + (x.votes && x.votes === r[0].votes ? ' win' : '') + '" style="--d:' + (150 + k * 110) + '"><div class="nm">' + face(x.n) + '<span>' + esc(x.n.name) + '</span></div><div class="track"><div class="fill" data-w="' + x.votes * 100 / max + '"></div></div>' +
      '<div class="val">' + x.votes + '<small>' + (t.total ? Math.round(x.votes * 100 / t.total) : 0) + '%</small></div></div>';
  }).join('');
  $('.tot', s.el).textContent = t.total + (t.total === 1 ? ' voto no total' : ' votos no total') + (rest > 0 ? ' · mais ' + rest + ' na disputa' : '');
  announce('result', c);
  later(function () { $$('.fill', s.el).forEach(function (f) { f.style.width = f.dataset.w + '%'; }); }, 60);
}
function paintWins(s) { // more than ten winners do not fit at once: half per step
  var box = $('.wins', s.el), split = NC > 10, half = Math.ceil(NC / 2), list = !split ? CATS : s.step ? CATS.slice(half) : CATS.slice(0, half);
  box.classList.toggle('two', split || list.length > 5);
  box.innerHTML = list.map(function (c) { return '<div class="card"><div class="cat">' + esc(c.name) + '</div><div class="who">' + esc(joinNames(winners(c).map(function (n) { return n.name; })) || '—') + '</div></div>'; }).join('');
}
function enterFinal(s) {
  announce('end', null); confetti(); S.celebrate();
}

function setStep(s, v) { // everything a slide shows at a given step
  clearTimers(); s.step = v;
  if (s.type === 'opening') { part(s, 'logo'); say(s, A.lines.opening[v]); }
  else if (s.type === 'intro') { part(s, v ? 'cat' : 'wait'); if (v) { fitText($('.cname', s.el), 92, 290); fitPart(s); } say(s, pick(A.lines.intro, s.seg)[v], s.c); announce('wait', v ? s.c : null); } // phones learn the category only when the hosts say it
  else if (s.type === 'nominee') { fitText($('.pname', s.el), 116, 140); fitText($('.sname', s.el), 92, 210); fitText($('.ntext', s.el), 58, 380); $('.nom', s.el).classList.toggle('s1', v > 0); }
  else if (s.type === 'reveal') paintReveal(s);
  else if (s.type === 'final') { paintWins(s); say(s, A.lines.final[v]); }
}

/* ================= navigation ================= */
var CLOSE = 620, OPEN = 900, cut = null;
function cutCancel() {
  if (!cut) return; var c = cut; cut = null;
  clearTimeout(c.timer); c.anims.forEach(function (a) { a.cancel(); });
  if (!c.applied) c.apply();
}
function curtain(apply) { // the velvet closes over the old slide and opens on the next one
  var c = cut = { applied: false, apply: apply, anims: [] };
  function move(from, to, ms, ease) { ['left', 'right'].forEach(function (k) { var d = k === 'left' ? -1 : 1; c.anims.push($('#curtain .' + k).animate([{ transform: 'translateX(' + d * from + '%)' }, { transform: 'translateX(' + d * to + '%)' }], { duration: ms, easing: ease, fill: 'forwards' })); }); }
  move(106, 0, CLOSE, 'cubic-bezier(.5, 0, .3, 1)'); S.sweep(500, 1500, .6, .3, 1, 'lowpass');
  c.timer = setTimeout(function () {
    c.applied = true; apply(); move(0, 106, OPEN, 'cubic-bezier(.6, 0, .2, 1)'); S.sweep(1500, 400, .8, .3, 1, 'lowpass');
    c.timer = setTimeout(cutCancel, OPEN + 60);
  }, CLOSE + 80);
}
function fit() { stage.style.transform = 'scale(' + Math.min(innerWidth / 1920, innerHeight / 1080) + ')'; }
function goTo(i, step) {
  if (i < 0 || i >= slides.length || i === cur) return;
  var prev = slides[cur], s = slides[i], back = i < cur;
  clearTimers(); leaveVote(); leaveVideo(); cutCancel(); S.duck(false); S.stopCelebrate(); S.drumStop();
  cur = i;
  function show() {
    slides.forEach(function (x, k) { x.el.classList.remove('active', 'before', 'after'); x.el.classList.add(k < i ? 'before' : k > i ? 'after' : 'active'); });
    s.el.classList.add('nt'); setStep(s, step != null ? Math.min(step, s.max) : back && s.type !== 'reveal' ? s.max : 0); void s.el.offsetWidth; s.el.classList.remove('nt');
    if (s.type === 'video') enterVideo(s);
    if (s.type === 'vote') enterVote(s);
    else if (s.type === 'result') enterResult(s);
    else if (s.type === 'final') enterFinal(s);
  }
  var big = { opening: 1, intro: 1, reveal: 1, final: 1 }[s.type];
  if (prev && big && !SETTLE && !REDUCED) curtain(show); else show();
  if (!SETTLE) try { history.replaceState(null, '', '#' + i); } catch (e) {}
  segEls.forEach(function (e, k) { $('i', e).style.width = (s.seg > k ? 100 : s.seg === k ? 50 : 0) + '%'; });
  $('.hn', hud).textContent = s.seg < 0 ? '' : s.type === 'final' ? 'fim' : (s.seg + 1) + ' / ' + NC;
  S.setMood(s.type === 'vote' || s.type === 'result' ? 'busy' : 'calm');
}
function go(d) { goTo(cur + d); }
function next() {
  var s = slides[cur];
  if (cut && !cut.applied) return; // still closing: ignore a double press
  if (vs) { closeVote(); return; } // after closing, the count finishes by itself
  if (s.step < s.max) { setStep(s, s.step + 1); if (s.type !== 'reveal') S.beep(1318, .4, .08, 'triangle'); return; }
  go(1);
}
function back() {
  var s = slides[cur];
  if (cut && !cut.applied) return;
  if (s.step > 0 && s.type !== 'reveal') setStep(s, s.step - 1); else go(-1);
}
addEventListener('keydown', function (e) {
  var k = e.key.toLowerCase(), s = slides[cur];
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === 'arrowright' || k === ' ' || k === 'pagedown' || k === 'enter') { e.preventDefault(); next(); }
  else if (k === 'arrowleft' || k === 'pageup' || k === 'backspace') { e.preventDefault(); back(); }
  else if (k === 'f') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); }
  else if (k === 'm') S.toggle();
  else if (k === 'p' && s.type === 'video') { var v = $('video', s.el); if (v.ended) v.currentTime = 0; v.paused ? v.play() : v.pause(); }
  else if (k === 'p' && vs && !vs.done) { vs.paused = !vs.paused; S.hint(vs.paused ? 'Tempo pausado' : 'Tempo correndo'); }
  else if ((k === '+' || k === '=') && vs && !vs.done) vs.add(30);
  else if (k === 'r' && s.type === 'vote' && !vs) { delete frozen[s.c.id]; save(); enterVote(s); }
  else if (k === 'z' && s.type === 'title' && !DEMO) { if (resetVotes.armed) { resetVotes.armed = false; resetVotes(); } else { resetVotes.armed = true; S.hint('Aperte Z de novo para zerar todos os votos'); setTimeout(function () { resetVotes.armed = false; }, 4000); } }
});

/* ================= background: glow + bokeh + snow ================= */
var cv = $('#bg'), cx = cv.getContext('2d'), W = 0, H = 0, backdrop = null, flakes = [], lastT = 0;
function size() {
  fit(); var d = Math.min(devicePixelRatio || 1, 1.5); W = cv.width = innerWidth * d; H = cv.height = innerHeight * d;
  backdrop = document.createElement('canvas'); backdrop.width = W; backdrop.height = H; var x = backdrop.getContext('2d'), i;
  var g = x.createRadialGradient(W / 2, H * .35, 0, W / 2, H * .45, W * .62); g.addColorStop(0, '#17573a'); g.addColorStop(.5, '#0a331c'); g.addColorStop(1, '#031a0d');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  for (i = 0; i < 46; i++) { // out-of-focus tree lights
    var r = (12 + Math.random() * 46) * W / 1920, bx = Math.random() * W, by = Math.random() * H * .8, b = x.createRadialGradient(bx, by, r * .5, bx, by, r), a = .03 + Math.random() * .06;
    b.addColorStop(0, (i % 3 ? 'rgba(255,211,107,' : 'rgba(255,90,90,') + a + ')'); b.addColorStop(1, 'rgba(255,211,107,0)'); x.fillStyle = b; x.beginPath(); x.arc(bx, by, r, 0, 7); x.fill();
  }
  g = x.createLinearGradient(0, H * .86, 0, H); g.addColorStop(0, 'rgba(60,20,8,.0)'); g.addColorStop(.12, 'rgba(70,26,10,.75)'); g.addColorStop(1, 'rgba(24,8,3,.95)'); x.fillStyle = g; x.fillRect(0, H * .86, W, H * .14);
  flakes = []; for (i = 0; i < 110; i++) flakes.push({ x: Math.random() * W, y: Math.random() * H, r: (1 + Math.random() * 2.4) * W / 1920, v: 25 + Math.random() * 50, p: Math.random() * 6.28 });
}
function frame(ts) {
  requestAnimationFrame(frame);
  var dt = Math.min(.05, (ts - lastT) / 1000 || 0); lastT = ts;
  cx.drawImage(backdrop, 0, 0); cx.fillStyle = 'rgba(255,255,255,.7)';
  flakes.forEach(function (f) { if (!REDUCED) { f.y += f.v * dt * H / 1080; f.x += Math.sin(f.p + ts / 1500) * 12 * dt; if (f.y > H + 6) { f.y = -6; f.x = Math.random() * W; } } cx.beginPath(); cx.arc(f.x, f.y, f.r, 0, 7); cx.fill(); });
}
(function () {
  var cols = ['#ff4a58', '#ffd36b', '#2fc46a', '#fff4d6'], s = '<svg viewBox="0 0 1920 90">', k, n = 0;
  for (k = 0; k < 8; k++) {
    var x0 = k * 240; s += '<path class="w" d="M' + x0 + ' 4 Q' + (x0 + 120) + ' 66 ' + (x0 + 240) + ' 4"/>';
    [.12, .31, .5, .69, .88].forEach(function (t) {
      var x = x0 + 240 * t, y = (1 - t) * (1 - t) * 4 + 2 * (1 - t) * t * 66 + t * t * 4, c = cols[n % 4];
      s += '<g class="bl" style="animation-delay:' + -((n * 370) % 1800) + 'ms"><rect x="' + (x - 4) + '" y="' + (y - 2) + '" width="8" height="8" fill="#0a2a14"/><ellipse cx="' + x + '" cy="' + (y + 14) + '" rx="8" ry="11" fill="' + c + '" style="filter:drop-shadow(0 0 7px ' + c + ')"/></g>'; n++;
    });
  }
  $('#garland').innerHTML = s + '</svg>';
})();
var cf = $('#confetti'), cc = cf.getContext('2d'), parts = [], cfRun = false;
function confetti() {
  if (REDUCED) return;
  cf.width = innerWidth; cf.height = innerHeight; var cols = ['#ff4a58', '#2fa05a', '#ffd36b', '#ffffff', '#e0a928'];
  for (var i = 0; i < 240; i++) parts.push({ x: innerWidth * (.15 + Math.random() * .7), y: innerHeight * .2, vx: (Math.random() - .5) * 22, vy: -Math.random() * 18 - 4, w: 10 + Math.random() * 12, h: 6 + Math.random() * 8, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[i % 5] });
  if (!cfRun) { cfRun = true; requestAnimationFrame(cfFrame); }
}
function cfFrame() {
  cc.clearRect(0, 0, cf.width, cf.height);
  parts = parts.filter(function (p) { return p.y < cf.height + 40; });
  parts.forEach(function (p) { p.vy += .5; p.vx *= .995; p.x += p.vx; p.y += p.vy; p.r += p.vr; cc.save(); cc.translate(p.x, p.y); cc.rotate(p.r); cc.fillStyle = p.c; cc.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); cc.restore(); });
  if (parts.length) requestAnimationFrame(cfFrame); else cfRun = false;
}

/* ================= boot ================= */
size(); addEventListener('resize', size); requestAnimationFrame(frame); connect();
if (Q.has('fake')) CATS.forEach(function (c, ci) { // screenshot helper: 1st category has a winner, 2nd a tie, 3rd no votes
  for (var i = 0; ci % 3 < 2 && i < 12; i++) ingestVote({ c: c.id, n: c.nominees[(ci % 3 ? i % 2 : i % 4 ? 0 : 1) % c.nominees.length].id, v: 'f' + i, e: event.id });
});
goTo(Math.max(0, Math.min(slides.length - 1, parseInt(Q.get('s') || location.hash.slice(1), 10) || 0)), Q.has('step') ? +Q.get('step') : null);
(function wait3d(tries) { // voting goes online first: starting the 3D freezes the page for a moment
  if (DEMO || tries > 24 || $('#net').className === 'ok') loadHost3d(); else setTimeout(function () { wait3d(tries + 1); }, 250);
})(0);
window.__deck = { slides: slides, next: next, back: back, goTo: goTo, tally: tally, winners: winners, state: function () { return { cur: cur, type: slides[cur].type, step: slides[cur].step, event: event, frozen: frozen, net: $('#net').className, host3d: figs.filter(Boolean).length }; } };
})();
