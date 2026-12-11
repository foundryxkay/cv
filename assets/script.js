document.documentElement.classList.add('js');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.getElementById('year').textContent = new Date().getFullYear();

// Scroll progress bar
const bar = document.getElementById('progress');
const onScroll = () => {
  const max = document.documentElement.scrollHeight - innerHeight;
  bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
};
addEventListener('scroll', onScroll, { passive: true });
onScroll();

// Reveal on scroll + count-up numbers
const countUp = el => {
  const end = +el.dataset.count, t0 = performance.now(), dur = 1400;
  const tick = t => {
    const p = Math.min((t - t0) / dur, 1);
    el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3))).toLocaleString();
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
const io = new IntersectionObserver(entries => entries.forEach(e => {
  if (!e.isIntersecting) return;
  e.target.classList.add('in');
  if (!reduce) e.target.querySelectorAll('[data-count]').forEach(countUp);
  io.unobserve(e.target);
}), { threshold: 0.12 });
document.querySelectorAll('.reveal').forEach(el => io.observe(el));

// Highlight current section in nav
const links = [...document.querySelectorAll('.nav nav a[href^="#"]')];
const spy = new IntersectionObserver(entries => entries.forEach(e => {
  if (e.isIntersecting) links.forEach(a => a.classList.toggle('active', a.hash === '#' + e.target.id));
}), { rootMargin: '-45% 0px -50% 0px' });
document.querySelectorAll('main section[id]').forEach(s => spy.observe(s));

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
  intro.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => {
    intro.close();
    document.querySelector(b.dataset.goto).scrollIntoView();
  }));
}

// Career climb: replays the timeline below as a rising staircase, one step per role, read from the timeline itself.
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
  const play = () => {
    if (reduce) return finish();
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
  document.getElementById('climbReplay').addEventListener('click', play);

  const warp = document.querySelector('.warp');
  const sweep = 'cubic-bezier(.7,0,.3,1)';
  document.getElementById('seeJourney').addEventListener('click', async e => {
    e.preventDefault();
    const jump = () => document.getElementById('experience').scrollIntoView({ behavior: 'instant' });
    if (reduce) return jump(); // no sweep or climb animation under reduced motion
    await warp.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], { duration: 450, easing: sweep, fill: 'forwards' }).finished;
    jump();
    await warp.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }], { duration: 550, easing: sweep, fill: 'forwards' }).finished;
    play();
  });
}
