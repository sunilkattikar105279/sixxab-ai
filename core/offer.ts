// The founding offer of the CxO Network pilot: free to apply, free to join, and the Foundation certification free for
// the first ten members who take it. The public pages and the School read these numbers, so the offer a visitor reads
// and the price a member is charged can never differ. No dependencies, so the public pages can import it.
export const FOUNDATION_PRICE = { usd: 299, inr: 9_999 } as const;
export const FOUNDATION_CREDITS = 100;
/** The first `seats` members to take Foundation take it free, one free course each. */
export const FOUNDING_OFFER = { seats: 10, track: 'foundation' } as const;
