// The lock. Only the hero is in this page; the rest of the CV is fetched from /api/content once a visitor has signed in
// on this device in the last 14 days (Supabase Auth): with an email link, Google, or a passcode / invite link. Until then the placeholders
// stay as scrambled, blurred text, so there is nothing to uncover by editing the page.
(() => {
  const KEY = 'cv-session';
  const html = document.documentElement;
  const gate = document.getElementById('gate');
  const form = document.getElementById('gateForm');
  const email = document.getElementById('gateEmail');
  const send = document.getElementById('gateSend');
  const msg = document.getElementById('gateMsg');
  const INTRO = msg.textContent;
  const codeIn = document.getElementById('gateCodeIn'), codeGo = document.getElementById('gateCodeGo');
  let cfg, unlocked = false, guest = null; // guest: a passcode try's guest session, kept for further tries on this page

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const save = s => localStorage.setItem(KEY, JSON.stringify(s));
  const forget = () => localStorage.removeItem(KEY);
  const config = async () => cfg ||= await (await fetch('/api/config')).json();

  const say = (text, tone = '') => { msg.textContent = text; msg.dataset.tone = tone; };
  const prompt = (text = INTRO, tone = '') => {
    say(text, tone);
    if (!gate.open) gate.showModal();
    email.focus();
    captcha().catch(() => {}); // get the human check ready
  };

  // CAPTCHA (Supabase → Attack Protection): the email link and the passcode guest sign-in each need a fresh token.
  // Cloudflare Turnstile or hCaptcha, chosen by the site key in Vercel's CAPTCHA_SITE_KEY (Turnstile keys start with 0x).
  let checkP = null;
  const captcha = () => checkP ||= (async () => {
    const { captcha: key } = await config();
    if (!key) return null;
    const turnstile = key.startsWith('0x');
    await new Promise((ok, no) => document.head.append(Object.assign(document.createElement('script'), {
      src: turnstile ? 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit' : 'https://js.hcaptcha.com/1/api.js?render=explicit',
      async: true, onload: ok, onerror: no,
    })));
    const api = turnstile ? window.turnstile : window.hcaptcha, box = document.getElementById('gateCheck');
    let waiting = [];
    box.hidden = false;
    const id = api.render(box, { sitekey: key, theme: 'dark', callback: t => { waiting.forEach(w => w(t)); waiting = []; } });
    return { next: () => new Promise(ok => { const t = api.getResponse(id); if (t) ok(t); else waiting.push(ok); }), reset: () => api.reset(id) };
  })().catch(e => { checkP = null; throw e; });
  // the body field Supabase reads the token from, once the visitor has passed the check (waits for it if needed)
  const human = async () => {
    const c = await captcha().catch(() => { throw new Error('The human check couldn\'t load. Please reload the page.'); });
    if (!c) return {};
    let passed = false;
    setTimeout(() => { if (!passed) say('Please complete the check below.', 'warn'); }, 400);
    const token = await c.next();
    passed = true;
    setTimeout(c.reset, 0); // each token works once
    return { gotrue_meta_security: { captcha_token: token } };
  };
  const captchaFailed = async r => /captcha/i.test((await r.clone().json().catch(() => ({}))).msg || '');

  const session = (d, old = {}) => ({
    access_token: d.access_token,
    refresh_token: d.refresh_token || old.refresh_token,
    expires_at: Number(d.expires_at) || Math.floor(Date.now() / 1000) + Number(d.expires_in || 3600),
  });

  async function refresh(s) {
    const { url, anon } = await config();
    const r = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST', headers: { apikey: anon, 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh_token }),
    });
    if (!r.ok) return null;
    const next = session(await r.json(), s);
    save(next);
    return next;
  }

  // Fetch the locked CV and put it in the page: each [data-part] replaces the [data-slot] of the same name,
  // then the CV's own script runs. Returns 'ok', 'expired' or 'signin'.
  async function unlock() {
    if (unlocked) return 'ok';
    let s = load();
    if (!s?.access_token) return 'signin';
    if (s.expires_at - 60 < Date.now() / 1000) s = await refresh(s);
    if (!s) return forget(), 'signin';
    const api = new URLSearchParams(location.search).has('heatmap') ? '/api/content?review' : '/api/content'; // the owner reviewing isn't a visit
    let r = await fetch(api, { headers: { authorization: `Bearer ${s.access_token}` } });
    if (r.status === 401 && (s = await refresh(s))) r = await fetch(api, { headers: { authorization: `Bearer ${s.access_token}` } });
    if (r.status === 403) return forget(), 'expired';
    if (r.status >= 500) return 'error'; // the site's fault, not the visitor's: keep the sign-in
    if (!r.ok) return forget(), 'signin';
    if (unlocked) return 'ok'; // another tab's sign-in got here first
    unlocked = true;
    const data = await r.json();
    const doc = new DOMParser().parseFromString(data.html, 'text/html');
    doc.querySelectorAll('[data-part]').forEach(part =>
      document.querySelector(`[data-slot="${part.dataset.part}"]`)?.replaceWith(document.adoptNode(part)));
    window.CV = {
      asset: f => data.assets[f],
      access: data.access, // how much this visitor may see (api/content.js); approved visitors can send invites
      // for the activity log (content/app.js): the Supabase project and a current session token, refreshed when near expiry
      db: async () => {
        let t = load();
        if (t && t.expires_at - 60 < Date.now() / 1000) t = await refresh(t);
        return t && { ...(await config()), token: t.access_token };
      },
    };
    if (gate.open) gate.close();
    html.classList.remove('locked');
    const app = document.createElement('script');
    app.textContent = data.app;
    document.body.append(app);
    if (data.access && data.access.level !== 'full') wait(data.access);
    return 'ok';
  }

  // Home and Contact only, for now: show why on the cut pages, and ask every 15 seconds (and when the countdown ends)
  // whether the rest is open, which happens 15 minutes after the first sign-in or as soon as Kay approves
  function wait(a) {
    const notes = () => document.querySelectorAll('.wait-note');
    const show = () => {
      const left = a.level === 'preview' ? Math.max(0, Math.ceil((Date.parse(a.unlock_at) - Date.now()) / 1000)) : 0;
      const text = a.level === 'preview' ? `The full CV opens in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}, or as soon as Kay approves your access.`
        : a.level === 'ended' ? 'Your access to the full CV has ended. Kay can extend it.'
        : 'The rest of the CV opens once Kay approves your access.';
      notes().forEach(n => { n.textContent = text; });
      return left;
    };
    let asking = false;
    const ask = async () => {
      if (asking) return;
      asking = true;
      try {
        const { token } = await window.CV.db();
        const r = await fetch('/api/content?check', { headers: { authorization: `Bearer ${token}` } });
        if (r.ok) a = (await r.json()).access || a;
        if (a.level === 'full') return location.reload(); // the reload is part of this visit, so it doesn't use one up
      } catch { /* try again next time */ }
      asking = false;
    };
    setInterval(() => { if (show() === 0 && a.level === 'preview') ask(); }, 1000);
    setInterval(ask, 15000);
    show();
  }

  // Back from the email link: Supabase puts the new session (or why it failed) in the address's #fragment
  function fromLink() {
    const h = new URLSearchParams(location.hash.slice(1) || location.search.slice(1)); // Google errors can come back in ?query
    if (!h.has('access_token') && !h.has('error_code') && !h.has('error')) return '';
    history.replaceState(null, '', location.pathname);
    if (h.has('access_token')) { save(session(Object.fromEntries(h))); return ''; }
    return h.get('error_code') === 'otp_expired'
      ? 'That sign-in link has expired or was already used. Please sign in again.'
      : 'That sign-in didn\'t work. Please try again.';
  }

  async function start() {
    const linkError = fromLink();
    const invite = new URLSearchParams(location.hash.slice(1)).get('invite'); // an invite link: #invite=CODE
    if (invite) history.replaceState(null, '', location.pathname);
    const result = await unlock().catch(() => 'signin');
    if (invite && result !== 'ok') { // already in? then the invite is left unused
      prompt('Opening your invite…');
      codeIn.value = invite;
      return redeem();
    }
    if (result === 'expired') prompt('Your access on this device has ended. Please sign in again.', 'warn');
    else if (result === 'error') prompt('You\'re signed in, but the CV couldn\'t load just now. Please reload the page in a moment.', 'warn');
    else if (linkError) prompt(linkError, 'warn');
  }

  // Any click on the locked page asks for an email instead of doing what it would do
  document.addEventListener('click', e => {
    if (!html.classList.contains('locked') || gate.contains(e.target) || e.target.closest('#share')) return;
    e.preventDefault();
    e.stopPropagation();
    prompt();
  }, true);
  gate.addEventListener('click', e => { if (e.target === gate) gate.close(); }); // click on the backdrop

  // Share (top bar, for everyone): a visitor signed in with their own email or Google gets a link to pass on: a one-use invite
  // (README: create_invite) once Kay has approved them, else the plain address, so whoever opens it signs in and waits for approval too.
  // Not signed in, or in with a passcode: sign in first, so the link comes from their account.
  const shareBtn = document.getElementById('share'), shareMsg = document.getElementById('shareMsg');
  let shareTimer;
  const tell = (text, ms = 8000) => {
    shareMsg.textContent = text;
    shareMsg.hidden = false;
    clearTimeout(shareTimer);
    if (ms) shareTimer = setTimeout(() => { shareMsg.hidden = true; }, ms);
  };
  shareBtn.addEventListener('click', async () => {
    const s = load(), claims = s?.access_token && JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (!unlocked || !claims || claims.is_anonymous) return prompt('Sign in with your email or Google to get a link to share this CV.');
    shareBtn.disabled = true;
    tell('Making your link…', 0);
    try {
      let url = `${location.origin}/`, note = 'they sign in to see it';
      if (window.CV.access?.approved) {
        const d = await window.CV.db();
        const r = await fetch(`${d.url}/rest/v1/rpc/create_invite`, {
          method: 'POST', body: '{}', headers: { apikey: d.anon, authorization: `Bearer ${d.token}`, 'content-type': 'application/json' },
        });
        const code = r.ok ? await r.json() : null;
        if (!code) throw new Error(r.status === 400 ? 'You\'ve made the most invite links for today. Please try again tomorrow.' : 'Couldn\'t make a link just now.');
        url += `#invite=${code}`;
        note = 'it opens the full CV once, within 7 days';
      }
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'Kay Choon Yip — CV', url }).catch(() => {});
        tell(`Your link: ${url} (${note})`);
      } else {
        await navigator.clipboard.writeText(url).catch(() => {});
        tell(`Link copied: ${url} (${note})`);
      }
    } catch (e) { tell(e.message); }
    shareBtn.disabled = false;
  });
  document.getElementById('gateClose').addEventListener('click', () => gate.close());

  // Google sign-in through Supabase; it comes back with the session in the #fragment, like the email link
  document.getElementById('gateGoogle').addEventListener('click', async () => {
    say('Opening Google…');
    try {
      const { url } = await config();
      location.href = `${url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(location.origin + location.pathname)}`;
    } catch {
      say('No connection. Please try again.', 'warn');
    }
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const address = email.value.trim();
    if (!email.checkValidity() || !address) return say('Please enter a valid email address.', 'warn'), email.focus();
    send.disabled = true;
    say('Sending…');
    try {
      const { url, anon } = await config();
      const back = encodeURIComponent(location.origin + location.pathname);
      const check = await human();
      say('Sending…');
      const r = await fetch(`${url}/auth/v1/otp?redirect_to=${back}`, {
        method: 'POST', headers: { apikey: anon, 'content-type': 'application/json' },
        body: JSON.stringify({ email: address, create_user: true, ...check }),
      });
      if (await captchaFailed(r)) say('The human check didn\'t go through. Please try again.', 'warn');
      else if (r.status === 429) {
        // Supabase says "...you can only request this after 27 seconds" for the per-email interval; no number means the hourly cap
        const wait = ((await r.json().catch(() => ({}))).msg || '').match(/(\d+) seconds?/)?.[1];
        say(wait ? `A link was just sent. You can ask for another in ${wait} seconds.` : 'Too many links were sent in the last hour. Please try again later.', 'warn');
      }
      else if (!r.ok) { // say why, in Supabase's words when it isn't one we know
        const why = (b => b.msg || b.error_description || b.message || '')(await r.json().catch(() => ({})));
        say(/sending|smtp|mail/i.test(why) || r.status >= 500 ? 'The sign-in email couldn\'t be sent just now. Please continue with Google, or try again later.'
          : /signups? not allowed|signup.*disabled/i.test(why) ? 'New sign-ins by email are turned off at the moment. Please continue with Google.'
          : /invalid|format/i.test(why) ? 'That email address doesn\'t look right. Please check it and try again.'
          : `That didn't go through${why ? ` (${why})` : ''}. Please try again.`, 'warn');
      }
      else {
        say(`Sent. Open the link in the email to ${address} on this device, and the full CV appears here.`, 'ok');
        send.textContent = 'Send again';
      }
    } catch (e) {
      say(e.message === 'Failed to fetch' || !e.message ? 'No connection. Please try again.' : e.message, 'warn');
    }
    send.disabled = false;
  });

  // Passcode: a guest session (Supabase anonymous sign-in) trades the code for access (README: redeem_code)
  const CODE_SAYS = {
    invalid: 'That passcode isn\'t right. Check it and try again.',
    'used up': 'That passcode has already been used as many times as it allows.',
    expired: 'That passcode has expired.',
    'too many': 'Too many wrong tries. Please wait an hour and try again.',
  };
  async function redeem() {
    const code = codeIn.value.trim();
    if (!code) return codeIn.focus();
    codeGo.disabled = true;
    say('Checking…');
    try {
      const { url, anon } = await config();
      if (!guest) {
        const check = await human();
        say('Checking…');
        const r = await fetch(`${url}/auth/v1/signup`, { method: 'POST', headers: { apikey: anon, 'content-type': 'application/json' }, body: JSON.stringify(check) });
        if (await captchaFailed(r)) throw new Error('The human check didn\'t go through. Please try again.');
        if (!r.ok) throw new Error(r.status === 429 ? 'Too many tries from this network. Please try again later.' : 'Passcodes aren\'t available right now.');
        guest = session(await r.json());
      }
      const r = await fetch(`${url}/rest/v1/rpc/redeem_code`, {
        method: 'POST', body: JSON.stringify({ p_code: code }),
        headers: { apikey: anon, authorization: `Bearer ${guest.access_token}`, 'content-type': 'application/json' },
      });
      const said = r.ok ? await r.json() : 'error';
      if (said !== 'ok') throw new Error(CODE_SAYS[said] || 'That didn\'t go through. Please try again.');
      save(guest);
      guest = null;
      const result = await unlock();
      if (result !== 'ok') throw new Error('That passcode worked, but the CV couldn\'t load just now. Please reload the page.');
    } catch (e) {
      say(e.message === 'Failed to fetch' ? 'No connection. Please try again.' : e.message, 'warn');
      codeIn.focus();
    }
    codeGo.disabled = false;
  }
  codeGo.addEventListener('click', redeem);
  codeIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); redeem(); } }); // not the email form's submit

  // Opening the link in a new tab unlocks this one too; opening it in this tab may only change the #fragment
  addEventListener('storage', e => { if (e.key === KEY && e.newValue) unlock().catch(() => {}); });
  addEventListener('hashchange', () => { if (!unlocked) start(); });

  // Hide the Google button only when Supabase says Google sign-in is off (it would lead to an error page)
  config().then(({ url, anon }) => fetch(`${url}/auth/v1/settings`, { headers: { apikey: anon } }))
    .then(r => r.json()).then(s => {
      console.info('Supabase sign-in providers:', s.external);
      document.getElementById('gateSocial').hidden = s.external?.google === false;
    }).catch(e => console.warn('Could not read Supabase sign-in settings:', e));

  start();
})();
