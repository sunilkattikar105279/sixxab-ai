// The calculator on each supply platform's landing page. The sums are in core/<name>.ts; the first answers are already in the page, so it
// reads correctly before this runs. Nothing typed here leaves the browser or is kept.
import { readFields, showResult } from '../../core/supply-kit.js';

export function startCalc(calc) {
  const box = document.querySelector('[data-calc]');
  if (!box) return;
  const words = { none: box.dataset.none, years: box.dataset.years, months: box.dataset.months };
  const draw = () => {
    const raw = Object.fromEntries([...box.querySelectorAll('input')].map((i) => [i.name, i.value]));
    for (const r of calc.run(readFields(calc, raw))) {
      const out = box.querySelector(`[data-out="${r.id}"]`), text = showResult(r, words);
      if (out && out.textContent !== text) out.textContent = text;
    }
  };
  box.addEventListener('input', draw);
  // Leaving a box shows the number the sum really used, so an impossible entry never sits beside a different answer.
  box.addEventListener('change', (e) => { const i = e.target; i.value = readFields(calc, { [i.name]: i.value })[i.name]; draw(); });
  draw();
}
