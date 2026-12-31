// The launch checks and consent wording every sector platform shares. No server code, so a page can use them too.
export type Lang = 'en' | 'hi' | 'mr';

export const CHECKS = ['law', 'privacy', 'grievance', 'data', 'ads', 'pay'] as const;
export type Check = (typeof CHECKS)[number];
export const CHECK_NAME: Record<Check, string> = {
  law: 'A local lawyer cleared the rules pack', privacy: 'The privacy notice is approved', grievance: 'A grievance officer is named',
  data: 'Data storage and erasure are checked', ads: 'Advert rules are checked', pay: 'Fees and invoices are checked by an accountant',
};

export const CONSENT_VERSION = 'draft-1';
/** The consent wording, per language. A lawyer replaces draft-1 before any region opens (launch check "privacy"). */
export function consentText(sectorName: string, lang: Lang): string {
  if (lang === 'hi') return `मैं सहमत हूँ कि ${sectorName} इस अनुरोध के बारे में मुझसे संपर्क कर सकता है और इसे मेल खाते साझेदारों को भेज सकता है। मैं कभी भी सहमति वापस ले सकता हूँ।`;
  if (lang === 'mr') return `या विनंतीबद्दल ${sectorName} ने माझ्याशी संपर्क करावा आणि योग्य भागीदारांना ती पाठवावी यास माझी संमती आहे. मी संमती कधीही मागे घेऊ शकतो.`;
  return `I agree that ${sectorName} may contact me about this request and share it with matched partners. I can withdraw at any time.`;
}
