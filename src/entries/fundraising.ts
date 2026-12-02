// sixxab.ai/fundraising: the fund filters already work with CSS alone. This script only adds the live count, the
// "no match" line, and lets a link preselect filters (?stage=seed&sector=ai&region=us).
const list = document.getElementById('fund-list');
const count = document.getElementById('fund-count');
const none = document.getElementById('fund-none');
const filters = document.querySelector('.fr .filters');

function update(): void {
  if (!list || !count) return;
  const cards = Array.from(list.querySelectorAll<HTMLElement>('.fund'));
  const shown = cards.filter((c) => c.offsetParent !== null).length;
  count.textContent = shown === cards.length ? `${cards.length} funds` : `Showing ${shown} of ${cards.length} funds`;
  if (none) none.hidden = shown > 0;
}

function preselect(): void {
  const q = new URLSearchParams(location.search);
  for (const [param, prefix] of [['stage', 'st'], ['sector', 'sc'], ['region', 'rg']] as const) {
    const v = q.get(param);
    if (!v || !/^[a-z-]{2,20}$/.test(v)) continue;
    const input = document.getElementById(`${prefix}-${v}`);
    if (input instanceof HTMLInputElement) input.checked = true;
  }
}

preselect();
filters?.addEventListener('change', () => requestAnimationFrame(update));
update();
