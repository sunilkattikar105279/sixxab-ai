// cxo.sixxab.com/doors: the eight doors into the CxO Network, in English, Hindi and Marathi, with the free AI Skill
// Check. The check runs in the browser only; nothing is sent until someone applies, and the application form asks
// before it adds the door or the score. Under-18s are sent to SIXXAB School for a parent to sign them up, and none of
// their answers are kept. No price here is final and nothing here promises earnings or work.
import React, { useEffect, useState } from 'react';
import { Brand } from './ui';
import { ShareBar } from './CxoShareBar';
import { DOORS, LANGS, LANG_LABEL, doorById, skillCheck, type AgeBand, type AiUse, type Delivered, type DoorId, type Hours, type Lang, type Place, type Situation, type SkillAnswers, type SkillArea, type SkillResult } from '../../core/doors';
import { forgetCheck, setCheckScore, setDoor } from './cxoShare';

const SCHOOL = 'https://school.sixxab.com';
const LANG_KEY = 'cxo.lang';

type S = Record<Lang, string>;
const t = (s: S, l: Lang) => s[l] || s.en;

const UI = {
  eyebrow: { en: 'SIXXAB CxO Network · Free for every age and skill', hi: 'SIXXAB CxO Network · हर उम्र और हर कौशल के लिए मुफ्त', mr: 'SIXXAB CxO Network · प्रत्येक वय आणि कौशल्यासाठी मोफत' },
  title: { en: 'Pick your door', hi: 'अपना दरवाज़ा चुनें', mr: 'तुमचा दरवाजा निवडा' },
  em: { en: 'and find your way to paid work', hi: 'और पेड काम तक अपना रास्ता पाएं', mr: 'आणि पेड कामापर्यंत तुमचा मार्ग शोधा' },
  sub: {
    en: 'Graduates, professionals between roles, people returning after a break, seniors, freelancers, small-town talent and business owners: each has a free door into the network. Teams of all ages deliver AI projects for growing businesses, with AI agents on every team. A person at SIXXAB reviews every application.',
    hi: 'ग्रेजुएट, नौकरी के बीच के प्रोफेशनल, ब्रेक के बाद लौटने वाले, वरिष्ठ, फ्रीलांसर, छोटे शहरों की प्रतिभा और व्यवसाय मालिक: सबके लिए नेटवर्क में एक मुफ्त दरवाज़ा है। हर उम्र की टीमें AI एजेंट्स के साथ बढ़ते व्यवसायों के लिए AI प्रोजेक्ट करती हैं। हर आवेदन SIXXAB का एक व्यक्ति देखता है।',
    mr: 'पदवीधर, नोकरीच्या शोधातील व्यावसायिक, ब्रेकनंतर परत येणारे, ज्येष्ठ, फ्रीलान्सर, लहान शहरांतील गुणवत्ता आणि व्यवसाय मालक: प्रत्येकासाठी नेटवर्कमध्ये एक मोफत दरवाजा आहे. सर्व वयोगटांच्या टीम AI एजंट्ससोबत वाढत्या व्यवसायांसाठी AI प्रोजेक्ट करतात. प्रत्येक अर्ज SIXXAB मधील एक व्यक्ती पाहते.',
  },
  takeCheck: { en: 'Take the free AI Skill Check', hi: 'मुफ्त AI Skill Check दें', mr: 'मोफत AI Skill Check द्या' },
  seeDoors: { en: 'See the eight doors', hi: 'आठ दरवाज़े देखें', mr: 'आठ दरवाजे पहा' },
  doorsEyebrow: { en: 'Eight doors, one network', hi: 'आठ दरवाज़े, एक नेटवर्क', mr: 'आठ दरवाजे, एक नेटवर्क' },
  doorsH: { en: 'Every door is free to walk through', hi: 'हर दरवाज़े से जुड़ना मुफ्त है', mr: 'प्रत्येक दरवाजातून सामील होणे मोफत आहे' },
  forWho: { en: 'For', hi: 'किसके लिए', mr: 'कोणासाठी' },
  problem: { en: 'The problem', hi: 'समस्या', mr: 'समस्या' },
  youGet: { en: 'You get', hi: 'आपको मिलेगा', mr: 'तुम्हाला मिळेल' },
  choose: { en: 'Choose this door', hi: 'यह दरवाज़ा चुनें', mr: 'हा दरवाजा निवडा' },
  parents: { en: 'Parents: open SIXXAB School', hi: 'माता-पिता: SIXXAB School खोलें', mr: 'पालक: SIXXAB School उघडा' },
  priceNote: { en: 'Prices are the founding offer and may change; each offer shows your share before you accept. Nothing here promises earnings or work.', hi: 'कीमतें शुरुआती ऑफर हैं और बदल सकती हैं; हर ऑफर स्वीकार करने से पहले आपका हिस्सा दिखाता है। यहां कमाई या काम का कोई वादा नहीं है।', mr: 'किमती सुरुवातीची ऑफर आहेत आणि बदलू शकतात; प्रत्येक ऑफर स्वीकारण्यापूर्वी तुमचा हिस्सा दाखवते. इथे कमाई किंवा कामाचे कोणतेही वचन नाही.' },
  checkEyebrow: { en: 'Free AI Skill Check · 7 questions · 2 minutes', hi: 'मुफ्त AI Skill Check · 7 प्रश्न · 2 मिनट', mr: 'मोफत AI Skill Check · 7 प्रश्न · 2 मिनिटे' },
  checkH: { en: 'Find your door and your next three skills', hi: 'अपना दरवाज़ा और अगले तीन कौशल जानें', mr: 'तुमचा दरवाजा आणि पुढील तीन कौशल्ये जाणून घ्या' },
  checkPrivacy: { en: 'Your answers stay on this device. Nothing is sent unless you apply, and the form asks before adding your score.', hi: 'आपके जवाब इसी डिवाइस पर रहते हैं। आवेदन किए बिना कुछ नहीं भेजा जाता, और स्कोर जोड़ने से पहले फॉर्म पूछता है।', mr: 'तुमची उत्तरे याच डिव्हाइसवर राहतात. अर्ज केल्याशिवाय काहीही पाठवले जात नाही, आणि स्कोर जोडण्यापूर्वी फॉर्म विचारतो.' },
  qAge: { en: 'Your age', hi: 'आपकी उम्र', mr: 'तुमचे वय' },
  qSituation: { en: 'Where you are today', hi: 'आज आप कहां हैं', mr: 'आज तुम्ही कुठे आहात' },
  qPlace: { en: 'Where you live', hi: 'आप कहां रहते हैं', mr: 'तुम्ही कुठे राहता' },
  qAi: { en: 'How you use AI tools', hi: 'आप AI टूल्स का कैसे उपयोग करते हैं', mr: 'तुम्ही AI टूल्स कसे वापरता' },
  qHours: { en: 'Hours a week you can give', hi: 'हफ्ते में कितने घंटे दे सकते हैं', mr: 'आठवड्याला किती तास देऊ शकता' },
  qDelivered: { en: 'Paid work you have delivered for a client or employer', hi: 'क्लाइंट या कंपनी के लिए किया गया पेड काम', mr: 'क्लायंट किंवा कंपनीसाठी केलेले पेड काम' },
  qArea: { en: 'Your strongest area', hi: 'आपका सबसे मज़बूत क्षेत्र', mr: 'तुमचे सर्वात मजबूत क्षेत्र' },
  seeResult: { en: 'See my door', hi: 'मेरा दरवाज़ा दिखाएं', mr: 'माझा दरवाजा दाखवा' },
  answerAll: { en: 'Answer all seven questions to see your door.', hi: 'अपना दरवाज़ा देखने के लिए सभी सात प्रश्नों के उत्तर दें।', mr: 'तुमचा दरवाजा पाहण्यासाठी सातही प्रश्नांची उत्तरे द्या.' },
  under18: { en: 'This check and the network are for people 18 and over. A parent can sign you up for free lessons at SIXXAB School. We have not kept any of your answers.', hi: 'यह चेक और नेटवर्क 18 वर्ष और उससे अधिक उम्र वालों के लिए है। माता-पिता आपको SIXXAB School के मुफ्त पाठों के लिए पंजीकृत कर सकते हैं। हमने आपका कोई उत्तर नहीं रखा है।', mr: 'हा चेक आणि नेटवर्क 18 वर्षे व त्याहून अधिक वयाच्या लोकांसाठी आहे. पालक तुमची SIXXAB School च्या मोफत धड्यांसाठी नोंदणी करू शकतात. आम्ही तुमचे कोणतेही उत्तर ठेवलेले नाही.' },
  yourScore: { en: 'Your AI work-readiness', hi: 'आपकी AI वर्क-रेडीनेस', mr: 'तुमची AI वर्क-रेडीनेस' },
  scoreNote: { en: 'Out of 100, from your AI use, your hours and the work you have delivered. Age is never part of it.', hi: '100 में से, आपके AI उपयोग, घंटों और किए गए काम के आधार पर। उम्र कभी इसका हिस्सा नहीं।', mr: '100 पैकी, तुमचा AI वापर, तास आणि केलेले काम यावरून. वय कधीच याचा भाग नाही.' },
  yourDoor: { en: 'Your door', hi: 'आपका दरवाज़ा', mr: 'तुमचा दरवाजा' },
  alsoFits: { en: 'Also fits you', hi: 'यह भी आपके लिए है', mr: 'हेही तुमच्यासाठी आहे' },
  nextSkills: { en: 'Three skills to build next', hi: 'अगले तीन कौशल', mr: 'पुढील तीन कौशल्ये' },
  applyDoor: { en: 'Apply free through this door', hi: 'इस दरवाज़े से मुफ्त आवेदन करें', mr: 'या दरवाजातून मोफत अर्ज करा' },
  workEyebrow: { en: 'How members work together', hi: 'सदस्य मिलकर कैसे काम करते हैं', mr: 'सदस्य एकत्र कसे काम करतात' },
  workH: { en: 'Mixed-age teams, mentors and small paid tasks', hi: 'हर उम्र की टीमें, मेंटर और छोटे पेड टास्क', mr: 'सर्व वयोगटांच्या टीम, मेंटर आणि छोटी पेड कामे' },
  ladderEyebrow: { en: 'The member ladder', hi: 'सदस्य की सीढ़ी', mr: 'सदस्याची शिडी' },
  ladderH: { en: 'From your first step to your own business', hi: 'पहले कदम से अपने व्यवसाय तक', mr: 'पहिल्या पावलापासून स्वतःच्या व्यवसायापर्यंत' },
  shareH: { en: 'Know someone who needs a door?', hi: 'किसी को जानते हैं जिसे एक दरवाज़ा चाहिए?', mr: 'कोणाला ओळखता ज्याला एक दरवाजा हवा आहे?' },
  shareLabel: { en: 'Share this page', hi: 'यह पेज शेयर करें', mr: 'हे पेज शेअर करा' },
  langLabel: { en: 'Language', hi: 'भाषा', mr: 'भाषा' },
  navNetwork: { en: 'The network', hi: 'नेटवर्क', mr: 'नेटवर्क' },
  navPartners: { en: 'Partner program', hi: 'पार्टनर प्रोग्राम', mr: 'पार्टनर प्रोग्राम' },
  signIn: { en: 'Sign in', hi: 'साइन इन', mr: 'साइन इन' },
} satisfies Record<string, S>;

type Opt<V extends string> = { v: V; l: S };
const AGES: Opt<AgeBand>[] = [
  { v: 'under18', l: { en: 'Under 18', hi: '18 से कम', mr: '18 पेक्षा कमी' } },
  { v: '18-24', l: { en: '18 to 24', hi: '18 से 24', mr: '18 ते 24' } },
  { v: '25-34', l: { en: '25 to 34', hi: '25 से 34', mr: '25 ते 34' } },
  { v: '35-49', l: { en: '35 to 49', hi: '35 से 49', mr: '35 ते 49' } },
  { v: '50-59', l: { en: '50 to 59', hi: '50 से 59', mr: '50 ते 59' } },
  { v: '60+', l: { en: '60 or over', hi: '60 या अधिक', mr: '60 किंवा अधिक' } },
];
const SITUATIONS: Opt<Situation>[] = [
  { v: 'studying', l: { en: 'Studying or just graduated', hi: 'पढ़ाई कर रहे या अभी ग्रेजुएट', mr: 'शिकत आहे किंवा नुकताच पदवीधर' } },
  { v: 'working', l: { en: 'Working', hi: 'नौकरी कर रहे', mr: 'नोकरी करत आहे' } },
  { v: 'laidoff', l: { en: 'Laid off or between roles', hi: 'लेऑफ या नौकरी के बीच', mr: 'लेऑफ किंवा नोकरीच्या शोधात' } },
  { v: 'break', l: { en: 'Coming back after a break', hi: 'ब्रेक के बाद लौट रहे', mr: 'ब्रेकनंतर परत येत आहे' } },
  { v: 'freelance', l: { en: 'Freelance or gig work', hi: 'फ्रीलांस या गिग काम', mr: 'फ्रीलान्स किंवा गिग काम' } },
  { v: 'retired', l: { en: 'Retired', hi: 'रिटायर्ड', mr: 'निवृत्त' } },
  { v: 'business', l: { en: 'Run or starting a business', hi: 'व्यवसाय चला रहे या शुरू कर रहे', mr: 'व्यवसाय चालवत आहे किंवा सुरू करत आहे' } },
];
const PLACES: Opt<Place>[] = [
  { v: 'metro', l: { en: 'A metro city', hi: 'महानगर', mr: 'महानगर' } },
  { v: 'town', l: { en: 'A smaller city or town', hi: 'छोटा शहर या कस्बा', mr: 'लहान शहर किंवा गाव' } },
  { v: 'abroad', l: { en: 'Outside India', hi: 'भारत के बाहर', mr: 'भारताबाहेर' } },
];
const AIS: Opt<AiUse>[] = [
  { v: 'never', l: { en: 'Not yet', hi: 'अभी नहीं', mr: 'अजून नाही' } },
  { v: 'tried', l: { en: 'Tried a chatbot', hi: 'चैटबॉट आज़माया', mr: 'चॅटबॉट वापरून पाहिला' } },
  { v: 'weekly', l: { en: 'Every week for work', hi: 'काम के लिए हर हफ्ते', mr: 'कामासाठी दर आठवड्याला' } },
  { v: 'build', l: { en: 'I build with AI', hi: 'मैं AI से बनाता/बनाती हूं', mr: 'मी AI वापरून बनवतो/बनवते' } },
];
const HOURS: Opt<Hours>[] = [
  { v: 'lt5', l: { en: 'Under 5', hi: '5 से कम', mr: '5 पेक्षा कमी' } },
  { v: '5-10', l: { en: '5 to 10', hi: '5 से 10', mr: '5 ते 10' } },
  { v: '10-20', l: { en: '10 to 20', hi: '10 से 20', mr: '10 ते 20' } },
  { v: '20+', l: { en: '20 or more', hi: '20 या अधिक', mr: '20 किंवा अधिक' } },
];
const DELIVERED: Opt<Delivered>[] = [
  { v: 'none', l: { en: 'None yet', hi: 'अभी नहीं', mr: 'अजून नाही' } },
  { v: 'some', l: { en: 'One to five projects', hi: 'एक से पांच प्रोजेक्ट', mr: 'एक ते पाच प्रोजेक्ट' } },
  { v: 'many', l: { en: 'Many, over years', hi: 'कई, वर्षों से', mr: 'अनेक, वर्षानुवर्षे' } },
];
const AREAS: Opt<SkillArea>[] = [
  { v: 'tech', l: { en: 'Technology', hi: 'टेक्नोलॉजी', mr: 'तंत्रज्ञान' } },
  { v: 'business', l: { en: 'Business and finance', hi: 'व्यवसाय और वित्त', mr: 'व्यवसाय आणि वित्त' } },
  { v: 'sales', l: { en: 'Sales and marketing', hi: 'सेल्स और मार्केटिंग', mr: 'सेल्स आणि मार्केटिंग' } },
  { v: 'operations', l: { en: 'Operations', hi: 'ऑपरेशन्स', mr: 'ऑपरेशन्स' } },
  { v: 'creative', l: { en: 'Design and content', hi: 'डिज़ाइन और कंटेंट', mr: 'डिझाइन आणि कंटेंट' } },
  { v: 'trade', l: { en: 'A trade or hands-on skill', hi: 'कारीगरी या हाथ का हुनर', mr: 'कारागिरी किंवा हाताचे कौशल्य' } },
  { v: 'teaching', l: { en: 'Teaching and mentoring', hi: 'पढ़ाना और मार्गदर्शन', mr: 'शिकवणे आणि मार्गदर्शन' } },
];

const WAYS: { h: S; p: S }[] = [
  { h: { en: 'Mixed-age project teams', hi: 'हर उम्र की प्रोजेक्ट टीमें', mr: 'सर्व वयोगटांच्या प्रोजेक्ट टीम' }, p: { en: 'An experienced lead, mid-career members and newcomers deliver each client project together, with AI agents.', hi: 'एक अनुभवी लीड, मिड-करियर सदस्य और नए लोग मिलकर AI एजेंट्स के साथ हर क्लाइंट प्रोजेक्ट करते हैं।', mr: 'एक अनुभवी लीड, मिड-करिअर सदस्य आणि नवीन लोक मिळून AI एजंट्ससोबत प्रत्येक क्लायंट प्रोजेक्ट करतात.' } },
  { h: { en: 'Mentor pairs', hi: 'मेंटर जोड़ियां', mr: 'मेंटर जोड्या' }, p: { en: 'Senior members guide two to four newer members for six weeks.', hi: 'वरिष्ठ सदस्य छह हफ्ते तक दो से चार नए सदस्यों का मार्गदर्शन करते हैं।', mr: 'ज्येष्ठ सदस्य सहा आठवडे दोन ते चार नवीन सदस्यांना मार्गदर्शन करतात.' } },
  { h: { en: 'Small paid tasks', hi: 'छोटे पेड टास्क', mr: 'छोटी पेड कामे' }, p: { en: 'Research, slides, calling lists, content and data work split from live projects, so you can earn before you lead.', hi: 'लाइव प्रोजेक्ट से निकले रिसर्च, स्लाइड, कॉलिंग लिस्ट, कंटेंट और डेटा के काम, ताकि आप लीड करने से पहले कमा सकें।', mr: 'लाइव्ह प्रोजेक्टमधून आलेली रिसर्च, स्लाइड्स, कॉलिंग लिस्ट, कंटेंट आणि डेटाची कामे, म्हणजे नेतृत्व करण्यापूर्वी कमाई करता येईल.' } },
  { h: { en: 'City hubs and peer circles', hi: 'सिटी हब और पीयर सर्कल', mr: 'सिटी हब आणि पीअर सर्कल' }, p: { en: 'A monthly meetup in your city and an online circle of 8 to 12 people with your skill, every two weeks.', hi: 'आपके शहर में हर महीने एक मीटअप और आपके कौशल वाले 8 से 12 लोगों का ऑनलाइन सर्कल, हर दो हफ्ते।', mr: 'तुमच्या शहरात दर महिन्याला भेट आणि तुमच्या कौशल्याच्या 8 ते 12 लोकांचे ऑनलाइन सर्कल, दर दोन आठवड्यांनी.' } },
];

const LADDER: { h: S; p: S }[] = [
  { h: { en: 'Join', hi: 'जुड़ें', mr: 'सामील व्हा' }, p: { en: 'Free sign-up through your door and the AI Skill Check.', hi: 'अपने दरवाज़े से मुफ्त साइन-अप और AI Skill Check।', mr: 'तुमच्या दरवाजातून मोफत साइन-अप आणि AI Skill Check.' } },
  { h: { en: 'Learn', hi: 'सीखें', mr: 'शिका' }, p: { en: 'Your door\'s free track and a badge, approved by a person at SIXXAB.', hi: 'आपके दरवाज़े का मुफ्त कोर्स और बैज, SIXXAB के व्यक्ति द्वारा स्वीकृत।', mr: 'तुमच्या दरवाजाचा मोफत कोर्स आणि बॅज, SIXXAB मधील व्यक्तीकडून मंजूर.' } },
  { h: { en: 'Shadow', hi: 'साथ में सीखें', mr: 'सोबत शिका' }, p: { en: 'A seat next to a live project, for 4 weeks at most.', hi: 'लाइव प्रोजेक्ट के साथ एक सीट, अधिकतम 4 हफ्ते।', mr: 'लाइव्ह प्रोजेक्टसोबत एक जागा, जास्तीत जास्त 4 आठवडे.' } },
  { h: { en: 'Contribute', hi: 'योगदान दें', mr: 'योगदान द्या' }, p: { en: 'Small paid tasks from project teams.', hi: 'प्रोजेक्ट टीमों से छोटे पेड टास्क।', mr: 'प्रोजेक्ट टीमकडून छोटी पेड कामे.' } },
  { h: { en: 'Deliver', hi: 'डिलीवर करें', mr: 'डिलिव्हर करा' }, p: { en: 'A paid seat on a client project.', hi: 'क्लाइंट प्रोजेक्ट पर पेड सीट।', mr: 'क्लायंट प्रोजेक्टवर पेड जागा.' } },
  { h: { en: 'Lead', hi: 'नेतृत्व करें', mr: 'नेतृत्व करा' }, p: { en: 'Lead a team, mentor others or become a City Captain.', hi: 'टीम का नेतृत्व करें, दूसरों के मेंटर बनें या City Captain बनें।', mr: 'टीमचे नेतृत्व करा, इतरांचे मेंटर व्हा किंवा City Captain व्हा.' } },
  { h: { en: 'Partner', hi: 'पार्टनर बनें', mr: 'पार्टनर व्हा' }, p: { en: 'Start your own business on the SIXXAB platform, once a person approves it.', hi: 'SIXXAB प्लेटफॉर्म पर अपना व्यवसाय शुरू करें, स्वीकृति के बाद।', mr: 'SIXXAB प्लॅटफॉर्मवर स्वतःचा व्यवसाय सुरू करा, मंजुरीनंतर.' } },
];

function initialLang(): Lang {
  const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('lang');
  if (q === 'en' || q === 'hi' || q === 'mr') return q;
  try { const s = localStorage.getItem(LANG_KEY); if (s === 'en' || s === 'hi' || s === 'mr') return s; } catch { /* private mode */ }
  return 'en';
}

export default function CxoDoors({ signedIn }: { signedIn: boolean }) {
  const [lang, setLang] = useState<Lang>(initialLang);
  useEffect(() => {
    try { localStorage.setItem(LANG_KEY, lang); } catch { /* private mode */ }
    document.documentElement.lang = lang === 'en' ? 'en' : lang === 'hi' ? 'hi' : 'mr';
  }, [lang]);
  const applyHref = signedIn ? '/cxo?tab=profile' : '/login?next=cxo';
  const go = (door: DoorId) => { setDoor(door); location.assign(applyHref); };
  return (
    <div className="cxl" lang={lang}>
      <header className="cxl-nav">
        <div className="cxl-nav-brand"><Brand /><span className="cxl-nav-tag">CxO Network</span></div>
        <nav className="cxl-nav-links" aria-label="CxO Network pages">
          <a href="/cxo">{t(UI.navNetwork, lang)}</a>
          <a href="#doors">{t(UI.seeDoors, lang)}</a>
          <a href="#check">AI Skill Check</a>
          <a href="/cxo/partners">{t(UI.navPartners, lang)}</a>
        </nav>
        <div className="cxl-nav-cta">
          <label className="cxd-lang"><span className="sr-only">{t(UI.langLabel, lang)}</span>
            <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label={t(UI.langLabel, lang)}>
              {LANGS.map((l) => <option key={l} value={l}>{LANG_LABEL[l]}</option>)}
            </select>
          </label>
          {!signedIn && <a className="cxl-link" href="/login?next=cxo">{t(UI.signIn, lang)}</a>}
          <a className="btn-primary cxl-btn-sm" href="#check">{t(UI.takeCheck, lang)}</a>
        </div>
      </header>

      <section className="cxl-hero cxl-hero-apply">
        <div className="cxl-hero-copy">
          <p className="cxl-eyebrow">{t(UI.eyebrow, lang)}</p>
          <h1 className="cxl-h1">{t(UI.title, lang)} <em>{t(UI.em, lang)}</em></h1>
          <p className="cxl-sub">{t(UI.sub, lang)}</p>
          <div className="cxl-actions">
            <a className="btn-primary" href="#check">{t(UI.takeCheck, lang)}</a>
            <a className="btn-ghost cxl-ghost" href="#doors">{t(UI.seeDoors, lang)}</a>
          </div>
          <ShareBar page="doors" label={t(UI.shareLabel, lang)} />
        </div>
        <figure className="cxl-hero-vis cxl-hero-vis-crop">
          <img src="/media/team-functions.webp" alt="One leader at the centre, connected to teams for finance, legal, people and technology" loading="eager" decoding="async" />
        </figure>
      </section>

      <section id="doors" className="cxl-sec cxl-deep" aria-labelledby="doors-h">
        <div className="cxl-wrap">
          <p className="cxl-eyebrow">{t(UI.doorsEyebrow, lang)}</p>
          <h2 id="doors-h" className="cxl-h2">{t(UI.doorsH, lang)}</h2>
          <ul className="cxl-cards cxl-cards-4 cxd-doors">
            {DOORS.map((d, i) => (
              <li key={d.id} id={`door-${d.id}`} className="cxd-door">
                <span className="cxd-num">{i + 1}</span>
                <h3>{d.name}</h3>
                <p className="cxd-who"><strong>{t(UI.forWho, lang)}:</strong> {t(d.who, lang)}</p>
                <p><strong>{t(UI.problem, lang)}:</strong> {t(d.problem, lang)}</p>
                <p><strong>{t(UI.youGet, lang)}:</strong> {t(d.gets, lang)}</p>
                <p className="cxd-price">{t(d.price, lang)}</p>
                {d.id === 'explorers'
                  ? <a className="btn-ghost cxl-ghost cxl-btn-sm" href={SCHOOL}>{t(UI.parents, lang)}</a>
                  : <button type="button" className="btn-primary cxl-btn-sm" onClick={() => go(d.id)}>{t(UI.choose, lang)}</button>}
              </li>
            ))}
          </ul>
          <p className="cxl-note">{t(UI.priceNote, lang)}</p>
        </div>
      </section>

      <SkillCheck lang={lang} onApply={go} />

      <section className="cxl-sec cxl-deep" aria-labelledby="work-h">
        <div className="cxl-wrap">
          <p className="cxl-eyebrow">{t(UI.workEyebrow, lang)}</p>
          <h2 id="work-h" className="cxl-h2">{t(UI.workH, lang)}</h2>
          <ul className="cxl-cards cxl-cards-4">{WAYS.map((w) => <li key={w.h.en}><h3>{t(w.h, lang)}</h3><p>{t(w.p, lang)}</p></li>)}</ul>
        </div>
      </section>

      <section className="cxl-sec" aria-labelledby="ladder-h">
        <div className="cxl-wrap">
          <p className="cxl-eyebrow">{t(UI.ladderEyebrow, lang)}</p>
          <h2 id="ladder-h" className="cxl-h2">{t(UI.ladderH, lang)}</h2>
          <ol className="cxl-steps">
            {LADDER.map((s, i) => <li key={s.h.en}><span className="cxl-step-n">{i + 1}</span><div><h3>{t(s.h, lang)}</h3><p>{t(s.p, lang)}</p></div></li>)}
          </ol>
        </div>
      </section>

      <section className="cxl-sec cxl-closing">
        <div className="cxl-wrap">
          <h2 className="cxl-h2">{t(UI.shareH, lang)}</h2>
          <ShareBar page="doors" center label={t(UI.shareLabel, lang)} />
        </div>
      </section>

      <footer className="cxl-foot">
        <span>© {new Date().getFullYear()} SIXXAB AI</span>
        <a href="/cxo">CxO Network</a>
        <a href="https://sixxab.ai">sixxab.ai</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
      </footer>
    </div>
  );
}

function Seg<V extends string>({ legend, opts, value, onPick, lang, name }: { legend: string; opts: Opt<V>[]; value: V | undefined; onPick: (v: V) => void; lang: Lang; name: string }) {
  return (
    <fieldset className="cxl-seg cxd-seg">
      <legend>{legend}</legend>
      {opts.map((o) => (
        <button key={o.v} type="button" className={value === o.v ? 'on' : ''} aria-pressed={value === o.v} data-q={name} data-v={o.v} onClick={() => onPick(o.v)}>{t(o.l, lang)}</button>
      ))}
    </fieldset>
  );
}

function SkillCheck({ lang, onApply }: { lang: Lang; onApply: (d: DoorId) => void }) {
  const [a, setA] = useState<Partial<SkillAnswers>>({});
  const [result, setResult] = useState<SkillResult | null>(null);
  const [missing, setMissing] = useState(false);
  const pick = <K extends keyof SkillAnswers>(k: K, v: SkillAnswers[K]) => { setA((x) => ({ ...x, [k]: v })); setResult(null); setMissing(false); };
  const minor = a.age === 'under18';

  function see() {
    const keys: (keyof SkillAnswers)[] = ['age', 'situation', 'place', 'ai', 'hours', 'delivered', 'area'];
    if (keys.some((k) => !a[k])) { setMissing(true); return; }
    const r = skillCheck(a as SkillAnswers);
    setResult(r);
    if (r.door !== 'explorers') setCheckScore(r.score);
  }

  const door = result ? doorById(result.door) : undefined;
  const also = result?.alsoDoor ? doorById(result.alsoDoor) : undefined;
  return (
    <section id="check" className="cxl-sec" aria-labelledby="check-h">
      <div className="cxl-wrap">
        <p className="cxl-eyebrow">{t(UI.checkEyebrow, lang)}</p>
        <h2 id="check-h" className="cxl-h2">{t(UI.checkH, lang)}</h2>
        <p className="cxl-intro">{t(UI.checkPrivacy, lang)}</p>
        <div className="cxl-calc glass-card cxd-check">
          <Seg name="age" legend={`1. ${t(UI.qAge, lang)}`} opts={AGES} value={a.age} onPick={(v) => { if (v === 'under18') forgetCheck(); setA(v === 'under18' ? { age: v } : (x) => ({ ...x, age: v })); setResult(null); setMissing(false); }} lang={lang} />
          {minor ? (
            <div className="cxd-minor" role="status">
              <p>{t(UI.under18, lang)}</p>
              <a className="btn-primary" href={SCHOOL}>{t(UI.parents, lang)}</a>
            </div>
          ) : (
            <>
              <Seg name="situation" legend={`2. ${t(UI.qSituation, lang)}`} opts={SITUATIONS} value={a.situation} onPick={(v) => pick('situation', v)} lang={lang} />
              <Seg name="place" legend={`3. ${t(UI.qPlace, lang)}`} opts={PLACES} value={a.place} onPick={(v) => pick('place', v)} lang={lang} />
              <Seg name="ai" legend={`4. ${t(UI.qAi, lang)}`} opts={AIS} value={a.ai} onPick={(v) => pick('ai', v)} lang={lang} />
              <Seg name="hours" legend={`5. ${t(UI.qHours, lang)}`} opts={HOURS} value={a.hours} onPick={(v) => pick('hours', v)} lang={lang} />
              <Seg name="delivered" legend={`6. ${t(UI.qDelivered, lang)}`} opts={DELIVERED} value={a.delivered} onPick={(v) => pick('delivered', v)} lang={lang} />
              <Seg name="area" legend={`7. ${t(UI.qArea, lang)}`} opts={AREAS} value={a.area} onPick={(v) => pick('area', v)} lang={lang} />
              {missing && <p className="error">{t(UI.answerAll, lang)}</p>}
              <div className="cxl-actions"><button type="button" className="btn-primary" onClick={see}>{t(UI.seeResult, lang)}</button></div>
            </>
          )}
          {result && door && !minor && (
            <div className="cxd-result" role="status" aria-live="polite">
              <div><p className="cxl-eyebrow">{t(UI.yourScore, lang)}</p><span className="cxl-stat">{result.score} / 100</span><p className="cxl-note">{t(UI.scoreNote, lang)}</p></div>
              <div>
                <p className="cxl-eyebrow">{t(UI.yourDoor, lang)}</p>
                <h3>{door.name}</h3>
                <p>{t(door.gets, lang)}</p>
                {also && <p className="small"><strong>{t(UI.alsoFits, lang)}:</strong> {also.name}. {t(also.gets, lang)}</p>}
              </div>
              <div>
                <p className="cxl-eyebrow">{t(UI.nextSkills, lang)}</p>
                <ol className="cxd-next">{result.next.map((n) => <li key={n.en}>{t(n, lang)}</li>)}</ol>
                <button type="button" className="btn-primary" onClick={() => onApply(door.id)}>{t(UI.applyDoor, lang)}</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
