{
const $=s=>document.querySelector(s);
/* language: the startup page loads i18n.js (English, Hindi, Marathi); T() shows a string in the chosen language.
   Values sent on (category, stage, budget, markets) stay in English so the workspace reads them the same way. */
const T=s=>window.SXT?window.SXT(s):s;
const TN=(k,n)=>T(k).replace('{n}',n);
const LANG=window.SXLANG||'en';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* sign-up link carries the onboarding answers (no contact details) so the workspace starts from them */
/* which page of the brands test this visitor was given (ab.js keeps it); sign-ups are counted per page */
const PAGE=document.body.dataset.page==='start'?'start':'full';
function variant(){return PAGE} // the page this visitor actually saw, so each sign-up counts for the page that brought it
function signupHref(plan){const q=new URLSearchParams({next:'start',from:'brands',v:variant()});let s={};try{s=st||{}}catch(e){}const a=[['cat',s.cat],['stage',s.stage],['budget',s.budget],['mkt',(s.market||[]).join(', ')],['idea',(s.idea||'').slice(0,300)]].filter(x=>x[1]);a.forEach(([k,v])=>q.set(k,v));if(plan)q.set('plan',plan);return 'https://sixxab.ai/login?'+q.toString()}
const on=(sel,fn)=>{const el=$(sel);if(el)fn(el);return el};
const ICON={
perfume:'<rect x="16" y="22" width="24" height="28" rx="6" fill="#071426"/><rect x="23" y="12" width="10" height="11" rx="2" fill="#C9A227"/><rect x="20" y="30" width="16" height="10" rx="2" fill="#E7C766"/>',
shoe:'<path d="M6 38 q2-12 12-14 l8 6 q10 4 22 6 q4 1 4 6 v4 H6z" fill="#071426"/><rect x="6" y="44" width="46" height="4" rx="2" fill="#C9A227"/>',
skin:'<rect x="12" y="24" width="32" height="24" rx="6" fill="#071426"/><rect x="10" y="16" width="36" height="9" rx="3" fill="#C9A227"/>',
shirt:'<path d="M18 12 l-10 8 4 8 6-3 v23 h20 V25 l6 3 4-8-10-8 q-5 6-10 0z" fill="#071426"/><path d="M23 12 q5 6 10 0" stroke="#C9A227" stroke-width="3" fill="none"/>',
snack:'<path d="M14 14 h28 l-3 36 H17z" fill="#071426"/><rect x="14" y="12" width="28" height="5" fill="#C9A227"/><circle cx="28" cy="32" r="6" fill="#E7C766"/>',
candle:'<rect x="16" y="24" width="24" height="26" rx="4" fill="#071426"/><path d="M28 10 q6 7 0 12 q-6-5 0-12z" fill="#E7C766"/><rect x="27" y="20" width="2" height="5" fill="#C9A227"/>',
gem:'<path d="M12 22 l8-10 h16 l8 10 -16 24z" fill="#071426"/><path d="M12 22 h32 M20 12 l8 34 8-34" stroke="#C9A227" stroke-width="2" fill="none"/>',
cup:'<path d="M12 20 h26 v16 q0 10-13 10 q-13 0-13-10z" fill="#071426"/><path d="M38 24 h4 q5 0 5 6 t-5 6 h-4" stroke="#C9A227" stroke-width="3" fill="none"/><path d="M20 10 q3 4 0 7 M28 10 q3 4 0 7" stroke="#C9A227" stroke-width="2" fill="none"/>',
leaf:'<path d="M12 44 q0-30 32-32 q2 30-32 32z" fill="#071426"/><path d="M14 42 q12-12 26-26" stroke="#C9A227" stroke-width="2" fill="none"/>',
honey:'<rect x="14" y="20" width="28" height="28" rx="7" fill="#071426"/><rect x="16" y="13" width="24" height="8" rx="3" fill="#C9A227"/><path d="M28 28 l5 3 v6 l-5 3 -5-3 v-6z" fill="#E7C766"/>',
jar:'<rect x="15" y="18" width="26" height="30" rx="5" fill="#071426"/><rect x="13" y="12" width="30" height="7" rx="2" fill="#C9A227"/><circle cx="24" cy="32" r="3" fill="#E7C766"/><circle cx="32" cy="38" r="3" fill="#E7C766"/>',
grain:'<path d="M28 48 V16" stroke="#071426" stroke-width="3"/><g fill="#071426"><ellipse cx="22" cy="20" rx="4" ry="6"/><ellipse cx="34" cy="20" rx="4" ry="6"/><ellipse cx="22" cy="30" rx="4" ry="6"/><ellipse cx="34" cy="30" rx="4" ry="6"/></g><ellipse cx="28" cy="11" rx="4" ry="6" fill="#C9A227"/><path d="M16 48 h24" stroke="#C9A227" stroke-width="3"/>',
oil:'<path d="M23 10 h10 v8 l6 6 v24 H17 V24 l6-6z" fill="#071426"/><rect x="22" y="7" width="12" height="5" rx="2" fill="#C9A227"/><path d="M28 28 q6 7 0 12 q-6-5 0-12z" fill="#E7C766"/>',
block:'<path d="M10 28 l18-10 18 10 v14 l-18 10 -18-10z" fill="#071426"/><path d="M10 28 l18 10 18-10 M28 38 v14" stroke="#C9A227" stroke-width="2" fill="none"/>',
bag:'<rect x="10" y="22" width="36" height="26" rx="5" fill="#071426"/><path d="M20 22 v-6 q0-6 8-6 t8 6 v6" stroke="#C9A227" stroke-width="3" fill="none"/>'};
const CATS=[
['Farm honey','Agri and rural','honey','Satara, Uttarakhand, Kashmir','40 to 55%','100 to 500 kg'],
['Jaggery','Agri and rural','block','Kolhapur, Sangli, Muzaffarnagar','30 to 45%','500 to 1,000 kg'],
['Millets','Agri and rural','grain','Karnataka, Maharashtra, Rajasthan','35 to 50%','200 to 500 kg'],
['Cold-pressed oils','Agri and rural','oil','Tamil Nadu, Gujarat, Rajasthan','40 to 55%','200 to 500 litres'],
['A2 ghee','Agri and rural','jar','Gujarat, Rajasthan, Punjab','30 to 45%','50 to 200 kg'],
['Pickles and papad','Agri and rural','jar','Maharashtra, Gujarat, Andhra Pradesh','40 to 55%','100 to 500 kg'],
['Snacks','Food','snack','Indore, Rajkot, Pune','35 to 50%','300 to 500 kg'],
['Coffee','Food','cup','Chikmagalur, Coorg','45 to 60%','50 to 100 kg'],
['Tea','Food','cup','Assam, Darjeeling, Nilgiris','50 to 65%','50 to 100 kg'],
['Spices','Food','leaf','Kerala, Guntur, Unjha','40 to 55%','100 to 500 kg'],
['Ayurveda','Food','leaf','Kerala, Haridwar','55 to 70%','500 units'],
['Perfume','Beauty','perfume','Kannauj, Mumbai','60 to 75%','100 to 500 bottles'],
['Skincare','Beauty','skin','Baddi, Mumbai, Ahmedabad','60 to 75%','500 to 2,000 units'],
['Haircare','Beauty','skin','Baddi, Delhi NCR','55 to 70%','500 to 2,000 units'],
['Men’s grooming','Beauty','perfume','Mumbai, Baddi','55 to 70%','500 units'],
['Personal care','Beauty','skin','Baddi, Ahmedabad, Mumbai','50 to 65%','500 to 2,000 units'],
['Candles','Home','candle','Delhi NCR, Pune','55 to 70%','100 to 300 pieces'],
['Home fragrance','Home','perfume','Kannauj, Bengaluru','55 to 70%','200 to 500 units'],
['Home care','Home','jar','Ahmedabad, Delhi NCR, Hyderabad','40 to 55%','500 to 2,000 units'],
['Footwear','Fashion','shoe','Agra, Chennai, Kanpur','45 to 60%','300 to 1,000 pairs'],
['Apparel','Fashion','shirt','Tiruppur, Ludhiana, Jaipur','50 to 65%','100 to 500 pieces'],
['Ethnic wear','Fashion','shirt','Surat, Jaipur, Varanasi','50 to 65%','50 to 300 pieces'],
['Jewellery','Fashion','gem','Jaipur, Mumbai, Surat','55 to 75%','50 to 200 pieces'],
['Bags','Fashion','bag','Kolkata, Kanpur, Dharavi','50 to 65%','100 to 300 pieces']];
let catF='All';
const catBox=$('#cats'),catLimit=catBox?+(catBox.dataset.limit||0):0,catPick=catBox&&catBox.dataset.pick?catBox.dataset.pick.split('|'):null;
function drawCats(){
  if(!catBox)return;
  if($('#filters'))$('#filters').innerHTML=['All','Agri and rural','Food','Beauty','Home','Fashion'].map(f=>`<button class="chip ${f===catF?'on':''}" data-f="${f}">${T(f)}</button>`).join('');
  catBox.innerHTML=(catPick&&catF==='All'?catPick.map(n=>CATS.find(c=>c[0]===n)).filter(Boolean):CATS.filter(c=>catF==='All'||c[1]===catF)).slice(0,catLimit||99).map(c=>`<button class="cat" data-cat="${esc(c[0])}"><svg viewBox="0 0 56 56">${ICON[c[2]]}</svg><div><h3>${esc(T(c[0]))}</h3><p>${esc(TN('Made in {n}',T(c[3])))}</p></div><dl><dt>${T('Gross margin')}</dt><dd>${T(c[4])}</dd><dt>${T('First order')}</dt><dd>${T(c[5])}</dd></dl></button>`).join('');
}
on('#filters',el=>el.onclick=e=>{const b=e.target.closest('[data-f]');if(b){catF=b.dataset.f;drawCats()}});
on('#cats',el=>el.onclick=e=>{const b=e.target.closest('[data-cat]');if(b)openOnb({cat:b.dataset.cat})});
drawCats();
const STAGES=[['Start','Startup','$0 to $10K a month','Idea to first 1,000 customers through 10 launch steps','Own website, WhatsApp orders, one marketplace, pop-ups','boAt, Mamaearth'],['Start','Struggle','$10K to $50K','Repeat buyers and a margin that holds','Marketplaces, a kiosk test, customer CRM, written SOPs','Sugar, Glossier'],['Scale','Scale','$50K to $100K','A growth engine: new products, quick commerce','First owned store, two warehouses, loyalty, COO hub','Lenskart, Warby Parker'],['Scale','Success','$100K to $1M','Category leader in India, first export market','Flagship and store cluster, distributors, B2B CRM','Snitch, Gymshark'],['Run','Significance','$1M to $10M','Several countries, franchise, a second brand','Franchise stores, retail partners abroad, ERP','Tanishq, Honasa'],['Run','SIXXAB','$10M and up','A global brand run on agents','Global flagships, agents run routine operations','Nike, Zara']];
on('#road',el=>el.innerHTML=STAGES.map((s,i)=>`<div class="step ${i<2?'new':''} ${i===0?'here':''}"><div class="n">${i+1}</div><img class="si" src="/brands/stages/stage-${i+1}.svg" width="160" height="132" alt="" loading="lazy" decoding="async"><div><b><span class="head">${s[0]}</span>${s[1]}</b><span class="gate">${s[2]}</span><small>${s[3]}.</small><span class="eg">Like ${s[5]}</span></div><em>${i===0?'You are here':'Gate'}</em></div>`).join(''));
const LADDER=[['Day one','Website and store','Your domain, UPI, cards, COD, WhatsApp orders'],['Startup','Pop-ups','Exhibitions, flea markets, college fests'],['Struggle','Kiosk or shop-in-shop','A 3 to 6 month test in a mall'],['Scale','First owned store','Where online orders cluster'],['Success','Flagship and cluster','10 to 50 stores on one stock view'],['Significance','Franchise','Stores run on your playbook']];
on('#ladder',el=>el.innerHTML=LADDER.map(l=>`<div class="rung"><i>${l[0]}</i><b>${l[1]}</b><small>${l[2]}</small></div>`).join(''));
const BRANDS=[['boAt','Marketplace launch with contract makers and creators','Startup'],['Mamaearth','One hero product online, later a house of brands','Startup to Significance'],['Sugar Cosmetics','Online first, then kiosks and stores','Struggle to Success'],['Lenskart','One customer record online and in its stores','Scale to Success'],['Glossier','Community and story first, retail partners later','Startup to Significance'],['Gymshark','Creators first, a flagship years later','Struggle to Success'],['Nike','Contract manufacturing early, own stores and direct sales later','Startup to SIXXAB'],['Zara','Design, supply and own stores run as one system','SIXXAB']];
on('#brandsList',el=>el.innerHTML=BRANDS.map(b=>`<div><b>${b[0]}</b><small>${b[1]}</small><em>${b[2]}</em></div>`).join(''));
const SVC=[['Brand Co-founder chat','Ask anything about your category and get numbers, sources and the next step, in English, Hindi or Marathi.','M4 5h16v11H9l-5 4z'],['Verified makers and co-packers','Factories and co-packers in India we have checked: GST, photos or a visit, and a sample. Contact goes out only when you approve.','M3 21V9l6 4V9l6 4V5l6 4v12z'],['Shelf-ready pack','FSSAI, GS1 barcodes, labels with MRP and dates, shelf-life tests and EPR filing, ready for every app and shelf. You or your agent files and signs.','M6 3h9l4 4v14H6z M9 12h7 M9 16h7'],['Quick commerce and ONDC','Your path from your own site and ONDC to Blinkit, Zepto, Instamart and modern trade, with the reorder numbers each app asks for.','M13 2L4 14h7l-2 8 9-12h-7z'],['Website and own stores','A website on your own domain with UPI, cards and WhatsApp orders, then pop-ups, kiosks and your own stores.','M3 9l2-5h14l2 5v2H3z M5 11v9h14v-9'],['Operations hub','Your COO agent runs inventory, fulfilment, returns, suppliers and store operations, with your approval on spend.','M12 3v3 M12 18v3 M3 12h3 M18 12h3 M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'],['CRM and storytelling','One customer record everywhere, a story engine for content, and relationship flows that bring buyers back.','M4 5h16v11H9l-5 4z M8 9h8 M8 12h5'],['Marketplaces','Listings and setup for Amazon, Flipkart, Myntra, Nykaa and Meesho.','M4 6h16 M4 12h16 M4 18h10'],['Ads and social','The sixxab.ai marketing agency: creatives, reels, posting and ads, with your approval.','M4 14V10l12-5v14l-12-5z M16 9a3 3 0 0 1 0 6'],['Export desk','Couriers, duties, HS codes and partner brokers for your first shipment abroad.','M2 12h20 M12 2a15 15 0 0 1 0 20 M12 2a15 15 0 0 0 0 20'],['Expert pods','A SIXXAB CxO pod runs the launch with you when you want people, not only software.','M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M16 11a3 3 0 1 0 0-6 M2 20c0-4 3-6 6-6s6 2 6 6 M14 14c3 0 8 1 8 6']];
on('#svc',el=>el.innerHTML=SVC.map(s=>`<div class="card"><svg viewBox="0 0 24 24" fill="none" stroke="#C9A227" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${s[2]}"/></svg><h3>${s[0]}</h3><p>${s[1]}</p></div>`).join(''));
const PLANS=[['Free','Idea',0,null,['Brand Co-founder, 15 questions a day','Maker shortlists from the Supplier Scout','Six-stage tracker and 18 brand agents','Build and preview your store, 10 products'],'Start free'],['Store','Startup',100,null,['Publish your store, 50 products','WhatsApp orders with a UPI pay link','Orders list with status tracking','Brand Co-founder, 50 questions a day'],'Choose Store'],['Pro','Struggle to Scale',499,null,['Everything in Store','200 products','Brand Co-founder, 200 questions a day','No SIXXAB Brands badge on your store','Download orders as a spreadsheet'],'Choose Pro'],['Run','Significance and SIXXAB',undefined,undefined,['Franchise and multi-country ops','Dedicated CxO pod','Agents with earned autonomy'],'Talk to us']];
const PLAN_IDS=[null,'brand-store','brand-pro',null];
const SERV=[['Brand Launch in a Box','90 days with an expert pod',99999,1500,'one time'],['Store Launch','Location to opening day, per store',149999,2000,'from'],['Done for you','Sourcing to ads, fully managed',299999,5000,'from']];
let cur='inr',bill='m';
const fmt=(n,c)=>c==='inr'?'₹'+n.toLocaleString('en-IN'):'$'+n.toLocaleString('en-US');
const planId=i=>PLAN_IDS[i]&&bill==='y'?PLAN_IDS[i]+'-yearly':PLAN_IDS[i];
function drawPlans(){
  on('#plansLite',el=>el.innerHTML=PLANS.slice(0,3).map((p,i)=>{const v=p[2];return `<div class="plan ${i===1?'hot':''}">${i===1?`<span class="tag">${T('Most founders start here')}</span>`:''}<h3>${T(p[0])}</h3><div class="price">${v?fmt(v,'inr'):T('Free')}<small>${v?T(' a month'):T(' forever')}</small></div><ul>${p[4].map(x=>`<li>${T(x)}</li>`).join('')}</ul>${i?`<a class="btn ${i===1?'gold':'ghost'}" href="${esc(signupHref(PLAN_IDS[i]))}" data-plan="${PLAN_IDS[i]}">${T(p[5])}</a>`:`<button class="btn ghost" data-open="start">${T('Start free')}</button>`}</div>`}).join(''));
  if(!$('#plans'))return;
  $('#plans').innerHTML=PLANS.map((p,i)=>{const paid=PLAN_IDS[i];let v=cur==='inr'?p[2]:p[3];if(v&&bill==='y')v=Math.round(v*.8);const pr=v===undefined?'Custom<small> pricing</small>':v===null&&paid?'Coming soon<small> in US dollars</small>':!v?`${cur==='inr'?'₹0':'$0'}<small> forever</small>`:`${fmt(v,cur)}<small> a month${bill==='y'?', billed yearly':''}</small>`;return `<div class="plan ${i===1?'hot':''}"><h3>${p[0]}</h3><small style="color:var(--gold2);font-weight:700">${p[1]}</small><div class="price">${pr}</div><ul>${p[4].map(x=>`<li>${x}</li>`).join('')}</ul>${paid?`<a class="btn ${i===1?'gold':'ghost'}" href="${esc(signupHref(planId(i)))}" data-plan="${planId(i)}">${p[5]}</a>`:`<button class="btn ${i===1?'gold':'ghost'}" data-open="start">${p[5]}</button>`}${paid&&bill==='y'&&cur==='inr'?`<small style="color:#56637a">${fmt(v*12,'inr')} billed once a year</small>`:''}${paid&&cur!=='inr'?'<small style="color:#56637a">Pay in rupees by UPI, card or netbanking for now.</small>':''}</div>`}).join('');
  $('#services2').innerHTML=SERV.map(s=>`<div><div><b>${s[0]}</b><br><small style="color:var(--mute)">${s[1]}</small></div><span>${s[4]==='from'?'from ':''}${fmt(cur==='inr'?s[2]:s[3],cur)}${s[4]==='one time'?' one time':''}</span></div>`).join('');
}
document.querySelectorAll('[data-cur]').forEach(b=>b.onclick=()=>{cur=b.dataset.cur;document.querySelectorAll('[data-cur]').forEach(x=>x.classList.toggle('on',x===b));drawPlans()});
document.querySelectorAll('[data-bill]').forEach(b=>b.onclick=()=>{bill=b.dataset.bill;document.querySelectorAll('[data-bill]').forEach(x=>x.classList.toggle('on',x===b));drawPlans()});
drawPlans();
const FAQ=[['Do I need a factory or a big budget?','No. Many categories start with a first order of 100 to 500 units from an Indian maker. The co-founder works out a launch plan from the budget you have.'],['Are the makers really verified?','A maker gets the Verified badge only after SIXXAB checks its GST registration, photos or a visit, and a sample. Others are listed as unverified until then.'],['Can you get my product on Blinkit, Zepto or Instamart?','Each app decides who it lists. We make your product shelf-ready (FSSAI, barcodes, labels, shelf life, EPR), start you on your own website and ONDC, and prepare your application to each app with the sales numbers they ask for. Filings, signatures and contracts stay with you.'],['Will you get my licences for me?','We give you the exact checklist, forms and official links for your category and markets, and connect you to licensed agents. Filing stays with you or your agent.'],['Can I sell outside India?','Yes. The export desk covers duties, HS codes, couriers and destination rules for the US, UK, EU and Gulf, and lists you on global marketplaces.'],['I already have a business. Is this for me?','Yes. Start at any stage: bring your product and use only the store, marketplaces, ads or export parts.'],['Can you help me open my own store?','Yes. When your online orders show demand in a city, Store Launch finds the location, briefs the design, lines up fit-out vendors, sets up POS and hiring, and plans opening day. Rent, fit-out and stock are yours.'],['Who runs operations as I grow?','Your COO agent runs inventory, fulfilment, returns, suppliers and stores, and sends you a daily brief. Purchase orders and refunds wait for your approval.'],['Is there an app?','Install it on your phone from the browser from day one. A Google Play app follows soon after launch.']];
on('#faqs',el=>el.innerHTML=FAQ.slice(0,+(el.dataset.limit||0)||99).map(f=>`<details><summary>${T(f[0])}</summary><p>${T(f[1])}</p></details>`).join(''));
/* hero phone demo */
const DEMO=[['u','I want to launch a perfume brand with ₹2 lakh. Where do I start?'],['b','Good budget for a first batch. A rough split for 300 bottles of 50 ml:<table><tr><td>Juice and bottling (Kannauj)</td><td>₹78,000</td></tr><tr><td>Packaging and labels</td><td>₹36,000</td></tr><tr><td>Licences and testing</td><td>₹18,000</td></tr><tr><td>Store, photos, first ads</td><td>₹60,000</td></tr></table>Sample estimate. Want three makers to request samples from?'],['u','Yes, show me makers'],['b','3 makers fit your order size. I’ve drafted the sample request. It goes out when you approve.']];
const dots=$('#heroDots'),hm=$('#heroMsgs');if(dots)dots.innerHTML=Array.from({length:10},(_,i)=>`<i class="${i<4?'on':''}"></i>`).join('');
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
let di=0;function nextDemo(){if(!hm||di>=DEMO.length)return;const d=DEMO[di++];hm.insertAdjacentHTML('beforeend',`<div class="m ${d[0]}">${d[1]}</div>`);hm.scrollTop=hm.scrollHeight;if(!reduce)setTimeout(nextDemo,1400)}
if(reduce){DEMO.forEach(()=>nextDemo())}else nextDemo();
/* chatbot */
const chat=$('#chat'),cm=$('#chatMsgs');let free=3,greeted=false;
const REPLIES=[
[/quick.?commerce|blinkit|zepto|instamart|\bondc\b|dark store|ब्लिंकिट|ज़ेप्टो|झेप्टो|क्विक/i,'Quick-commerce apps like Blinkit, Zepto and Instamart decide who they list and usually want a shelf-ready product: FSSAI, GS1 barcodes, a full label, shelf life and steady stock. Most brands first prove reorders on their own website and ONDC, then apply. I prepare the pack and the application; filings and contracts stay with you.'],
[/perfume|attar|fragrance|परफ्यूम|इत्र|अत्तर|सुगंध/i,'A first perfume batch of 300 bottles usually needs about ₹1.5 to 2.5 lakh including packaging, licences and launch ads. Kannauj makers often start at 100 to 500 bottles. Sample estimate; I check live prices when you sign up.'],
[/shoe|footwear|sneaker|chappal|जूत|चप्पल|बूट|पादत्राण/i,'Footwear makers in Agra, Chennai and Kanpur usually want 300 to 1,000 pairs per design. Start with one or two designs in three sizes to keep stock low. BIS rules may apply for some footwear types; I’ll give you the official checklist.'],
[/supplier|maker|manufactur|factory|moq|निर्मात|कारखान|फ़ैक्टरी|फॅक्टरी|सप्लायर/i,'Tell me your category and quantity and I’ll shortlist makers by city, MOQ and price, then draft a sample request. Nothing is sent until you approve it.'],
[/licen|fssai|bis|gst|complian|certif|label|लाइसेंस|परवान|लेबल/i,'It depends on the category: food needs FSSAI, cosmetics need a licence under Indian drug and cosmetic rules, many products need Legal Metrology label details, and exports need an IEC. I give you the checklist with official links; you or a licensed agent files.'],
[/export|abroad|usa|us |uk|dubai|global|amazon global/i,'For a first export I map HS codes, duties, labels and courier options for your target country, and can connect you with partner brokers. Most founders start with India, then add one export market.'],
[/honey|jaggery|\bgur\b|millet|ghee|cold.?press|farm|agri|rural|\bfpo\b|pickle|papad|शहद|गुड़|बाजरा|घी|किसान|खेती|अचार|मध|गूळ|बाजरी|तूप|शेतकरी|शेती|लोणचे/i,'For farm products like honey, jaggery, millets, ghee or cold-pressed oils, start with one hero product from a farmer group or FPO you trust, get FSSAI registration, lab-test a sample, and sell with clean packaging and the farm’s story. A rough first batch is ₹50,000 to 2 lakh. Sample estimate; I check live prices when you sign up.'],
[/price|cost|budget|lakh|how much|कीमत|किंमत|खर्च|बजेट|बजट|लाख|कितना|किती/i,'Most first launches land between ₹1 and 5 lakh depending on category and quantity. Tell me what you want to make and your budget and I’ll split it line by line.'],
[/store|shop|retail|kiosk|offline|दुकान|स्टोअर|स्टोर/i,'Start with your own website and WhatsApp orders, test with pop-ups and a mall kiosk, then open your first store where online orders cluster. Store Launch handles location, design, POS and hiring; rent, fit-out and stock are yours.'],
[/crm|customer|loyal|story|repeat|community/i,'Every buyer gets one record across your website, WhatsApp, stores and marketplaces. I write your founder and maker stories, run thank-yous, refill reminders and win-back, and you approve every message.'],
[/ops|operation|inventory|stock|return|coo/i,'Your COO agent runs inventory, orders, returns, suppliers and stores and sends a daily brief. Purchase orders, refunds and stock transfers wait for your yes.'],
[/plan|pricing|free|pay/i,'You can start free with 15 questions a day, the full launch tracker and a store you can build and preview. The Store plan at ₹100 a month publishes your store with WhatsApp orders and a UPI pay link.']];
const QUICK=['Start an A2 ghee brand','Sell on Blinkit and Zepto','Cost to start a perfume brand','Open my own store'];
const QUICK_T=QUICK.map(T);
function add(r,t){cm.insertAdjacentHTML('beforeend',`<div class="m ${r}">${t}</div>`);cm.scrollTop=cm.scrollHeight}
function upd(){$('#left').textContent=free>0?(free===1?T('1 free answer left before sign-up'):TN('{n} free answers left before sign-up',free)):T('Sign up free to keep chatting');$('#chatSub').textContent=free>0?TN('Guest mode · {n} free answers',free):T('Guest mode');$('#quick').innerHTML=free>0?QUICK_T.map(q=>`<button class="chip" type="button">${esc(q)}</button>`).join(''):`<a class="btn gold" href="${esc(signupHref())}" style="width:100%;text-align:center">${T('Sign up free to continue')}</a>`}
function openChat(){chat.hidden=false;$('#fab').setAttribute('aria-expanded','true');if(!greeted){greeted=true;add('b',T('Hi, I’m your brand co-founder. Tell me what you want to make, or tap a question below.'))}upd();$('#chatIn').focus()}
const hist=[];let busy=false;
function fallback(t){const r=REPLIES.find(x=>x[0].test(t));return T(r?r[1]:'Good question. I’d start by pinning down your category, budget and first market. What do you want to make?')}
function fmtAns(t){return esc(t).replace(/\n/g,'<br>')}
async function ask(t){t=t.trim();if(!t||busy)return;add('u',esc(t));if(free<=0){add('b',T('You’ve used your free answers. Sign up free and I’ll remember your brand and keep going.'));upd();return}
  free--;busy=true;hist.push({role:'user',text:t.slice(0,600)});add('b typing','<span class="dots"><i></i><i></i><i></i></span>');const tip=cm.lastElementChild;
  const profile={category:st.cat,stage:st.stage,budget:st.budget,markets:st.market.join(', ')};let ans='',html='';
  try{const ctl=new AbortController();const tm=setTimeout(()=>ctl.abort(),25000);const r=await fetch('/api/brandchat',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(LANG==='en'?{messages:hist,profile}:{messages:hist,profile,lang:LANG}),signal:ctl.signal});clearTimeout(tm);const j=await r.json().catch(()=>({}));if(r.ok&&j.answer){ans=j.answer;html=fmtAns(ans)}}catch(e){}
  if(!ans){ans=fallback(t);html=ans}
  tip.remove();hist.push({role:'assistant',text:ans.slice(0,1200)});add('b',html);busy=false;
  if(free===0)add('b',T('That was your last free answer. Sign up free to save this chat and get your launch plan.'));upd()}
$('#fab').onclick=()=>chat.hidden?openChat():(chat.hidden=true,$('#fab').setAttribute('aria-expanded','false'));
$('#chatX').onclick=()=>{chat.hidden=true;$('#fab').setAttribute('aria-expanded','false')};
$('#compose').onsubmit=e=>{e.preventDefault();ask($('#chatIn').value);$('#chatIn').value=''};
$('#quick').onclick=e=>{const b=e.target.closest('.chip');if(b)ask(b.textContent)};
/* onboarding */
const ov=$('#ov'),md=$('#modal');let st={step:0,cat:'',stage:'',budget:'',market:[],name:'',contact:'',idea:'',consent:false};
/* categories offered in the sign-up questions: a mix across the groups, farm products included */
const ONB=['Farm honey','A2 ghee','Millets','Cold-pressed oils','Jaggery','Snacks','Spices','Personal care','Skincare','Perfume','Footwear','Apparel'];
const STG=[['Just an idea','Nothing made yet'],['Have a product','Samples or a maker'],['Already selling','Want to grow or export'],['Existing business','Want my own brand']];
const BUD=['Under ₹1 lakh','₹1 to 5 lakh','₹5 to 20 lakh','Over ₹20 lakh'];
const MKT=['India','US','UK and Europe','Gulf','Rest of world'];
function prog(){return `<div class="prog">${[0,1,2,3].map(i=>`<i class="${i<=st.step?'on':''}"></i>`).join('')}</div>`}
function render(){
  let h=prog();
  if(st.step===0)h+=`<small>${T('Step 1 of 3')}</small><h3 id="mTitle">${T('What do you want to make?')}</h3>${st.idea?`<p style="margin-top:8px;color:#3f4a5c">${T('You wrote:')} “${esc(st.idea)}”</p>`:''}<div class="opts">${ONB.map(n=>CATS.find(c=>c[0]===n)).map(c=>`<button class="opt ${st.cat===c[0]?'on':''}" data-k="cat" data-v="${esc(c[0])}">${esc(T(c[0]))}<small>${T(c[1])}</small></button>`).join('')}</div>`;
  if(st.step===1)h+=`<small>${T('Step 2 of 3')}</small><h3 id="mTitle">${T('Where are you today?')}</h3><div class="opts">${STG.map(s=>`<button class="opt ${st.stage===s[0]?'on':''}" data-k="stage" data-v="${s[0]}">${T(s[0])}<small>${T(s[1])}</small></button>`).join('')}</div>`;
  if(st.step===2)h+=`<small>${T('Step 3 of 3')}</small><h3 id="mTitle">${T('Budget and markets')}</h3><div class="opts">${BUD.map(b=>`<button class="opt ${st.budget===b?'on':''}" data-k="budget" data-v="${b}">${T(b)}</button>`).join('')}</div><p style="margin-top:18px;font-weight:700">${T('Where will you sell? Pick any.')}</p><div class="filters" style="margin-top:10px">${MKT.map(m=>`<button class="chip ${st.market.includes(m)?'on':''}" data-k="market" data-v="${m}">${T(m)}</button>`).join('')}</div>`;
  if(st.step===3){const mk=(st.market.length?st.market:['India']).map(T).join(', ');const plan=[T('Cost check for {cat} at {budget}').replace('{cat}',esc(st.cat?T(st.cat):T('your product'))).replace('{budget}',esc(st.budget?T(st.budget):T('your budget'))),T('Shortlist 3 makers and request samples'),TN('Licence and label checklist for {n}',esc(mk)),T('Name ideas and brand kit'),T('Website and store preview with WhatsApp orders')];const sx=/selling|business/i.test(st.stage||'')?'Struggle':'Startup';h=`<div class="prog">${[0,1,2,3].map(()=>'<i class="on"></i>').join('')}</div><small>${T('Your first plan')}</small><h3 id="mTitle">${T("Here's where your brand starts")}</h3><div class="plan-out"><b>${esc(st.cat?T(st.cat):T('Your brand'))} · ${esc(T(st.stage||'Idea'))}</b><small style="display:block;color:#8a6d12;font-weight:700">${TN('SIXXAB stage: {n}',T(sx))}</small><ol>${plan.map(p=>`<li>${p}</li>`).join('')}</ol><small style="color:#56637a">${T('Create your free account with your email or mobile number to save this plan and start step 1 with your Brand Co-founder.')}</small></div><div class="mfoot"><button class="btn ghost" data-act="back">${T('Back')}</button><a class="btn gold" href="${esc(signupHref())}">${T('Create my free account')}</a></div>`}
  if(st.step<3)h+=`<div class="mfoot"><button class="btn ghost" data-act="${st.step?'back':'close'}">${st.step?T('Back'):T('Cancel')}</button><button class="btn gold" data-act="next">${st.step===2?T('See my plan'):T('Continue')}</button></div>`;
  md.innerHTML=h;
}
function openOnb(o={}){st={step:0,cat:'',stage:'',budget:'',market:[],name:'',contact:'',idea:'',consent:false,...o};ov.hidden=false;render()}
md.onclick=e=>{
  const o=e.target.closest('[data-k]');
  if(o){const k=o.dataset.k,v=o.dataset.v;if(k==='market')st.market=st.market.includes(v)?st.market.filter(x=>x!==v):[...st.market,v];else st[k]=v;render();return}
  const a=e.target.closest('[data-act]');if(!a)return;const act=a.dataset.act;
  if(act==='close'){ov.hidden=true;return}
  if(act==='back'){st.step--;render();return}
  if(act==='next'){
    st.step++;render();
  }
};
ov.onclick=e=>{if(e.target===ov)ov.hidden=true};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){ov.hidden=true}});
document.addEventListener('click',e=>{const pl=e.target.closest('[data-plan]');if(pl){pl.href=signupHref(pl.dataset.plan);return}const b=e.target.closest('[data-open]');if(!b)return;e.preventDefault();openOnb()});
on('#heroForm',el=>el.onsubmit=e=>{e.preventDefault();openOnb({idea:$('#heroIdea').value.trim()})});
/* startup page: "ask anything" box opens the chat with the question */
on('#hdr',h=>addEventListener('scroll',()=>h.classList.toggle('scrolled',scrollY>8),{passive:true}));
on('#tryForm',el=>el.onsubmit=e=>{e.preventDefault();const t=$('#tryIn').value.trim();if(!t)return;$('#tryIn').value='';openChat();ask(t)});
document.querySelectorAll('[data-ask]').forEach(b=>b.onclick=()=>{openChat();ask(b.dataset.ask)});
}
