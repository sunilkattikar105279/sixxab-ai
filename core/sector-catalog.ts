// What each SIXXAB sector project sells directly, for its catalogue page (platform standard, step 14). Add a project here and it gets
// orders and payment through /api/shop. Prices are the owner's proposals, in rupees, and the server prices every order from this list.
// English, Hindi, Marathi. The Hindi and Marathi were written by Claude: a native speaker still has to read them.
import type { CatalogItem, Words3 } from './local-catalog.js';
import { SUPPLY_SHOPS } from './supply-catalog.js';

export interface SectorShop { region: string; name: string; path: string; items: CatalogItem[]; roles: { id: string; name: Words3 }[] }
const MONTHS = 12;
const plan = (id: string, price: number, name: Words3, about: Words3): CatalogItem => ({ id, price, unit: 'month', max: MONTHS, name, about });

export const SECTOR_SHOPS: Record<string, SectorShop> = {
  ...SUPPLY_SHOPS,
  bazaar: {
    region: 'in', name: 'SIXXAB Bazaar', path: '/bazaar/shop',
    roles: [
      { id: 'shop', name: ['Shop', 'दुकान', 'दुकान'] }, { id: 'wholesaler', name: ['Wholesaler or distributor', 'थोक विक्रेता या वितरक', 'घाऊक विक्रेता किंवा वितरक'] },
      { id: 'brand', name: ['Brand or maker', 'ब्रांड या निर्माता', 'ब्रँड किंवा उत्पादक'] }, { id: 'association', name: ['Trade association or market', 'व्यापारी संघ या बाज़ार', 'व्यापारी संघटना किंवा बाजार'] },
      { id: 'transport', name: ['Transport or storage', 'परिवहन या भंडारण', 'वाहतूक किंवा साठवण'] },
    ],
    items: [
      plan('shop-desk', 499, ['Shop desk', 'दुकान डेस्क', 'दुकान डेस्क'], ['Reorder list, credit book and offer posters', 'दोबारा ऑर्डर की सूची, उधार खाता और ऑफ़र पोस्टर', 'पुन्हा मागवायची यादी, उधारी वही आणि ऑफर पोस्टर']),
      plan('shop-campaign', 4_999, ['Local shop campaign', 'स्थानीय दुकान प्रचार', 'स्थानिक दुकान प्रचार'], ['A checked campaign each month, with replies drafted for you. Ad spend is separate', 'हर महीने जाँचा हुआ प्रचार, जवाबों के मसौदे के साथ। विज्ञापन खर्च अलग', 'दर महिन्याला तपासलेला प्रचार, उत्तरांच्या मसुद्यांसह. जाहिरात खर्च वेगळा']),
      plan('wholesaler-desk', 4_999, ['Wholesaler desk', 'थोक विक्रेता डेस्क', 'घाऊक विक्रेता डेस्क'], ['Answer buying requests, track orders and remind late payers', 'खरीद अनुरोधों का जवाब, ऑर्डर पर नज़र और बकाया की याद', 'खरेदी विनंत्यांना उत्तर, ऑर्डरवर लक्ष आणि थकबाकीची आठवण']),
      plan('brand-dealers', 14_999, ['Dealer search for brands', 'ब्रांड के लिए डीलर खोज', 'ब्रँडसाठी डीलर शोध'], ['We look for dealers in the districts you choose. No number of dealers is promised', 'आपके चुने ज़िलों में डीलर की खोज। डीलरों की संख्या का वादा नहीं', 'तुम्ही निवडलेल्या जिल्ह्यांत डीलर शोध. डीलरच्या संख्येचे वचन नाही']),
      plan('association-desk', 9_999, ['Market association desk', 'बाज़ार संघ डेस्क', 'बाजार संघटना डेस्क'], ['A member directory and a shared request desk', 'सदस्य निर्देशिका और साझा अनुरोध डेस्क', 'सदस्य यादी आणि सामाईक विनंती डेस्क']),
      plan('transport-listing', 1_999, ['Transport or storage listing', 'परिवहन या भंडारण लिस्टिंग', 'वाहतूक किंवा साठवण नोंद'], ['Shown beside live buying requests', 'चालू खरीद अनुरोधों के साथ दिखेगी', 'चालू खरेदी विनंत्यांसोबत दिसेल']),
    ],
  },
};
export const sectorShop = (id: unknown): SectorShop | undefined => (typeof id === 'string' && Object.prototype.hasOwnProperty.call(SECTOR_SHOPS, id) ? SECTOR_SHOPS[id] : undefined);
