import { CONFIG } from './config.js';
import { faceSVG } from './faces.js';
import { connectStore, mediaStore } from './store.js';
import { ic, I } from './icons.js';
import { activeHoliday } from './season.js';

// ---------- holiday themes ----------
const HOL = activeHoliday(CONFIG.holidays);
const holidayOn = !!HOL;
// the year the season started in (New Year runs Dec 31 into January)
const holYear = (() => { const d = new Date(); return d.getFullYear() - (HOL && HOL.from > HOL.to && d.getMonth() < 6 ? 1 : 0); })();
// Christmas 2026 keeps the original key so phones that already saw that note don't see it again
const giftKey = () => (HOL.theme === 'christmas' && holYear === 2026 ? 'gw.gift.' + me : `gw.gift.${HOL.theme}.${holYear}.${me}`);
if (holidayOn) {
  for (const k of ['subtitle', 'stakesIdeas', 'taunts', 'winMessages']) if (HOL[k]) CONFIG[k] = HOL[k];
  document.documentElement.classList.add('theme-' + HOL.theme);
}
// New Year: paper fireworks, the year stamped in, a countdown to midnight on Dec 31
const NY = HOL?.theme === 'newyear';
const nyYear = holYear + 1;
const nyMidnight = new Date(nyYear, 0, 1).getTime();
let nyIntro = true; // the stamp-in and streamers play once per opening, not on every refresh
function burst(x, y, size, color, delay) {
  const rays = Array.from({ length: 12 }, (_, k) => {
    const t = (k * Math.PI) / 6, c = Math.cos(t), sn = Math.sin(t), r1 = k % 2 ? 8 : 6, r2 = k % 2 ? 16 : 19;
    return `<line x1="${(22 + r1 * c).toFixed(1)}" y1="${(22 + r1 * sn).toFixed(1)}" x2="${(22 + r2 * c).toFixed(1)}" y2="${(22 + r2 * sn).toFixed(1)}"/>`
      + (k % 2 ? '' : `<circle cx="${(22 + 21.5 * c).toFixed(1)}" cy="${(22 + 21.5 * sn).toFixed(1)}" r="1.3"/>`);
  }).join('');
  return `<svg class="fw" viewBox="0 0 44 44" style="--x:${x}%;--y:${y}%;--s:${size};--d:${delay}ms;--fc:var(--c-${color})">${rays}</svg>`;
}
const nyBursts = () => [[11, 22, 1, 'reward', 0], [89, 26, 0.85, 'primary', 900], [10, 76, 0.7, 'valerie', 1800], [90, 74, 0.8, 'bobby', 2700]]
  .map((b) => burst(...b)).join('')
  // little gold sparkles that twinkle in between
  + [[24, 12, 0], [76, 10, 600], [6, 50, 1200], [94, 50, 300], [30, 92, 900], [70, 94, 1500]]
    .map(([x, y, d]) => `<svg class="twinkle" viewBox="0 0 12 12" style="--x:${x}%;--y:${y}%;--d:${d}ms"><path d="M6 0 7.3 4.7 12 6 7.3 7.3 6 12 4.7 7.3 0 6 4.7 4.7Z"/></svg>`).join('');
const streamers = () => `<div class="confetti" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>`;
function nyCountdown(left = nyMidnight - Date.now()) {
  if (left <= 0) return `Here’s to ${nyYear}, and a year of good guesses`;
  if (left < 60000) return 'Any second now';
  const h = Math.floor(left / 3600000), m = Math.ceil((left % 3600000) / 60000);
  return h ? `${plural(h, 'hour')}, ${plural(m, 'minute')} to go` : `${plural(m, 'minute')} to go`;
}
function nyCard() {
  const intro = nyIntro && !modal; // wait until the welcome note is closed, so it isn't missed
  if (intro) nyIntro = false;
  const before = Date.now() < nyMidnight;
  return `<section class="ny print print-surface ${intro ? 'intro' : ''}" aria-label="${before ? `Counting down to ${nyYear}` : `Happy New Year, ${nyYear}`}">
      <div class="fw-sky" aria-hidden="true">${nyBursts()}</div>
      ${intro ? streamers() : ''}
      ${tape(before ? 'Counting down to' : 'Happy New Year', 'ny-tape')}
      <p class="ny-year" aria-hidden="true">${[...String(nyYear)].map((c, i) => `<span style="--i:${i}">${c}</span>`).join('')}</p>
      <p class="ny-count body-strong">${nyCountdown()}</p>
    </section>`;
}
if (NY) {
  let wasBefore = Date.now() < nyMidnight;
  setInterval(() => {
    const el = document.querySelector('.ny-count');
    if (el) el.textContent = nyCountdown();
    if (wasBefore && Date.now() >= nyMidnight) { wasBefore = false; nyIntro = true; feel('reward', 'success'); render(); } // midnight
  }, 15000);
}

// ---------- setup & helpers ----------
const app = document.getElementById('app');
const PLAYERS = CONFIG.players;
const P = (id) => PLAYERS.find((p) => p.id === id);
const opp = (id) => PLAYERS.find((p) => p.id !== id).id;
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

// ---------- sound (BRAND.md §9, off by default) + haptics ----------
const Sound = (() => {
  let ctx = null;
  const on = () => ls.get('gw.sound', false) === true;
  const tone = (f, t0, dur, type = 'sine', vol = 0.12, f2) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, ctx.currentTime + t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, ctx.currentTime + t0 + dur);
    g.gain.setValueAtTime(vol, ctx.currentTime + t0); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t0 + dur);
    o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t0); o.stop(ctx.currentTime + t0 + dur + 0.02);
  };
  const noise = (dur, vol, hp) => {
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol; src.buffer = buf; src.connect(f).connect(g).connect(ctx.destination); src.start();
  };
  const SOUNDS = {
    tap: () => noise(0.04, 0.25, 3000),                                   // soft paper tick
    back: () => noise(0.12, 0.18, 1200),                                  // page turning back
    confirm: () => { noise(0.03, 0.5, 2500); setTimeout(() => noise(0.06, 0.35, 1500), 60); }, // shutter click
    flip: () => noise(0.09, 0.3, 600),                                    // print set down
    error: () => tone(140, 0, 0.16, 'triangle', 0.2, 90),                 // wooden knock
    reward: () => { tone(1046, 0, 0.5, 'sine', 0.08); tone(1318, 0.15, 0.5, 'sine', 0.08); tone(1568, 0.3, 0.6, 'sine', 0.08); }, // music box
  };
  return {
    on,
    toggle() { ls.set('gw.sound', !on()); if (on()) this.play('confirm'); },
    play(name) {
      if (!on() || !SOUNDS[name]) return;
      try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); SOUNDS[name](); } catch {}
    },
  };
})();
// Haptic map (BRAND.md §9). Android only: iPhone web apps can't vibrate.
const HAPTIC = { light: 10, medium: 25, success: [20, 60, 30], error: [60, 40, 60] };
const haptic = (k) => { try { navigator.vibrate?.(HAPTIC[k]); } catch {} };
const feel = (sound, h) => { Sound.play(sound); haptic(h); };

CONFIG.decks.forEach((d) => d.people.forEach((p) => { p.id = p.id || slug(p.name); }));
const deckOf = (id) => CONFIG.decks.find((d) => d.id === id) || CONFIG.decks[0];
const person = (game, pid) => deckOf(game.deckId).people.find((p) => p.id === pid) || { id: pid, name: pid };
const portrait = (p) => (p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy">` : faceSVG(p));

// who is holding this phone? (?me=bobby in the link sets it)
const urlMe = new URLSearchParams(location.search).get('me');
let me = P(urlMe) ? urlMe : ls.get('gw.me');
if (P(urlMe)) ls.set('gw.me', urlMe);
if (!P(me)) me = null;

let state = null;      // shared room state
let store = null;
let view = 'home';     // home | game | couch | leaders | settings | quiz
let guessMode = false;
let showSecret = false;
let modal = null;      // { html }
let connErr = null;
let lastNeedsMe = null;
let opening = null;    // 'game' | 'couch': just started one online, waiting for it to arrive
function startOpening(kind) {
  opening = kind;
  setTimeout(() => { if (opening === kind) { opening = null; toast('Couldn’t reach the album. Check your Wi-Fi or signal, then try again.', 'is-danger'); render(); } }, 15000);
}
let fam = { notes: [] };   // family notes (separate document)
let noteIdx = 0;
let mstore = null;
const media = {};          // id -> data URL ('…' while loading, 'missing' if gone)
const player = new Audio();
let playing = null;
player.onended = () => { playing = null; render(); };
const fmtDur = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
function mediaSrc(id) {
  if (media[id] && media[id] !== '…') return media[id];
  if (!media[id] && mstore) {
    media[id] = '…';
    mstore.get(id).then((d) => { media[id] = d || 'missing'; render(); }).catch(() => { media[id] = 'missing'; render(); });
  }
  return null;
}
let patchOnly = false; // my own flip: update card classes instead of a full re-render

// ---------- card tags (for one-tap flipping) ----------
const TAGS = ['glasses', 'hat', 'facial', 'bald', 'blonde', 'gray', 'long', 'freckles', 'earrings', 'nosering', 'gap', 'dog'];
function tagsOf(p) {
  if (typeof p.tags === 'string') return new Set(p.tags.split(/\s+/).filter(Boolean));
  const t = new Set();                       // cartoon people: read their drawing traits
  if (p.glasses) t.add('glasses');
  if (p.hat) t.add('hat');
  if (p.facial && p.facial !== 'stubble') t.add('facial');
  if (p.style === 'bald') t.add('bald');
  if (p.hair === 'blonde') t.add('blonde');
  if (p.hair === 'gray' || p.hair === 'white') t.add('gray');
  if (['long', 'wavy', 'curly'].includes(p.style)) t.add('long');
  if (p.freckles) t.add('freckles');
  if (p.earrings) t.add('earrings');
  if (p.noseRing) t.add('nosering');
  return t;
}
const norm = (q) => String(q).toLowerCase().replace(/[^a-z ]/g, '').trim();
const QUICK = CONFIG.quickQuestions.map((x) => (typeof x === 'string' ? { q: x, tag: null } : x));
const tagFor = (text) => QUICK.find((x) => norm(x.q) === norm(text))?.tag || null;

// Cards on `board` that don't fit an answer, given flips already made.
function misfits(g, board, flippedList, tag, answer) {
  if (!tag || !TAGS.includes(tag) || (answer !== 'yes' && answer !== 'no')) return null;
  const want = answer === 'yes', down = new Set(flippedList);
  return board.filter((pid) => !down.has(pid) && tagsOf(person(g, pid)).has(tag) !== want);
}

// ---------- game rules (mutations run inside store.update) ----------
// Both players move at the same time: each has at most one question
// waiting for the other to answer. Opening the app = answer theirs,
// review your answer, flip, ask your next one.
function deal() {
  const deck = CONFIG.decks[0];
  // every family member is always dealt; placeholder people fill the rest
  const real = shuffle(deck.people.filter((p) => p.family).map((p) => p.id)).slice(0, 24);
  const rest = shuffle(deck.people.filter((p) => !p.family).map((p) => p.id));
  const ids = shuffle([...real, ...rest.slice(0, 24 - real.length)]);
  const [a, b] = PLAYERS.map((p) => p.id);
  const secretA = pick(ids);
  const secretB = pick(ids.filter((x) => x !== secretA));
  return {
    v: 2, id: Date.now().toString(36), deckId: deck.id, board: ids,
    secret: { [a]: secretA, [b]: secretB },
    flipped: { [a]: [], [b]: [] },
    asked: { [a]: 0, [b]: 0 },
    startedAt: Date.now(), winner: null,
  };
}

function freshGame(stakes) {
  const [a, b] = PLAYERS.map((p) => p.id);
  return Object.assign(deal(), {
      phase: 'play',
      q: { [a]: null, [b]: null },        // my question waiting for an answer
      unseen: { [a]: null, [b]: null },   // log index of an answer I haven't reviewed
      lock: { [a]: false, [b]: false },   // gentle rules: no guessing again until your next answer
      log: [], stakes: stakes || '', startedBy: me,
    });
}
function startGame(stakes) {
  return store.update((s) => { s.game = freshGame(stakes); });
}

function finish(g, s, winner, how) {
  g.phase = 'over';
  g.winner = winner;
  g.endedAt = Date.now();
  const loser = opp(winner);
  s.history.unshift({
    id: g.id, winner, loser, how, couch: !!g.couch,
    questions: g.asked[winner], totalQuestions: g.asked[winner] + g.asked[loser],
    mystery: g.secret[loser], deckId: g.deckId, stakes: g.stakes,
    startedAt: g.startedAt, endedAt: g.endedAt,
  });
  s.history = s.history.slice(0, 300);
}

const live = (s) => (s.game && s.game.v === 2 && s.game.phase === 'play' ? s.game : null);

const act = {
  ask: (text) => store.update((s) => {
    const g = live(s); if (!g || g.q[me]) return false;
    g.q[me] = { text, tag: tagFor(text), at: Date.now() };
    g.unseen[me] = null;
  }),
  answer: (ans) => store.update((s) => {
    const g = live(s), o = opp(me); if (!g || !g.q[o]) return false;
    g.log.push({ kind: 'q', by: o, text: g.q[o].text, tag: g.q[o].tag, answer: ans, at: Date.now(), askedAt: g.q[o].at });
    g.asked[o]++;
    g.q[o] = null;
    g.unseen[o] = g.log.length - 1;
    g.lock[o] = false;
  }),
  seen: () => store.update((s) => { const g = live(s); if (!g || g.unseen[me] == null) return false; g.unseen[me] = null; }),
  flip: (pid) => store.update((s) => {
    const g = live(s); if (!g) return false;
    const f = g.flipped[me]; const i = f.indexOf(pid);
    i >= 0 ? f.splice(i, 1) : f.push(pid);
  }),
  flipMany: (ids) => store.update((s) => {
    const g = live(s); if (!g) return false;
    for (const pid of ids) if (!g.flipped[me].includes(pid)) g.flipped[me].push(pid);
    g.unseen[me] = null;
  }),
  guess: (pid) => store.update((s) => {
    const g = live(s); if (!g || g.lock[me]) return false;
    const right = g.secret[opp(me)] === pid;
    g.log.push({ kind: 'guess', by: me, pid, correct: right, at: Date.now() });
    if (right) return finish(g, s, me, 'guess');
    if (CONFIG.rules.wrongGuess === 'lose') return finish(g, s, opp(me), 'wrong-guess');
    if (!g.flipped[me].includes(pid)) g.flipped[me].push(pid);
    g.lock[me] = true;
  }),
  taunt: (text) => store.update((s) => {
    const g = s.game; if (!g) return false;
    g.log.push({ kind: 'taunt', by: me, text, at: Date.now() });
  }),
  forfeit: () => store.update((s) => {
    const g = live(s); if (!g) return false;
    g.log.push({ kind: 'forfeit', by: me, at: Date.now() });
    finish(g, s, opp(me), 'forfeit');
  }),
  // start the same game over: new board and mystery faces, nothing goes on Bragging Rights
  restart: () => store.update((s) => {
    const g = live(s); if (!g) return false;
    s.game = Object.assign(freshGame(g.stakes), { restartedBy: me });
  }),
};

// ---------- same-couch game (one phone, pass it back and forth) ----------
const couchLive = (s) => (s.couch && s.couch.phase !== 'over' ? s.couch : null);
const couchAct = {
  start: (stakes) => store.update((s) => {
    s.couch = Object.assign(deal(), { couch: true, turn: pick(PLAYERS).id, phase: 'pass', stakes: stakes || '' });
  }),
  ready: () => store.update((s) => { const c = couchLive(s); if (!c || c.phase !== 'pass') return false; c.phase = 'play'; }),
  flip: (pid) => store.update((s) => {
    const c = couchLive(s); if (!c || c.phase !== 'play') return false;
    const f = c.flipped[c.turn]; const i = f.indexOf(pid);
    i >= 0 ? f.splice(i, 1) : f.push(pid);
  }),
  pass: () => store.update((s) => {
    const c = couchLive(s); if (!c || c.phase !== 'play') return false;
    c.asked[c.turn]++; c.turn = opp(c.turn); c.phase = 'pass';
  }),
  guess: (pid) => store.update((s) => {
    const c = couchLive(s); if (!c || c.phase !== 'play') return false;
    const who = c.turn, right = c.secret[opp(who)] === pid;
    c.asked[who]++;
    if (right) return finish(c, s, who, 'guess');
    if (CONFIG.rules.wrongGuess === 'lose') return finish(c, s, opp(who), 'wrong-guess');
    if (!c.flipped[who].includes(pid)) c.flipped[who].push(pid);
    c.turn = opp(who); c.phase = 'pass';
  }),
  quit: () => store.update((s) => { if (!s.couch) return false; s.couch = null; }),
};

// ---------- thinking of you ----------
const pingSeenKey = () => 'gw.pingSeen.' + me;
function sendPing(text) {
  return store.update((s) => { s.pings = (s.pings || []).concat({ from: me, text, at: Date.now() }).slice(-60); });
}
// Show any hearts that arrived since this phone last looked.
let loveSince = null; // while the heart pop-up is open: show everything since it opened
function checkPings() {
  if (!me || !state || (modal && loveSince == null)) return;
  const o = opp(me), seen = loveSince ?? ls.get(pingSeenKey(), 0);
  const fresh = (state.pings || []).filter((p) => p.from === o && p.at > seen);
  if (!fresh.length) return;
  if (fresh[fresh.length - 1].at <= ls.get(pingSeenKey(), 0) && loveSince != null) return; // nothing newer
  if (loveSince == null) loveSince = seen;
  ls.set(pingSeenKey(), fresh[fresh.length - 1].at);
  const last = fresh[fresh.length - 1];
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try { new Notification(`${P(o).name} is thinking of you ❤️`, { body: last.text === '❤️' ? '' : last.text, icon: 'icon-192.png', tag: 'gw-ping' }); } catch {}
  }
  const words = [...new Set(fresh.map((p) => p.text).filter((t) => t !== '❤️'))].slice(-3);
  feel('reward', 'success');
  modal = `<div class="love">
      <div class="love-av">${avatar(o, 'xl')}<span class="love-heart">${I.heart}</span></div>
      <h2 class="title">${esc(P(o).name)} is thinking of you</h2>
      ${words.map((w) => `<p class="love-msg heading">“${esc(w)}”</p>`).join('')}
      <p class="caption">${fresh.length > 1 ? `${fresh.length} hearts · latest ` : ''}${ago(last.at)}</p>
      <button class="btn primary wide" data-act="ping-back">${I.heart}Send Love Back</button>
      <button class="btn quiet wide" data-act="close">Close</button>
    </div>`;
}

// ---------- family notes ----------
const famPerson = (id) => CONFIG.decks[0].people.find((p) => p.id === id);
const noteSeenKey = () => 'gw.noteSeen.' + me;
const myNotes = () => (fam.notes || []).filter((n) => !n.hidden && (n.to === 'both' || n.to === me)).sort((a, b) => b.at - a.at);
function markNotesSeen() {
  const list = myNotes(); if (!list.length) return;
  const i = ((noteIdx % list.length) + list.length) % list.length;
  if (list[i].at > ls.get(noteSeenKey(), 0)) setTimeout(() => { ls.set(noteSeenKey(), Math.max(ls.get(noteSeenKey(), 0), list[i].at)); }, 1500);
}

// What does the game need from *me* right now?
function needsMe(g) {
  if (!g || !me || g.v !== 2 || g.phase !== 'play') return false;
  return !!g.q[opp(me)] || !g.q[me];
}
function statusLine(g) {
  if (!g) return 'No game in progress';
  const o = P(opp(me)).name;
  if (g.phase === 'over') return g.winner === me ? 'You named them' : `${P(g.winner).name} won`;
  if (g.q[opp(me)]) return `${o} asked you a question`;
  if (!g.q[me]) return g.unseen[me] != null ? `${o} answered your question` : 'Your turn to ask a question';
  return `Waiting for ${o} to answer`;
}
function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr${h > 1 ? 's' : ''} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d > 1 ? 's' : ''} ago`;
}

// ---------- notifications for the opponent's moves ----------
function announce(prev, next) {
  // family quiz: the other one answered an "about each other" question I already answered
  if (prev && me) {
    const o = opp(me), pa = prev.quiz?.ans || {}, na = next?.quiz?.ans || {};
    for (const id of Object.keys(na)) if (na[id][me] && na[id][o] && !pa[id]?.[o] && famQ(id)?.type === 'couple') { toast(`${P(o).name} answered a quiz question. See if you matched.`, 'is-love'); break; }
  }
  const pg = prev?.game, g = next?.game;
  if (!g || !me || g.v !== 2) return;
  const o = opp(me), who = P(o).name;
  if (pg && pg.id === g.id) {
    for (const e of g.log.slice(pg.log.length)) {
      if (e.kind === 'q' && e.by === me) toast(`${who} answered: ${e.answer === 'not sure' ? 'Not sure' : e.answer === 'yes' ? 'Yes' : 'No'}`);
      if (e.by !== o) continue;
      if (e.kind === 'taunt') toast(`${who}: ${e.text}`);
      if (e.kind === 'guess' && !e.correct) toast(`${who} named ${person(g, e.pid).name}. Wrong face.`);
    }
    if (!pg.q?.[o] && g.q?.[o]) toast(`${who} asked you a question`);
  } else if (pg && g.restartedBy === o) { guessMode = false; showSecret = false; toast(`${who} started the game over. New board, new mystery faces.`); }
  const nm = needsMe(g);
  if (nm && lastNeedsMe === false) {
    navigator.vibrate?.(120);
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification(CONFIG.appTitle, { body: statusLine(g), icon: 'icon-192.png', tag: 'gw-turn' }); } catch {}
    }
  }
  lastNeedsMe = nm;
  document.title = (nm ? '(1) ' : '') + CONFIG.appTitle;
  if (navigator.setAppBadge) (nm ? navigator.setAppBadge(1) : navigator.clearAppBadge()).catch(() => {});
}

// ---------- views ----------
// Every class and value used here is defined in style.css from tokens.css (BRAND.md).


const avatar = (id, cls = '') => `<span class="av ${cls}" style="--pc:var(--c-${id})">${P(id).photo ? `<img src="${esc(P(id).photo)}" alt="">` : esc(P(id).name[0])}</span>`;
const tape = (text, cls = '') => `<span class="dymo ${cls}">${esc(text)}</span>`;
// "Who’s That?" with the apostrophe and question mark in Hutch Orange
const wordmark = (cls = '') => `<span class="wordmark ${cls}">${esc(CONFIG.appTitle).replace(/([’'?])/g, '<i>$1</i>')}</span>`;
const loading = (msg = 'Opening the album…') => `<div class="screen center splash">
    <div class="mark spin"><span class="print print-surface"><span class="q">?</span></span></div>
    <p class="caption">${esc(msg)}</p></div>`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function renderWho() {
  return `<div class="screen center who">
    <div class="lockup">
      <span class="print print-surface lockup-print">${wordmark()}</span>
      ${tape(CONFIG.subtitle, 'lockup-tape')}
    </div>
    <h2 class="heading who-q">Whose phone is this?</h2>
    <div class="who-btns">${PLAYERS.map((p) => `
      <button class="who-btn print print-surface" data-act="be" data-id="${p.id}">
        ${avatar(p.id, 'xl')}<b class="heading">${esc(p.name)}</b><small class="caption">${esc(p.nickname)}</small></button>`).join('')}
    </div></div>`;
}

function record() {
  const h = state?.history || [];
  const r = {};
  PLAYERS.forEach((p) => { r[p.id] = { wins: 0, best: 0, streak: 0, fewest: null, qSum: 0, month: 0 }; });
  const now = new Date();
  let run = { id: null, n: 0 };
  [...h].reverse().forEach((g) => {
    const w = r[g.winner]; if (!w) return;
    w.wins++; w.qSum += g.questions;
    if (w.fewest == null || g.questions < w.fewest) w.fewest = g.questions;
    const d = new Date(g.endedAt);
    if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) w.month++;
    run = run.id === g.winner ? { id: g.winner, n: run.n + 1 } : { id: g.winner, n: 1 };
    w.best = Math.max(w.best, run.n);
  });
  if (run.id) r[run.id].streak = run.n;
  return { r, total: h.length };
}

const pageTitle = (title) => `<header class="page-title"><h1 class="title">${esc(title)}</h1>${tape(CONFIG.subtitle)}</header>`;

function callouts() {
  const today = new Date();
  const mmdd = String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
  const special = CONFIG.specialDates.find((s) => s.date === mmdd);
  return `${special ? `<div class="note-slip print-surface">${I.heart}<p>${esc(special.message)}</p></div>` : ''}
    ${store?.mode === 'local' ? `<div class="note-slip print-surface is-warning">${I.warn}<p><b>Practice album.</b> Games stay on this phone until the online album is connected.</p></div>` : ''}
    ${connErr ? `<div class="note-slip print-surface is-danger">${I.warn}<p><b>Can’t reach the album.</b> Check your Wi-Fi or signal. Your moves will show up once you’re back online.</p></div>` : ''}`;
}

// ---- Home (main menu): one job, get to your move ----
function renderHome() {
  const g = state?.game;
  const { r } = record();
  const [a, b] = PLAYERS;
  const nm = needsMe(g);
  const o = opp(me);
  const live = g && g.phase === 'play';
  const last = (state.pings || []).filter((p) => p.from === o).pop();
  return `<div class="screen home has-dock">
    <header class="home-top">
      <div class="lockup small">
        <span class="print print-surface lockup-print">${wordmark()}</span>
        ${tape(CONFIG.subtitle, 'lockup-tape')}
      </div>
      <button class="me-btn" data-act="go" data-view="settings" aria-label="The Back Pages">${avatar(me, 'md')}</button>
    </header>
    ${callouts()}
    ${NY ? nyCard() : ''}

    <section class="scorecard print print-surface" aria-label="Score">
      <div class="side">${avatar(a.id, 'lg')}<span class="body-strong">${esc(a.name)}</span></div>
      <div class="score"><b class="num" style="color:var(--c-${a.id})">${r[a.id].wins}</b>${I.rosette}<b class="num" style="color:var(--c-${b.id})">${r[b.id].wins}</b></div>
      <div class="side">${avatar(b.id, 'lg')}<span class="body-strong">${esc(b.name)}</span></div>
    </section>

    ${live ? `
      ${tape('This album')}
      <button class="game-card print print-surface ${nm ? 'your-move' : ''}" data-act="go" data-view="game">
        ${avatar(o, 'md')}
        <span class="game-card-text"><b class="heading">${esc(statusLine(g))}</b>
          <small class="caption">${plural(24 - g.flipped[me].length, 'photo')} left for you · ${24 - g.flipped[o].length} for ${esc(P(o).name)}${g.stakes ? ` · ${esc(g.stakes)}` : ''}</small></span>
        ${nm ? tape('Your move', 'tag') : ''}${I.chev}
      </button>
      ${nm ? '' : `<button class="btn secondary wide" data-act="nudge">${I.bell}Nudge ${esc(P(o).name)}</button>`}`
    : newGamePanel(g)}

    ${tape('Send love')}
    <section class="panel love-panel">
      <button class="love-btn" data-act="ping" data-v="❤️">${avatar(o, 'md')}<span class="body-strong">Send ${esc(P(o).name)} your love</span>${I.heart}</button>
      <div class="chips">${(CONFIG.thinkingOfYou || []).map((t) => `<button class="chip" data-act="ping" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <form class="ask love-form" data-form="love"><input id="lv" class="field" maxlength="120" placeholder="Or write your own…" autocomplete="off" enterkeyhint="send" aria-label="Your own message for ${esc(P(o).name)}"><button class="btn primary">Send</button></form>
      ${last ? `<p class="caption">Last from ${esc(P(o).name)}: ${last.text === '❤️' ? 'a heart' : `“${esc(last.text)}”`} · ${ago(last.at)}</p>` : ''}
    </section>

    ${quizHomeCard()}

    ${notesCard()}

    ${tape('Same room today?')}
    <button class="row-btn print print-surface" data-act="couch">${I.couch}<span class="row-text"><b class="body-strong">${state.couch && state.couch.phase !== 'over' ? 'Pick Up the Couch Game' : 'Play on One Phone'}</b>
      <small class="caption">Pass the phone back and forth and ask out loud</small></span>${I.chev}</button>
  </div>
  <div class="dock print-surface">${live
    ? `<button class="btn primary wide" data-act="go" data-view="game">${nm ? 'Take Your Turn' : 'Look at the Album'}</button>`
    : `<button class="btn primary wide" data-act="new">${I.album}Open the Album</button>`}</div>`;
}

function newGamePanel(g) {
  return `
    ${g?.phase === 'over' ? `<button class="row-btn print print-surface" data-act="go" data-view="game">${avatar(g.winner, 'md')}<span class="row-text"><b class="body-strong">${esc(P(g.winner).name)} won the last album</b><small class="caption">See both mystery faces</small></span>${I.chev}</button>` : ''}
    ${tape('A new album')}
    <section class="panel">
      <label class="caption" for="stakes">What’s riding on it? (optional)</label>
      <input id="stakes" class="field" maxlength="60" placeholder="Loser does the dishes">
      <div class="chips">${CONFIG.stakesIdeas.map((s) => `<button class="chip" data-act="stake" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    </section>`;
}

// ---- family notes card (home) ----
function famAvatar(n) {
  const p = famPerson(n.from);
  return `<span class="av md" style="--pc:var(--c-rule)">${p?.photo ? `<img src="${esc(p.photo)}" alt="">` : esc((n.fromName || '?').slice(0, 1))}</span>`;
}
function notesCard() {
  const list = myNotes();
  if (!list.length) return `${tape('From the family')}
    <section class="panel empty-state">${I.camera}<p class="caption">No notes yet. When the family sends one, it lands here.</p></section>`;
  const seen = ls.get(noteSeenKey(), 0);
  const unread = list.filter((n) => n.at > seen).length;
  const i = ((noteIdx % list.length) + list.length) % list.length;
  const n = list[i];
  return `<div class="label-row">${tape('From the family')}${unread ? tape(`${unread} new`, 'tag') : ''}</div>
    <section class="note-card print print-surface">
      <div class="note-from">${famAvatar(n)}<div><b class="body-strong">${esc(n.fromName)}</b><small class="caption">${ago(n.at)}${n.to === 'both' ? '' : ' · just for you'}</small></div>${n.at > seen ? tape('New', 'tag') : ''}</div>
      ${n.text ? `<p class="note-text">${esc(n.text)}</p>` : ''}
      ${n.photo ? ((src) => src && src !== 'missing'
        ? `<button class="note-photo" data-act="photo-full" data-v="${n.photo}" aria-label="Photo from ${esc(n.fromName)}. Tap to see it bigger."><img src="${src}" alt=""></button>`
        : `<div class="note-photo loading caption">${src === 'missing' ? 'This photo didn’t make it. Ask them to send it again.' : 'Developing the photo…'}</div>`)(mediaSrc(n.photo)) : ''}
      ${n.voice ? `<button class="voice-btn ${playing === n.voice.id ? 'on' : ''}" data-act="play-voice" data-v="${n.voice.id}">
          <span class="vplay">${playing === n.voice.id ? I.pause : I.play}</span><span class="vlabel body-strong">${playing === n.voice.id ? 'Playing' : 'Play'} ${esc(n.fromName)}’s voice note</span><span class="vdur num-sm">${fmtDur(n.voice.dur || 0)}</span></button>` : ''}
      ${list.length > 1 ? `<div class="note-nav"><button class="btn secondary icon-btn" data-act="note-prev" aria-label="Previous note">${I.back}</button><span class="caption num-sm">${i + 1} of ${list.length}</span><button class="btn secondary icon-btn" data-act="note-next" aria-label="Next note">${I.chev}</button></div>` : ''}
    </section>`;
}

// ---- the album (board) ----
function boardHTML(g, flippedList) {
  const flipped = new Set(flippedList);
  return `<div class="board ${guessMode ? 'guessing' : ''}" role="grid" aria-label="Your album">
      ${g.board.map((pid) => {
        const p = person(g, pid);
        return `<button class="card print print-surface ${flipped.has(pid) ? 'down' : ''}" data-act="card" data-id="${pid}" aria-pressed="${flipped.has(pid)}" aria-label="${esc(p.name)}${flipped.has(pid) ? ', turned over' : ''}">
          <span class="pic">${portrait(p)}</span><span class="nm">${esc(p.name)}</span></button>`;
      }).join('')}
    </div>
    <p class="caption board-hint">${guessMode ? 'Tap the face you think it is.' : 'Tap a photo to turn it over. Tap again to turn it back.'}</p>`;
}

function hud(left, center, secretPerson) {
  return `<header class="hud">
      ${left}
      <div class="hud-center">${center}</div>
      <button class="secret-btn ${showSecret ? 'open' : ''}" data-act="secret" aria-label="${showSecret ? 'Hide' : 'Show'} your mystery face">
        ${showSecret ? `<span class="mini print print-surface">${portrait(secretPerson)}</span><b class="body-strong">${esc(secretPerson.name)}</b>` : `${I.lock}<b class="body-strong">Mystery Face</b>`}
      </button>
    </header>`;
}

// ---- in-game HUD + dock ----
function renderGame() {
  const g = state?.game;
  if (!g || g.v !== 2 || (opening === 'game' && g.phase !== 'play')) { if (opening === 'game') return loading(); view = 'home'; return renderHome(); }
  if (opening === 'game') opening = null;
  const o = opp(me);
  const over = g.phase === 'over';
  const counts = `<span class="count">${avatar(me, 'xs')}<b class="num-sm">${24 - g.flipped[me].length}</b></span><span class="count">${avatar(o, 'xs')}<b class="num-sm">${24 - g.flipped[o].length}</b></span>`;
  return `${hud(`<button class="hud-back" data-act="go" data-view="home" aria-label="Back to home">${I.back}<span class="body-strong hud-back-label">Home</span></button>`, counts, person(g, g.secret[me]))}
    <div class="screen game has-dock ${guessMode ? 'guessing' : ''}">
      <div class="g-banner">${over ? renderOver(g) : ''}</div>
      <div class="g-board">${boardHTML(g, g.flipped[me])}</div>
      <div class="g-extras">
        ${renderLog(g)}
        ${!over ? `${tape(`Tease ${P(o).name}`)}
          <section class="panel taunts"><div class="chips">${CONFIG.taunts.map((t) => `<button class="chip" data-act="taunt" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div></section>
          <button class="btn secondary wide" data-act="restart">${I.turn}Start Over</button>
          <button class="btn quiet danger wide" data-act="forfeit">Close This Album</button>` : ''}
      </div>
      <div class="dock print-surface">${over ? overDock(g) : dock(g)}</div>
    </div>`;
}

const nameThem = (g) => (g.lock?.[me] ? `<p class="caption center-text">You can name someone again after your next answer.</p>`
  : `<button class="btn secondary wide" data-act="guessmode">${I.target}Name Them</button>`);

// One job at a time: answer theirs → see your answer → ask yours.
function dock(g) {
  const o = P(opp(me));
  if (guessMode) return `<section class="banner guess">
      ${tape('Name them')}
      <h2 class="heading">Who is ${esc(o.name)}’s mystery face?</h2>
      <p class="caption">Tap their photo.${CONFIG.rules.wrongGuess === 'lose' ? ' A wrong name ends the album.' : ''}</p>
      <button class="btn secondary wide" data-act="guessmode">Not Yet</button></section>`;
  if (g.q[o.id]) {
    const sec = person(g, g.secret[me]);
    return `<section class="banner ask-you">
      <div class="dock-head">${tape(`${o.name} asks`)}<span class="caption">${ago(g.q[o.id].at)}</span></div>
      <h2 class="heading q">${esc(g.q[o.id].text)}</h2>
      <div class="answer-row"><span class="mini print print-surface">${portrait(sec)}</span><span class="caption">Your mystery face is <b class="body-strong">${esc(sec.name)}</b></span></div>
      <div class="yn"><button class="btn yes" data-act="answer" data-v="yes">${I.check}Yes</button><button class="btn no" data-act="answer" data-v="no">${I.cross}No</button></div>
      <button class="btn quiet wide" data-act="answer" data-v="not sure">${I.maybe}Not Sure</button>
    </section>`;
  }
  if (g.unseen[me] != null) {
    const e = g.log[g.unseen[me]];
    const miss = misfits(g, g.board, g.flipped[me], e.tag, e.answer);
    const stamp = e.answer === 'yes' ? `<span class="stamp yes">${I.check}Yes</span>` : e.answer === 'no' ? `<span class="stamp no">${I.cross}No</span>` : `<span class="stamp maybe">${I.maybe}Not sure</span>`;
    return `<section class="banner flip">
      <div class="dock-head">${tape(`${o.name} answered`)}<span class="caption">${ago(e.at)}</span></div>
      <div class="answer-line">${stamp}<p class="body">“${esc(e.text)}”</p></div>
      ${miss === null ? `<p class="caption">Turn over everyone who doesn’t fit.</p><button class="btn secondary wide" data-act="seen">${I.check}Done Turning Over</button>`
        : miss.length ? `<button class="btn primary wide" data-act="autoflip" data-v="${miss.join(',')}">${I.turn}Turn Over the ${miss.length} Who Don’t Fit</button>
          <button class="btn quiet wide" data-act="seen">I’ll Do It Myself</button>`
        : `<p class="caption">Your album already matches. Nothing to turn over.</p><button class="btn secondary wide" data-act="seen">${I.check}Got It</button>`}
    </section>`;
  }
  if (!g.q[me]) return `<section class="banner your">
      <div class="dock-head">${tape('Your question')}</div>
      <form class="ask" data-form="ask"><input id="q" class="field" maxlength="120" placeholder="Does your person…" autocomplete="off" enterkeyhint="send" aria-label="Your yes-or-no question for ${esc(o.name)}"><button class="btn primary">Ask</button></form>
      <div class="chips">${QUICK.map((x) => `<button class="chip" data-act="quick" data-v="${esc(x.q)}">${esc(x.q)}</button>`).join('')}</div>
      ${nameThem(g)}</section>`;
  return `<section class="banner wait">
      <div class="dock-head">${tape('You asked')}<span class="caption">${ago(g.q[me].at)}</span></div>
      <h2 class="heading q">${esc(g.q[me].text)}</h2>
      <p class="caption">${esc(o.name)} will answer next time they open the album.</p>
      <div class="row"><button class="btn secondary" data-act="nudge">${I.bell}Nudge</button>${g.lock[me] ? '' : `<button class="btn secondary" data-act="guessmode">${I.target}Name Them</button>`}</div></section>`;
}

// ---- results / reward ----
function renderOver(g) {
  const viewer = g.couch ? g.winner : me;
  const o = opp(viewer);
  const won = !g.couch && g.winner === me;
  const w = P(g.winner);
  const msg = pick(CONFIG.winMessages[g.winner] || [`${w.name} wins.`]);
  const how = state.history.find((h) => h.id === g.id)?.how;
  const card = (id) => { const p = person(g, g.secret[id]); return `<div class="reveal-card print print-surface" style="--pc:var(--c-${id})">
      ${tape(`${P(id).name}’s mystery face`)}<span class="pic">${portrait(p)}</span><b class="heading">${esc(p.name)}</b>${p.fact ? `<p class="caption">${esc(p.fact)}</p>` : ''}</div>`; };
  return `<section class="banner over ${won ? 'won' : 'lost'}">
    ${won ? streamers() : ''}
    ${won && NY ? `<div class="fw-sky" aria-hidden="true">${nyBursts()}</div>` : ''}
    <div class="winner">${avatar(g.winner, 'xl')}<span class="winner-rosette">${I.rosette}</span></div>
    <h2 class="hero">${won ? 'You named them!' : `${esc(w.name)} wins`}</h2>
    <p class="body-strong msg">${esc(msg)}</p>
    ${how === 'wrong-guess' ? `<p class="caption">${esc(P(opp(g.winner)).name)} named the wrong face.</p>` : ''}
    ${how === 'forfeit' ? `<p class="caption">${esc(P(opp(g.winner)).name)} closed the album early.</p>` : ''}
    ${g.stakes ? `<p class="stakes caption">${esc(g.stakes)}: <b class="body-strong">${esc(P(opp(g.winner)).name)}</b> pays up</p>` : ''}
    <div class="reveals">${card(viewer)}${card(o)}</div>
  </section>`;
}
const overDock = (g) => `<div class="row"><button class="btn primary" data-act="${g.couch ? 'couch-new' : 'rematch'}">${I.album}Open a New Album</button><button class="btn secondary" data-act="go" data-view="leaders">${I.rosette}Scores</button></div>`;

// ---- same couch: the "pause" cover + couch turn ----
function renderCouch() {
  const c = state?.couch;
  if (!c || (opening === 'couch' && c.phase !== 'pass')) { if (opening === 'couch') return loading(); view = 'home'; return renderHome(); }
  if (opening === 'couch') opening = null;
  const who = c.turn, o = opp(who);
  if (c.phase === 'pass') return `<div class="screen center pass has-dock">
      ${tape('Same-couch album')}
      <div class="pass-print print print-surface">${avatar(who, 'hero')}</div>
      <h1 class="title">Pass the phone to ${esc(P(who).name)}</h1>
      <p class="body">${esc(P(o).name)}, eyes on the ceiling.</p>
      <button class="btn quiet" data-act="go" data-view="home">Back to Home</button>
      <div class="dock print-surface"><button class="btn primary wide pass-btn" data-act="couch-ready">I’m ${esc(P(who).name)}. Show My Album</button></div>
    </div>`;
  const sec = person(c, c.secret[who]);
  return `${hud(`<button class="hud-back" data-act="go" data-view="home" aria-label="Back to home">${I.back}<span class="body-strong hud-back-label">Home</span></button>`,
      `<span class="count">${avatar(who, 'xs')}<b class="body-strong">${esc(P(who).name)}’s turn</b></span>`, sec)}
    <div class="screen game has-dock ${guessMode ? 'guessing' : ''}">
      <div class="g-banner">${c.phase === 'over' ? renderOver(c) : ''}</div>
      <div class="g-board">${boardHTML(c, c.flipped[who])}</div>
      <div class="g-extras">${c.phase === 'over' ? '' : `<button class="btn quiet danger wide" data-act="couch-quit">Close This Album</button>`}</div>
      <div class="dock print-surface">${c.phase === 'over' ? overDock(c) : guessMode ? `<section class="banner guess">
          ${tape('Name them')}<h2 class="heading">Who is ${esc(P(o).name)}’s mystery face?</h2>
          <p class="caption">Tap their photo.${CONFIG.rules.wrongGuess === 'lose' ? ' A wrong name ends the album.' : ''}</p>
          <button class="btn secondary wide" data-act="guessmode">Not Yet</button></section>`
        : `<section class="banner your">
          <div class="dock-head">${tape(`${P(who).name}’s turn`)}</div>
          <h2 class="heading">Ask ${esc(P(o).name)} a question out loud</h2>
          <p class="caption">Turn over everyone who doesn’t fit, then pass the phone.</p>
          <button class="btn primary wide" data-act="couch-pass">Done. Pass to ${esc(P(o).name)}</button>
          <button class="btn secondary wide" data-act="guessmode">${I.target}Name Them</button></section>`}</div>
    </div>`;
}

function renderLog(g) {
  const qs = g.log.filter((e) => e.kind === 'q' || e.kind === 'guess');
  if (!qs.length) return '';
  const a = (ans) => ans === 'yes' ? `<b class="ans yes">${I.check}Yes</b>` : ans === 'no' ? `<b class="ans no">${I.cross}No</b>` : `<b class="ans maybe">${I.maybe}Not sure</b>`;
  return `${tape('Margin notes')}<details class="log print print-surface"><summary class="body-strong">${plural(qs.length, 'question')} so far</summary><ol>
    ${qs.map((e) => e.kind === 'q'
      ? `<li>${avatar(e.by, 'xs')}<span class="body">${esc(e.text)}</span>${a(e.answer)}</li>`
      : `<li>${avatar(e.by, 'xs')}<span class="body">Named ${esc(person(g, e.pid).name)}</span>${e.correct ? `<b class="ans yes">${I.check}Right</b>` : `<b class="ans no">${I.cross}Wrong</b>`}</li>`).join('')}
  </ol></details>`;
}

// ---------- family quiz ----------
// Questions come from the family page (fam.questions). A few are dealt each day
// into the shared room (state.quiz.dealt), so both phones get the same ones;
// unanswered ones carry over. Answers live in state.quiz.ans[questionId][player].
const QUIZ_PER_DAY = CONFIG.quizPerDay || 3;
const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// same shuffled order of choices on both phones
function seeded(seed) {
  let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const choicesOf = (q) => { const r = seeded(q.id); const a = [q.answer, ...(q.wrong || [])].filter(Boolean); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const quizOk = (q) => q && !q.hidden && q.q && (q.type === 'couple' || (q.answer && q.wrong?.length));
const famQ = (id) => (fam.questions || []).find((q) => q.id === id);
const qAns = (id) => state?.quiz?.ans?.[id] || {};
function quizDealt() {
  return (state?.quiz?.dealt || []).map((d) => ({ ...d, q: famQ(d.id) })).filter((d) => quizOk(d.q));
}
// what this phone still has to do for a question
function quizNeeds(d, pid = me) {
  const a = qAns(d.id);
  if (!a[pid]) return 'answer';
  if (d.q.type === 'couple' && a[opp(pid)] && a.match == null) return 'match';
  return null;
}
const quizTodo = (pid = me) => quizDealt().filter((d) => quizNeeds(d, pid));
const quizUndealt = () => { const got = new Set((state?.quiz?.dealt || []).map((d) => d.id)); return (fam.questions || []).filter((q) => quizOk(q) && !got.has(q.id)).sort((a, b) => a.at - b.at); };

let dealing = false;
async function maybeDeal() {
  if (dealing || !store || !state || !fam.loaded || !me) return;
  const today = dayKey();
  const dealtToday = (state.quiz?.dealt || []).filter((d) => d.day === today).length;
  if (dealtToday >= QUIZ_PER_DAY || !quizUndealt().length) return;
  dealing = true;
  try {
    const fresh = quizUndealt();
    await store.update((s) => {
      s.quiz = s.quiz || { dealt: [], ans: {} };
      s.quiz.dealt = s.quiz.dealt || []; s.quiz.ans = s.quiz.ans || {};
      const have = new Set(s.quiz.dealt.map((d) => d.id));
      const room = QUIZ_PER_DAY - s.quiz.dealt.filter((d) => d.day === today).length;
      const add = fresh.filter((q) => !have.has(q.id)).slice(0, room);
      if (!add.length) return false;
      add.forEach((q) => s.quiz.dealt.push({ id: q.id, day: today }));
    });
  } catch (e) { console.error(e); }
  dealing = false;
}

const quizAct = {
  answer: (id, v) => store.update((s) => {
    s.quiz = s.quiz || { dealt: [], ans: {} }; s.quiz.ans = s.quiz.ans || {};
    const a = s.quiz.ans[id] = s.quiz.ans[id] || {};
    if (a[me]) return false;
    a[me] = { v: String(v).slice(0, 80), at: Date.now() };
  }),
  match: (id, yes) => store.update((s) => {
    const a = s.quiz?.ans?.[id]; if (!a || a.match != null) return false;
    a.match = yes; a.matchBy = me;
  }),
};

function quizRecord() {
  const r = { right: {}, asked: {}, matched: 0, decided: 0 };
  PLAYERS.forEach((p) => { r.right[p.id] = 0; r.asked[p.id] = 0; });
  for (const d of quizDealt()) {
    const a = qAns(d.id);
    if (d.q.type === 'couple') { if (a.match != null) { r.decided++; if (a.match) r.matched++; } continue; }
    PLAYERS.forEach((p) => { if (a[p.id]) { r.asked[p.id]++; if (a[p.id].v === d.q.answer) r.right[p.id]++; } });
  }
  return r;
}

let quizShow = null; // the question I just answered, kept on screen until "Next"

function quizHomeCard() {
  const any = (fam.questions || []).some(quizOk);
  const todo = quizTodo();
  const waiting = quizDealt().filter((d) => d.q.type === 'couple' && qAns(d.id)[me] && !qAns(d.id)[opp(me)]).length;
  const line = !any ? 'Questions from the family land here, a few each day'
    : todo.length ? `${plural(todo.length, 'question')} waiting for you · ${QUIZ_PER_DAY} new each day`
    : waiting ? `Waiting on ${P(opp(me)).name} for ${plural(waiting, 'answer')}`
    : quizUndealt().length ? `All caught up. ${QUIZ_PER_DAY} more tomorrow.` : 'All caught up. Ask the family for more.';
  return `<div class="label-row">${tape('Family quiz')}${todo.length ? tape(`${todo.length} new`, 'tag') : ''}</div>
    <button class="row-btn print print-surface quiz-entry" data-act="go" data-view="quiz">${I.family}<span class="row-text"><b class="body-strong">How well do you know the family?</b>
      <small class="caption">${esc(line)}</small></span>${I.chev}</button>`;
}

const fromLine = (q) => {
  const p = famPerson(q.from);
  const about = q.type === 'family' && q.about ? famPerson(q.about)?.name : null;
  return `<div class="note-from"><span class="av md" style="--pc:var(--c-rule)">${p?.photo ? `<img src="${esc(p.photo)}" alt="">` : esc((q.fromName || '?').slice(0, 1))}</span>
    <div><b class="body-strong">${esc(q.fromName)} asks</b><small class="caption">${[q.cat, about && `About ${about}`].filter(Boolean).map(esc).join(' · ') || 'Family quiz'}</small></div></div>`;
};
const revealNote = (q) => (q.note ? `<div class="note-slip print-surface">${I.heart}<p><b>${esc(q.fromName)}:</b> ${esc(q.note)}</p></div>` : '');

function quizCard(d) {
  const q = d.q, a = qAns(d.id), o = opp(me), mine = a[me], theirs = a[o];
  const head = `${fromLine(q)}<h2 class="quiz-q">${esc(q.q)}</h2>`;
  if (q.type !== 'couple') {
    const opts = choicesOf(q);
    if (!mine) return `<section class="quiz-card print print-surface">${head}
      <div class="quiz-opts">${opts.map((c, i) => `<button class="quiz-opt" data-act="quiz-pick" data-id="${d.id}" data-v="${i}"><span class="opt-key">${'ABCD'[i]}</span><span>${esc(c)}</span></button>`).join('')}</div></section>`;
    const right = mine.v === q.answer;
    return `<section class="quiz-card print print-surface ${right ? 'is-right' : 'is-wrong'}">${head}
      <div class="quiz-result"><span class="stamp ${right ? 'yes' : 'no'}">${right ? I.check : I.cross}${right ? 'Right' : 'Not quite'}</span></div>
      <div class="quiz-opts is-done">${opts.map((c, i) => {
        const cls = c === q.answer ? 'right' : c === mine.v ? 'wrong' : '';
        const who = [c === mine.v && avatar(me, 'xs'), theirs && c === theirs.v && avatar(o, 'xs')].filter(Boolean).join('');
        return `<div class="quiz-opt ${cls}"><span class="opt-key">${c === q.answer ? I.check : c === mine.v ? I.cross : 'ABCD'[i]}</span><span>${esc(c)}</span><span class="opt-who">${who}</span></div>`;
      }).join('')}</div>
      <p class="caption">${theirs ? `${esc(P(o).name)} ${theirs.v === q.answer ? (right ? 'got it right too' : 'got it right') : 'picked “' + esc(theirs.v) + '”'}.` : `${esc(P(o).name)} hasn’t answered this one yet.`}</p>
      ${revealNote(q)}</section>`;
  }
  // about each other: both answer, then decide together if they matched
  const aboutWho = q.about && q.about !== 'either' ? q.about : null;
  const prompt = !aboutWho ? 'Answer it your way. You’ll see both answers once you’ve each sent one.'
    : aboutWho === me ? `It’s about you. ${esc(P(o).name)} is guessing what you’ll say.`
    : `It’s about ${esc(P(o).name)}. Guess what they’ll say.`;
  if (!mine) return `<section class="quiz-card print print-surface">${head}
    <p class="caption">${prompt}</p>
    <form data-form="quiz" data-id="${d.id}" class="quiz-form"><textarea id="qa" class="field" rows="2" maxlength="80" placeholder="Your answer"></textarea>
    <button class="btn primary wide">${I.check}Send My Answer</button></form></section>`;
  const both = (id) => `<div class="quiz-pair-one" style="--pc:var(--c-${id})">${avatar(id, 'sm')}<b class="body-strong">${esc(P(id).name)}</b><p class="quiz-said">${a[id] ? `“${esc(a[id].v)}”` : '<span class="caption">Hasn’t answered yet</span>'}</p></div>`;
  return `<section class="quiz-card print print-surface">${head}
    <div class="quiz-pair">${both(me)}${both(o)}</div>
    ${!theirs ? `<p class="caption">Your answer is in. You’ll see ${esc(P(o).name)}’s as soon as they answer.</p>`
      : a.match == null ? `<h3 class="heading center-text">Did you match?</h3>
        <div class="row"><button class="btn primary" data-act="quiz-match" data-id="${d.id}" data-v="yes">${I.heart}We Matched</button><button class="btn secondary" data-act="quiz-match" data-id="${d.id}" data-v="no">Not Quite</button></div>`
      : `<div class="quiz-result"><span class="stamp ${a.match ? 'yes' : 'no'}">${a.match ? I.heart : I.cross}${a.match ? 'Matched' : 'Not quite'}</span></div>`}
    ${theirs ? revealNote(q) : ''}</section>`;
}

function renderQuiz() {
  const todo = quizTodo();
  if (quizShow && !quizDealt().some((d) => d.id === quizShow)) quizShow = null;
  const cur = quizShow ? quizDealt().find((d) => d.id === quizShow) : todo[0];
  const r = quizRecord();
  const o = opp(me);
  const any = (fam.questions || []).some(quizOk);
  const left = todo.filter((d) => d.id !== cur?.id).length;
  let body;
  if (!fam.loaded) body = `<div class="empty-state panel">${I.family}<p class="caption">Opening the family quiz…</p></div>`;
  else if (!any) body = `<section class="quiz-card print print-surface center-text quiz-empty">${I.family}<h2 class="title">No questions yet</h2>
      <p class="body">When the family sends quiz questions from the family page, ${QUIZ_PER_DAY} new ones show up here each day.</p></section>`;
  else if (!cur) {
    const waiting = quizDealt().filter((d) => d.q.type === 'couple' && qAns(d.id)[me] && !qAns(d.id)[o]);
    body = `<section class="quiz-card print print-surface center-text quiz-empty">${I.rosette}<h2 class="title">All caught up</h2>
      <p class="body">${quizUndealt().length ? `That’s today’s ${QUIZ_PER_DAY}. Come back tomorrow for ${QUIZ_PER_DAY} more.` : 'That’s every question the family has sent so far. New ones show up as they come in.'}</p>
      ${waiting.length ? `<p class="caption">Waiting on ${esc(P(o).name)} for ${plural(waiting.length, 'answer')}.</p>` : ''}</section>`;
  } else body = `${quizCard(cur)}
    ${quizShow ? `<button class="btn primary wide" data-act="quiz-next">${left ? `Next Question (${left} left)` : 'Done for Now'}</button>` : ''}`;
  const past = quizDealt().filter((d) => !quizNeeds(d) && d.id !== cur?.id).reverse().slice(0, 12);
  return `<header class="hud quiz-hud"><button class="hud-back" data-act="go" data-view="home" aria-label="Back to home">${I.back}<span class="body-strong hud-back-label">Home</span></button>
      <div class="hud-center"><b class="body-strong">Family Quiz</b></div>
      <span class="quiz-score">${PLAYERS.map((p) => `<span class="count">${avatar(p.id, 'xs')}<b class="num-sm">${r.right[p.id]}</b></span>`).join('')}</span></header>
    <div class="screen quiz">
      ${any && cur ? `<p class="caption center-text quiz-rule">${QUIZ_PER_DAY} new questions each day.</p>` : ''}
      ${body}
      ${past.length ? `${tape('Earlier questions')}<ul class="recent print print-surface quiz-past">${past.map((d) => {
        const a = qAns(d.id);
        const res = d.q.type === 'couple' ? (a.match == null ? (a[o] ? 'Did you match?' : `Waiting on ${P(o).name}`) : a.match ? 'You matched' : 'Didn’t match')
          : PLAYERS.map((p) => (a[p.id] ? `${P(p.id).name} ${a[p.id].v === d.q.answer ? 'right' : 'wrong'}` : `${P(p.id).name} not yet`)).join(' · ');
        return `<li><button class="quiz-past-btn" data-act="quiz-open" data-id="${d.id}"><div><b class="body-strong">${esc(d.q.q)}</b><small class="caption">${esc(d.q.fromName)} · ${esc(res)}</small></div>${I.chev}</button></li>`;
      }).join('')}</ul>` : ''}
    </div>`;
}

// ---- results history: Bragging Rights ----
function renderLeaders() {
  const { r, total } = record();
  const h = state?.history || [];
  const sorted = [...PLAYERS].sort((x, y) => r[y.id].wins - r[x.id].wins);
  const tie = r[PLAYERS[0].id].wins === r[PLAYERS[1].id].wins;
  const champ = sorted[0];
  const pct = (id) => (total ? Math.round((r[id].wins / total) * 100) : 0);
  const [a, b] = PLAYERS;
  const fmt = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `<div class="screen">
    ${pageTitle('Bragging Rights')}
    <section class="champ print print-surface">
      ${total ? (tie ? `<div class="champ-pair">${avatar(a.id, 'lg')}${avatar(b.id, 'lg')}</div><h2 class="title">All square</h2><p class="caption">${plural(r[a.id].wins, 'win')} each. The next album decides it.</p>`
        : `<div class="winner">${avatar(champ.id, 'xl')}<span class="winner-rosette">${I.rosette}</span></div><h2 class="title">${esc(champ.name)}</h2><p class="caption">${esc(champ.nickname)} · holding the bragging rights</p>`)
        : `<div class="empty-state">${I.album}</div><h2 class="title">No albums yet</h2><p class="caption">Open the album from Home to start the first game.</p>`}
      ${total ? `<div class="bar" role="img" aria-label="${esc(a.name)} ${pct(a.id)} percent, ${esc(b.name)} ${100 - pct(a.id)} percent"><span style="width:${pct(a.id)}%;background:var(--c-${a.id})"></span><span style="width:${100 - pct(a.id)}%;background:var(--c-${b.id})"></span></div>
        <div class="bar-legend caption num-sm"><span>${esc(a.name)} ${pct(a.id)}%</span><span>${100 - pct(a.id)}% ${esc(b.name)}</span></div>` : ''}
    </section>

    ${total ? `${tape('The numbers')}
    <section class="stats print print-surface">
      <div class="st-row st-head"><span></span>${PLAYERS.map((p) => `<span>${avatar(p.id, 'xs')}<b class="body-strong">${esc(p.name)}</b></span>`).join('')}</div>
      ${[
        ['Wins', (id) => r[id].wins],
        ['This month', (id) => r[id].month],
        ['Current streak', (id) => r[id].streak],
        ['Best streak', (id) => r[id].best],
        ['Fewest questions to win', (id) => r[id].fewest ?? '–'],
        ['Average questions per win', (id) => (r[id].wins ? (r[id].qSum / r[id].wins).toFixed(1) : '–')],
      ].map(([label, f]) => `<div class="st-row"><span class="body">${label}</span>${PLAYERS.map((p) => `<b class="num-sm">${f(p.id)}</b>`).join('')}</div>`).join('')}
    </section>` : ''}

    ${((qr) => qr.asked[PLAYERS[0].id] + qr.asked[PLAYERS[1].id] + qr.decided ? `${tape('Family quiz')}
    <section class="stats print print-surface">
      <div class="st-row st-head"><span></span>${PLAYERS.map((p) => `<span>${avatar(p.id, 'xs')}<b class="body-strong">${esc(p.name)}</b></span>`).join('')}</div>
      <div class="st-row"><span class="body">Right answers</span>${PLAYERS.map((p) => `<b class="num-sm">${qr.right[p.id]} of ${qr.asked[p.id]}</b>`).join('')}</div>
      ${qr.decided ? `<div class="st-row quiz-team"><span class="body">Matched each other</span><b class="num-sm">${qr.matched} of ${qr.decided}</b></div>` : ''}
    </section>` : '')(quizRecord())}

    ${h.length ? `${tape('Past albums')}<ul class="recent print print-surface">
      ${h.slice(0, 15).map((x) => {
        const d = deckOf(x.deckId); const m = d.people.find((p) => p.id === x.mystery);
        return `<li>${avatar(x.winner, 'sm')}<div><b class="body-strong">${esc(P(x.winner).name)} won${x.how === 'guess' ? ` in ${plural(x.questions, 'question')}` : x.how === 'forfeit' ? ' (album closed early)' : ' (wrong name)'}</b>
          <small class="caption">${m ? `Mystery face: ${esc(m.name)}` : ''}${x.couch ? ' · same couch' : ''}${x.stakes ? ` · ${esc(x.stakes)}` : ''}</small></div><time class="caption num-sm">${fmt(x.endedAt)}</time></li>`;
      }).join('')}</ul>` : ''}
  </div>`;
}

// ---- settings: The Back Pages ----
function renderSettings() {
  const base = location.origin + location.pathname;
  const soundOn = Sound.on();
  return `<div class="screen">
    ${pageTitle('The Back Pages')}
    ${tape('This phone belongs to')}
    <section class="panel"><div class="seg" role="radiogroup">${PLAYERS.map((p) => `<button role="radio" aria-checked="${p.id === me}" class="${p.id === me ? 'on' : ''}" data-act="be" data-id="${p.id}">${avatar(p.id, 'xs')}<span class="body-strong">${esc(p.name)}</span>${p.id === me ? I.check : ''}</button>`).join('')}</div></section>

    ${tape('Sound')}
    <button class="row-btn print print-surface" data-act="sound" role="switch" aria-checked="${soundOn}">${I.sound}<span class="row-text"><b class="body-strong">Album sounds</b><small class="caption">Paper ticks, a shutter click, a music-box chime for wins</small></span><span class="switch ${soundOn ? 'on' : ''}"><span class="caption">${soundOn ? 'On' : 'Off'}</span></span></button>

    ${tape('Personal links')}
    <div class="list print print-surface">
      ${PLAYERS.map((p) => `<button class="row-btn" data-act="copy" data-v="${esc(base + '?me=' + p.id)}">${avatar(p.id, 'sm')}<span class="row-text"><b class="body-strong">${esc(p.name)}’s link</b><small class="caption">Opens the album as ${esc(p.name)}</small></span><span class="row-action body-strong">${I.link}Copy</span></button>`).join('')}
    </div>

    ${tape('The family')}
    <button class="row-btn print print-surface" data-act="copy" data-v="${esc(base.replace(/[^/]*$/, '') + 'ask.html')}">${I.camera}<span class="row-text"><b class="body-strong">Invite the family</b><small class="caption">Copy the link for notes, photos and quiz questions</small></span><span class="row-action body-strong">${I.link}Copy</span></button>

    ${tape('Turn alerts')}
    <button class="row-btn print print-surface" data-act="notify">${I.bell}<span class="row-text"><b class="body-strong">Allow alerts</b><small class="caption">A pop-up when it’s your move while the album is open. When it’s closed, use Nudge.</small></span>${I.chev}</button>

    ${tape('Keep it on your Home Screen')}
    <section class="panel"><p class="body"><b class="body-strong">iPhone:</b> open in Safari, tap Share, then “Add to Home Screen”.</p><p class="body"><b class="body-strong">Android:</b> open the Chrome menu, then “Add to Home screen”.</p></section>

    ${tape('About this album')}
    <div class="list print print-surface">
      <div class="kv"><span class="body">Where games live</span><b class="body-strong">${store?.mode === 'online' ? 'Online' : 'This phone only'}</b></div>
      <div class="kv"><span class="body">A wrong name</span><b class="body-strong">${CONFIG.rules.wrongGuess === 'lose' ? 'Ends the album' : 'Ends your turn'}</b></div>
    </div>
  </div>`;
}

function nav() {
  const tab = (v, icon, label) => { const on = view === v; return `<button class="${on ? 'on' : ''}" data-act="go" data-view="${v}" aria-current="${on ? 'page' : 'false'}">${icon}<span>${label}</span></button>`; };
  return `<nav class="tabs" aria-label="Sections">${tab('home', I.album, 'Album')}${tab('leaders', I.rosette, 'Bragging Rights')}${tab('settings', I.pencil, 'Back Pages')}</nav>`;
}

function render() {
  const focus = document.activeElement?.id;
  const val = focus ? document.activeElement.value : null;
  const stakesVal = document.getElementById('stakes')?.value;
  const qVal = document.getElementById('q')?.value;
  const qaVal = document.getElementById('qa')?.value;
  const lvVal = document.getElementById('lv')?.value;
  const openLog = document.querySelector('details.log')?.open;

  if (!me) { app.innerHTML = renderWho(); return; }
  if (!state) { app.innerHTML = loading(); return; }
  // one-time holiday gift note on each phone
  const gm = holidayOn && HOL.giftMessage;
  if (gm && !modal && !ls.get(giftKey())) {
    ls.set(giftKey(), true);
    modal = `<div class="gift ${NY ? 'ny-gift' : ''}">${NY ? `<div class="fw-sky" aria-hidden="true">${nyBursts()}</div>${streamers()}` : ''}${I[gm.icon] || I.gift}<h2 class="title">${esc(gm.title)}</h2>
      <p class="body gift-to">${esc(P(me).name)},</p><p class="body">${esc(gm.body)}</p><p class="body gift-from">${esc(gm.from)}</p>
      <button class="btn primary wide" data-act="close">${I.album}Open the Album</button></div>`;
  }
  checkPings();
  if (view === 'home') markNotesSeen();
  const body = { home: renderHome, game: renderGame, couch: renderCouch, leaders: renderLeaders, settings: renderSettings, quiz: renderQuiz }[view]();
  const showTabs = view === 'home' || view === 'leaders' || view === 'settings';
  document.documentElement.dataset.view = view;
  app.innerHTML = body + (showTabs ? nav() : '') + (modal ? `<div class="modal-bg" data-act="close"><div class="modal print-surface" role="dialog" aria-modal="true">${modal}</div></div>` : '');

  // keep typed text across live re-renders
  if (stakesVal && document.getElementById('stakes')) document.getElementById('stakes').value = stakesVal;
  if (qVal && document.getElementById('q')) document.getElementById('q').value = qVal;
  if (qaVal && document.getElementById('qa')) document.getElementById('qa').value = qaVal;
  if (lvVal && document.getElementById('lv')) document.getElementById('lv').value = lvVal;
  if (openLog && document.querySelector('details.log')) document.querySelector('details.log').open = true;
  if (focus && document.getElementById(focus)) { const el = document.getElementById(focus); el.focus(); if (val != null) el.value = val; }
  // reserve room under the album for the bottom turn panel, however tall it is right now
  const dk = (view === 'game' || view === 'couch') && document.querySelector('.dock');
  document.documentElement.style.setProperty('--dock-space', dk ? `${dk.offsetHeight + 24}px` : '0px');
}

// ---------- UI events ----------
function toast(msg, kind = '') {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const t = document.createElement('div');
  t.className = 'toast print-surface ' + kind; t.setAttribute('role', 'status');
  t.innerHTML = (kind === 'is-danger' ? I.warn : kind === 'is-love' ? I.heart : I.check) + `<span>${esc(msg)}</span>`;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('out'), 2600);
  setTimeout(() => t.remove(), 3100);
}

function confirmModal(html) {
  modal = html; render();
}
// Confirmation card: heading, body, then the action and a way out.
const ask = (title, body, yes, no, danger = false) => `<h2 class="title">${title}</h2><p class="body">${body}</p>
  <div class="stack">${danger ? yes.replace('btn primary', 'btn danger-fill') : yes}<button class="btn secondary wide" data-act="close">${no}</button></div>`;

async function nudge() {
  const o = P(opp(me));
  const url = location.origin + location.pathname + '?me=' + o.id;
  const text = `${P(me).name}: ${needsMe(state.game) ? 'come look at the album' : 'it’s your move'} in ${CONFIG.appTitle} ${url}`;
  feel('confirm', 'medium');
  if (o.phone) { location.href = `sms:${o.phone}${/iPhone|iPad/.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(text)}`; return; }
  if (navigator.share) { try { await navigator.share({ text }); } catch {} return; }
  try { await navigator.clipboard.writeText(text); toast('Nudge copied. Paste it into a text.'); } catch { toast(text); }
}

const afterGuess = (G) => { if (G?.phase === 'over' && (G.couch || G.winner === me)) feel('reward', 'success'); else feel('error', 'error'); };

app.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const a = el.dataset.act, v = el.dataset.v;
  if (a === 'close' && e.target !== el) return; // clicks inside modal
  if (el.tagName === 'A') e.preventDefault();
  if (!['card', 'ping', 'answer', 'quick', 'autoflip', 'new', 'rematch', 'couch-new', 'guess-yes', 'couch-guess', 'go', 'close', 'sound'].includes(a)) feel('tap', 'light');

  switch (a) {
    case 'be': me = el.dataset.id; ls.set('gw.me', me); lastNeedsMe = null; render(); maybeDeal(); break;
    case 'go': feel(el.dataset.view === 'home' ? 'back' : 'tap', 'light'); view = el.dataset.view; guessMode = false; quizShow = null; render(); window.scrollTo(0, 0); break;
    case 'stake': document.getElementById('stakes').value = v; break;
    case 'new': {
      const stakes = document.getElementById('stakes')?.value.trim();
      const g = state.game;
      if (g && g.v === 2 && g.phase === 'play') return confirmModal(ask('Start a fresh album?', 'The album you’re in now gets put away and won’t count.',
        `<button class="btn primary wide" data-act="new-yes" data-v="${esc(stakes)}">${I.album}Start Fresh</button>`, 'Keep This Album'));
      feel('confirm', 'medium');
      startOpening('game'); view = 'game'; showSecret = false; render(); await startGame(stakes); render(); window.scrollTo(0, 0);
      toast('The album is open. Tap Mystery Face to see who you are.');
      break;
    }
    case 'new-yes': feel('confirm', 'medium'); modal = null; startOpening('game'); view = 'game'; render(); await startGame(v); render(); break;
    case 'rematch': feel('confirm', 'medium'); startOpening('game'); showSecret = false; render(); await startGame(state.game?.stakes); render(); window.scrollTo(0, 0); toast('A fresh album is open.'); break;
    case 'secret': showSecret = !showSecret; render(); break;
    case 'quick': feel('confirm', 'medium'); await act.ask(v); break;
    case 'answer': feel('confirm', 'medium'); await act.answer(v); toast(`Answer sent to ${P(opp(me)).name}`); break;
    case 'seen': await act.seen(); break;
    case 'ping': {
      el.classList.add('sent'); setTimeout(() => el.classList.remove('sent'), 700);
      feel('confirm', 'medium');
      await sendPing(v); toast(`Love sent to ${P(opp(me)).name}`, 'is-love'); break;
    }
    case 'ping-back': feel('confirm', 'medium'); modal = null; loveSince = null; render(); await sendPing('❤️'); toast(`Love sent to ${P(opp(me)).name}`, 'is-love'); break;
    case 'play-voice': {
      if (playing === v) { player.pause(); playing = null; render(); break; }
      let src = media[v] && media[v] !== '…' ? media[v] : null;
      if (!src && mstore) { el.querySelector('.vlabel').textContent = 'Loading the voice note…'; src = await mstore.get(v).catch(() => null); media[v] = src || 'missing'; }
      if (!src || src === 'missing') { toast('That voice note didn’t load. Check your signal and tap Play again.', 'is-danger'); render(); break; }
      player.src = src;
      try { await player.play(); playing = v; } catch { toast('That voice note won’t play on this phone. Ask them to record it again.', 'is-danger'); }
      render(); break;
    }
    case 'photo-full': {
      const src = media[v]; if (!src || src === '…' || src === 'missing') break;
      return confirmModal(`<img class="full-photo" src="${src}" alt=""><button class="btn secondary wide" data-act="close">Close</button>`);
    }
    case 'note-next': noteIdx++; render(); break;
    case 'note-prev': noteIdx--; render(); break;
    case 'autoflip': {
      feel('flip', 'medium');
      const ids = v.split(',');
      document.querySelectorAll('.card').forEach((c) => { if (ids.includes(c.dataset.id)) c.classList.add('down'); });
      await act.flipMany(ids);
      toast(`Turned over ${ids.length} photo${ids.length === 1 ? '' : 's'}. Tap any one to turn it back.`);
      break;
    }
    case 'couch': {
      view = 'couch';
      if (!state.couch || state.couch.phase === 'over') { startOpening('couch'); render(); await couchAct.start(document.getElementById('stakes')?.value.trim()); } showSecret = false; guessMode = false; render(); window.scrollTo(0, 0); break;
    }
    case 'couch-new': feel('confirm', 'medium'); startOpening('couch'); render(); await couchAct.start(state.couch?.stakes); showSecret = false; render(); window.scrollTo(0, 0); break;
    case 'couch-ready': showSecret = false; await couchAct.ready(); window.scrollTo(0, 0); break;
    case 'couch-pass': showSecret = false; guessMode = false; await couchAct.pass(); window.scrollTo(0, 0); break;
    case 'couch-quit': return confirmModal(ask('Close this album?', 'This couch game won’t count on Bragging Rights.',
      `<button class="btn primary wide" data-act="couch-quit-yes">${I.cross}Close the Album</button>`, 'Keep Playing', true));
    case 'couch-quit-yes': modal = null; await couchAct.quit(); view = 'home'; render(); break;
    case 'guessmode': guessMode = !guessMode; render(); if (guessMode) document.querySelector('.board')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); break;
    case 'card': {
      const pid = el.dataset.id;
      const couch = view === 'couch';
      const G = couch ? state.couch : state.game;
      if (guessMode) {
        const p = person(G, pid);
        feel('tap', 'light');
        return confirmModal(`<span class="guess-print print print-surface"><span class="pic">${portrait(p)}</span></span><h2 class="title">Is it ${esc(p.name)}?</h2>
          <p class="body">${CONFIG.rules.wrongGuess === 'lose' ? 'If that’s not their mystery face, the album ends and they win.' : 'If that’s wrong, you can’t name anyone again until your next answer.'}</p>
          <div class="stack"><button class="btn primary wide" data-act="${couch ? 'couch-guess' : 'guess-yes'}" data-v="${pid}">${I.target}It’s ${esc(p.name)}</button><button class="btn secondary wide" data-act="close">Not Sure Yet</button></div>`);
      }
      if (G.phase === 'over' || (couch && G.phase !== 'play')) return;
      feel('flip', 'light');
      el.classList.toggle('down'); // instant feedback (animates); sync follows
      el.setAttribute('aria-pressed', el.classList.contains('down'));
      patchOnly = true;
      await (couch ? couchAct.flip(pid) : act.flip(pid));
      break;
    }
    case 'couch-guess': modal = null; guessMode = false; showSecret = false; await couchAct.guess(v); afterGuess(state.couch); window.scrollTo(0, 0); break;
    case 'guess-yes': modal = null; guessMode = false; await act.guess(v); afterGuess(state.game); window.scrollTo({ top: 0, behavior: 'smooth' }); break;
    case 'taunt': await act.taunt(v); toast(`Sent to ${P(opp(me)).name}`); break;
    case 'forfeit': return confirmModal(ask('Close this album?', `${esc(P(opp(me)).name)} gets the win, and both mystery faces are shown.`,
      `<button class="btn primary wide" data-act="forfeit-yes">${I.cross}Close the Album</button>`, 'Keep Playing', true));
    case 'forfeit-yes': modal = null; await act.forfeit(); break;
    case 'restart': return confirmModal(ask('Start over?', `You and ${esc(P(opp(me)).name)} both get a fresh board and new mystery faces. This game won’t count on Bragging Rights.`,
      `<button class="btn primary wide" data-act="restart-yes">${I.turn}Start Over</button>`, 'Keep Playing'));
    case 'restart-yes': feel('confirm', 'medium'); modal = null; guessMode = false; showSecret = false; await act.restart(); render(); window.scrollTo(0, 0); toast('A fresh album is open.'); break;
    case 'close': feel('back', 'light'); modal = null; loveSince = null; render(); break;
    case 'nudge': nudge(); break;
    case 'quiz-pick': {
      const d = quizDealt().find((x) => x.id === el.dataset.id); if (!d) break;
      const c = choicesOf(d.q)[+v];
      quizShow = d.id;
      feel(c === d.q.answer ? 'reward' : 'error', c === d.q.answer ? 'success' : 'error');
      await quizAct.answer(d.id, c); render(); break;
    }
    case 'quiz-match': feel(v === 'yes' ? 'reward' : 'tap', v === 'yes' ? 'success' : 'light'); quizShow = el.dataset.id; await quizAct.match(el.dataset.id, v === 'yes'); render(); break;
    case 'quiz-next': feel('tap', 'light'); quizShow = null; render(); window.scrollTo(0, 0); break;
    case 'quiz-open': feel('tap', 'light'); quizShow = el.dataset.id; render(); window.scrollTo(0, 0); break;
    case 'sound': Sound.toggle(); haptic('light'); render(); break;
    case 'copy': try { await navigator.clipboard.writeText(v); toast('Link copied. Paste it into a text or email.'); } catch { prompt('Copy this link:', v); } break;
    case 'notify':
      if (!('Notification' in window)) { toast('This browser can’t show alerts. Add the album to your Home Screen first, then try again.', 'is-danger'); break; }
      toast((await Notification.requestPermission()) === 'granted' ? 'Alerts are on.' : 'Alerts are off. You can change this in your phone’s Settings.');
      break;
  }
});

app.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (e.target.dataset.form === 'quiz') {
    const t = document.getElementById('qa').value.trim();
    if (!t) return document.getElementById('qa').focus();
    document.getElementById('qa').value = ''; document.activeElement?.blur();
    feel('confirm', 'medium'); quizShow = e.target.dataset.id;
    await quizAct.answer(e.target.dataset.id, t); render(); window.scrollTo(0, 0);
    return;
  }
  if (e.target.dataset.form === 'love') {
    const input = document.getElementById('lv');
    const t = input.value.trim();
    if (!t) return input.focus();
    input.value = ''; input.blur();
    feel('confirm', 'medium');
    await sendPing(t); toast(`Love sent to ${P(opp(me)).name}`, 'is-love');
    return;
  }
  if (e.target.dataset.form === 'ask') {
    const input = document.getElementById('q');
    const t = input.value.trim();
    if (!t) return input.focus();
    input.value = ''; input.blur();
    await act.ask(t.endsWith('?') ? t : t + '?');
  }
});

// ---------- boot ----------
(async () => {
  render();
  store = await connectStore(CONFIG, (next, err) => {
    if (err) { connErr = err; render(); return; }
    connErr = null;
    const prev = state;
    state = next;
    announce(prev, next);
    const G = view === 'couch' ? next.couch : next.game;
    if (patchOnly && (view === 'game' || view === 'couch') && G && !modal) {
      patchOnly = false;
      const down = new Set(view === 'couch' ? G.flipped[G.turn] : G.flipped[me]);
      document.querySelectorAll('.card').forEach((c) => { c.classList.toggle('down', down.has(c.dataset.id)); c.setAttribute('aria-pressed', down.has(c.dataset.id)); });
      const n = view === 'game' && document.querySelector('.vs b'); if (n) n.textContent = 24 - down.size;
      // the one-tap flip count may have changed
      if (view === 'game' && next.game.unseen?.[me] != null) render();
      return;
    }
    patchOnly = false;
    render();
    maybeDeal();
  });
  render();
  mediaStore(CONFIG).then((m) => { mstore = m; render(); });
  connectStore(CONFIG, (d) => {
    if (!d) return;
    const before = new Set((fam.notes || []).map((n) => n.id));
    const hadData = fam.loaded;
    fam = Object.assign(d, { loaded: true });
    if (hadData && me) for (const n of myNotes()) if (!before.has(n.id)) toast(`New note from ${n.fromName}`, 'is-love');
    if (!patchOnly) render();
    maybeDeal();
  }, CONFIG.questionsCode, () => ({ v: 1, questions: [], notes: [] }));
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
})();
