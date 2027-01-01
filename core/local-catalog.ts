// The Homsaya catalogue: what each service sells, in English, Hindi and Marathi. Prices are in rupees and are proposals until the
// owner confirms them. An item with no price is quoted after a call. The server prices every order from this list, never from the browser.
import type { BusinessId } from './local.js';

export type ItemUnit = 'piece' | 'flat' | 'month' | 'check' | 'seat' | 'project' | 'visit' | 'session' | 'day';
/** English, Hindi, Marathi. */
export type Words3 = [string, string, string];
export interface CatalogItem { id: string; price: number | null; unit: ItemUnit; max: number; name: Words3; about: Words3 }
export interface OrderLine { id: string; qty: number; price: number | null }

const item = (id: string, price: number | null, unit: ItemUnit, max: number, name: Words3, about: Words3): CatalogItem => ({ id, price, unit, max, name, about });

export const CATALOG: Record<BusinessId, CatalogItem[]> = {
  press: [
    item('plan-40', 600, 'month', 5, ['40 pieces a month', 'महीने के 40 कपड़े', 'महिन्याला 40 कपडे'], ['Everyday wear, at ₹15 a piece', 'रोज़ के कपड़े, ₹15 प्रति कपड़ा', 'रोजचे कपडे, ₹15 प्रति कपडा']),
    item('everyday', 18, 'piece', 200, ['Shirt, trousers or kurta', 'शर्ट, पैंट या कुर्ता', 'शर्ट, पँट किंवा कुर्ता'], ['No monthly plan needed', 'मासिक योजना ज़रूरी नहीं', 'मासिक योजना गरजेची नाही']),
    item('saree', 60, 'piece', 50, ['Saree', 'साड़ी', 'साडी'], ['Finished by hand', 'हाथ से इस्तरी', 'हाताने इस्त्री']),
    item('blazer', 90, 'piece', 50, ['Blazer or sherwani', 'ब्लेज़र या शेरवानी', 'ब्लेझर किंवा शेरवानी'], ['Steamed and returned on a hanger', 'भाप से इस्तरी, हैंगर पर वापस', 'वाफेची इस्त्री, हँगरवर परत']),
  ],
  homsaya: [
    item('care-month', 599, 'month', 3, ['Monthly help service', 'मासिक सहायता सेवा', 'मासिक मदत सेवा'], ['One stand-in visit included. Helper pay is separate and goes straight to the helper', 'एक बदली विज़िट शामिल। सहायक का वेतन अलग, सीधे सहायक को', 'एक बदली भेट समाविष्ट. मदतनीसाचा पगार वेगळा, थेट मदतनीसाला']),
    item('stand-in', 250, 'visit', 10, ['Extra stand-in visit', 'अतिरिक्त बदली विज़िट', 'जादा बदली भेट'], ['Two hours, when your helper is away', 'दो घंटे, जब सहायक छुट्टी पर हों', 'दोन तास, मदतनीस सुट्टीवर असताना']),
  ],
  water: [
    item('log', 25, 'flat', 5000, ['Tanker and tank log', 'टैंकर और टंकी का रिकॉर्ड', 'टँकर आणि टाकीची नोंद'], ['Every flat in the society, each month', 'सोसाइटी का हर फ्लैट, हर महीने', 'सोसायटीतील प्रत्येक फ्लॅट, दर महिन्याला']),
    item('bill-check', 2_500, 'check', 1, ['Past bill check', 'पुराने बिलों की जाँच', 'मागील बिलांची तपासणी'], ['Three months of tanker bills compared', 'तीन महीने के टैंकर बिलों की तुलना', 'तीन महिन्यांच्या टँकर बिलांची तुलना']),
    item('meter', null, 'project', 1, ['Tank level sensors', 'टंकी के स्तर सेंसर', 'टाकीच्या पातळीचे सेन्सर'], ['Priced after we see your tanks', 'टंकियाँ देखने के बाद कीमत', 'टाक्या पाहिल्यावर किंमत']),
  ],
  waste: [
    item('check', 2_500, 'check', 1, ['Waste rules check', 'कचरा नियम जाँच', 'कचरा नियम तपासणी'], ['Whether the 2026 rules cover you, and what to fix', '2026 के नियम लागू हैं या नहीं, और क्या सुधारें', '2026 चे नियम लागू आहेत का आणि काय सुधारावे']),
    item('training', 3_000, 'session', 10, ['Resident training', 'निवासियों का प्रशिक्षण', 'रहिवाशांचे प्रशिक्षण'], ['One evening, in three languages', 'एक शाम, तीन भाषाओं में', 'एक संध्याकाळ, तीन भाषांत']),
    item('papers', 6_000, 'project', 1, ['Registration and yearly papers', 'पंजीकरण और वार्षिक कागज़', 'नोंदणी आणि वार्षिक कागदपत्रे'], ['Drafts for your committee to check and file', 'समिति जाँचकर जमा करे, ऐसे मसौदे', 'समितीने तपासून दाखल करण्यासाठी मसुदे']),
  ],
  homewatch: [
    item('month', 1_500, 'month', 20, ['Monthly flat visit', 'मासिक फ्लैट विज़िट', 'मासिक फ्लॅट भेट'], ['Video, photos and a repair list', 'वीडियो, फोटो और मरम्मत सूची', 'व्हिडिओ, फोटो आणि दुरुस्ती यादी']),
    item('extra', 900, 'visit', 20, ['Extra visit', 'अतिरिक्त विज़िट', 'जादा भेट'], ['After heavy rain or a leak report', 'तेज़ बारिश या रिसाव की खबर के बाद', 'मुसळधार पाऊस किंवा गळतीनंतर']),
    item('handover', 2_000, 'check', 20, ['Tenant move-in or move-out record', 'किरायेदार के आने या जाने का रिकॉर्ड', 'भाडेकरू येताना किंवा जाताना नोंद'], ['Room by room video and a signed list', 'हर कमरे का वीडियो और हस्ताक्षरित सूची', 'प्रत्येक खोलीचा व्हिडिओ आणि सही केलेली यादी']),
  ],
  career: [
    item('workshop', 499, 'seat', 10, ['Saturday AI workshop', 'शनिवार AI कार्यशाला', 'शनिवारची AI कार्यशाळा'], ['One real task, start to finish', 'एक असली काम, शुरू से अंत तक', 'एक खरे काम, सुरुवातीपासून शेवटपर्यंत']),
    item('skill-check', 299, 'check', 5, ['Skill check and plan', 'कौशल जाँच और योजना', 'कौशल्य तपासणी आणि योजना'], ['Forty minutes with a mentor', 'मार्गदर्शक के साथ चालीस मिनट', 'मार्गदर्शकासोबत चाळीस मिनिटे']),
    item('course', null, 'seat', 5, ['48-hour evening course', '48 घंटे का शाम का कोर्स', '48 तासांचा संध्याकाळचा कोर्स'], ['Priced after your skill check. No job is promised', 'कौशल जाँच के बाद कीमत। नौकरी का वादा नहीं', 'कौशल्य तपासणीनंतर किंमत. नोकरीचे वचन नाही']),
  ],
  frontdesk: [
    item('month', 8_000, 'month', 5, ['Calls, WhatsApp and bookings', 'कॉल, WhatsApp और बुकिंग', 'कॉल, WhatsApp आणि बुकिंग'], ['A person takes over whenever a caller asks', 'कॉलर के कहने पर व्यक्ति बात करता है', 'कॉलरने सांगताच व्यक्ती बोलते']),
    item('count', 2_000, 'check', 1, ['Two-week missed call count', 'दो हफ्ते के छूटे कॉल की गिनती', 'दोन आठवड्यांच्या मिस्ड कॉलची मोजणी'], ['Know the size of the problem first', 'पहले समस्या का आकार जानें', 'आधी अडचण किती मोठी ते जाणा']),
    item('setup', null, 'project', 1, ['Set-up with your calendar', 'आपके कैलेंडर से जोड़ना', 'तुमच्या कॅलेंडरशी जोडणी'], ['Priced after a call', 'कॉल के बाद कीमत', 'कॉलनंतर किंमत']),
  ],
  office: [
    item('month', 10_000, 'month', 3, ['Committee office', 'समिति कार्यालय', 'समिती कार्यालय'], ['Notices, minutes, complaints and quotes', 'सूचनाएँ, कार्यवृत्त, शिकायतें और कोटेशन', 'सूचना, इतिवृत्त, तक्रारी आणि कोटेशन']),
    item('meeting', 2_500, 'session', 5, ['Papers for one meeting', 'एक बैठक के कागज़', 'एका बैठकीची कागदपत्रे'], ['Notice, agenda, minutes and action list', 'सूचना, कार्यसूची, कार्यवृत्त और काम की सूची', 'सूचना, विषयपत्रिका, इतिवृत्त आणि कामांची यादी']),
    item('quotes', 1_500, 'check', 10, ['Three vendor quotes compared', 'तीन विक्रेताओं के कोटेशन की तुलना', 'तीन विक्रेत्यांच्या कोटेशनची तुलना'], ['Same points, side by side', 'एक जैसे बिंदु, साथ-साथ', 'समान मुद्दे, शेजारी शेजारी']),
  ],
  factory: [
    item('month', 15_000, 'month', 3, ['Quote and follow-up desk', 'कोटेशन और फॉलो-अप डेस्क', 'कोटेशन आणि फॉलो-अप डेस्क'], ['You approve every price', 'हर कीमत आप मंज़ूर करते हैं', 'प्रत्येक किंमत तुम्ही मंजूर करता']),
    item('trial', 5_000, 'project', 1, ['Trial on 20 past enquiries', '20 पुरानी पूछताछ पर परीक्षण', '20 जुन्या चौकशांवर चाचणी'], ['See the time saved before you commit', 'फैसले से पहले बचा समय देखें', 'ठरवण्याआधी वाचलेला वेळ पाहा']),
    item('setup', null, 'project', 1, ['Set-up with your price rules', 'आपके मूल्य नियमों के साथ सेट-अप', 'तुमच्या किंमत नियमांसह सेट-अप'], ['Priced after we see your drawings', 'ड्रॉइंग देखने के बाद कीमत', 'ड्रॉइंग पाहिल्यावर किंमत']),
  ],
  energy: [
    item('project', 40_000, 'project', 1, ['Solar or EV charging project', 'सोलर या EV चार्जिंग परियोजना', 'सोलर किंवा EV चार्जिंग प्रकल्प'], ['Bills, roof and installers compared', 'बिल, छत और इंस्टॉलर की तुलना', 'बिल, गच्ची आणि इन्स्टॉलरची तुलना']),
    item('bill-check', 5_000, 'check', 1, ['Power bill check', 'बिजली बिल जाँच', 'वीज बिल तपासणी'], ['Twelve months of common-area bills', 'साझा क्षेत्र के बारह महीने के बिल', 'सामाईक जागेची बारा महिन्यांची बिले']),
    item('outage-log', 3_000, 'month', 12, ['Power cut and diesel log', 'बिजली कटौती और डीज़ल रिकॉर्ड', 'वीजकपात आणि डिझेल नोंद'], ['Each cut, its length and its cost', 'हर कटौती, उसका समय और खर्च', 'प्रत्येक वीजकपात, तिचा वेळ आणि खर्च']),
  ],
  maker: [
    item('month', 2_500, 'month', 3, ['Weekend projects', 'सप्ताहांत परियोजनाएँ', 'शनिवार-रविवारचे प्रकल्प'], ['Four weekends for one child', 'एक बच्चे के लिए चार सप्ताहांत', 'एका मुलासाठी चार आठवडे']),
    item('day', 699, 'seat', 4, ['One-day build', 'एक दिन की परियोजना', 'एका दिवसाचा प्रकल्प'], ['A parent stays close by', 'अभिभावक पास में रहते हैं', 'पालक जवळ असतात']),
    item('school', null, 'session', 10, ['Class project at school', 'स्कूल में कक्षा परियोजना', 'शाळेत वर्ग प्रकल्प'], ['Led with the class teacher. Priced by class size', 'कक्षा शिक्षक के साथ। संख्या के अनुसार कीमत', 'वर्गशिक्षकांसोबत. संख्येनुसार किंमत']),
  ],
  care: [
    item('month', 4_999, 'month', 2, ['Daily call and weekly visit', 'रोज़ कॉल और साप्ताहिक विज़िट', 'रोज फोन आणि साप्ताहिक भेट'], ['Company and a note to the family. Not medical care', 'साथ और परिवार को नोट। यह चिकित्सा सेवा नहीं', 'सोबत आणि कुटुंबाला नोंद. ही वैद्यकीय सेवा नाही']),
    item('visit', 600, 'visit', 10, ['One friendly visit', 'एक मिलने की विज़िट', 'एक भेट'], ['About an hour', 'लगभग एक घंटा', 'सुमारे एक तास']),
  ],
};
export const MAX_LINES = 10;
/** Adds up a basket. `quote` is true when something in it is priced after a call. */
export const basketTotal = (lines: OrderLine[]): { total: number; quote: boolean } => ({ total: lines.reduce((s, l) => s + (l.price ?? 0) * l.qty, 0), quote: lines.some((l) => l.price === null) });
/** Turns what the browser sent into priced lines, or null when anything is wrong. */
export const priceLines = (biz: BusinessId, raw: unknown): OrderLine[] | null => priceFrom(CATALOG[biz], raw);
export function priceFrom(items: CatalogItem[], raw: unknown): OrderLine[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_LINES) return null;
  const lines = raw.map((r): OrderLine | null => {
    const x = items.find((i) => i.id === (r as OrderLine | null)?.id), qty = Number((r as OrderLine | null)?.qty);
    return x && Number.isInteger(qty) && qty >= 1 && qty <= x.max ? { id: x.id, qty, price: x.price } : null;
  });
  if (lines.some((l) => !l) || new Set(lines.map((l) => l!.id)).size !== lines.length) return null;
  return lines as OrderLine[];
}
