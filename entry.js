// Fixed canonical destinations only. Do not forward arbitrary query data.
(() => {
  const destinations = new Map([
    ['/', '/chameleonjp_lab/'],
    ['/index.html', '/chameleonjp_lab/'],
    ['/Medjedshin_ha_mamotteru/', '/medjedshin_ha_mamotteru/'],
    ['/Medjedshin_ha_mamotteru/index.html', '/medjedshin_ha_mamotteru/'],
  ]);
  const path = destinations.get(location.pathname);
  if (!path || document.querySelector('main a')?.getAttribute('href') !== 'https://chameleonjp.com' + path) return;
  const url = new URL(path, 'https://chameleonjp.com');
  const lang = new URLSearchParams(location.search).get('lang');
  if (/^(ja|en|es|pt-BR|zh-Hans|fr|de|ko|ru|it|zh-Hant|id|tr|vi|th)$/.test(lang ?? '')) {
    url.searchParams.set('lang', lang);
  }
  if (path === '/chameleonjp_lab/' && location.hash === '#directoryTitle') url.hash = location.hash;
  location.replace(url.href);
})();
