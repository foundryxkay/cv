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

// "See my journey": a full-screen panel sweeps up, the page jumps to Experience behind it,
// the panel sweeps away, then the career timelapse plays.
{
  const link = document.getElementById('seeJourney');
  const warp = document.querySelector('.warp');
  const vid = document.getElementById('timelapse');
  const ease = 'cubic-bezier(.7,0,.3,1)';
  link.addEventListener('click', async e => {
    e.preventDefault();
    const jump = () => document.getElementById('experience').scrollIntoView({ behavior: 'instant' });
    if (reduce) return jump(); // no sweep and no autoplay under reduced motion
    await warp.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], { duration: 450, easing: ease, fill: 'forwards' }).finished;
    jump();
    await warp.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }], { duration: 550, easing: ease, fill: 'forwards' }).finished;
    vid.currentTime = 0;
    vid.play().catch(() => {});
  });
}
