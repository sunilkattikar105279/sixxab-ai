// What the Homsaya app keeps on a phone for its owner (their own name, address and GSTIN for invoices). Every Homsaya sign-out clears it.
export const SELLER = 'homsaya-seller';
export function forgetPhone() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(SELLER)) localStorage.removeItem(k); } catch { /* storage can be blocked */ }
}
