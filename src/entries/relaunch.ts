// Relaunch page: draws the Hairline "format" figure (crooked lines that snap square) into the hero.
// The page reads fully without it; with reduced motion it stays still until the pointer or focus arrives.
import { format } from '@lucasmarkes/hairline';

const el = document.getElementById('relaunch-figure');
if (el) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  format(el, { theme: 'light', intensity: 0.6, play: !still, label: 'Ten crooked lines that snap square as the pointer moves down them' });
}
