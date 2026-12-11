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

// Intro player: plays each .scene in turn, speaks its data-say with the browser's voice, captions it.
// A scene moves on when the voice finishes; a timer from the word count is the fallback when muted or when speech never reports its end.
{
  const intro = document.getElementById('intro');
  const scenes = [...intro.querySelectorAll('.scene')];
  const cap = intro.querySelector('.cap');
  const bars = intro.querySelector('.bars');
  const pauseBtn = document.getElementById('iPause');
  const muteBtn = document.getElementById('iMute');
  const synth = window.speechSynthesis;
  const icons = {
    pause: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>'
  };
  let at = 0, left = 0, spent = 0, est = 1, run = 0, paused = false, muted = !synth, timer = null;
  bars.innerHTML = scenes.map(() => '<i><b></b></i>').join('');
  const fills = [...bars.querySelectorAll('b')];
  if (!synth) muteBtn.hidden = true;

  const voice = () => {
    const en = synth.getVoices().filter(v => /^en/i.test(v.lang));
    return en.find(v => /natural|neural|premium|enhanced/i.test(v.name)) || en.find(v => /google/i.test(v.name)) || en[0] || null;
  };
  const speak = text => {
    const id = run, u = new SpeechSynthesisUtterance(text);
    u.voice = voice();
    u.onend = () => { if (id === run) left = Math.min(left, 700); }; // stale utterances (cancelled) are ignored
    synth.speak(u);
  };
  const go = n => {
    at = n; run++; spent = 0; paused = false;
    pauseBtn.innerHTML = icons.pause; pauseBtn.setAttribute('aria-label', 'Pause');
    if (synth) synth.cancel();
    scenes.forEach((s, k) => s.classList.toggle('on', k === n));
    fills.forEach((f, k) => f.style.width = k < n ? '100%' : '0');
    const say = scenes[n].dataset.say;
    cap.textContent = say;
    est = say.split(/\s+/).length / 2.6 * 1000;
    left = muted ? est + 900 : est * 2 + 3000;
    if (!muted) speak(say);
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
    clearInterval(timer); timer = null; run++;
    if (synth) synth.cancel();
    scenes.forEach(s => s.classList.remove('on'));
    document.documentElement.classList.remove('lock');
  });
  document.getElementById('iClose').addEventListener('click', () => intro.close());
  intro.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); intro.close(); } }); // Chrome may skip its own Esc-close after long inactivity
  document.getElementById('iReplay').addEventListener('click', start);
  pauseBtn.addEventListener('click', () => {
    if (!timer) return start(); // finished: play again
    if (paused) return go(at); // resume replays the current scene: pause/resume in speech engines is unreliable
    paused = true; run++;
    if (synth) synth.cancel();
    pauseBtn.innerHTML = icons.play; pauseBtn.setAttribute('aria-label', 'Resume');
  });
  muteBtn.addEventListener('click', () => {
    muted = !muted;
    muteBtn.setAttribute('aria-pressed', muted);
    muteBtn.setAttribute('aria-label', muted ? 'Unmute voiceover' : 'Mute voiceover');
    if (muted) { run++; synth.cancel(); left = Math.max(est - spent, 0) + 900; }
    else if (timer) go(at);
  });
  intro.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => {
    intro.close();
    document.querySelector(b.dataset.goto).scrollIntoView();
  }));
}
