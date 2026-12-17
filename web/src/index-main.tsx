import { mountApp } from './mount';
import { ContinuePage } from './continue-page';
import { LandingPage } from './landing-page';
import { extractPromoTokenFromSearch, savePendingPromo } from './app/promo-rules.mjs';

// Forward promo / referral QR links opened at the root URL cleanly into
// the Smart Handoff page (/promo) instead of leaving visitors on the landing page.
const params = new URLSearchParams(window.location.search);
const hasPromoQuery = ['promo', 'qr', 'cmqr', 'ref', 'd'].some((key) =>
  Boolean((params.get(key) || '').trim()),
);
const extractedPromo = hasPromoQuery
  ? extractPromoTokenFromSearch(window.location.search)
  : '';

if (extractedPromo) {
  savePendingPromo(extractedPromo);
  window.location.replace(`/promo?promo=${encodeURIComponent(extractedPromo)}`);
} else if (hasPromoQuery) {
  window.location.replace(`/promo${window.location.search}${window.location.hash}`);
} else {
  // Very old account emails linked to the site root with Firebase action
  // parameters. Send them to the page that handles that action; everyone else
  // gets the homepage.
  const mode = params.get('mode');
  const target = !params.has('oobCode') ? null
    : mode === 'resetPassword' ? '/reset.html'
      : mode === 'verifyEmail' || mode === 'recoverEmail' || mode === 'verifyAndChangeEmail' ? '/email-verified.html'
        : null;

  if (target) {
    window.location.replace(`${target}${window.location.search}`);
  } else {
    const legacy = params.has('mode') || params.has('oobCode');
    // A one-time code must not linger in history or leak through Referer.
    if (legacy) window.history.replaceState(null, '', window.location.pathname);
    mountApp(legacy ? <ContinuePage /> : <LandingPage />);
  }
}
