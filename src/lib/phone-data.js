// What the Homsaya app keeps on a phone for its owner: their own name, address and GSTIN for invoices, and the names of their staff. Every Homsaya sign-out clears it.
export const SELLER = 'homsaya-seller', STAFF = 'homsaya-staff';
export function forgetPhone() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(SELLER) || k.startsWith(STAFF)) localStorage.removeItem(k); } catch { /* storage can be blocked */ }
}
