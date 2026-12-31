import fs from 'node:fs';
// The "not open yet" page every closed SIXXAB sector platform publishes, in English, Hindi and Marathi (step 2 and step 9
// of the SIXXAB platform standard in core/sectors.ts). Each sector keeps its own colours. Plain HTML: no script, no form,
// nothing stored, and kept out of search. The Hindi and Marathi were written by Claude: have a native speaker read them.
const GO = { en: 'Go to sixxab.ai', hi: 'sixxab.ai पर जाएँ', mr: 'sixxab.ai वर जा' };
const CHECKS = { en: 'We are finishing the legal and privacy checks.', hi: 'हम कानूनी और गोपनीयता जाँच पूरी कर रहे हैं।', mr: 'आम्ही कायदेशीर आणि गोपनीयता तपासण्या पूर्ण करत आहोत.' };

export const CLOSED_TEXT = {
  agri: {
    name: 'SIXXAB Agri', bg: '#b5dc6a', ink: '#16351f',
    en: [CHECKS.en, 'For crop problems, call the free Kisan Call Centre on 1800-180-1551.'],
    hi: [CHECKS.hi, 'फसल की समस्या के लिए मुफ़्त किसान कॉल सेंटर 1800-180-1551 पर कॉल करें।'],
    mr: [CHECKS.mr, 'पिकाच्या अडचणींसाठी मोफत किसान कॉल सेंटर 1800-180-1551 वर कॉल करा.'],
  },
  bazaar: {
    name: 'SIXXAB Bazaar', bg: '#9bd8f1', ink: '#3a0f16',
    en: ['We are finishing the legal and tax checks for shops, wholesalers and brands.'],
    hi: ['हम दुकानों, थोक विक्रेताओं और ब्रांडों के लिए कानूनी और कर जाँच पूरी कर रहे हैं।'],
    mr: ['आम्ही दुकाने, घाऊक विक्रेते आणि ब्रँडसाठी कायदेशीर आणि कर तपासण्या पूर्ण करत आहोत.'],
  },
  finserv: {
    name: 'SIXXAB Finserv', bg: '#c9b8f2', ink: '#0b3a40',
    en: [CHECKS.en, 'We are not a bank, lender or insurance seller.'],
    hi: [CHECKS.hi, 'हम बैंक, ऋणदाता या बीमा विक्रेता नहीं हैं।'],
    mr: [CHECKS.mr, 'आम्ही बँक, कर्जदाता किंवा विमा विक्रेता नाही.'],
  },
  health: {
    name: 'SIXXAB Health', bg: '#ff9d85', ink: '#3a0f33',
    en: [CHECKS.en, 'This is not an emergency service. In an emergency in India, call 112.'],
    hi: [CHECKS.hi, 'यह आपातकालीन सेवा नहीं है। भारत में आपात स्थिति में 112 पर कॉल करें।'],
    mr: [CHECKS.mr, 'ही आपत्कालीन सेवा नाही. भारतात आपत्कालीन परिस्थितीत 112 वर कॉल करा.'],
  },
  tech: {
    name: 'SIXXAB Tech', bg: '#86cdf9', ink: '#10305c',
    en: ['Soon you can describe an IT problem in plain words and compare proposals from checked companies.'],
    hi: ['जल्द ही आप अपनी IT समस्या आसान शब्दों में बता सकेंगे और जाँची गई कंपनियों के प्रस्तावों की तुलना कर सकेंगे।'],
    mr: ['लवकरच तुम्ही तुमची IT समस्या सोप्या शब्दांत सांगू शकाल आणि तपासलेल्या कंपन्यांच्या प्रस्तावांची तुलना करू शकाल.'],
  },
};

const TITLE = { en: (n) => `${n} is not open yet`, hi: (n) => `${n} अभी शुरू नहीं हुआ है`, mr: (n) => `${n} अजून सुरू झालेले नाही` };

/** The closed page for one sector, with its English, Hindi and Marathi sections. */
export function closedPage(id) {
  const t = CLOSED_TEXT[id];
  if (!t) throw new Error(`No closed page text for ${id}`);
  // Dec 31: every SIXXAB landing follows one clean standard (S's banalo.business reference, teal). The clean closed
  // page, with the same English, Hindi and Marathi text, is made by the clean landing kit into content/clean/<id>.html.
  const clean = new URL(`../content/clean/${id}.html`, import.meta.url);
  if (fs.existsSync(clean)) return fs.readFileSync(clean, 'utf8');
  const part = (lang) => `<section lang="${lang}"><h${lang === 'en' ? 1 : 2}>${TITLE[lang](t.name)}</h${lang === 'en' ? 1 : 2}>${t[lang].map((p) => `<p>${p}</p>`).join('')}<p><a href="/">${GO[lang]}</a></p></section>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${t.name}</title><meta name="robots" content="noindex"><link rel="icon" href="/icons/favicon-32.png">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:${t.bg};color:${t.ink};font:18px/1.55 system-ui,"Noto Sans Devanagari","Mukta",sans-serif;padding:24px;box-sizing:border-box}h1{font-size:40px;line-height:1.1;margin:0 0 .4em}h2{font-size:26px;line-height:1.2;margin:0 0 .3em}main{max-width:32em}section+section{margin-top:1.6em;padding-top:1.2em;border-top:1px solid currentColor}a{color:inherit}</style></head>
<body><main>${part('en')}${part('hi')}${part('mr')}</main></body></html>
`;
}
