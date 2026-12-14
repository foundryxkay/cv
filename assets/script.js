document.documentElement.classList.add('js');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.getElementById('year').textContent = new Date().getFullYear();

// ---------- Deck: one screen at a time, no page scrolling ----------
// Move with the wheel, a swipe, arrow/Page keys, the pager, the nav or any link to a screen id (#about, #journey ...).
// A screen taller than the viewport scrolls inside itself first, then hands over to the next screen.
const deck = document.querySelector('.deck');
const screens = [...deck.querySelectorAll('.screen')];
const onEnter = {}; // screen id -> function run each time that screen opens
const navLinks = [...document.querySelectorAll('.nav nav a')];
const pgTitle = document.getElementById('pgTitle');
const pgCount = document.getElementById('pgCount');
const prevBtn = document.getElementById('prevScreen');
const nextBtn = document.getElementById('nextScreen');
const bar = document.getElementById('progress');
let at = -1;

screens.forEach(sc => sc.querySelectorAll('.reveal').forEach((el, i) => el.style.setProperty('--d', `${0.12 + i * 0.07}s`)));

// Morph: with View Transitions the browser snapshots both screens, then the shared parts move and resize into
// each other while the rest dissolves: the screen titles, and the cards (card k on one screen becomes card k on the next).
const CARDS = '.stat, .about-img, .checks li, .jrow, .sk-card, .contact-grid .card';
const morphPairs = (from, to) => {
  const a = [...from.querySelectorAll(CARDS)], b = [...to.querySelectorAll(CARDS)];
  const cards = to.id === 'journey' ? [] : b.slice(0, a.length).map((el, k) => [`card${k}`, a[k], el]); // Journey brings its rows in itself
  return [['title', from.querySelector('h1, h2'), to.querySelector('h1, h2')], ...cards];
};
const name = (el, n) => { if (el) el.style.viewTransitionName = n; };
let vtRun = 0;
const go = (i, plain) => {
  i = Math.max(0, Math.min(i, screens.length - 1));
  if (i === at) return;
  const old = screens[at], sc = screens[i];
  const swap = () => {
    if (old) { old.classList.remove('on'); old.inert = true; }
    at = i;
    sc.scrollTop = 0;
    sc.inert = false;
    sc.classList.add('on');
    sc.focus({ preventScroll: true });
    const group = sc.dataset.group || sc.id;
    navLinks.forEach(a => a.classList.toggle('active', a.hash === '#' + group));
    pgTitle.textContent = sc.dataset.title;
    pgCount.textContent = `${i + 1} / ${screens.length}`;
    prevBtn.disabled = i === 0;
    nextBtn.disabled = i === screens.length - 1;
    bar.style.transform = `scaleX(${i / (screens.length - 1)})`;
    history.replaceState(null, '', '#' + sc.id);
    onEnter[sc.id]?.();
  };
  if (!old || plain || !document.startViewTransition) return swap(); // first paint, a covered change, or no View Transitions
  const pairs = morphPairs(old, sc), run = ++vtRun, root = document.documentElement;
  pairs.forEach(([n, a]) => name(a, n));
  root.classList.add('vt'); // CSS transitions off while the browser animates the snapshots
  document.startViewTransition(() => {
    pairs.forEach(([n, a, b]) => { name(a, ''); name(b, n); });
    swap();
  }).finished.finally(() => {
    pairs.forEach(([, , b]) => name(b, ''));
    if (run === vtRun) root.classList.remove('vt');
  });
};
const goTo = (id, plain) => { const i = screens.findIndex(sc => sc.id === id); if (i >= 0) go(i, plain); };
const step = d => go(at + d);
const onStep = {}; // screen id -> handler for scroll/swipe/arrow steps; returns true when it used the step itself (Journey opens rows)
const scrollStep = d => onStep[screens[at].id]?.(d) || step(d);
screens.forEach(sc => { sc.inert = true; });
// the browser's own jump-to-anchor (and focus) can still scroll a clipped container: keep the deck and page pinned
deck.addEventListener('scroll', () => { deck.scrollTop = 0; deck.scrollLeft = 0; });
addEventListener('scroll', () => scrollTo(0, 0));

prevBtn.addEventListener('click', () => step(-1));
nextBtn.addEventListener('click', () => step(1));

// links and buttons that point at a screen
document.addEventListener('click', e => {
  const el = e.target.closest('a[href^="#"], [data-goto]');
  if (!el) return;
  const id = (el.dataset.goto || el.getAttribute('href')).slice(1);
  if (!screens.some(sc => sc.id === id)) return;
  e.preventDefault();
  el.closest('dialog[open]')?.close();
  goTo(id);
});
addEventListener('hashchange', () => goTo(location.hash.slice(1)));

const busy = () => document.querySelector('dialog[open]');
const canScroll = (sc, d) => sc.scrollHeight - sc.clientHeight > 2 &&
  (d > 0 ? sc.scrollTop + sc.clientHeight < sc.scrollHeight - 2 : sc.scrollTop > 2);

document.addEventListener('keydown', e => {
  if (busy() || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('[role="tablist"], input, textarea')) return;
  const d = { ArrowDown: 1, PageDown: 1, ArrowRight: 1, ArrowUp: -1, PageUp: -1, ArrowLeft: -1 }[e.key];
  if (e.key === 'Home') { e.preventDefault(); return go(0); }
  if (e.key === 'End') { e.preventDefault(); return go(screens.length - 1); }
  if (!d) return;
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && canScroll(screens[at], d)) return; // let the screen scroll first
  e.preventDefault();
  scrollStep(d);
});

// wheel / trackpad: one gesture moves one screen; trackpad momentum keeps the lock alive until it dies down
let lockUntil = 0, acc = 0, lastWheel = 0;
deck.addEventListener('wheel', e => {
  if (busy() || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
  const now = performance.now();
  if (now < lockUntil) { lockUntil = Math.max(lockUntil, now + 200); return; }
  const d = Math.sign(e.deltaY);
  if (canScroll(screens[at], d)) return;
  const gal = e.target.closest('.gallery'); // the collage scrolls sideways before the screen changes
  if (gal && (d > 0 ? gal.scrollLeft + gal.clientWidth < gal.scrollWidth - 2 : gal.scrollLeft > 2)) { gal.scrollLeft += e.deltaY; return; }
  if (now - lastWheel > 300) acc = 0;
  lastWheel = now;
  acc += e.deltaY;
  if (Math.abs(acc) < 40) return;
  acc = 0;
  lockUntil = now + 800;
  scrollStep(d);
}, { passive: true });

// touch: a clear vertical swipe moves one screen, unless the screen still has its own scrolling to do
let touch = null;
deck.addEventListener('touchstart', e => {
  const t = e.touches[0], sc = screens[at];
  touch = { x: t.clientX, y: t.clientY, down: canScroll(sc, 1), up: canScroll(sc, -1) };
}, { passive: true });
deck.addEventListener('touchend', e => {
  if (!touch || busy()) return;
  const t = e.changedTouches[0], dx = t.clientX - touch.x, dy = touch.y - t.clientY;
  const d = Math.sign(dy);
  if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx) * 1.3 && !(d > 0 ? touch.down : touch.up)) scrollStep(d);
  touch = null;
}, { passive: true });

// count-up numbers on the home screen, the first time it opens
const countUp = el => {
  const end = +el.dataset.count, t0 = performance.now(), dur = 1400;
  const tick = t => {
    const p = Math.min((t - t0) / dur, 1);
    el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
let counted = false;
const orbit = document.querySelector('.orbit');
const photo = document.querySelector('.hero-img img');
const oChips = [...orbit.querySelectorAll(':scope > ul > li')];
const oCard = document.querySelector('.o-card'), oItems = [...oCard.children]; // the descriptions, shown on the bottom of the photo
// Values ring: six places round the photo, listed counter-clockwise from the focus place, which sits behind the card at the
// bottom of the photo. The value at the focus place rests for 3s with its description in the card, while the others float slowly on;
// then every value glides one place on, so the next one is always the value just above-left of the card.
// Pressing the card holds it 5s; clicking another value brings that one round (and holds it 5s).
const SLOTS = [[2, .86], [1, .58], [1, .14], [0, .08], [0, .34], [0, .60]]; // [side: 0 left, 1 right, 2 centre (focus); height on the photo]
const PAUSE = 3000, HOLD = 5000, MOVE = 900, DRIFT = .14, GAP = 16;
const glide = t => (t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
let ringRaf = 0, ringT0 = 0, heldAt = 0, focus = -1, widths = [];
// st: resting at step n until `until`, or moving from step `from` to step `to` (steps can be fractional mid-move)
let st = { n: 0, t0: 0, until: 0 };
const placeOf = (k, n) => (6 - k + n) % 6; // value k is at the focus place at steps k, k+6, ...
const focusAt = n => n % 6;
const spotXY = (s, k, W, H) => [[-GAP - widths[k], W + GAP, W / 2 - widths[k] / 2][SLOTS[s][0]], SLOTS[s][1] * H];
const along = (s, k, p, W, H) => { // p of the way from place s to the next
  const n = (s + 1) % 6, [x0, y0] = spotXY(s, k, W, H), [x1, y1] = spotXY(n, k, W, H);
  if (SLOTS[s][0] + SLOTS[n][0] !== 1) return [x0 + (x1 - x0) * p, y0 + (y1 - y0) * p]; // straight, unless crossing from right to left
  const cx = W / 2 - widths[k] / 2, cy = -.16 * H, q = 1 - p; // the crossing arcs over the head
  return [q * q * x0 + 2 * q * p * cx + p * p * x1, q * q * y0 + 2 * q * p * cy + p * p * y1];
};
const setFocus = k => {
  if (k === focus) return;
  focus = k;
  oChips.forEach((c, j) => c.classList.toggle('on', j === k));
  oItems.forEach((c, j) => c.classList.toggle('on', j === k));
  oCard.classList.toggle('show', k >= 0);
};
// where the ring is now: the shared step, and how far each value has floated ahead of it
const ringNow = now => {
  if ('n' in st) {
    const dr = DRIFT * Math.min(Math.max((now - st.t0) / PAUSE, 0), 1);
    return { base: st.n, offs: oChips.map((_, k) => (k === focusAt(st.n) ? 0 : dr)), done: false };
  }
  const e = glide(Math.min((now - st.t0) / st.dur, 1));
  return { base: st.from + (st.to - st.from) * e, offs: st.offs.map(o => o * (1 - e)), done: e >= 1 };
};
const moveTo = (to, now, hold) => {
  const { base, offs } = ringNow(now);
  st = { from: base, to, t0: now, dur: MOVE + 260 * Math.max(0, to - base - 1), offs, hold };
};
const ring = now => {
  if (screens[at].id !== 'home') return;
  ringRaf = requestAnimationFrame(ring);
  if (heldAt) return; // paused while the pointer is on a value
  if ('n' in st && now >= st.until) moveTo(st.n + 1, now, PAUSE);
  let { base, offs, done } = ringNow(now);
  if (done) { st = { n: st.to, t0: now, until: now + st.hold }; ({ base, offs } = ringNow(now)); }
  const W = photo.offsetWidth, H = photo.offsetHeight, r = photo.getBoundingClientRect(), o = orbit.getBoundingClientRect();
  const z = r.width / W || 1, dx = (r.left - o.left) / z; // the ring centres on the photo, which can be narrower than the orbit box
  const lo = (6 - o.left) / z, hi = (innerWidth - 6 - o.left) / z; // keep every value inside the window (phones)
  oChips.forEach((li, k) => {
    const P = base + offs[k], i = Math.floor(P);
    let [x, y] = along(placeOf(k, i), k, P - i, W, H);
    x = Math.min(Math.max(x + dx, lo), hi - widths[k]);
    y += Math.sin(now / 600 + k * 1.7) * 2.5; // floating
    li.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  });
  setFocus('n' in st && now >= ringT0 ? focusAt(st.n) : -1);
};
const release = () => { // un-freeze after a hover: every clock moves on by the time spent held
  if (!heldAt) return;
  const d = performance.now() - heldAt;
  st.t0 += d; if ('n' in st) st.until += d;
  ringT0 += d; heldAt = 0;
};
oChips.forEach((li, j) => {
  li.addEventListener('pointerenter', () => { heldAt = performance.now(); });
  li.addEventListener('pointerleave', release);
  li.querySelector('.chip').addEventListener('click', () => {
    release();
    const now = performance.now();
    ringT0 = Math.min(ringT0, now);
    if ('n' in st && focusAt(st.n) === j) { st.until = now + HOLD; return; }
    const { base } = ringNow(now);
    let to = Math.floor(base) + 1;
    while (focusAt(to) !== j) to++;
    moveTo(to, now, HOLD);
  });
});
oCard.addEventListener('click', () => { if ('n' in st && focus >= 0) st.until = performance.now() + HOLD; });
onEnter.home = () => {
  if (!reduce && !counted) document.querySelectorAll('[data-count]').forEach(countUp);
  counted = true;
  orbit.classList.remove('go'); void orbit.offsetWidth; orbit.classList.add('go'); // values fade in, each visit
  cancelAnimationFrame(ringRaf);
  setFocus(-1);
  widths = oChips.map(li => li.firstElementChild.offsetWidth);
  heldAt = 0;
  ringT0 = performance.now() + 1400; // first value opens once they have all appeared
  st = { n: 0, t0: ringT0, until: ringT0 + PAUSE };
  ring(performance.now());
};
addEventListener('resize', () => { widths = oChips.map(li => li.firstElementChild.offsetWidth); });

// About: wrap each word in a span (keeping <strong> and the list) so the words morph in one after another (style.css .w)
{
  let n = 0;
  const walk = el => [...el.childNodes].forEach(node => {
    if (node.nodeType === 1) return walk(node);
    if (node.nodeType !== 3 || !node.textContent.trim()) return;
    const frag = document.createDocumentFragment();
    node.textContent.split(/(\s+)/).forEach(part => {
      if (!part) return;
      if (/^\s+$/.test(part)) return frag.append(part);
      const w = document.createElement('span');
      w.className = 'w'; w.style.setProperty('--w', n++); w.textContent = part;
      frag.append(w);
    });
    node.replaceWith(frag);
  });
  document.querySelectorAll('.about-text p, .about-text .checks').forEach(walk);
}

// Lightbox
const box = document.getElementById('lightbox');
const shots = [...document.querySelectorAll('.g img')];
let cur = 0;
const show = i => {
  cur = (i + shots.length) % shots.length;
  box.querySelector('img').src = shots[cur].src;
  box.querySelector('img').alt = shots[cur].alt;
  box.querySelector('.caption').textContent = shots[cur].alt;
};
shots.forEach((img, i) => img.parentElement.addEventListener('click', () => { show(i); box.showModal(); }));
box.addEventListener('click', e => {
  if (e.target === box || e.target.closest('[data-close]')) box.close();
  const step = e.target.closest('[data-step]');
  if (step) show(cur + +step.dataset.step);
});
box.addEventListener('keydown', e => {
  if (e.key === 'ArrowRight') show(cur + 1);
  if (e.key === 'ArrowLeft') show(cur - 1);
});

// Intro player: plays each .scene in turn with its recorded line (assets/audio/intro-N.mp3) and caption.
// A scene moves on when its audio ends; if the audio can't load, a timer from the caption's word count takes over.
{
  const intro = document.getElementById('intro');
  const scenes = [...intro.querySelectorAll('.scene')];
  const cap = intro.querySelector('.cap');
  const bars = intro.querySelector('.bars');
  const pauseBtn = document.getElementById('iPause');
  const muteBtn = document.getElementById('iMute');
  const audio = new Audio();
  const icons = {
    pause: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>'
  };
  let at = 0, left = 0, spent = 0, est = 1, paused = false, timer = null;
  bars.innerHTML = scenes.map(() => '<i><b></b></i>').join('');
  const fills = [...bars.querySelectorAll('b')];

  audio.addEventListener('loadedmetadata', () => { est = audio.duration * 1000; left = est + 4000; });
  audio.addEventListener('ended', () => { left = Math.min(left, 1200); });
  audio.addEventListener('error', () => { left = Math.max(est - spent, 0) + 900; }); // no audio: caption timing

  const setPaused = on => {
    paused = on;
    intro.classList.toggle('paused', on);
    pauseBtn.innerHTML = on ? icons.play : icons.pause;
    pauseBtn.setAttribute('aria-label', on ? 'Resume' : 'Pause');
  };
  const go = n => {
    at = n; spent = 0; setPaused(false);
    scenes.forEach((s, k) => s.classList.toggle('on', k === n));
    fills.forEach((f, k) => f.style.width = k < n ? '100%' : '0');
    const say = scenes[n].dataset.say;
    cap.textContent = say;
    est = say.split(/\s+/).length / 2.6 * 1000;
    left = est * 2 + 3000; // safety net until the audio reports its length
    audio.src = `assets/audio/intro-${n + 1}.mp3`;
    audio.play().catch(() => {});
  };
  const tick = () => {
    if (paused) return;
    spent += 100; left -= 100;
    fills[at].style.width = Math.min(spent / est, 1) * 100 + '%';
    if (left > 0) return;
    if (at < scenes.length - 1) go(at + 1);
    else { fills[at].style.width = '100%'; clearInterval(timer); timer = null; }
  };
  const start = () => { go(0); clearInterval(timer); timer = setInterval(tick, 100); };

  document.getElementById('playIntro').addEventListener('click', () => {
    scrollTo(0, 0);
    document.documentElement.classList.add('lock');
    intro.showModal();
    start();
    pauseBtn.focus();
  });
  intro.addEventListener('close', () => {
    clearInterval(timer); timer = null;
    audio.pause();
    scenes.forEach(s => s.classList.remove('on'));
    document.documentElement.classList.remove('lock');
  });
  document.getElementById('iClose').addEventListener('click', () => intro.close());
  intro.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); intro.close(); } }); // Chrome may skip its own Esc-close after long inactivity
  document.getElementById('iReplay').addEventListener('click', start);
  pauseBtn.addEventListener('click', () => {
    if (!timer) return start(); // finished: play again
    setPaused(!paused);
    if (paused) audio.pause(); else if (!audio.ended) audio.play().catch(() => {});
  });
  muteBtn.addEventListener('click', () => {
    audio.muted = !audio.muted;
    muteBtn.setAttribute('aria-pressed', audio.muted);
    muteBtn.setAttribute('aria-label', audio.muted ? 'Unmute voiceover' : 'Mute voiceover');
  });
}

// Journey rows: a row opens (morphing in place) to show that role's highlights; one open at a time.
// Replay grows the rail from 2008 upward and lands each row in turn. "See my journey" sweeps a panel over the page and replays.
{
  const list = document.getElementById('jrows');
  const rows = [...list.querySelectorAll('.jrow:not(.early)')];
  const root = document.documentElement;
  const toggle = row => {
    const open = !row.classList.contains('open');
    const apply = () => rows.forEach(r => {
      r.classList.toggle('open', r === row && open);
      r.querySelector('.jr-head').setAttribute('aria-expanded', r === row && open);
    });
    if (!document.startViewTransition) return apply();
    const all = [...list.children];
    all.forEach((r, k) => { r.style.viewTransitionName = `jrow${k}`; });
    root.classList.add('vt-rows'); // the rest of the page holds still (style.css)
    document.startViewTransition(apply).finished.finally(() => {
      all.forEach(r => { r.style.viewTransitionName = ''; });
      root.classList.remove('vt-rows');
      if (open) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  };
  rows.forEach(r => r.querySelector('.jr-head').addEventListener('click', () => toggle(r)));
  // scrolling (wheel, swipe, arrow keys) walks the rows top to bottom, one open at a time, before moving on to the next screen
  onStep.journey = d => {
    const i = rows.findIndex(r => r.classList.contains('open'));
    if (d > 0 && i < rows.length - 1) { toggle(rows[i + 1]); return true; }
    if (d < 0 && i > 0) { toggle(rows[i - 1]); return true; }
    if (d < 0 && i === 0) { toggle(rows[0]); return true; } // back to all rows closed
    return false;
  };

  const replay = () => { list.classList.remove('play'); void list.offsetWidth; list.classList.add('play'); };
  document.getElementById('jReplay').addEventListener('click', replay);
  onEnter.journey = () => { // every visit starts closed: rows land first, then each accomplishment line glows in turn
    rows.forEach(r => { r.classList.remove('open'); r.querySelector('.jr-head').setAttribute('aria-expanded', 'false'); });
    replay();
  };

  // Tour ("Let's go through my journey"): plays every screen in order, first to last, and shows all of each one before moving on:
  // Personal insights waits for its photo strip, Journey opens each role in turn and scrolls through it. Any touch, click, wheel or key stops it.
  const tourBtn = document.getElementById('tour'), stopBtn = document.getElementById('tourStop');
  let touring = 0, tourRuns = 0;
  const stopTour = () => {
    if (!touring) return;
    touring = 0;
    stopBtn.hidden = true;
    ['pointerdown', 'wheel', 'keydown', 'touchstart'].forEach(t => removeEventListener(t, stopTour, true));
  };
  stopBtn.addEventListener('click', stopTour);
  const nap = (ms, run) => new Promise((ok, no) => setTimeout(() => (run === touring ? ok() : no(new Error('stopped'))), ms));
  const glideTo = (sc, to, ms, run) => new Promise((ok, no) => { // ease the screen's own scroll to a spot
    const from = sc.scrollTop, end = Math.max(0, Math.min(to, sc.scrollHeight - sc.clientHeight)), t0 = performance.now();
    const f = now => {
      if (run !== touring) return no(new Error('stopped'));
      const p = Math.min((now - t0) / ms, 1);
      sc.scrollTop = from + (end - from) * glide(p);
      p < 1 ? requestAnimationFrame(f) : ok();
    };
    requestAnimationFrame(f);
  });
  const toBottom = (run, ms = 2500) => { const sc = screens[at]; return sc.scrollHeight - sc.clientHeight > 2 ? glideTo(sc, sc.scrollHeight, ms, run) : null; };
  const readRow = async (row, run) => { // bring the opened role to the top and, if it's taller than the screen, scroll through it
    const sc = screens[at], top = () => row.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 8;
    const read = Math.min(9000, 3000 + row.textContent.split(/\s+/).length * 30);
    await glideTo(sc, top(), 700, run);
    const extra = row.getBoundingClientRect().height - (sc.clientHeight - 100); // 100: room for the pager
    if (extra > 0) { await nap(read * .4, run); await glideTo(sc, top() + extra, read * .45, run); await nap(read * .25, run); }
    else await nap(read, run);
  };
  const shots = document.querySelectorAll('#gallery .g');
  const plays = {
    home: run => nap(2500, run),
    about: async run => {
      await nap(2500, run);
      while (document.querySelectorAll('#gallery .g.in').length < shots.length) await nap(300, run); // the photo strip fills in
      await nap(1200, run);
      await toBottom(run);
      await nap(1500, run);
    },
    journey: async run => {
      await nap(5500, run); // the rows land and each highlight glows
      for (const r of rows) { if (!r.classList.contains('open')) toggle(r); await nap(1000, run); await readRow(r, run); }
    },
    skills: async run => { await nap(4500, run); await toBottom(run); await nap(3000, run); },
    contact: async run => { await nap(1500, run); await toBottom(run); await nap(2000, run); },
  };
  tourBtn.addEventListener('click', async () => {
    const run = touring = ++tourRuns;
    stopBtn.hidden = false;
    setTimeout(() => ['pointerdown', 'wheel', 'keydown', 'touchstart'].forEach(t => addEventListener(t, stopTour, { capture: true, passive: true })));
    try {
      for (let i = 0; i < screens.length; i++) {
        go(i);
        await plays[screens[i].id]?.(run);
      }
    } catch { /* stopped by the visitor */ }
    if (run === touring) stopTour();
  });
}

// Moments (the strip under Personal insights): each visit fades in one photo every 0.9s, once the words have begun, while the strip pans slowly and steadily sideways. Touching or scrolling the collage hands control back to the visitor.
{
  const gal = document.getElementById('gallery');
  const items = [...gal.children];
  const STEP = 900;
  let raf = 0, auto = true;
  const manual = () => { auto = false; items.forEach(g => g.classList.add('in')); }; // the visitor takes over: every photo shows
  ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(t => gal.addEventListener(t, manual, { passive: true }));
  // mouse: drag the strip sideways (touch and trackpads scroll it natively); a drag doesn't open the photo it started on
  let drag = null;
  gal.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) drag = { x: e.clientX, left: gal.scrollLeft, id: e.pointerId, on: false }; });
  gal.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.on && Math.abs(dx) > 5) { drag.on = true; gal.classList.add('drag'); gal.setPointerCapture(drag.id); }
    if (drag.on) gal.scrollLeft = drag.left - dx;
  });
  const endDrag = () => { if (drag?.on) gal.classList.remove('drag'); drag = null; };
  gal.addEventListener('pointerup', endDrag);
  gal.addEventListener('pointercancel', endDrag);
  gal.addEventListener('dragstart', e => e.preventDefault()); // no ghost-image drag of the photos
  onEnter.about = () => {
    cancelAnimationFrame(raf);
    items.forEach(g => g.classList.remove('in'));
    gal.scrollLeft = 0;
    auto = true;
    // one steady glide: starts a step before the first photo that lands past the right edge, ends with the last photo
    const far = Math.max(...items.map(g => g.offsetLeft + g.offsetWidth));
    const dist = Math.max(0, far - gal.clientWidth + 12);
    const k0 = Math.max(0, items.findIndex(g => g.offsetLeft + g.offsetWidth > gal.clientWidth) - 1);
    const from = k0 * STEP, to = items.length * STEP;
    const t0 = performance.now() + 1200; // after the clear photo has had its moment
    let shown = -1;
    const frame = now => {
      if (screens[at].id !== 'about') return;
      const ms = now - t0;
      if (ms < 0) { raf = requestAnimationFrame(frame); return; }
      const k = Math.min(Math.floor(ms / STEP), items.length - 1);
      while (shown < k) items[++shown].classList.add('in');
      const p = Math.min(Math.max((ms - from) / (to - from), 0), 1);
      if (auto && dist) gal.scrollLeft = dist * p * p * (3 - 2 * p); // smoothstep: eases in and out, no jumps
      if (ms < to) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  };
}

// Fit: a screen whose content is still taller than the window (short or narrow phones) shrinks just enough to fit,
// down to 75%; below that it scrolls inside itself. Skills is measured with its tallest tab; Journey with its rows closed.
const fitScreens = () => screens.forEach(sc => {
  const wrap = sc.querySelector('.wrap');
  if (sc.querySelector('.jrow.open')) return; // an opened row is meant to scroll
  wrap.style.zoom = '';
  const cs = getComputedStyle(sc);
  const avail = sc.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const panels = [...sc.querySelectorAll('[role="tabpanel"]')];
  const shown = panels.find(p => !p.hidden);
  let need = 0;
  (panels.length ? panels : [null]).forEach(p => {
    panels.forEach(q => { q.hidden = q !== p; });
    need = Math.max(need, wrap.offsetHeight);
  });
  panels.forEach(q => { q.hidden = q !== shown; });
  if (need > avail + 1) wrap.style.zoom = Math.max(.75, Math.floor(avail / need * 100) / 100);
});
let fitWait = 0;
addEventListener('resize', () => { clearTimeout(fitWait); fitWait = setTimeout(fitScreens, 150); });
document.fonts.ready.then(fitScreens);
fitScreens();

// open the screen named in the address (#journey ...), else home
go(Math.max(0, screens.findIndex(sc => '#' + sc.id === location.hash)));
