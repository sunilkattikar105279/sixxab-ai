// A Homsaya service's own catalogue on the web (/local/<service>/shop). People choose here; the app (src/entries/local-platform.js) takes the
// address, day and time and shows the order afterwards, so there is one checkout and one place to follow an order.
import { business } from '../../core/local.js';
import { CATALOG } from '../../core/local-catalog.js';
import { shop } from './shop-kit.js';

const b = business(document.body.dataset.shop);
try { if (['en', 'hi', 'mr'].includes(document.documentElement.lang)) localStorage.setItem('sixxab-local-lang', document.documentElement.lang); } catch { /* storage can be blocked */ }
shop({
  items: CATALOG[b.id], key: `homsaya-basket-${b.id}`, get: '/api/local', status: '/api/sector?s=local',
  isOpen: (S, info) => !b.closed && Boolean(S.services.find((s) => s.id === b.id)?.open) && info.regions.some((r) => r.open),
  app: { checkout: `/local/app?buy=${b.id}`, orders: '/local/app?tab=orders' },
});
