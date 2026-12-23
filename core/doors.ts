// The eight doors into the SIXXAB CxO Network (cxo.sixxab.com/doors). Each door answers one group's problem in India
// today with a free first step and a route to paid work, and the free AI Skill Check points a visitor to their door.
// The check runs in the browser only: its answers never leave the device, and nothing is kept for anyone under 18.
// Prices on the page are proposals until Sunil sets them; no page promises earnings or work.

export type DoorId = 'launchpad' | 'comeback' | 'returnship' | 'wisdom' | 'guild' | 'bharat' | 'builders' | 'explorers';
export const DOOR_IDS: DoorId[] = ['launchpad', 'comeback', 'returnship', 'wisdom', 'guild', 'bharat', 'builders', 'explorers'];
/** Doors a member can join through. Young Explorers is education only, signed up by a parent at SIXXAB School. */
export type MemberDoor = Exclude<DoorId, 'explorers'>;
export const MEMBER_DOOR_IDS: MemberDoor[] = ['launchpad', 'comeback', 'returnship', 'wisdom', 'guild', 'bharat', 'builders'];

export type Lang = 'en' | 'hi' | 'mr';
export const LANGS: Lang[] = ['en', 'hi', 'mr'];
export const LANG_LABEL: Record<Lang, string> = { en: 'English', hi: 'हिन्दी', mr: 'मराठी' };

export type T = Record<Lang, string>;

export interface Door {
  id: DoorId;
  name: string;
  /** Who it is for. */
  who: T;
  /** The problem it answers. */
  problem: T;
  /** What they get. */
  gets: T;
  /** The price line, a proposal until Sunil sets it. */
  price: T;
}

export const DOORS: Door[] = [
  {
    id: 'launchpad', name: 'Launchpad',
    who: { en: 'Graduates and freshers, 18 to 29, any stream', hi: '18 से 29 वर्ष के ग्रेजुएट और फ्रेशर्स, कोई भी स्ट्रीम', mr: '18 ते 29 वयोगटातील पदवीधर आणि फ्रेशर्स, कोणतीही शाखा' },
    problem: { en: 'A degree, but no first job and no record of real work.', hi: 'डिग्री है, पर पहली नौकरी और असली काम का अनुभव नहीं।', mr: 'पदवी आहे, पण पहिली नोकरी आणि प्रत्यक्ष कामाचा अनुभव नाही.' },
    gets: { en: 'A 4-week AI Work-Ready track, then a seat next to a live client project and a verified work badge for your CV.', hi: '4 हफ्ते का AI Work-Ready कोर्स, फिर लाइव क्लाइंट प्रोजेक्ट पर सीट और आपके CV के लिए सत्यापित वर्क बैज।', mr: '4 आठवड्यांचा AI Work-Ready कोर्स, मग लाइव्ह क्लायंट प्रोजेक्टवर जागा आणि तुमच्या CV साठी सत्यापित वर्क बॅज.' },
    price: { en: 'Free to join. Certified track ₹999.', hi: 'जुड़ना मुफ्त। सर्टिफाइड कोर्स ₹999।', mr: 'सामील होणे मोफत. प्रमाणित कोर्स ₹999.' },
  },
  {
    id: 'comeback', name: 'Comeback Sprint',
    who: { en: 'Laid-off or at-risk professionals, 30 to 50, in IT, GCCs, banking and startups', hi: 'IT, GCC, बैंकिंग और स्टार्टअप में 30 से 50 वर्ष के लेऑफ या जोखिम वाले प्रोफेशनल', mr: 'IT, GCC, बँकिंग आणि स्टार्टअपमधील 30 ते 50 वयोगटातील लेऑफ झालेले किंवा धोक्यात असलेले व्यावसायिक' },
    problem: { en: 'AI is removing middle and senior roles faster than new ones open.', hi: 'AI बीच और सीनियर पदों को नए पदों से तेज़ी से खत्म कर रहा है।', mr: 'AI मधल्या आणि वरिष्ठ पदांना नवीन पदांपेक्षा वेगाने कमी करत आहे.' },
    gets: { en: 'A 2-week AI reskill, a rebuilt profile and portfolio, and matching to fractional, interim and AI automation project work.', hi: '2 हफ्ते का AI रीस्किल, नया प्रोफाइल और पोर्टफोलियो, और फ्रैक्शनल, अंतरिम और AI ऑटोमेशन प्रोजेक्ट से मैचिंग।', mr: '2 आठवड्यांचे AI रीस्किल, नवीन प्रोफाइल आणि पोर्टफोलिओ, आणि फ्रॅक्शनल, अंतरिम आणि AI ऑटोमेशन प्रोजेक्टशी जुळवणी.' },
    price: { en: 'Free to join. Foundation certificate (₹9,999) free for the first 100.', hi: 'जुड़ना मुफ्त। पहले 100 के लिए Foundation सर्टिफिकेट (₹9,999) मुफ्त।', mr: 'सामील होणे मोफत. पहिल्या 100 जणांसाठी Foundation प्रमाणपत्र (₹9,999) मोफत.' },
  },
  {
    id: 'returnship', name: 'Returnship Circle',
    who: { en: 'Women and men coming back after a career break', hi: 'करियर ब्रेक के बाद लौट रही महिलाएं और पुरुष', mr: 'करिअर ब्रेकनंतर परत येणाऱ्या महिला आणि पुरुष' },
    problem: { en: 'A gap on the CV gets far fewer callbacks, even with the same skills.', hi: 'CV में गैप होने पर, समान कौशल के बावजूद, बहुत कम कॉल आते हैं।', mr: 'CV मध्ये गॅप असल्यास, समान कौशल्य असूनही, खूप कमी कॉल येतात.' },
    gets: { en: 'A 6-week remote returnship on a paid client project, 10 to 20 hours a week, with a mentor. Your career pause is never a filter here.', hi: 'मेंटर के साथ, पेड क्लाइंट प्रोजेक्ट पर 6 हफ्ते की रिमोट रिटर्नशिप, हफ्ते में 10 से 20 घंटे। यहां करियर ब्रेक कभी रुकावट नहीं।', mr: 'मेंटरसह, पेड क्लायंट प्रोजेक्टवर 6 आठवड्यांची रिमोट रिटर्नशिप, आठवड्याला 10 ते 20 तास. इथे करिअर ब्रेक कधीच अडथळा नाही.' },
    price: { en: 'Free to join. Paid per project from the client fee.', hi: 'जुड़ना मुफ्त। क्लाइंट फीस से हर प्रोजेक्ट का भुगतान।', mr: 'सामील होणे मोफत. क्लायंट फीमधून प्रत्येक प्रोजेक्टचे पैसे.' },
  },
  {
    id: 'wisdom', name: 'Wisdom Bench',
    who: { en: 'Retired and senior professionals, 55 and over, any field', hi: '55 वर्ष और उससे ऊपर के रिटायर्ड और वरिष्ठ प्रोफेशनल, कोई भी क्षेत्र', mr: '55 आणि त्याहून अधिक वयाचे निवृत्त आणि ज्येष्ठ व्यावसायिक, कोणतेही क्षेत्र' },
    problem: { en: 'Decades of experience, and few ways to keep working on your own hours.', hi: 'दशकों का अनुभव, पर अपनी सुविधा से काम जारी रखने के कम रास्ते।', mr: 'दशकांचा अनुभव, पण आपल्या सोयीने काम सुरू ठेवण्याचे कमी मार्ग.' },
    gets: { en: 'Paid mentor and advisor seats, a board-ready advisor badge, and young members to guide.', hi: 'पेड मेंटर और सलाहकार सीटें, बोर्ड-रेडी सलाहकार बैज, और मार्गदर्शन के लिए युवा सदस्य।', mr: 'पेड मेंटर आणि सल्लागार जागा, बोर्ड-रेडी सल्लागार बॅज, आणि मार्गदर्शनासाठी तरुण सदस्य.' },
    price: { en: 'Free to join. Paid per mentoring hour or advisory retainer.', hi: 'जुड़ना मुफ्त। हर मेंटरिंग घंटे या सलाहकार रिटेनर पर भुगतान।', mr: 'सामील होणे मोफत. प्रत्येक मेंटरिंग तास किंवा सल्लागार रिटेनरवर पैसे.' },
  },
  {
    id: 'guild', name: 'Skill Guild',
    who: { en: 'Freelancers, gig workers, tradespeople and creators: design, accounts, sales, calling, content, Hindi and Marathi writing, operations', hi: 'फ्रीलांसर, गिग वर्कर, कारीगर और क्रिएटर: डिज़ाइन, अकाउंट्स, सेल्स, कॉलिंग, कंटेंट, हिंदी और मराठी लेखन, ऑपरेशन्स', mr: 'फ्रीलान्सर, गिग वर्कर, कारागीर आणि क्रिएटर: डिझाइन, अकाउंट्स, सेल्स, कॉलिंग, कंटेंट, हिंदी आणि मराठी लेखन, ऑपरेशन्स' },
    problem: { en: 'Pay is low and work comes and goes.', hi: 'कमाई कम है और काम कभी आता है, कभी नहीं।', mr: 'कमाई कमी आहे आणि काम कधी येते, कधी नाही.' },
    gets: { en: 'A skill profile and small paid tasks from project teams, paid in rupees by UPI or bank.', hi: 'स्किल प्रोफाइल और प्रोजेक्ट टीमों से छोटे पेड टास्क, UPI या बैंक से रुपयों में भुगतान।', mr: 'स्किल प्रोफाइल आणि प्रोजेक्ट टीमकडून छोटी पेड कामे, UPI किंवा बँकेद्वारे रुपयांत पैसे.' },
    price: { en: 'Free to join. SIXXAB keeps its usual share of each paid task.', hi: 'जुड़ना मुफ्त। हर पेड टास्क में SIXXAB अपना सामान्य हिस्सा रखता है।', mr: 'सामील होणे मोफत. प्रत्येक पेड कामात SIXXAB आपला नेहमीचा हिस्सा ठेवते.' },
  },
  {
    id: 'bharat', name: 'Bharat Hubs',
    who: { en: 'Talent in tier-2 and tier-3 cities, starting with Sangli, Kolhapur, Satara, Nashik and Chhatrapati Sambhajinagar', hi: 'टियर-2 और टियर-3 शहरों की प्रतिभा, शुरुआत सांगली, कोल्हापुर, सातारा, नाशिक और छत्रपति संभाजीनगर से', mr: 'टियर-2 आणि टियर-3 शहरांतील गुणवत्ता, सुरुवात सांगली, कोल्हापूर, सातारा, नाशिक आणि छत्रपती संभाजीनगरपासून' },
    problem: { en: 'The good work sits in the metros, far from home.', hi: 'अच्छा काम घर से दूर, बड़े शहरों में है।', mr: 'चांगले काम घरापासून दूर, मोठ्या शहरांत आहे.' },
    gets: { en: 'Remote work through the network from your own town, a monthly city meetup, and the chance to lead your city as City Captain.', hi: 'अपने शहर से नेटवर्क के ज़रिए रिमोट काम, हर महीने शहर की मीटअप, और City Captain बनकर अपने शहर का नेतृत्व करने का मौका।', mr: 'आपल्या गावातून नेटवर्कद्वारे रिमोट काम, दर महिन्याला शहराची भेट, आणि City Captain म्हणून आपल्या शहराचे नेतृत्व करण्याची संधी.' },
    price: { en: 'Free to join. City Captains earn SIXXAB Credits for approved referrals.', hi: 'जुड़ना मुफ्त। City Captains को स्वीकृत रेफरल पर SIXXAB Credits मिलते हैं।', mr: 'सामील होणे मोफत. City Captains ना मंजूर रेफरलवर SIXXAB Credits मिळतात.' },
  },
  {
    id: 'builders', name: 'Business Builders',
    who: { en: 'Small business owners and would-be founders', hi: 'छोटे व्यवसाय के मालिक और नया व्यवसाय शुरू करने वाले', mr: 'लहान व्यवसायांचे मालक आणि नवीन व्यवसाय सुरू करू इच्छिणारे' },
    problem: { en: 'No senior or AI help you can afford.', hi: 'सीनियर या AI मदद जो आपके बजट में हो, नहीं मिलती।', mr: 'परवडेल अशी वरिष्ठ किंवा AI मदत मिळत नाही.' },
    gets: { en: 'A free AI Readiness Check, a fractional CxO team at a small-business price, and the partner path to start your own business.', hi: 'मुफ्त AI Readiness Check, छोटे व्यवसाय की कीमत पर फ्रैक्शनल CxO टीम, और अपना व्यवसाय शुरू करने का पार्टनर रास्ता।', mr: 'मोफत AI Readiness Check, लहान व्यवसायाला परवडेल अशा किमतीत फ्रॅक्शनल CxO टीम, आणि स्वतःचा व्यवसाय सुरू करण्याचा पार्टनर मार्ग.' },
    price: { en: 'Readiness check free. CxO team from ₹24,999 a month.', hi: 'Readiness check मुफ्त। CxO टीम ₹24,999 प्रति माह से।', mr: 'Readiness check मोफत. CxO टीम ₹24,999 प्रति महिन्यापासून.' },
  },
  {
    id: 'explorers', name: 'Young Explorers',
    who: { en: 'Students under 18, signed up by a parent', hi: '18 वर्ष से कम उम्र के छात्र, माता-पिता द्वारा पंजीकृत', mr: '18 वर्षांखालील विद्यार्थी, पालकांनी नोंदणी केलेले' },
    problem: { en: 'School rarely teaches life, money and AI skills.', hi: 'स्कूल में जीवन, पैसे और AI के कौशल कम सिखाए जाते हैं।', mr: 'शाळेत जीवन, पैसा आणि AI ची कौशल्ये क्वचितच शिकवली जातात.' },
    gets: { en: 'Learning only, at SIXXAB School: lessons a parent signs up for and manages. No member profile, no work, and nothing collected from the child.', hi: 'सिर्फ सीखना, SIXXAB School में: माता-पिता द्वारा चुने और संभाले गए पाठ। कोई मेंबर प्रोफाइल नहीं, कोई काम नहीं, और बच्चे से कोई जानकारी नहीं ली जाती।', mr: 'फक्त शिकणे, SIXXAB School मध्ये: पालकांनी निवडलेले आणि सांभाळलेले धडे. मेंबर प्रोफाइल नाही, काम नाही, आणि मुलाकडून कोणतीही माहिती घेतली जात नाही.' },
    price: { en: 'Free first chapters. A parent pays for any course.', hi: 'पहले अध्याय मुफ्त। किसी भी कोर्स का भुगतान माता-पिता करते हैं।', mr: 'पहिले धडे मोफत. कोणत्याही कोर्सचे पैसे पालक भरतात.' },
  },
];

export const doorById = (id: unknown): Door | undefined => DOORS.find((d) => d.id === id);
export const isMemberDoor = (id: unknown): id is MemberDoor => typeof id === 'string' && (MEMBER_DOOR_IDS as string[]).includes(id);

// ---------- The free AI Skill Check ----------

export type AgeBand = 'under18' | '18-24' | '25-34' | '35-49' | '50-59' | '60+';
export type Situation = 'studying' | 'working' | 'laidoff' | 'break' | 'freelance' | 'retired' | 'business';
export type Place = 'metro' | 'town' | 'abroad';
export type AiUse = 'never' | 'tried' | 'weekly' | 'build';
export type Hours = 'lt5' | '5-10' | '10-20' | '20+';
export type Delivered = 'none' | 'some' | 'many';
export type SkillArea = 'tech' | 'business' | 'sales' | 'operations' | 'creative' | 'trade' | 'teaching';

export interface SkillAnswers { age: AgeBand; situation: Situation; place: Place; ai: AiUse; hours: Hours; delivered: Delivered; area: SkillArea }

export interface SkillResult {
  /** 0 to 100: how ready you are for paid AI-assisted project work today. Age is never part of it. */
  score: number;
  door: DoorId;
  /** A second door that also fits, such as Bharat Hubs for someone in a smaller city. */
  alsoDoor: DoorId | null;
  /** Three skills to build next, in each language. */
  next: T[];
}

const AI_POINTS: Record<AiUse, number> = { never: 0, tried: 15, weekly: 30, build: 40 };
const HOUR_POINTS: Record<Hours, number> = { lt5: 5, '5-10': 10, '10-20': 15, '20+': 20 };
const DELIVERED_POINTS: Record<Delivered, number> = { none: 0, some: 20, many: 40 };

const NEXT: Record<SkillArea, T[]> = {
  tech: [
    { en: 'Build one AI agent that saves a business an hour a day', hi: 'एक AI एजेंट बनाएं जो किसी व्यवसाय का रोज़ एक घंटा बचाए', mr: 'एखाद्या व्यवसायाचा रोज एक तास वाचवणारा AI एजंट बनवा' },
    { en: 'Connect an AI model to a CRM or spreadsheet', hi: 'किसी AI मॉडल को CRM या स्प्रेडशीट से जोड़ें', mr: 'AI मॉडेलला CRM किंवा स्प्रेडशीटशी जोडा' },
    { en: 'Write a one-page case study of what you built', hi: 'आपने जो बनाया उसकी एक पेज की केस स्टडी लिखें', mr: 'तुम्ही जे बनवले त्याची एका पानाची केस स्टडी लिहा' },
  ],
  business: [
    { en: 'Turn a business problem into a one-page AI project scope', hi: 'किसी व्यावसायिक समस्या को एक पेज के AI प्रोजेक्ट स्कोप में बदलें', mr: 'व्यवसायातील समस्येला एका पानाच्या AI प्रोजेक्ट स्कोपमध्ये बदला' },
    { en: 'Read a P&L and show where AI saves money', hi: 'P&L पढ़ें और दिखाएं कि AI कहां पैसा बचाता है', mr: 'P&L वाचा आणि AI कुठे पैसे वाचवते ते दाखवा' },
    { en: 'Present a recommendation to an owner in 10 minutes', hi: '10 मिनट में किसी मालिक को सिफारिश प्रस्तुत करें', mr: '10 मिनिटांत मालकाला शिफारस सादर करा' },
  ],
  sales: [
    { en: 'Use AI to research a prospect in 5 minutes', hi: 'AI से 5 मिनट में किसी संभावित ग्राहक की जानकारी जुटाएं', mr: 'AI वापरून 5 मिनिटांत संभाव्य ग्राहकाची माहिती मिळवा' },
    { en: 'Write a follow-up sequence with AI and edit it in your voice', hi: 'AI से फॉलो-अप संदेश लिखें और उन्हें अपनी शैली में सुधारें', mr: 'AI ने फॉलो-अप संदेश लिहा आणि ते तुमच्या शैलीत सुधारा' },
    { en: 'Track a pipeline in a CRM', hi: 'CRM में पाइपलाइन ट्रैक करें', mr: 'CRM मध्ये पाइपलाइन ट्रॅक करा' },
  ],
  operations: [
    { en: 'Map a process step by step before automating it', hi: 'ऑटोमेट करने से पहले किसी प्रक्रिया को कदम-दर-कदम लिखें', mr: 'ऑटोमेट करण्यापूर्वी प्रक्रिया टप्प्याटप्प्याने मांडा' },
    { en: 'Automate one repeated task with an AI tool', hi: 'एक दोहराए जाने वाले काम को AI टूल से ऑटोमेट करें', mr: 'पुन्हा पुन्हा होणारे एक काम AI टूलने ऑटोमेट करा' },
    { en: 'Write a simple checklist others can follow', hi: 'एक सरल चेकलिस्ट लिखें जिसे दूसरे अपना सकें', mr: 'इतरांना पाळता येईल अशी सोपी चेकलिस्ट लिहा' },
  ],
  creative: [
    { en: 'Make a short video or post with AI tools, then edit it by hand', hi: 'AI टूल्स से छोटा वीडियो या पोस्ट बनाएं, फिर खुद सुधारें', mr: 'AI टूल्सने छोटा व्हिडिओ किंवा पोस्ट बनवा, मग स्वतः सुधारा' },
    { en: 'Write in a brand\'s voice in English and one Indian language', hi: 'किसी ब्रांड की शैली में अंग्रेज़ी और एक भारतीय भाषा में लिखें', mr: 'एखाद्या ब्रँडच्या शैलीत इंग्रजी आणि एका भारतीय भाषेत लिहा' },
    { en: 'Build a small portfolio of three pieces', hi: 'तीन कामों का छोटा पोर्टफोलियो बनाएं', mr: 'तीन कामांचा छोटा पोर्टफोलिओ बनवा' },
  ],
  trade: [
    { en: 'Take orders and payments on WhatsApp and UPI', hi: 'WhatsApp और UPI पर ऑर्डर और भुगतान लें', mr: 'WhatsApp आणि UPI वर ऑर्डर आणि पैसे घ्या' },
    { en: 'Use AI to write quotes and reply to customers', hi: 'AI से कोटेशन लिखें और ग्राहकों को जवाब दें', mr: 'AI ने कोटेशन लिहा आणि ग्राहकांना उत्तरे द्या' },
    { en: 'Show your work with before and after photos', hi: 'पहले और बाद की तस्वीरों से अपना काम दिखाएं', mr: 'आधी आणि नंतरच्या फोटोंनी तुमचे काम दाखवा' },
  ],
  teaching: [
    { en: 'Mentor one learner a week with a clear plan', hi: 'साफ योजना के साथ हर हफ्ते एक शिक्षार्थी को मेंटर करें', mr: 'स्पष्ट योजनेसह दर आठवड्याला एका शिकणाऱ्याला मार्गदर्शन करा' },
    { en: 'Use AI to prepare a lesson in half the time', hi: 'AI से आधे समय में पाठ तैयार करें', mr: 'AI ने अर्ध्या वेळेत धडा तयार करा' },
    { en: 'Turn your experience into a short course outline', hi: 'अपने अनुभव को एक छोटे कोर्स की रूपरेखा में बदलें', mr: 'तुमच्या अनुभवाला छोट्या कोर्सच्या आराखड्यात बदला' },
  ],
};
const AI_BASICS: T = { en: 'Use an AI assistant every day for one real task', hi: 'हर दिन एक असली काम के लिए AI असिस्टेंट का उपयोग करें', mr: 'दररोज एका खऱ्या कामासाठी AI असिस्टंट वापरा' };

/** Picks the door and the readiness score. Under-18s always get Young Explorers and no score. */
export function skillCheck(a: SkillAnswers): SkillResult {
  if (a.age === 'under18') return { score: 0, door: 'explorers', alsoDoor: null, next: [] };
  const score = Math.min(100, AI_POINTS[a.ai] + HOUR_POINTS[a.hours] + DELIVERED_POINTS[a.delivered]);
  const senior = a.age === '60+' || (a.age === '50-59' && a.area === 'teaching');
  const young = a.age === '18-24';
  let door: DoorId;
  if (a.situation === 'business') door = 'builders';
  else if (a.situation === 'retired' || senior) door = 'wisdom';
  else if (a.situation === 'break') door = 'returnship';
  else if (a.situation === 'studying') door = 'launchpad';
  else if (a.situation === 'laidoff') door = young ? 'launchpad' : 'comeback';
  else if (a.situation === 'freelance') door = 'guild';
  else door = young ? 'launchpad' : a.area === 'trade' || a.area === 'creative' ? 'guild' : 'comeback';
  const alsoDoor: DoorId | null = a.place === 'town' ? 'bharat' : null;
  const next = a.ai === 'never' || a.ai === 'tried' ? [AI_BASICS, ...NEXT[a.area].slice(0, 2)] : NEXT[a.area].slice(0, 3);
  return { score, door, alsoDoor, next };
}

/** Applicants by the door they joined through, most first; "none" for those who came before the doors. */
export function applicantsByDoor(members: { door?: string | null }[]): { door: string; count: number }[] {
  const out = new Map<string, number>();
  for (const m of members) {
    const key = isMemberDoor(m.door) ? m.door : 'none';
    out.set(key, (out.get(key) ?? 0) + 1);
  }
  return [...out.entries()].map(([door, count]) => ({ door, count })).sort((x, y) => y.count - x.count || x.door.localeCompare(y.door));
}
