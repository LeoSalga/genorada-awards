/* Minimal MQTT 3.1.1 client over WebSocket, shared by the deck and the phone pages (no dependencies). */
(function () {
'use strict';
// Every message goes through all relays, so one slow or broken public service does not stop the vote. Copies can
// arrive late and out of order: messages carry a sequence number "s" and the pages keep only the newest.
// The first relay stores the last message for newcomers; the second is quick but stores nothing and
// is split into two servers that ignore each other, so it can only help: never treat its acknowledgement as delivery.
var BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
var enc = new TextEncoder(), dec = new TextDecoder();
function str(s) { var b = enc.encode(s); return [b.length >> 8, b.length & 255].concat(Array.from(b)); }
function packet(head, body) {
  var len = body.length, out = [head];
  do { var d = len % 128; len = (len - d) / 128; out.push(len ? d | 128 : d); } while (len);
  return new Uint8Array(out.concat(body));
}
// opts: { topics: [filters], onMessage(topic, data, retained), onStatus(online), onConnect(), onSubscribed() }
window.mqttConnect = function (opts) {
  var up = BROKERS.map(function () { return false; }), subscribed = false;
  var links = BROKERS.map(function (url, i) {
    return link(url, {
      topics: opts.topics, onMessage: opts.onMessage,
      onStatus: function (on) { up[i] = on; if (opts.onStatus) opts.onStatus(up.indexOf(true) > -1); },
      onSubscribed: function () { if (!subscribed && opts.onSubscribed) opts.onSubscribed(); subscribed = true; }
    });
  });
  return {
    // done() runs once, when the first relay acknowledges; the other copy keeps trying. Returns a cancel function.
    publish: function (topic, obj, retain, done) {
      var over = false, cancels = links.map(function (l) {
        return l.publish(topic, obj, retain, function () { if (over) return; over = true; if (done) done(); });
      });
      return function () { over = true; cancels.forEach(function (c) { c(); }); };
    }
  };
};
function link(url, opts) {
  var ws, buf = new Uint8Array(0), pid = 0, ping = null, lastRx = 0, retry = null, ready = false, pending = {};
  var clientId = 'gen' + Math.random().toString(36).slice(2, 12);
  function nextId() { pid = pid % 65535 + 1; return pid; }
  function raw(p) { if (ws && ws.readyState === 1) ws.send(p); }
  function sendPublish(m) {
    var body = str(m.topic).concat([m.id >> 8, m.id & 255], Array.from(enc.encode(m.payload)));
    raw(packet(0x32 | (m.retain ? 1 : 0), body));
  }
  function handle(head, body) {
    var type = head >> 4;
    if (type === 2) { // CONNACK
      if (body[1] !== 0) return ws.close();
      ready = true; if (opts.onStatus) opts.onStatus(true);
      if (opts.onConnect) opts.onConnect();
      var id = nextId(), sub = [id >> 8, id & 255];
      (opts.topics || []).forEach(function (t) { sub = sub.concat(str(t), [0]); });
      if (sub.length > 2) raw(packet(0x82, sub));
      Object.keys(pending).forEach(function (k) { sendPublish(pending[k]); });
    } else if (type === 3) { // PUBLISH (subscriptions use QoS 0, so there is no packet id)
      var n = body[0] * 256 + body[1], topic = dec.decode(body.subarray(2, 2 + n));
      try { opts.onMessage(topic, JSON.parse(dec.decode(body.subarray(2 + n))), !!(head & 1)); } catch (e) {}
    } else if (type === 4) { // PUBACK
      var k = body[0] * 256 + body[1], m = pending[k];
      if (m) { delete pending[k]; if (m.done) m.done(); }
    } else if (type === 9) { if (opts.onSubscribed) opts.onSubscribed(); }
  }
  function feed(chunk) {
    var joined = new Uint8Array(buf.length + chunk.length); joined.set(buf); joined.set(chunk, buf.length); buf = joined;
    for (;;) {
      var len = 0, mul = 1, i = 1, d;
      do { if (i >= buf.length) return; d = buf[i++]; len += (d & 127) * mul; mul *= 128; } while (d & 128);
      if (buf.length < i + len) return;
      var head = buf[0], body = buf.slice(i, i + len); buf = buf.slice(i + len);
      handle(head, body);
    }
  }
  function open() {
    clearTimeout(retry); clearInterval(ping); ready = false; buf = new Uint8Array(0);
    if (ws) { ws.onopen = ws.onmessage = ws.onclose = null; try { ws.close(); } catch (e) {} } // never two live connections
    ws = new WebSocket(url, 'mqtt'); ws.binaryType = 'arraybuffer';
    ws.onopen = function () {
      raw(packet(0x10, str('MQTT').concat([4, 2, 0, 30], str(clientId))));
      clearInterval(ping); lastRx = Date.now();
      ping = setInterval(function () { // a phone that slept can keep a dead socket: drop it when the broker goes quiet
        if (Date.now() - lastRx > 45000) return ws.close();
        raw(new Uint8Array([0xC0, 0]));
      }, 15000);
    };
    ws.onmessage = function (e) { lastRx = Date.now(); feed(new Uint8Array(e.data)); };
    ws.onclose = function () { ready = false; clearInterval(ping); if (opts.onStatus) opts.onStatus(false); retry = setTimeout(open, 1500); };
  }
  document.addEventListener('visibilitychange', function () { // phone unlocked: reconnect right away instead of waiting for the next ping
    if (!document.hidden && Date.now() - lastRx > 5000 && !(ws && ws.readyState === 0)) open();
  });
  open();
  return {
    // done() runs only after the broker acknowledges; unacknowledged messages are resent on reconnect
    publish: function (topic, obj, retain, done) {
      var m = { id: nextId(), topic: topic, payload: JSON.stringify(obj), retain: retain, done: done };
      Object.keys(pending).forEach(function (k) { if (pending[k].topic === topic) delete pending[k]; }); // only the newest matters
      pending[m.id] = m; if (ready) sendPublish(m);
      return function () { delete pending[m.id]; }; // cancel
    }
  };
}
})();
