// The owner's review of the activity log (cv_events in Supabase). It uses the sign-in from the CV page on this browser;
// the table's rules return rows only when that sign-in is the owner's email (README), so this page shows nothing to anyone else.
(async () => {
  const $ = id => document.getElementById(id);
  const msg = text => { $('msg').hidden = false; $('msg').textContent = text; };
  const cfg = await (await fetch('/api/config')).json();
  let s = JSON.parse(localStorage.getItem('cv-session') || 'null');
  if (s && s.expires_at - 60 < Date.now() / 1000) {
    const r = await fetch(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST', headers: { apikey: cfg.anon, 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token }),
    });
    s = r.ok ? await r.json() : null;
    if (s) localStorage.setItem('cv-session', JSON.stringify({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at }));
  }
  if (!s) { $('who').textContent = 'Not signed in.'; return msg('Sign in on the CV page (the home page of this site) with your owner email, then come back here.'); }
  const me = JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email;
  $('who').textContent = `Signed in as ${me}`;

  const rest = async (path, opts = {}) => {
    const r = await fetch(`${cfg.url}/rest/v1/${path}`, { ...opts, headers: { apikey: cfg.anon, authorization: `Bearer ${s.access_token}`, 'content-type': 'application/json', ...opts.headers } });
    const text = await r.text(), d = text ? JSON.parse(text) : null; // adding a row answers with an empty body
    if (!r.ok) throw new Error(d?.message || r.status);
    return d;
  };
  const get = q => rest(`cv_events?${q}`);

  // Passcodes: make one, copy its link, or end it now (anyone already in through it loses access too)
  const codeLink = c => `${location.origin}/#invite=${encodeURIComponent(c)}`;
  const day = d => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const randomCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
  const resetForm = () => {
    $('cCode').value = randomCode();
    $('cExp').value = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  };
  const loadCodes = async () => {
    if (await rest('rpc/is_owner', { method: 'POST', body: '{}' }).catch(() => null) === false) return; // only the owner manages passcodes
    let codes;
    try { codes = await rest('cv_codes?select=*&order=created_at.desc'); }
    catch (e) { $('codes').hidden = false; $('codeForm').hidden = true; return ($('codeMsg').textContent = `Passcodes aren't set up yet (${e.message}). Run the passcode SQL in the README.`); }
    $('codes').hidden = false;
    const t = $('codeList'); t.replaceChildren();
    const hr = t.createTHead().insertRow();
    ['Code', 'Note', 'Used', 'Expires', 'Made by', '', ''].forEach(h => { const th = document.createElement('th'); th.textContent = h; hr.append(th); });
    const tb = t.createTBody();
    codes.forEach(c => {
      const tr = tb.insertRow(), live = new Date(c.expires_at) > new Date() && c.uses < c.max_uses;
      [c.code, c.note, `${c.uses} / ${c.max_uses}`, day(c.expires_at), c.created_by].forEach(v => { tr.insertCell().textContent = v ?? ''; });
      tr.insertCell().append(Object.assign(document.createElement('span'), { className: live ? 'tag new' : 'tag off', textContent: live ? 'active' : new Date(c.expires_at) <= new Date() ? 'expired' : 'used up' }));
      const act = tr.insertCell();
      const copy = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Copy link' });
      copy.addEventListener('click', async () => { await navigator.clipboard.writeText(codeLink(c.code)).catch(() => {}); copy.textContent = 'Copied'; });
      act.append(copy);
      if (new Date(c.expires_at) > new Date()) {
        const end = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Expire now' });
        end.addEventListener('click', async () => {
          if (!confirm(`End passcode ${c.code} now? Anyone who got in with it loses access too.`)) return;
          await rest(`cv_codes?code=eq.${encodeURIComponent(c.code)}`, { method: 'PATCH', body: JSON.stringify({ expires_at: new Date().toISOString() }) }).catch(e => alert(e.message));
          loadCodes();
        });
        act.append(' ', end);
      }
    });
  };
  $('codeForm').addEventListener('submit', async e => {
    e.preventDefault();
    const code = $('cCode').value.trim().toUpperCase();
    try {
      await rest('cv_codes', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({
        code, max_uses: +$('cUses').value, expires_at: new Date(`${$('cExp').value}T23:59:59`).toISOString(), note: $('cNote').value.trim() || null,
      }) });
      await navigator.clipboard.writeText(codeLink(code)).catch(() => {});
      $('codeMsg').textContent = `Added ${code}. Its invite link is copied: ${codeLink(code)}`;
      $('cNote').value = '';
      resetForm();
      loadCodes();
    } catch (err) { $('codeMsg').textContent = /duplicate/.test(err.message) ? 'That code already exists. Pick another.' : `Couldn't add it: ${err.message}`; }
  });
  resetForm();
  loadCodes();
  let all;
  try {
    const [visits, views, clicks, redeemed] = await Promise.all([
      get('select=at,user_id,email,signin,method,device,country,city&kind=eq.visit&order=at.desc&limit=5000'),
      get('select=at,user_id,email,screen,ms&kind=eq.view&limit=50000'),
      get('select=user_id,email,screen,target&kind=eq.click&limit=50000'),
      rest('cv_redemptions?select=user_id,code').catch(() => []), // passcodes may not be set up yet
    ]);
    // passcode guests have no email: name them by their passcode
    const byCode = new Map(redeemed.map(r => [r.user_id, r.code]));
    [visits, views, clicks].flat().forEach(r => { r.email ||= byCode.has(r.user_id) ? `Passcode ${byCode.get(r.user_id)}` : 'Guest'; });
    all = { visits, views, clicks };
  } catch (e) {
    return msg(`Couldn't read the activity log: ${e.message}. If it says the table doesn't exist, run the SQL in the README.`);
  }
  if (!all.visits.length && !all.views.length) return msg('Nothing recorded yet, or this sign-in isn\'t the owner email named in the table\'s rules (README).');

  const cell = (tr, text, cls) => { const td = tr.insertCell(); td.textContent = text ?? ''; if (cls) td.className = cls; return td; };
  const head = (t, cols) => { t.replaceChildren(); const tr = t.createTHead().insertRow(); cols.forEach(c => { const th = document.createElement('th'); th.textContent = c.replace('#', ''); if (c.startsWith('#')) th.className = 'num'; tr.append(th); }); return t.createTBody(); };
  const when = d => new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const dur = ms => { const m = Math.round(ms / 60000); return ms < 60000 ? `${Math.round(ms / 1000)}s` : m < 60 ? `${m} min` : `${(m / 60).toFixed(1)} h`; };
  const SCREENS = { home: 'Home', about: 'Personal insights', journey: 'Journey', skills: 'Skills', contact: 'Contact' };

  const render = () => {
    const keep = r => !($('hideMe').checked && r.email === me);
    const visits = all.visits.filter(keep), views = all.views.filter(keep), clicks = all.clicks.filter(keep);
    const people = new Map();
    const person = e => people.get(e) || people.set(e, { email: e, visits: 0, signins: 0, first: null, last: null, ms: 0, screens: {} }).get(e);
    visits.forEach(v => { const p = person(v.email); p.visits++; if (v.signin) p.signins++; p.first = v.at; p.last ||= v.at; }); // newest first
    views.forEach(v => { const p = person(v.email); p.ms += v.ms; p.screens[v.screen] = (p.screens[v.screen] || 0) + v.ms; });
    const totalMs = views.reduce((t, v) => t + v.ms, 0);

    const tiles = [[people.size, 'people'], [visits.length, 'visits'], [visits.filter(v => v.signin).length, 'new sign-ins'], [dur(totalMs), 'time spent in total'], [clicks.length, 'clicks']];
    $('tiles').replaceChildren(...tiles.map(([n, l]) => {
      const d = document.createElement('div');
      d.append(Object.assign(document.createElement('b'), { textContent: n }), Object.assign(document.createElement('span'), { textContent: l }));
      return d;
    }));

    let tb = head($('people'), ['Email', '#Visits', '#Sign-ins', 'First seen', 'Last seen', '#Time spent', 'Most time on']);
    [...people.values()].sort((a, b) => (b.last || '').localeCompare(a.last || '')).forEach(p => {
      const tr = tb.insertRow(), top = Object.entries(p.screens).sort((a, b) => b[1] - a[1])[0];
      cell(tr, p.email); cell(tr, p.visits, 'num'); cell(tr, p.signins, 'num'); cell(tr, p.first && when(p.first)); cell(tr, p.last && when(p.last));
      cell(tr, dur(p.ms), 'num'); cell(tr, top && SCREENS[top[0]]);
    });

    tb = head($('visits'), ['When', 'Email', 'Type', 'With', 'Device', 'Place']);
    visits.forEach(v => {
      const tr = tb.insertRow();
      cell(tr, when(v.at)); cell(tr, v.email);
      cell(tr, '').append(Object.assign(document.createElement('span'), { className: v.signin ? 'tag new' : 'tag', textContent: v.signin ? 'new sign-in' : 'return visit' }));
      cell(tr, { google: 'Google', email: 'Email link', passcode: 'Passcode' }[v.method] || v.method); cell(tr, v.device); cell(tr, [v.city, v.country].filter(Boolean).join(', '));
    });

    const per = Object.keys(SCREENS).map(k => { const vs = views.filter(v => v.screen === k), t = vs.reduce((a, v) => a + v.ms, 0); return [k, t, vs.length ? t / vs.length : 0]; });
    const max = Math.max(1, ...per.map(p => p[1]));
    $('screens').replaceChildren(...per.map(([k, t, avg]) => {
      const d = document.createElement('div');
      d.append(SCREENS[k], Object.assign(document.createElement('i'), { style: `width: ${(t / max * 100).toFixed(1)}%` }), Object.assign(document.createElement('em'), { textContent: `${dur(t)} · avg ${dur(avg)}` }));
      return d;
    }));

    const counts = new Map();
    const PLACES = { ...SCREENS, controls: 'Menu & pager', other: 'Pop-ups' };
    clicks.forEach(c => { const k = `${PLACES[c.screen] || c.screen}\u0000${c.target || '(empty space)'}`; counts.set(k, (counts.get(k) || 0) + 1); });
    tb = head($('clicks'), ['Screen', 'What', '#Clicks']);
    [...counts].sort((a, b) => b[1] - a[1]).slice(0, 25).forEach(([k, n]) => { const [sc, t] = k.split('\u0000'); const tr = tb.insertRow(); cell(tr, sc); cell(tr, t); cell(tr, n, 'num'); });
    $('out').hidden = false;
  };
  $('hideMe').addEventListener('change', render);
  render();
})();
