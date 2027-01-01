/* Flappy Reps — analytics (Google Analytics 4).
   Set MEASUREMENT_ID to the property's "G-XXXXXXXXXX" id to turn it on. Until then every
   call is a no-op. No cookies-consent banner is needed for the anonymous usage we send:
   page views plus the game events below. Nothing personal, no camera data, ever. */
window.FRAnalytics = (() => {
  'use strict';
  const MEASUREMENT_ID = 'G-NWF62KKXW9'; // GA4 property "Flappy Reps", web stream flappyreps.com
  // Owner opt-out: open the site once with ?me=1 on each of your devices and that browser is never
  // counted again (?me=0 undoes it). Stored in localStorage, so it survives reloads and updates.
  const OPT_OUT_KEY = 'pushup-bird-notrack';
  let optedOut = false;
  try {
    const me = new URLSearchParams(location.search).get('me');
    if (me === '1') localStorage.setItem(OPT_OUT_KEY, '1');
    if (me === '0') localStorage.removeItem(OPT_OUT_KEY);
    optedOut = localStorage.getItem(OPT_OUT_KEY) === '1';
    if (me === '1' || me === '0') {
      const note = document.createElement('div');
      note.textContent = me === '1' ? 'This device is no longer counted in Flappy Reps analytics.' : 'This device is counted in analytics again.';
      note.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99999;background:#111;color:#fff;font:600 14px system-ui,sans-serif;padding:10px 16px;border-radius:10px;box-shadow:0 4px 18px rgba(0,0,0,.4)';
      const show = () => { document.body.appendChild(note); setTimeout(() => note.remove(), 4000); };
      document.body ? show() : addEventListener('DOMContentLoaded', show);
      const u = new URL(location.href); u.searchParams.delete('me'); history.replaceState(null, '', u);
    }
  } catch { /* storage blocked: track as normal */ }
  // The free link (?paywall=0: the owner and their friends) isn't counted, for as long as that tab stays open.
  let freeLink = /[?&]paywall=0(&|$)/.test(location.search);
  try { if (freeLink) sessionStorage.setItem('pushup-bird-freelink', '1'); else freeLink = sessionStorage.getItem('pushup-bird-freelink') === '1'; } catch { /* storage blocked */ }
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const enabled = /^G-[A-Z0-9]{6,}$/i.test(MEASUREMENT_ID) && !local && !optedOut && !freeLink;
  if (enabled) {
    const s = document.createElement('script');
    s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    gtag('js', new Date());
    gtag('config', MEASUREMENT_ID, { anonymize_ip: true, send_page_view: true });
  }
  // Anonymous per-browser id (the same random id duels use), sent with game events so the dashboard
  // can count how many games each player played. Random, not personal; GA custom dimension "player".
  let player = '';
  try {
    player = localStorage.getItem('pushup-bird-pid') || '';
    if (!player) { player = Math.random().toString(36).slice(2, 12); localStorage.setItem('pushup-bird-pid', player); }
  } catch { /* storage blocked: no id */ }
  function track(name, params) {
    if (!enabled || typeof window.gtag !== 'function') return;
    try { gtag('event', name, params || {}); } catch { /* ignore */ }
  }
  return {
    enabled,
    playStart: (mode) => track(`play_start_${mode}`, { mode, player }),
    runEnd: (mode, score) => track(`run_end_${mode}`, { mode, value: Math.max(0, Number(score) || 0), score, player }),
    clipShare: (mode, score) => track('clip_share', { mode, score }),
    cameraDenied: () => track('camera_denied'),
    paywallShown: () => track('paywall_shown'),
    checkoutOpen: () => track('checkout_open'), // pressed the buy button, Polar's checkout opens
    // Paywall A/B test (paywall.js): ab1_<a|b>_<visit|try|camera|nocam|notrack|seen|play|finish|again|paywall|buy|paid>, one event name per group and step
    // so the dashboard can count people without a new GA dimension.
    ab: (group, step) => track(`ab1_${group}_${step}`),
    quit: (mode) => track('quit', { mode }),
    duel: (what, mode) => track(`duel_${what}`, { mode }), // duel_create, duel_join, duel_end
    // Paying player: links this browser's random player id to Polar's opaque customer id (a UUID, no
    // name or email) so the dashboard can show how much each customer plays. Sent at most once a day.
    // Rides the existing "player" custom dimension as "<player>|<customer>" (no new GA dimension needed).
    paidLink: (customer) => {
      if (!customer || !player) return;
      try {
        const k = 'pushup-bird-paidlink', v = new Date().toISOString().slice(0, 10) + ' ' + customer;
        if (localStorage.getItem(k) === v) return;
        localStorage.setItem(k, v);
      } catch { /* storage blocked: send anyway */ }
      track('pro_link', { player: `${player}|${customer}` });
    },
  };
})();
