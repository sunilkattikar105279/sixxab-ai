// The founding offer of the CxO Network pilot, shown on the landing page and the apply page: free to apply, free to
// join, and the Foundation certification free for the first ten members who take it. The numbers come from
// core/offer.ts, the same ones the School charges by, so the page can't promise more than a member gets.
import React from 'react';
import { FOUNDATION_CREDITS, FOUNDATION_PRICE, FOUNDING_OFFER } from '../../core/offer';

export const FOUNDATION_LIST = `$${FOUNDATION_PRICE.usd} or ₹${FOUNDATION_PRICE.inr.toLocaleString('en-IN')}`;

export function FoundingOffer({ applyHref, onApply }: { applyHref: string; onApply?: () => void }) {
  const seats = FOUNDING_OFFER.seats;
  return (
    <section id="free" className="cxl-sec cxl-offer" aria-labelledby="free-h">
      <div className="cxl-wrap">
        <p className="cxl-eyebrow">The founding offer · {seats} seats</p>
        <h2 id="free-h" className="cxl-h2">Free to join the pilot. <em>Free to get certified.</em></h2>
        <p className="cxl-intro">The first {seats} members are SIXXAB's founding members. Joining costs nothing: SIXXAB earns its share from the client projects it bills, not from members.</p>
        <ul className="cxl-cards cxl-cards-4">
          <li><span className="cxl-stat">Free</span><h3>Apply in ten minutes</h3><p>No application fee. Share what you've delivered, and a person at SIXXAB reads every application.</p></li>
          <li><span className="cxl-stat">$0</span><h3>No membership fee</h3><p>Joining the network is free. You don't pay to receive offers or to accept work.</p></li>
          <li><span className="cxl-stat">Free</span><h3>Foundation certification</h3><p>Free for the first {seats} members who take it, normally {FOUNDATION_LIST}. Passing earns {FOUNDATION_CREDITS} SIXXAB Credits.</p></li>
          <li><span className="cxl-stat">USD or INR</span><h3>Real client work</h3><p>Offers come from client projects SIXXAB signs and bills, with AI agents on your team. Each offer shows your share before you say yes.</p></li>
        </ul>
        <div className="cxl-actions cxl-center"><a className="btn-primary" href={applyHref} onClick={onApply}>Apply free</a></div>
        <p className="cxl-note cxl-note-center">A person at SIXXAB reviews every application and activates members for the pilot. Credits are used inside SIXXAB and have no cash value.</p>
      </div>
    </section>
  );
}
