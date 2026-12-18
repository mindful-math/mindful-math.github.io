// The measurement ID is public configuration, not a credential.
(async function () {
  if (location.protocol !== 'https:' || location.hostname !== 'mindful-math.github.io') return;
  try {
    const response = await fetch('analytics.json');
    if (!response.ok) return;
    const {measurement_id: id} = await response.json();
    if (!/^G-[A-Z0-9]+$/.test(id || '')) return;

    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', id, {
      // Shared filters and /index.html visits count toward the same coffee page.
      page_location: location.origin + '/coffee/',
      page_title: 'Coffee prices',
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
    document.head.appendChild(script);
  } catch (_) {
    // Analytics availability never affects the comparison table.
  }
})();
