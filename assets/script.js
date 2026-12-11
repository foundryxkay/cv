document.documentElement.classList.add('js');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.getElementById('year').textContent = new Date().getFullYear();

// ---------- Deck: one screen at a time, no page scrolling ----------
// Move with the wheel, a swipe, arrow/Page keys, the pager, the nav or any link to a screen id (#values, #journey ...).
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

// Morph: with View Transitions the browser snapshots both screens, then the shared parts (a screen title, or a
// timeline card and the role header it opens) move and resize into each other while the rest dissolves.
// Pairs of [old element, new element] that morph into each other, by view-transition-name.
const morphPairs = (from, to) => {
  const card = (j, r) => [['card', j.querySelector(`a.r-link[href="#${r.id}"]`), r.querySelector('.r-head')],
    ['title', j.querySelector(`a.r-link[href="#${r.id}"] .role`), r.querySelector('.r-head h2')]];
  if (from.id === 'journey' && to.matches('.s-role')) return card(from, to);
  if (to.id === 'journey' && from.matches('.s-role')) return card(to, from).map(([n, a, b]) => [n, b, a]);
  return [['title', from.querySelector('h1, h2'), to.querySelector('h1, h2')]];
};
const name = (el, n) => { if (el) el.style.viewTransitionName = n; };
let vtRun = 0;
const go = i => {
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
  if (!old || !document.startViewTransition) return swap(); // first paint, or a browser without View Transitions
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
const goTo = id => { const i = screens.findIndex(sc => sc.id === id); if (i >= 0) go(i); };
const step = d => go(at + d);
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
  if (busy() || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('[role="tablist"], .col-tabs, input, textarea')) return;
  const d = { ArrowDown: 1, PageDown: 1, ArrowRight: 1, ArrowUp: -1, PageUp: -1, ArrowLeft: -1 }[e.key];
  if (e.key === 'Home') { e.preventDefault(); return go(0); }
  if (e.key === 'End') { e.preventDefault(); return go(screens.length - 1); }
  if (!d) return;
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && canScroll(screens[at], d)) return; // let the screen scroll first
  e.preventDefault();
  step(d);
});

// wheel / trackpad: one gesture moves one screen; trackpad momentum keeps the lock alive until it dies down
let lockUntil = 0, acc = 0, lastWheel = 0;
deck.addEventListener('wheel', e => {
  if (busy() || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
  const now = performance.now();
  if (now < lockUntil) { lockUntil = Math.max(lockUntil, now + 200); return; }
  const d = Math.sign(e.deltaY);
  if (canScroll(screens[at], d)) return;
  if (now - lastWheel > 300) acc = 0;
  lastWheel = now;
  acc += e.deltaY;
  if (Math.abs(acc) < 40) return;
  acc = 0;
  lockUntil = now + 800;
  step(d);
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
  if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx) * 1.3 && !(d > 0 ? touch.down : touch.up)) step(d);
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
onEnter.home = () => {
  if (!reduce) document.querySelectorAll('[data-count]').forEach(countUp);
  onEnter.home = null;
};

// values on phones: tap a tile to open it (one at a time); on wider screens every card is simply open
{
  const cards = [...document.querySelectorAll('.value')];
  const phone = matchMedia('(max-width: 760px)');
  const open = c => cards.forEach(x => { x.classList.toggle('open', x === c); if (phone.matches) x.setAttribute('aria-expanded', x === c); });
  const setup = () => cards.forEach(c => {
    if (phone.matches) { c.setAttribute('role', 'button'); c.tabIndex = 0; c.setAttribute('aria-expanded', c.classList.contains('open')); }
    else { c.removeAttribute('role'); c.removeAttribute('tabindex'); c.removeAttribute('aria-expanded'); }
  });
  cards.forEach(c => {
    c.addEventListener('click', e => { if (phone.matches && !e.target.closest('a')) open(c); });
    c.addEventListener('keydown', e => { if (phone.matches && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(c); } });
  });
  open(cards[0]);
  setup();
  phone.addEventListener('change', setup);
}

// role screens on phones: one column (Strategy / Execution / Impact) at a time behind small tabs
document.querySelectorAll('.cols').forEach(cols => {
  const parts = [...cols.querySelectorAll('.col')];
  const tabsEl = document.createElement('div');
  tabsEl.className = 'col-tabs';
  tabsEl.setAttribute('role', 'tablist');
  tabsEl.innerHTML = parts.map((c, k) => `<button type="button" role="tab" aria-selected="${k === 0}">${c.querySelector('h3').textContent}</button>`).join('');
  cols.before(tabsEl);
  const pick = k => {
    parts.forEach((c, j) => c.classList.toggle('shown', j === k));
    [...tabsEl.children].forEach((b, j) => b.setAttribute('aria-selected', j === k));
  };
  [...tabsEl.children].forEach((b, k) => b.addEventListener('click', () => pick(k)));
  pick(0);
});

// Skill tabs (WAI-ARIA tabs pattern, arrow keys move between tabs)
const tabs = [...document.querySelectorAll('[role="tab"]')];
const select = tab => tabs.forEach(t => {
  const on = t === tab;
  t.setAttribute('aria-selected', on);
  t.tabIndex = on ? 0 : -1;
  document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
});
tabs.forEach((t, i) => {
  t.addEventListener('click', () => select(t));
  t.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    const next = tabs[(i + d + tabs.length) % tabs.length];
    select(next); next.focus();
  });
});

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

// Career climb: replays the journey list as a rising staircase, one step per role, read from the list itself.
// Shows the finished climb by default (no JS, reduced motion); play() animates it from 2008.
// "See my journey" sweeps a full-screen panel over the page, lands on Experience, then plays the climb.
{
  const climb = document.getElementById('climb');
  const chart = climb.querySelector('.c-chart');
  const dot = climb.querySelector('.c-dot');
  const yearEl = climb.querySelector('.c-year');
  const roleEl = climb.querySelector('.c-role');
  const MONTHS = 'JanFebMarAprMayJunJulAugSepOctNovDec';
  const startYear = when => { const [, m, y] = when.match(/(\w{3}) (\d{4})/); return +y + MONTHS.indexOf(m) / 36; };
  console.assert(Math.abs(startYear('Jul 2013 – Jan 2017') - 2013.5) < 1e-9, 'startYear parse');
  const roles = [...document.querySelectorAll('.timeline > li')].reverse().map(li => ({
    when: li.querySelector('.when').textContent,
    title: li.querySelector('.role').textContent,
    org: li.querySelector('.org').textContent,
  })).map(r => ({ ...r, year: startYear(r.when), from: r.when.split(' – ')[0] }));
  const Y0 = Math.floor(roles[0].year), Y1 = roles.at(-1).year + 1;
  const x = y => (y - Y0) / (Y1 - Y0) * 100;
  const h = i => (i + 1) / roles.length * 100;
  chart.insertAdjacentHTML('beforeend', roles.map((r, i) => {
    const right = i < roles.length - 1 ? x(roles[i + 1].year) : 100;
    return `<div class="c-step" style="left:${x(r.year)}%;width:calc(${right - x(r.year)}% - 4px);height:${h(i)}%"><span>${Math.floor(r.year)}</span></div>`;
  }).join(''));
  const steps = [...chart.querySelectorAll('.c-step')];

  let shown = -1, raf = 0;
  const show = (year, i) => {
    yearEl.textContent = Math.floor(year);
    steps.forEach((s, k) => { s.classList.toggle('up', k <= i); s.classList.toggle('now', k === i); });
    const next = Math.min(i + 1, roles.length - 1);
    const f = next === i ? 0 : Math.min((year - roles[i].year) / (roles[next].year - roles[i].year), 1);
    dot.style.left = x(year) + '%';
    dot.style.bottom = h(i) + (h(next) - h(i)) * f + '%';
    if (i === shown) return;
    shown = i;
    const r = roles[i];
    roleEl.querySelector('.c-when').textContent = r.from;
    roleEl.querySelector('.c-title').textContent = r.title;
    roleEl.querySelector('.c-org').textContent = r.org;
    roleEl.classList.remove('swap'); void roleEl.offsetWidth; roleEl.classList.add('swap'); // restart the slide-in
  };
  const finish = () => { cancelAnimationFrame(raf); show(roles.at(-1).year, roles.length - 1); climb.classList.add('done'); };
  finish();

  // Playhead: eases from role to role, landing on each one every HOP seconds.
  const LEAD = .5, HOP = 1.5;
  const ease = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  const play = force => {
    if (reduce && !force) return finish(); // with reduced motion it only runs when asked for (Replay, See my journey)
    cancelAnimationFrame(raf);
    climb.classList.add('instant'); // snap back to 2008 without animating the finished state away
    climb.classList.remove('done');
    shown = -1;
    show(roles[0].year, 0);
    void climb.offsetWidth;
    climb.classList.remove('instant');
    const t0 = performance.now();
    const frame = now => {
      const t = (now - t0) / 1000 - LEAD;
      if (t >= HOP * (roles.length - 1) + .3) return finish();
      const seg = Math.max(0, Math.min(Math.floor(t / HOP), roles.length - 2));
      const p = t < 0 ? 0 : ease(Math.min(t / HOP - seg, 1));
      const year = roles[seg].year + (roles[seg + 1].year - roles[seg].year) * p;
      show(year, p >= .999 ? seg + 1 : seg);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  };
  document.getElementById('climbReplay').addEventListener('click', () => play(true));
  let wait = 0, asked = false; // asked: opened via See my journey, so play even with reduced motion
  onEnter.journey = () => { const f = asked; asked = false; clearTimeout(wait); wait = setTimeout(() => play(f), 550); }; // start once the morph settles

  const warp = document.querySelector('.warp');
  const sweep = 'cubic-bezier(.7,0,.3,1)';
  document.getElementById('seeJourney').addEventListener('click', async e => {
    e.preventDefault();
    e.stopPropagation(); // handled here, not by the deck's link handler
    if (reduce) { asked = true; return goTo('journey'); }
    await warp.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], { duration: 450, easing: sweep, fill: 'forwards' }).finished;
    goTo('journey');
    await warp.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }], { duration: 550, easing: sweep, fill: 'forwards' }).finished;
  });
}

// open the screen named in the address (#journey ...), else home
go(Math.max(0, screens.findIndex(sc => '#' + sc.id === location.hash)));
