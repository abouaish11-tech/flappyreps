/* Flappy Reps — payment gate (Polar, no backend).
   LIVE as of 2026-09-23 — the Polar org is approved, Stripe payouts connected, identity
   verified. Two tiers as of 2026-09-24: a $1.99 one-time 24-hour Day Pass and the original
   $4.99/month Pro subscription. `?paywall=0` still previews the game with the gate off for
   one visit.

   How it works: both products share one checkout link (checkoutUrl below) — Polar's hosted
   checkout page lets the buyer pick there. Tapping a plan box opens it with that plan
   preselected (?product_id=); the big button opens it on the default plan. Each has its own License Keys benefit; the Day Pass benefit is
   configured on Polar's side to expire 24 hours after activation, the Pro one doesn't expire
   on its own (Polar revokes it if the subscription lapses instead). The buyer sees their
   license key on Polar's confirmation page and pastes it in here, or looks it up anytime at
   the customer portal (portalUrl below) by email. Keys are verified with Polar's public
   Customer Portal API (activate/validate, no auth needed — safe to call from the browser).
   Because a key from either tier validates the same way here, revalidateDays is kept at 0
   (re-check on every page load) so a Day Pass actually re-locks within a day of expiring
   instead of coasting on the old 3-day/7-day cadence that was tuned for monthly billing only.
*/
window.Paywall = (() => {
  'use strict';

  const PAYWALL = {
    enabled: true,                        // master switch — live; ?paywall=0 previews it off
    provider: 'polar',
    checkoutUrl: 'https://buy.polar.sh/polar_cl_Cl9es93tWu4SeXlSCug0WRLW55Y3w7CLEBn6F2MFf4U',
    portalUrl: 'https://polar.sh/flappy-reps/portal', // "forgot your key?" — customers look it up by email
    orgId: 'e4541c72-92a0-438a-97bc-f78a40cbc191',     // Polar organization id ("Flappy Reps")
    tiers: [
      { name: 'Day Pass', price: { usd: '$1.99', eur: '€1.99', gbp: '£1.99', cad: 'C$2.99', inr: '₹60' }, note: '24 hours', productId: '2778d57c-87c5-4157-88ff-6f6965919b00' },
      { name: 'Monthly', price: { usd: '$4.99', eur: '€4.99', gbp: '£4.99', cad: 'C$6.99', inr: '₹139' }, note: 'per month', badge: '2 DAYS FREE', productId: '5a037755-d0a1-499a-821f-bcf637ebb3c4' },
      { name: 'Lifetime', price: { usd: '$29.99', eur: '€29.99', gbp: '£29.99', cad: 'C$39.99', inr: '₹699' }, note: 'pay once, forever', productId: 'f7dbb931-d5da-4b2c-ae20-d346d391cb9b' },   // one-time; grants the Pro license key (never expires)
    ],
    gate: 'all',                          // 'runs' | 'modes' | 'all' — 'all' since 2026-12-19: no free runs
    freeRuns: 1,                          // per day, when gate is 'runs'
    freeModes: ['pushup'],                // always free, when gate is 'modes'
    revalidateDays: 0,                    // re-check with Polar on every page load
    graceDays: 2,                         // keep working offline this long after the last good check
    // A/B test "ab1" (since 2026-12-30): half the browsers, picked at random and remembered, get freeRuns a day
    // before the paywall (group b), the rest meet it on the first Play (group a = `gate`). To end it, set on: false
    // and put the winner in `gate`. ?ab=a / ?ab=b previews a group for one visit without counting it.
    ab: { on: true, key: 'pushup-bird-ab1' },
  };

  const LS_KEY = 'pushup-bird-license';
  const STARTS_KEY = 'pushup-bird-starts';
  const API = 'https://api.polar.sh/v1/customer-portal/license-keys';
  const qs = new URLSearchParams(location.search);
  const forced = qs.get('paywall');
  const enabled = () => (forced === '1' ? true : forced === '0' ? false : PAYWALL.enabled);

  // ---------- currency ----------
  // Since 2027-01-02 each Polar product has USD, EUR, GBP, CAD and INR prices and its checkout picks one from the buyer's country.
  // The boxes show the same one, guessed from the device's time zone (no lookup, nothing sent). Keep `price` in step with
  // Polar. ?cur=usd|eur|gbp|cad|inr previews one.
  const EURO_ZONES = ('Europe/Amsterdam Europe/Athens Europe/Berlin Europe/Bratislava Europe/Brussels Europe/Dublin Europe/Helsinki Europe/Lisbon ' +
    'Europe/Ljubljana Europe/Luxembourg Europe/Madrid Europe/Malta Europe/Mariehamn Europe/Paris Europe/Riga Europe/Rome Europe/Sofia Europe/Tallinn ' +
    'Europe/Vienna Europe/Vilnius Europe/Zagreb Europe/Nicosia Asia/Nicosia Africa/Ceuta Atlantic/Azores Atlantic/Canary Atlantic/Madeira').split(' ');
  const CANADA_ZONES = ('America/Toronto America/Vancouver America/Edmonton America/Winnipeg America/Halifax America/Regina America/St_Johns America/Montreal ' +
    'America/Moncton America/Glace_Bay America/Goose_Bay America/Swift_Current America/Whitehorse America/Yellowknife America/Iqaluit America/Thunder_Bay ' +
    'America/Nipigon America/Rainy_River America/Atikokan America/Dawson America/Dawson_Creek America/Fort_Nelson America/Creston America/Inuvik ' +
    'America/Cambridge_Bay America/Rankin_Inlet America/Resolute America/Pangnirtung America/Blanc-Sablon America/Coral_Harbour').split(' ');
  const currency = (() => {
    if (/^(usd|eur|gbp|cad|inr)$/.test(qs.get('cur') || '')) return qs.get('cur');
    try {
      const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return z === 'Europe/London' ? 'gbp' : EURO_ZONES.includes(z) ? 'eur' : CANADA_ZONES.includes(z) ? 'cad' : /^Asia\/(Kolkata|Calcutta)$/.test(z) ? 'inr' : 'usd';
    } catch { return 'usd'; }
  })();

  // ---------- storage ----------
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  let lic = load(LS_KEY, null);           // { key, instanceId, validatedAt, status }
  const today = () => new Date().toISOString().slice(0, 10);
  const starts = () => { const s = load(STARTS_KEY, { date: today(), count: 0 }); return s.date === today() ? s : { date: today(), count: 0 }; };

  // ---------- A/B test ----------
  // group: 'a' | 'b', or null when this visit isn't part of the test (test off, gate forced by URL, storage blocked).
  const abForced = /^[ab]$/.test(qs.get('ab') || '') ? qs.get('ab') : null;
  const group = (() => {
    if (abForced) return abForced;
    if (!PAYWALL.ab.on || !PAYWALL.enabled || forced !== null) return null;
    try {
      let g = localStorage.getItem(PAYWALL.ab.key);
      if (g !== 'a' && g !== 'b') { g = Math.random() < 0.5 ? 'a' : 'b'; localStorage.setItem(PAYWALL.ab.key, g); }
      return localStorage.getItem(PAYWALL.ab.key) === g ? g : null;
    } catch { return null; }
  })();
  const gate = () => (group === 'b' ? 'runs' : PAYWALL.gate);
  const abSent = {};                      // each step is counted once per page load
  function abTrack(step) {
    if (!group || abForced || abSent[step]) return;
    abSent[step] = true;
    try { if (window.FRAnalytics) FRAnalytics.ab(group, step); } catch { /* never block the game */ }
  }

  // Steps the game reports (script.js): camera, nocam (blocked), notrack (camera on, tracker failed), seen, finish, again. "again" = pressed Play after having played a game.
  const PLAYED_KEY = PAYWALL.ab.key + '-played';
  function step(name) { if (enabled() && !unlocked()) abTrack(name); }
  function pressedPlay() { try { if (localStorage.getItem(PLAYED_KEY)) step('again'); } catch { /* storage blocked */ } }

  // ---------- entitlement ----------
  function unlocked() {
    if (!lic || !lic.key || lic.status !== 'active') return false;
    const age = (Date.now() - (lic.validatedAt || 0)) / 86400000;
    return age <= PAYWALL.graceDays;
  }
  function needsRevalidation() {
    return lic && lic.key && (Date.now() - (lic.validatedAt || 0)) / 86400000 > PAYWALL.revalidateDays;
  }
  function canPlay(mode) {
    if (!enabled() || unlocked()) return true;
    abTrack('try');
    if (gate() === 'modes') return PAYWALL.freeModes.includes(mode);
    if (gate() === 'runs') return starts().count < PAYWALL.freeRuns;
    return false;
  }
  function isProMode(mode) { return enabled() && !unlocked() && gate() === 'modes' && !PAYWALL.freeModes.includes(mode); }
  function noteStart() {
    if (!enabled()) return;
    if (!unlocked()) { abTrack('play'); if (group && !abForced) try { localStorage.setItem(PLAYED_KEY, '1'); } catch { /* storage blocked */ } }
    const s = starts(); s.count += 1; try { save(STARTS_KEY, s); } catch { /* storage full or blocked */ }
  }
  function runsLeft() { return Math.max(0, PAYWALL.freeRuns - starts().count); }

  // ---------- license API (Polar's public customer-portal endpoints, safe to call from the browser) ----------
  async function post(path, body) {
    const res = await fetch(`${API}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, json };
  }
  function deviceName() {
    let id = localStorage.getItem('pushup-bird-device');
    if (!id) { id = 'web-' + Math.random().toString(36).slice(2, 10); localStorage.setItem('pushup-bird-device', id); }
    return id;
  }
  // A 200 response already means "valid, granted, belongs to this org" (org_id is in the
  // request); Polar returns 404 for anything revoked, disabled, expired, or unrecognised.
  async function activate(key) {
    key = String(key || '').trim();
    if (!key) return { ok: false, error: 'Enter your license key.' };
    let r = await post('activate', { key, organization_id: PAYWALL.orgId, label: deviceName() });
    if (r.ok) {
      lic = { key, activationId: r.json.id, customer: r.json.license_key?.customer_id || null, validatedAt: Date.now(), status: 'active' };
      save(LS_KEY, lic); linkPlayer(); return { ok: true };
    }
    // Already activated on another device (activation limit) or no limit set: fall back to a plain validation.
    r = await post('validate', { key, organization_id: PAYWALL.orgId });
    if (r.ok) {
      lic = { key, activationId: null, customer: r.json.customer_id || null, validatedAt: Date.now(), status: 'active' };
      save(LS_KEY, lic); linkPlayer(); return { ok: true };
    }
    const msg = r.status === 404 ? 'That key is not valid for Flappy Reps.'
              : r.status === 403 ? 'That key is revoked, expired, or already in use.'
              : 'Could not verify that key right now — try again in a moment.';
    return { ok: false, error: msg };
  }
  // Tells analytics which (anonymous) player this paying customer is, for the owner's dashboard.
  function linkPlayer() { try { if (lic && lic.customer && window.FRAnalytics) FRAnalytics.paidLink(lic.customer); } catch { /* ignore */ } }
  async function revalidate() {
    if (!lic || !lic.key) return;
    try {
      const body = { key: lic.key, organization_id: PAYWALL.orgId };
      if (lic.activationId) body.activation_id = lic.activationId;
      const r = await post('validate', body);
      if (r.ok) { lic.validatedAt = Date.now(); lic.status = 'active'; lic.customer = r.json.customer_id || lic.customer || null; linkPlayer(); }
      else if (r.status === 404 || r.status === 403) { lic.status = 'revoked'; }
      // any other status (network hiccup, 5xx): leave lic.validatedAt alone, grace period covers it
      save(LS_KEY, lic);
    } catch { /* offline: keep working within the grace period */ }
    render();
  }
  function forget() { lic = null; localStorage.removeItem(LS_KEY); render(); }

  // ---------- checkout ----------
  // With a plan, Polar's page opens with it already selected (the buyer can still switch there).
  function openCheckout(productId) {
    if (!PAYWALL.checkoutUrl) { setMsg('Checkout is not configured yet.'); return; }
    try { if (window.FRAnalytics) FRAnalytics.checkoutOpen(); } catch { /* never block the checkout */ }
    abTrack('buy');
    window.open(PAYWALL.checkoutUrl + (productId ? '?product_id=' + productId : ''), '_blank', 'noopener');
  }

  // ---------- UI ----------
  let el = {};
  function setMsg(text, ok) { if (el.msg) { el.msg.textContent = text || ''; el.msg.className = 'pw-msg ' + (ok ? 'ok' : ''); } }
  function render() {
    if (!el.root) return;
    const u = unlocked();
    el.root.classList.toggle('unlocked', u);
    el.status.textContent = u ? 'PRO UNLOCKED ✓' : '';
    el.title.textContent = u ? 'YOU\'RE PRO' : 'UNLOCK FLAPPY REPS';
    const why = gate() === 'runs' ? (runsLeft() ? 'You get one free game a day.' : 'That was today\'s free game. Unlock to keep playing, or come back tomorrow.')
              : gate() === 'modes' ? 'Push-ups are free. Squats and plank are Pro.'
              : 'Unlock Flappy Reps to play.';
    el.why.textContent = u ? 'Thanks for supporting the game.' : why;
    el.buy.hidden = u; el.keyRow.hidden = u; el.forget.hidden = !u;
    el.close.hidden = false;              // always closable: back to the menu, still can't play
  }
  function show(reason) {
    if (!el.root) return;
    if (window.FRAnalytics) FRAnalytics.paywallShown();
    if (!unlocked()) abTrack('paywall');
    render();
    setMsg(reason || '');
    el.root.hidden = false;
  }
  function hide() { if (el.root) el.root.hidden = true; }

  function mount() {
    if (enabled() && !(lic && lic.key)) abTrack('visit'); // buyers are left out of the test
    el.root = document.getElementById('paywall');
    if (!el.root) return;
    el.title = el.root.querySelector('.pw-title');
    el.why = el.root.querySelector('.pw-why');
    el.status = el.root.querySelector('.pw-status');
    const tiersEl = el.root.querySelector('.pw-tiers');
    if (tiersEl) tiersEl.classList.add(currency);   // .cad has smaller figures
    if (tiersEl) {                        // one box per plan; a badge (the Monthly trial) sits on top of its box
      tiersEl.textContent = '';
      for (const t of PAYWALL.tiers) {
        const box = document.createElement('button'); box.type = 'button'; box.className = 'pw-tier' + (t.badge ? ' has-badge' : '');
        if (t.badge) { const bd = document.createElement('i'); bd.textContent = t.badge; box.appendChild(bd); }
        for (const [tag, txt] of [['em', t.name], ['b', t.price[currency]], ['span', t.note]]) { const n = document.createElement(tag); n.textContent = txt; box.appendChild(n); }
        box.addEventListener('click', () => openCheckout(t.productId));
        tiersEl.appendChild(box);
      }
    }
    el.buy = document.getElementById('pw-buy');
    el.keyRow = el.root.querySelector('.pw-keyrow');
    el.key = document.getElementById('pw-key');
    el.apply = document.getElementById('pw-apply');
    el.msg = el.root.querySelector('.pw-msg');
    el.close = document.getElementById('pw-close');
    el.forget = document.getElementById('pw-forget');
    el.portal = document.getElementById('pw-portal');
    if (el.portal && PAYWALL.portalUrl) el.portal.href = PAYWALL.portalUrl;
    el.buy.addEventListener('click', () => openCheckout());
    el.apply.addEventListener('click', async () => {
      el.apply.disabled = true; setMsg('Checking…');
      const r = await activate(el.key.value);
      el.apply.disabled = false;
      if (r.ok) abTrack('paid');
      setMsg(r.ok ? 'Unlocked! Enjoy.' : r.error, r.ok);
      render();
      if (r.ok) setTimeout(hide, 900);
    });
    el.key.addEventListener('keydown', (e) => { if (e.key === 'Enter') el.apply.click(); });
    el.close.addEventListener('click', hide);
    el.forget.addEventListener('click', () => { if (confirm('Remove the license from this device?')) forget(); });
    el.root.addEventListener('click', (e) => { if (e.target === el.root && !el.close.hidden) hide(); });

    // Coming back from checkout with ?license_key=... : activate silently and clean the URL.
    const k = qs.get('license_key');
    if (k) {
      activate(k).then((r) => { if (r.ok) show('Unlocked! Enjoy.'); else show(r.error); });
      qs.delete('license_key'); history.replaceState(null, '', location.pathname + (qs.toString() ? '?' + qs : ''));
    } else if (needsRevalidation()) {
      revalidate();
    }
    render();
  }
  document.addEventListener('DOMContentLoaded', mount);

  return { config: PAYWALL, enabled, unlocked, canPlay, isProMode, noteStart, step, pressedPlay, runsLeft, group, show, hide, activate, revalidate, forget };
})();
