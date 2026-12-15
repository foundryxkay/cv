// The CV's interactions. Served by /api/content to verified visitors only and run by public/assets/gate.js,
// once the locked markup (content/cv.html) is in the page. CV.asset(path) gives a signed link to a file in content/.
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
    trackView(sc.id);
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
const preview = {}; // Journey link previews, for the tour: links(el), show(link), hide() (set where the previews are made, below)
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
    el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3))).toLocaleString();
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
// grow `el` out of the box `r` (a DOMRect), or with `back` shrink it into it; used by the values card and the Journey link previews
const MORPH = 420;
const morph = (el, r, back, ms) => { // ms: a longer, gliding morph (the values card travelling with its value)
  el.getAnimations().forEach(a => { if (!(a instanceof CSSAnimation || a instanceof CSSTransition)) a.finish(); }); // measure the box, not a morph just ending
  const b = el.getBoundingClientRect(), z = b.width / el.offsetWidth || 1; // z: the screen's fit zoom
  if (!b.width || !r.width) return Promise.resolve();
  const small = { transform: `translate(${(r.left - b.left) / z}px, ${(r.top - b.top) / z}px) scale(${r.width / b.width}, ${r.height / b.height})`, borderRadius: '16px' };
  const big = { transform: 'none', borderRadius: getComputedStyle(el).borderRadius };
  return el.animate(back ? [big, small] : [small, big], { duration: ms || MORPH, easing: ms ? 'ease-in-out' : 'cubic-bezier(.2, .8, .2, 1)' }).finished.catch(() => {});
};
// the value in focus grows out of its chip into the card on the photo, and shrinks back into the chip before moving on;
// ms: grow over that long, while the value is still travelling to the focus place
const setFocus = (k, ms) => {
  if (k === focus) return;
  const was = focus;
  focus = k;
  oItems.forEach((c, j) => c.classList.toggle('on', j === k));
  if (k >= 0) {
    const from = oChips[k].firstElementChild.getBoundingClientRect();
    oChips.forEach((c, j) => c.classList.toggle('on', j === k));
    oCard.classList.add('show');
    morph(oCard, from, false, ms);
  } else if (was >= 0) {
    morph(oCard, oChips[was].firstElementChild.getBoundingClientRect(), true).then(() => {
      if (focus < 0) oCard.classList.remove('show');
      if (focus !== was) oChips[was].classList.remove('on');
    });
  }
};
// where the ring is now: the shared step, and how far each value has floated ahead of it
const ringNow = now => {
  if ('n' in st) {
    const dr = DRIFT * Math.min(Math.max((now - st.t0) / PAUSE, 0), 1);
    return { base: st.n, offs: oChips.map((_, k) => (k === focusAt(st.n) ? 0 : dr)), done: false };
  }
  const e = glide(Math.min(Math.max((now - st.t0) / st.dur, 0), 1));
  return { base: st.from + (st.to - st.from) * e, offs: st.offs.map(o => o * (1 - e)), done: e >= 1 };
};
const moveTo = (to, now, hold) => {
  const { base, offs } = ringNow(now);
  const t0 = focus >= 0 ? now + MORPH : now; // an open card first shrinks back into its chip
  st = { from: base, to, t0, dur: MOVE + 260 * Math.max(0, to - base - 1), offs, hold };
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
  // resting: the value at the focus place is open. Moving: once the last card has shrunk away, the value coming round
  // grows into the card as it travels, landing as the move ends
  const coming = 'n' in st ? focusAt(st.n) : now >= st.t0 - 34 ? focusAt(st.to) : -1; // 34ms: no bare frame between shrink and grow
  setFocus(now >= ringT0 ? coming : -1, 'n' in st ? 0 : st.t0 + st.dur - now);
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
  focus = -1; // a quiet reset: no card, every chip showing
  oCard.classList.remove('show');
  [...oChips, ...oItems].forEach(c => c.classList.remove('on'));
  widths = oChips.map(li => li.firstElementChild.offsetWidth);
  heldAt = 0;
  ringT0 = performance.now() + 1400; // first value opens once they have all appeared
  st = { n: 0, t0: ringT0, until: ringT0 + PAUSE };
  ring(performance.now());
};
addEventListener('resize', () => { widths = oChips.map(li => li.firstElementChild.offsetWidth); });

// About: wrap each word in a span (keeping <strong> and the list) so the words morph in one after another (style.css .w)
// This block and the Intro, Journey, preview and Moments blocks below run only when their part came with the page:
// a self sign-in waiting for Kay's approval gets Home and Contact only (api/content.js).
if (!document.querySelector('.s-about.s-wait')) {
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
  // when the last word has landed (style.css: 1.6s + 18ms a word, .7s each): the answers in the list then glow and get their ticks
  document.getElementById('about').style.setProperty('--wend', `${(1.6 + n * .018 + .7).toFixed(2)}s`);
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

// Intro player: plays each .scene in turn with its recorded line (content/audio/intro-N.mp3, via CV.asset) and caption.
// A scene moves on when its audio ends; if the audio can't load, a timer from the caption's word count takes over.
if (document.getElementById('intro')) {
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
    audio.src = CV.asset(`audio/intro-${n + 1}.mp3`);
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
// Rows land on each visit: the rail grows from 2008 upward. Play runs just this screen's part of the tour (below).
if (document.getElementById('jrows')) {
  const list = document.getElementById('jrows');
  const rows = [...list.querySelectorAll('.jrow:not(.early)')];
  const root = document.documentElement;
  // scroll the screen so the row shows: its top if asked (the tour), else only as far as needed to fit it above the pager
  const fit = (row, toTop) => {
    const sc = row.closest('.screen'), b = row.getBoundingClientRect(), v = sc.getBoundingClientRect();
    const top = b.top - v.top - 8, bottom = b.bottom - v.bottom + 100; // 100: room for the pager
    sc.scrollTop += top < 0 || toTop ? top : Math.min(top, Math.max(0, bottom));
  };
  const toggle = (row, toTop) => {
    const open = !row.classList.contains('open');
    const apply = () => {
      rows.forEach(r => {
        r.classList.toggle('open', r === row && open);
        r.querySelector('.jr-head').setAttribute('aria-expanded', r === row && open);
      });
      if (open) fit(row, toTop); // in the same step, so the morph opens the row and scrolls it into view together
    };
    if (!document.startViewTransition) return apply();
    const all = [list.previousElementSibling, ...list.children]; // the heading too, so it moves with the scroll
    all.forEach((r, k) => { r.style.viewTransitionName = `jrow${k}`; });
    root.classList.add('vt-rows'); // the rest of the page holds still (style.css)
    document.startViewTransition(apply).finished.finally(() => {
      all.forEach(r => { r.style.viewTransitionName = ''; });
      root.classList.remove('vt-rows');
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
  onEnter.journey = () => { // every visit starts closed: rows land first, then each accomplishment line glows in turn
    list.classList.remove('paced');
    rows.forEach(r => { r.classList.remove('open'); r.querySelector('.jr-head').setAttribute('aria-expanded', 'false'); });
    replay();
  };

  // Tour ("Let's go through my journey"): plays every screen in order, first to last, and shows all of each one before moving on:
  // Personal insights waits for its photo strip, Journey opens each role in turn and scrolls through it.
  // The ring fills clockwise as the screen's time runs out; pressing it pauses the tour. Stop, or any other touch, click, wheel or key, ends it.
  // The tour keeps its own clock, so a pause freezes every wait and scroll in it.
  const tourBtn = document.getElementById('tour'), ctl = document.getElementById('tourCtl');
  const pauseBtn = document.getElementById('tourPause'), ringEl = document.getElementById('tourRing');
  let touring = 0, tourRuns = 0, paused = false, clock = 0, last = 0, pageT0 = 0, pageLen = 1;
  let waits = [], glides = [];
  const tick = now => {
    if (!touring) return;
    if (!paused) clock += now - last;
    last = now;
    ringEl.style.strokeDashoffset = (100 - 100 * Math.min(1, (clock - pageT0) / pageLen)).toFixed(2);
    glides = glides.filter(g => {
      const p = Math.min((clock - g.t0) / g.ms, 1);
      g.sc.scrollTop = g.from + (g.to - g.from) * glide(p);
      if (p >= 1) g.ok();
      return p < 1;
    });
    waits = waits.filter(w => (clock >= w.at ? (w.ok(), false) : true));
    requestAnimationFrame(tick);
  };
  const nap = ms => new Promise((ok, no) => waits.push({ at: clock + ms, ok, no }));
  const glideTo = (sc, to, ms) => new Promise((ok, no) =>
    glides.push({ sc, from: sc.scrollTop, to: Math.max(0, Math.min(to, sc.scrollHeight - sc.clientHeight)), t0: clock, ms, ok, no }));
  const tall = (sc = screens[at]) => sc.scrollHeight - sc.clientHeight > 2;
  const SCROLL = 2500;
  const toBottom = () => (tall() ? glideTo(screens[at], screens[at].scrollHeight, SCROLL) : null);
  const readTime = row => Math.min(9000, 3000 + row.textContent.split(/\s+/).length * 30);
  const words = el => el.textContent.split(/\s+/).length;
  const PREVIEW = 2800; // each link's preview: fades in, stays, fades out, then a short gap
  const previewTime = row => preview.links(row).length * PREVIEW;
  const readRow = async row => { // bring the opened role to the top, then show its sections one by one, scrolling each into view
    const sc = screens[at], v = () => sc.getBoundingClientRect();
    const read = readTime(row), cols = [...row.querySelectorAll('.col')];
    // scroll until el fits above the pager (100px), but never past its top
    const into = el => { const b = el.getBoundingClientRect(), over = b.bottom - (v().bottom - 100); return over > 0 ? glideTo(sc, sc.scrollTop + Math.min(over, b.top - v().top - 8), 600) : null; };
    await glideTo(sc, sc.scrollTop + row.getBoundingClientRect().top - v().top - 8, 700);
    // its sections (Strategic leadership, Solution execution, Business impact) appear one by one, each given its share of the time by length,
    // then each of the section's links shows its preview in turn
    const total = cols.reduce((t, c) => t + words(c), 0) || 1;
    for (const c of cols) {
      c.classList.add('shown');
      await into(c);
      await nap(read * words(c) / total);
      for (const a of preview.links(c)) { await into(a); preview.show(a); await nap(PREVIEW - 600); preview.hide(); await nap(600); }
    }
  };
  // each screen: how long it takes (for the ring) and what it does
  const PHOTOS = 1200 + document.querySelectorAll('#gallery .g').length * 900 + 800; // the photo strip's fade-in and pan (Moments, below)
  const plays = {
    home: { len: () => 2500, run: () => nap(2500) },
    about: { len: sc => PHOTOS + (tall(sc) ? SCROLL : 0) + 1500, run: async () => { await nap(PHOTOS); await toBottom(); await nap(1500); } },
    journey: {
      len: () => 5500 + rows.reduce((t, r) => t + 1700 + readTime(r) + previewTime(r), 0),
      run: async () => {
        await nap(5500); // the rows land and each highlight glows
        list.querySelectorAll('.col.shown').forEach(c => c.classList.remove('shown'));
        list.classList.add('paced'); // sections wait for readRow to show them (style.css)
        for (const r of rows) { if (!r.classList.contains('open')) toggle(r, true); await nap(1000); await readRow(r); }
        unpace();
      },
    },
    skills: { len: sc => 4500 + (tall(sc) ? SCROLL : 0) + 3000, run: async () => { await nap(4500); await toBottom(); await nap(3000); } },
    contact: { len: sc => 1500 + (tall(sc) ? SCROLL : 0) + 2000, run: async () => { await nap(1500); await toBottom(); await nap(2000); } },
  };
  const INPUTS = ['pointerdown', 'wheel', 'keydown', 'touchstart'];
  const onInput = e => { if (!e.target.closest?.('#tourCtl')) stopTour(); }; // the tour's own buttons don't end it
  const setPaused = v => {
    paused = v;
    pauseBtn.classList.toggle('paused', v);
    pauseBtn.setAttribute('aria-label', v ? 'Resume the tour' : 'Pause the tour');
  };
  // after the tour every section shows; 'paced' stays until the next visit so the open role doesn't replay its fade-in
  const unpace = () => list.querySelectorAll('.col').forEach(c => c.classList.add('shown'));
  const stopTour = () => {
    if (!touring) return;
    touring = 0;
    unpace();
    preview.hide?.();
    [...waits, ...glides].forEach(w => w.no(new Error('stopped')));
    waits = []; glides = [];
    ctl.hidden = true;
    setPaused(false);
    INPUTS.forEach(t => removeEventListener(t, onInput, true));
  };
  document.getElementById('tourStop').addEventListener('click', stopTour);
  pauseBtn.addEventListener('click', () => setPaused(!paused));
  const tour = async ids => {
    if (touring) return;
    const run = touring = ++tourRuns;
    ctl.hidden = false;
    setPaused(false);
    last = performance.now();
    requestAnimationFrame(tick);
    setTimeout(() => INPUTS.forEach(t => addEventListener(t, onInput, { capture: true, passive: true })));
    try {
      for (const i of ids) {
        go(i);
        const play = plays[screens[i].id];
        pageT0 = clock; pageLen = play.len(screens[i]); // go() may swap screens a frame later, so measure the screen itself
        await play.run();
      }
    } catch { /* stopped by the visitor */ }
    if (run === touring) stopTour();
  };
  tourBtn.addEventListener('click', () => tour(screens.map((sc, i) => i)));
  // Journey's Play: from all rows closed, the rows land, then each role opens and is read in turn; the tour controls pause or stop it
  document.getElementById('jPlay').addEventListener('click', () => {
    if (touring) return;
    screens[at].scrollTop = 0;
    onEnter.journey();
    tour([screens.findIndex(sc => sc.id === 'journey')]);
  });
}

// Journey link previews: hovering a link in an opened role (or tapping it, on touch screens) grows a preview card out of the link:
// the article's picture and headline, or the video, which plays right in the card. Tapping the link again, or "Open", goes to it.
if (document.getElementById('jrows')) {
  const fb = (path, kind) => `https://www.facebook.com/plugins/${kind}.php?href=${encodeURIComponent('https://www.facebook.com/' + path)}&show_text=${kind === 'post'}&width=${kind === 'post' ? 360 : 560}`;
  const PV = { // keyed by the link's href, exactly as written in index.html
    'https://trendgrnd.com/foundryx-inks-mou-with-coohom-and-homag-for-malaysias-first-end-to-end-digital-ecosystem-for-home-and-living-industry/':
      { img: 'pv-trendgrnd', site: 'TrendGrnd', title: 'Foundryx inks MoU with Coohom and HOMAG for Malaysia’s first end-to-end digital ecosystem for the home and living industry' },
    'https://blog.coohom.com/foundryx-malaysia-coohom-and-homag-officially-launch-modura-as-malaysias-first-integrated-digital-ecosystem-for-the-home-and-living-industry/':
      { img: 'pv-coohom', site: 'Coohom Blog', title: 'Foundryx Malaysia, Coohom and HOMAG officially collaborate on Malaysia’s first integrated digital ecosystem for the home and living industry' },
    'https://youtu.be/QR2-3uij2NY':
      { img: 'pv-ecohub', site: 'YouTube · Foundryx Malaysia', title: 'Foundryx EcoHub', play: 'https://www.youtube-nocookie.com/embed/QR2-3uij2NY?autoplay=1' },
    'https://www.instagram.com/stories/highlights/18052058918667323/':
      { glyph: 'Instagram', site: 'Instagram · Story highlight', title: 'Foundryx EcoHub story highlight' },
    'https://youtube.com/shorts/qlv8NGb_KVc':
      { img: 'pv-ecohub-short', site: 'YouTube Shorts · Foundryx Malaysia', title: 'Foundryx EcoHub', play: 'https://www.youtube-nocookie.com/embed/qlv8NGb_KVc?autoplay=1', tall: true },
    'https://www.facebook.com/aspenredefineliving/photos/a.809453259257884/812104078992802':
      { img: 'hackathon', site: 'Facebook · Aspen Group', title: 'Smarter Hackathon, officiated by the former Penang Chief Minister', show: fb('aspenredefineliving/photos/a.809453259257884/812104078992802', 'post') },
    'https://www.facebook.com/aspenredefineliving/posts/1210239552512584':
      { img: 'proptech-panel', site: 'Facebook · Aspen Group', title: 'Speaker and industry panelist at Singapore PropTech Asia', show: fb('aspenredefineliving/posts/1210239552512584', 'post') },
    'https://www.facebook.com/myaspengroup/videos/842383825964827/':
      { glyph: 'Video', site: 'Facebook · Aspen Group', title: 'Aspen Group Event Committee video', play: fb('myaspengroup/videos/842383825964827/', 'video') },
    'https://www.facebook.com/myaspengroup/videos/807844819418728/':
      { glyph: 'Video', site: 'Facebook · Aspen Group', title: 'Contribution tribute to Aspen Group', play: fb('myaspengroup/videos/807844819418728/', 'video') },
  };
  const hover = matchMedia('(hover: hover)').matches;
  let link = null, card = null, showT = 0, hideT = 0;
  const build = (a, d) => {
    const el = document.createElement('div');
    el.className = 'pv';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', `Preview: ${d.title}`);
    const media = document.createElement('div');
    media.className = 'pv-media' + (d.tall || d.show ? ' tall' : '');
    media.innerHTML = d.img ? `<img src="${CV.asset(`img/${d.img}.webp`)}" alt="">` : `<span class="pv-glyph">${d.glyph}</span>`;
    const embed = d.play || d.show;
    if (embed) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'pv-play';
      btn.setAttribute('aria-label', d.play ? 'Play here' : 'Show the post here');
      btn.innerHTML = d.play ? '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>' : 'Show';
      btn.addEventListener('click', () => { // the third-party player loads only now, on request
        media.innerHTML = `<iframe src="${embed}" title="${d.title}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
      });
      media.append(btn);
    }
    const body = document.createElement('div');
    body.className = 'pv-body';
    body.innerHTML = `<p class="pv-site"></p><p class="pv-title"></p><a class="pv-open" target="_blank" rel="noopener">Open ↗</a>`;
    body.querySelector('.pv-site').textContent = d.site;
    body.querySelector('.pv-title').textContent = d.title;
    body.querySelector('.pv-open').href = a.href;
    el.append(media, body);
    el.addEventListener('pointerenter', () => clearTimeout(hideT));
    el.addEventListener('pointerleave', () => { if (hover) hideT = setTimeout(hide, 350); });
    return el;
  };
  const show = (a, fade) => {
    if (link === a) return;
    if (card) card.remove();
    link = a;
    card = build(a, PV[a.getAttribute('href')]);
    card.classList.add('grow');
    if (fade) { card.classList.add('auto'); a.classList.add('pv-on'); } // the tour's preview: small and see-through, its link glowing
    document.body.append(card);
    const r = a.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight, M = 12;
    const left = Math.max(M, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - M));
    const below = r.bottom + 10, above = r.top - 10 - h;
    const top = below + h <= innerHeight - M ? below : above >= M ? above : Math.max(M, innerHeight - h - M);
    card.style.left = `${left}px`; card.style.top = `${top}px`;
    const c = card;
    if (fade) { c.classList.remove('grow'); c.animate([{ opacity: 0, translate: '0 8px' }, { opacity: getComputedStyle(c).opacity, translate: '0 0' }], { duration: 450, easing: 'ease-out' }); }
    else morph(c, r).then(() => c.classList.remove('grow'));
  };
  const hide = fade => {
    if (!card) return;
    const c = card, a = link;
    card = link = null;
    a.classList.remove('pv-on');
    if (fade) return c.animate([{ opacity: getComputedStyle(c).opacity }, { opacity: 0 }], { duration: 400, easing: 'ease-in' }).finished.then(() => c.remove(), () => c.remove());
    c.classList.add('grow');
    morph(c, a.getBoundingClientRect(), true).then(() => c.remove());
  };
  // the tour (above) shows each link's preview in turn, fading in and out
  preview.links = el => [...el.querySelectorAll('a[href^="http"]')].filter(a => PV[a.getAttribute('href')]);
  preview.show = a => show(a, true);
  preview.hide = () => hide(true);
  document.querySelectorAll('.jr-body a[href^="http"]').forEach(a => {
    if (!PV[a.getAttribute('href')]) return;
    if (hover) {
      a.addEventListener('pointerenter', () => { clearTimeout(hideT); showT = setTimeout(() => show(a), 250); });
      a.addEventListener('pointerleave', () => { clearTimeout(showT); hideT = setTimeout(hide, 350); });
    }
    a.addEventListener('click', e => { if (!hover && link !== a) { e.preventDefault(); show(a); } }); // touch: first tap previews, second opens
  });
  addEventListener('pointerdown', e => { if (card && !card.contains(e.target) && e.target !== link) hide(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  addEventListener('scroll', e => { if (card && !card.contains(e.target)) hide(); }, true); // the link moved away from its preview
  addEventListener('resize', () => hide());
}

// Moments (the strip under Personal insights): each visit fades in one photo every 0.9s, once the words have begun, while the strip pans slowly and steadily sideways. Touching or scrolling the collage hands control back to the visitor.
if (document.getElementById('gallery')) {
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

// Invite (Contact): a visitor Kay has approved (or Kay) makes a one-use link for someone else, valid 7 days
// (README: create_invite). Passcode guests and visitors still waiting for approval don't get the button.
CV.db?.().then(db => {
  if (!db || !CV.access?.approved) return;
  const box = document.getElementById('invite'), btn = document.getElementById('inviteBtn'), out = document.getElementById('inviteMsg');
  box.hidden = false;
  // the owner (README: is_owner) also gets Admin and Heatmap buttons in the top bar
  fetch(`${db.url}/rest/v1/rpc/is_owner`, { method: 'POST', body: '{}', headers: { apikey: db.anon, authorization: `Bearer ${db.token}`, 'content-type': 'application/json' } })
    .then(r => r.ok && r.json()).then(owner => { document.querySelectorAll('.owner-only').forEach(a => { a.hidden = owner !== true; }); }).catch(() => {});
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    out.textContent = 'Making your link…';
    try {
      const d = await CV.db();
      const r = await fetch(`${d.url}/rest/v1/rpc/create_invite`, {
        method: 'POST', body: '{}', headers: { apikey: d.anon, authorization: `Bearer ${d.token}`, 'content-type': 'application/json' },
      });
      const code = r.ok ? await r.json() : null;
      if (!code) throw new Error(r.status !== 400 ? 'Couldn\'t make an invite just now.'
        : /not approved/.test(await r.text()) ? 'Invites open once Kay has approved your access.' : 'You\'ve made the most invites for today. Please try again tomorrow.');
      const url = `${location.origin}${location.pathname}#invite=${code}`;
      const text = 'Here is Kay Choon Yip\'s CV. The link opens it once, within 7 days.';
      if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: 'Kay Choon Yip — CV', text, url }).catch(() => {}); out.textContent = `Invite link: ${url}`; }
      else { await navigator.clipboard.writeText(url).catch(() => {}); out.textContent = `Copied: ${url} (opens once, within 7 days)`; }
    } catch (e) { out.textContent = e.message; }
    btn.disabled = false;
  });
}).catch(() => {});

// ---------- Activity log, for the owner's review (public/admin.html) ----------
// Time on each screen and where people click, saved in Supabase (cv_events) every 15 s and when the page is hidden.
// Click spots are fractions of the screen's content box, so they can be laid back over any window size (?heatmap, below).
const heatmap = new URLSearchParams(location.search).has('heatmap');
const device = () => (innerWidth <= 760 ? 'phone' : 'desktop');
const queue = [];
let viewId = '', viewT0 = performance.now();
const closeView = () => {
  const now = performance.now();
  if (viewId && now - viewT0 > 300) queue.push({ kind: 'view', screen: viewId, ms: Math.round(now - viewT0), device: device() });
  viewT0 = now;
};
function trackView(id) { if (!document.hidden) closeView(); viewId = id; viewT0 = performance.now(); } // go() calls this as each screen opens
addEventListener('click', e => {
  const sc = e.target.closest?.('.screen'), r = sc?.querySelector('.wrap').getBoundingClientRect();
  const label = e.target.closest?.('a, button, .chip, .jr-head, .card, .g, h3, li');
  queue.push({
    kind: 'click', device: device(),
    screen: sc?.id || (e.target.closest?.('.nav, .pager, .tour-ctl') ? 'controls' : 'other'),
    x: r ? +((e.clientX - r.left) / r.width).toFixed(4) : null,
    y: r ? +((e.clientY - r.top) / r.height).toFixed(4) : null,
    target: label?.innerText.trim().replace(/\s+/g, ' ').slice(0, 80) || null, // innerText keeps the spaces between lines
  });
}, true);
const flush = async () => {
  const rows = queue.splice(0);
  if (!rows.length || heatmap) return; // reviewing the heatmap isn't a visit
  const db = await CV.db?.().catch(() => null);
  if (!db) return;
  fetch(`${db.url}/rest/v1/cv_events?columns=kind,screen,x,y,target,ms,device`, {
    method: 'POST', keepalive: true, body: JSON.stringify(rows),
    headers: { apikey: db.anon, authorization: `Bearer ${db.token}`, 'content-type': 'application/json', prefer: 'return=minimal' },
  }).catch(() => {});
};
setInterval(flush, 15000);
addEventListener('visibilitychange', () => { if (document.hidden) { closeView(); flush(); } else viewT0 = performance.now(); });
addEventListener('pagehide', () => { if (!document.hidden) closeView(); flush(); });

// ?heatmap (only the owner can read the log): everyone's clicks glow over each screen, for this window's device type,
// with this screen's clicks, views and average time in a badge. Rows open or closed when clicked can shift Journey's spots.
if (heatmap) CV.db().then(async db => {
  const rows = await (await fetch(`${db.url}/rest/v1/cv_events?select=kind,screen,x,y,ms&kind=in.(click,view)&device=eq.${device()}&limit=50000`,
    { headers: { apikey: db.anon, authorization: `Bearer ${db.token}` } })).json();
  if (!Array.isArray(rows)) return;
  document.documentElement.classList.add('heatmap');
  const badge = document.createElement('div');
  badge.className = 'hm-badge';
  document.body.append(badge);
  const draw = () => screens.forEach(sc => {
    const wrap = sc.querySelector('.wrap');
    const c = wrap.querySelector(':scope > .hm') || wrap.appendChild(Object.assign(document.createElement('canvas'), { className: 'hm' }));
    const w = c.width = wrap.offsetWidth, h = c.height = wrap.offsetHeight, g = c.getContext('2d');
    g.globalCompositeOperation = 'lighter'; // overlapping clicks add up from red to yellow to white
    for (const r of rows) if (r.kind === 'click' && r.screen === sc.id && r.x != null) {
      const x = r.x * w, y = r.y * h, spot = g.createRadialGradient(x, y, 0, x, y, 26);
      spot.addColorStop(0, 'rgba(255, 80, 40, .6)');
      spot.addColorStop(1, 'rgba(255, 80, 40, 0)');
      g.fillStyle = spot;
      g.fillRect(x - 26, y - 26, 52, 52);
    }
  });
  const label = () => {
    const id = screens[at].id, here = rows.filter(r => r.screen === id), views = here.filter(r => r.kind === 'view');
    const avg = views.length ? Math.round(views.reduce((t, r) => t + r.ms, 0) / views.length / 1000) : 0;
    badge.innerHTML = `<b>Heatmap</b> ${screens[at].dataset.title} · ${device()} · ${here.length - views.length} clicks · ${views.length} views, avg ${avg}s · <a href="${location.pathname}">Exit</a>`;
  };
  draw(); label();
  setInterval(label, 500);
  addEventListener('resize', () => setTimeout(draw, 300));
  document.addEventListener('click', () => setTimeout(draw, 900)); // rows opening change a screen's height
}).catch(() => {});

// open the screen named in the address (#journey ...), else home
go(Math.max(0, screens.findIndex(sc => '#' + sc.id === location.hash)));
