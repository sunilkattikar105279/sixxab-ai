// The standard look for SIXXAB's public, no-script pages (the audit, customer quotes): deep blue text, teal actions,
// a light background (never black), one column that works on any phone, and system fonts so it opens instantly.
// Plain HTML only, so every page passes the site's strict Content Security Policy.
import { esc } from '../core/os-pages.js';

export const PUBLIC_STYLE = `*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f5f8f7;color:#0f1f33}
main{max-width:46rem;margin:0 auto;padding:2rem 1rem 4rem}h1{font-size:clamp(1.7rem,5vw,2.4rem);line-height:1.15;margin:.2rem 0 .6rem}h2{font-size:1.25rem;margin:0 0 .6rem}
.kicker{color:#0b5e57;font-weight:650;font-size:.9rem;margin:0}.lede{font-size:1.1rem;color:#38475a}.card{background:#fff;border-radius:16px;padding:1.25rem;box-shadow:0 1px 3px rgba(0,0,0,.07);margin:1rem 0}
label{display:block;margin:0 0 .9rem;font-weight:600;font-size:.95rem}input,select{display:block;width:100%;margin-top:.3rem;padding:.7rem .8rem;border:1px solid #cad5d1;border-radius:10px;font:inherit;background:#fff;color:inherit}
.row{display:grid;grid-template-columns:1fr 1fr;gap:.8rem}.check{display:flex;gap:.6rem;align-items:flex-start;font-weight:400}.check input{width:auto;margin-top:.3rem}
button,.btn{display:inline-flex;justify-content:center;align-items:center;min-height:48px;width:100%;padding:.8rem 1.2rem;border:0;border-radius:999px;background:#0f766e;color:#fff;font:inherit;font-weight:700;text-decoration:none;cursor:pointer}
.btn.alt{background:#fff;color:#0f766e;border:1.5px solid #0f766e}.btns{display:grid;gap:.6rem;margin-top:1rem}.muted{color:#5c6b7a;font-size:.88rem}.err{background:#fff0f0;color:#a61e1e;border-radius:10px;padding:.6rem .8rem}
.score{display:flex;align-items:baseline;gap:.75rem}.big{font-size:3.2rem;font-weight:700;line-height:1}.grade{font-size:1.4rem;font-weight:700;color:#0b5e57}.money{font-size:1.6rem;font-weight:700;color:#a4441b}
.area{border-top:1px solid #e3ebe8;padding:.8rem 0}.area:first-child{border:0}.bar{height:8px;border-radius:99px;background:#e3ebe8;overflow:hidden;margin:.35rem 0 .5rem}.bar i{display:block;height:100%;background:#0f766e}
ul{margin:.2rem 0;padding-left:1.1rem}li.ok{color:#2f6b3c}li.no{color:#8a3b12}.hp{position:absolute;left:-9999px;height:0;overflow:hidden}
table{width:100%;border-collapse:collapse;margin:.5rem 0}th,td{text-align:left;padding:.5rem .3rem;border-bottom:1px solid #e3ebe8;vertical-align:top}td.n,th.n{text-align:right;white-space:nowrap}.total td{font-weight:700;border:0}.pill{display:inline-block;padding:.15rem .6rem;border-radius:99px;background:#e6f4f1;color:#0b5e57;font-size:.85rem;font-weight:650}.pill.no{background:#fdeee8;color:#8a3b12}
@media (max-width:520px){.row{grid-template-columns:1fr}}@media (prefers-color-scheme:dark){body{background:#0e1512;color:#e8efec}.card{background:#16201c;box-shadow:none}input,select{background:#0e1512;border-color:#33413b}.lede,.muted{color:#aab8b2}.area{border-color:#26332e}.bar{background:#26332e}.btn.alt{background:transparent}}`;

export function publicPage(title: string, body: string, status = 200, o: { description?: string; canonical?: string; index?: boolean } = {}): Response {
  const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${o.description ? `<meta name="description" content="${esc(o.description)}">` : ''}${o.canonical ? `<link rel="canonical" href="${esc(o.canonical)}">` : ''}${o.index === false ? '<meta name="robots" content="noindex">' : ''}`;
  const doc = `<!doctype html><html lang="en"><head>${head}<style>${PUBLIC_STYLE}</style></head><body><main>${body}</main></body></html>`;
  return new Response(doc, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...(o.index === false ? { 'x-robots-tag': 'noindex' } : {}) } });
}
