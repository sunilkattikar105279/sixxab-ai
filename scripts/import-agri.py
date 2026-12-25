# Rebuilds content/agri/*.json. Usage: python3 scripts/import-agri.py <folder with the source copies> [output folder]
# Sources, licences and folder names: docs/agri.md
import ast,csv,os,json,collections,re,sys,difflib,math,statistics as st
from datetime import date
G=sys.argv[1].rstrip('/')+'/'; O=(sys.argv[2] if len(sys.argv)>2 else 'content/agri').rstrip('/')+'/'
src=open(G+'Below-MSP-Distress-Sale-Early-Warning/below_msp/geo.py').read()
ALI=ast.literal_eval(re.search(r'ALIASES = (\{.*?\n\})',src,re.S).group(1))
sl=lambda s: re.sub(r'[^a-z0-9]+','_',s.lower()).strip('_')
geo=json.load(open(G+'Below-MSP-Distress-Sale-Early-Warning/site/reference/districts.json'))['districts']
byn=collections.defaultdict(list)
for d in geo: byn[sl(d['name'])].append(d['c'])
EX={'mumbai_suburban':'mumbai','bengaluru_south':'ramanagara','polavaram':'west_godavari','markapuram':'prakasam','chhapra':'saran','east_champaran_motihari':'purba_champaran','hanumakonda':'warangal_u','warangal':'warangal_r','mohali':'sahibzada_ajit_singh_nagar','ropar_rupnagar':'rupnagar','sonepur':'subarnapur','bolangir':'balangir','balasore':'baleshwar','keonjhar':'kendujhar','deogarh':'debagarh','annamayya':'kadapa_ysr','tirupathi':'chittoor','purba_bardhaman':'barddhaman','hooghly':'hugli','howrah':'haora','north_24_parganas':'north_twenty_four_parganas','sounth_24_parganas':'south_twenty_four_parganas','medinipur_e':'purba_medinipur','darjeeling':'darjiling','kabirdham':'kabeerdham','balotra':'barmer','beawar':'ajmer','phalodi':'jodhpur','raebarelli':'rae_bareli','kozhikode_calicut':'kozhikode','shravasti':'shrawasti','north_and_middle_andaman':'north_middle_andaman','pondicherry':'puducherry','tsemenyu':'kohima','cuddapah':'kadapa_ysr','garhwal_pauri':'garhwal','chamoli_gopeshwar':'chamoli','thoothukudi':'thoothukkudi','barabanki':'bara_banki','coochbehar':'koch_bihar','luckeesarai':'lakhisarai','hyderabad':'hydrabad','ranga_reddy':'rangareddy','ahmedabad':'ahmadabad','udhamsinghnagar':'udham_singh_nagar','ambedkarnagar':'ambedkar_nagar','boudh':'baudh','mahbubnagar':'mahabubnagar','siddharth_nagar':'siddharthnagar','munghair':'munger','khurda':'khordha','fatehgarh':'fatehgarh_sahib','chengalpet':'chengalputtu','medchal_malkajgiri':'medchal','sepahijala':'sipahijula','dehradoon':'dehradun'}
idx=json.load(open(G+'mandidata/index.json')); FIX={'Chattisgarh':'Chhattisgarh','Keralam':'Kerala','Pondicherry':'Puducherry','Uttrakhand':'Uttarakhand','NCT of Delhi':'Delhi','Andaman and Nicobar':'Andaman and Nicobar'}
S=[];rows=[];hist={}
for s in idx['states']:
    n=FIX.get(s['name'],s['name']); S.append(n)
    for r in json.load(open(G+f"mandidata/states/{s['slug']}.json"))['rows']: rows.append([n]+r)
    h=json.load(open(G+f"mandidata/history/{s['slug']}.json"))
    for x in h['series']: hist[(n,*x[:5])]=dict((d,v) for d,v in zip(h['days'],x[5]) if v)
def cand(name):
    k=sl(name)
    if k=='lakhimpur': return byn['lakhimpur']+byn['kheri']
    for q in (k,ALI.get(k),EX.get(k)):
        if q and q in byn: return byn[q]
    m=difflib.get_close_matches(k,list(byn),1,.84); return byn[m[0]] if m else []
C={}; P=sorted({(r[0],r[1]) for r in rows})
for p in P: C[p]=cand(p[1])
cen={s:(st.median([c[0][0] for p,c in C.items() if p[0]==s and len(c)==1] or [0]),st.median([c[0][1] for p,c in C.items() if p[0]==s and len(c)==1] or [0])) for s in S}
D=[];di={};no=[]
for p in P:
    c=C[p]
    if c: c=min(c,key=lambda q:math.dist(q,cen[p[0]]))
    else: no.append(p)
    if c and math.dist(c,cen[p[0]])*5.07>700: print('far',p,round(math.dist(c,cen[p[0]])*5.07))
    di[p]=len(D); D.append([p[1],S.index(p[0]),*( [round(c[0],1),round(c[1],1)] if c else [None,None])])
print('districts',len(D),'no place',no)
NM={'Paddy(Common)':'Paddy (common)','Bhindi(Ladies Finger)':'Okra (bhindi)','Cucumbar(Kheera)':'Cucumber','Raddish':'Radish','Soyabean':'Soybean','Ginger(Green)':'Ginger, green','Bengal Gram(Gram)(Whole)':'Gram (chana)','Coriander(Leaves)':'Coriander leaves','Banana - Green':'Banana, green','Snakeguard':'Snake gourd','Red gram/Arhar/Tur(whole)':'Tur (arhar)','Ridgeguard(Tori)':'Ridge gourd','Ashgourd':'Ash gourd','Black Gram(Urd Beans)(Whole)':'Urad (black gram)','Onion Green':'Spring onion','Mint(Pudina)':'Mint','Bajra(Pearl Millet/Cumbu)':'Bajra','Elephant Yam(Suran)/Amorphophallus':'Elephant yam (suran)','Cowpea(Veg)':'Cowpea pods','Chikoos(Sapota)':'Sapota (chiku)','Mango(Raw-Ripe)':'Mango','Mousambi(Sweet Lime)':'Sweet lime (mosambi)','Green Gram(Moong)(Whole)':'Moong (green gram)','Amla(Nelli Kai)':'Amla','Jowar(Sorghum)':'Jowar','Sesamum(Sesame,Gingelly,Til)':'Sesame (til)','Knool Khol':'Knol khol','Methi(Leaves)':'Methi leaves','Turmeric':'Turmeric','Tomato':'Tomato','Grapes':'Grapes'}
nice=lambda n: NM.get(n) or re.sub(r'\s*\(',' (',n).strip()
LOC={'Tomato':'टोमॅटो · टमाटर','Potato':'बटाटा · आलू','Onion':'कांदा · प्याज','Brinjal':'वांगी · बैंगन','Paddy (common)':'भात · धान','Wheat':'गहू · गेहूं','Banana':'केळी · केला','Green Chilli':'हिरवी मिरची · हरी मिर्च','Cauliflower':'फ्लॉवर · फूलगोभी','Cabbage':'कोबी · पत्तागोभी','Maize':'मका · मक्का','Soybean':'सोयाबीन','Gram (chana)':'हरभरा · चना','Tur (arhar)':'तूर · अरहर','Cotton':'कापूस · कपास','Pomegranate':'डाळिंब · अनार','Garlic':'लसूण · लहसुन','Bajra':'बाजरी · बाजरा','Jowar':'ज्वारी · ज्वार','Turmeric':'हळद · हल्दी','Mustard':'मोहरी · सरसों','Groundnut':'भुईमूग · मूंगफली','Orange':'संत्री · संतरा','Grapes':'द्राक्षे · अंगूर','Urad (black gram)':'उडीद · उड़द','Moong (green gram)':'मूग · मूंग','Okra (bhindi)':'भेंडी · भिंडी','Mango':'आंबा · आम','Lemon':'लिंबू · नींबू','Rice':'तांदूळ · चावल'}
med={}
for r in rows: med.setdefault(r[3],[]).append(r[9])
med={k:st.median(v) for k,v in med.items()}
crops=sorted(med,key=lambda c:-len({(r[0],r[2]) for r in rows if r[3]==c})); ci={c:i for i,c in enumerate(crops)}
latest=max(r[6] for r in rows); L=date.fromisoformat(latest); out=[];bad=0;good=[]
for r in rows:
    s,d,m,c,v,g,dt,lo,hi,mo,pd,pv=r
    if not(mo>0 and lo<=mo<=hi) or not med[c]/6<=mo<=med[c]*6: bad+=1; continue
    good.append(r); out.append([di[(s,d)],m.replace('APMC ','').replace(' APMC','').strip(),ci[c],'' if v in('Other','Local',c) else v,(L-date.fromisoformat(dt)).days,round(lo),round(hi),round(mo),round(pv) if pv else 0])
print('rows',len(rows),'dropped',bad,'latest',latest)
def change(c,lo,hi):
    q=[]
    for k,h in hist.items():
        if k[3]!=c: continue
        a=[(d,v) for d,v in h.items() if (L-date.fromisoformat(d)).days<=5]; b=[(d,v) for d,v in h.items() if lo<=(L-date.fromisoformat(d)).days<=hi]
        if a and b and b[-1][1]>0: q.append(max(a)[1]/max(b)[1])
    return [round((st.median(q)-1)*100,1),len(q)] if len(q)>=10 else None
mon=collections.defaultdict(dict)
for r in csv.DictReader(l for l in open(G+'india-mandi-egg-prices/data/mandi-india-monthly.csv') if l[0]!='#'):
    if r['month']>='2021-01': mon[sl(r['crop'])][r['month']]=round(float(r['median_price_per_quintal_inr']))
msp={'Wheat':2610,'Barley(Jau)':2286,'Barley (Jau)':2286,'Bengal Gram(Gram)(Whole)':5958,'Mustard':6613,'Paddy(Common)':2441,'Maize':2410,'Bajra(Pearl Millet/Cumbu)':2900,'Ragi(Finger Millet)':5205,'Red gram/Arhar/Tur(whole)':8450,'Green Gram(Moong)(Whole)':8780,'Black Gram(Urd Beans)(Whole)':8200,'Groundnut':7517,'Soyabean':5708,'Sesamum(Sesame,Gingelly,Til)':10346,'Cotton':8267,'Jowar(Sorghum)':4023}
# rabi crops sold now fall under marketing season 2026-27 until April 2027
msp.update({'Wheat':2585,'Bengal Gram(Gram)(Whole)':5875,'Mustard':6200,'Barley(Jau)':2150}); 
HK={'Paddy(Common)':'paddy_dhan','Bhindi(Ladies Finger)':'ladies_finger_bhindi','Bengal Gram(Gram)(Whole)':'bengal_gram_chana','Banana - Green':'raw_banana','Red gram/Arhar/Tur(whole)':'red_gram_tur','Green Avare(W)':'green_avare_field_beans','Black Gram(Urd Beans)(Whole)':'black_gram_urad','Elephant Yam(Suran)/Amorphophallus':'elephant_foot_yam_suran','Cowpea(Veg)':'cowpea_vegetable','Chikoos(Sapota)':'sapota_chikoo','Chow Chow':'chow_chow_chayote','Colacasia':'colocasia_arbi','Mousambi(Sweet Lime)':'mosambi_sweet_lime','Thondekai':'ivy_gourd_tindora','Green Gram(Moong)(Whole)':'green_gram_moong','Peas Wet':'peas_fresh','Mango(Raw-Ripe)':'mango_raw_and_ripe','Sesamum(Sesame,Gingelly,Til)':'sesame_til','Jowar(Sorghum)':'jowar'}
def mk(c):
    if HK.get(c) in mon: return mon[HK[c]]
    keys=[sl(c),sl(nice(c)),sl(re.sub(r'\(.*','',c)),sl(re.sub(r'\(.*','',nice(c)))]
    for k in keys:
        if k in mon: return mon[k]
    m=difflib.get_close_matches(sl(nice(c)),list(mon),1,.9); return mon[m[0]] if m else None
months=[f'{y}-{m:02d}' for y in range(2021,2027) for m in range(1,13)]
# the source's own file name for each crop: the price desk reads that file
SLUG={}
for f in os.listdir(G+'mandidata/commodities'):
    j=json.load(open(G+'mandidata/commodities/'+f))
    if j['rows']: SLUG[j['rows'][0][3]]=f[:-5]
K=[];nomon=[]
for c in crops:
    g=[r for r in good if r[3]==c]; n=len({(r[0],r[2]) for r in g}); ms=mk(c) if n>=15 else None
    if n>=60 and not ms: nomon.append(c)
    below=None
    if c in msp:
        mm=collections.defaultdict(list)
        for r in g: mm[(r[0],r[2])].append(r[9])
        below=sum(st.median(v)<msp[c] for v in mm.values())
    K.append({'n':nice(c),'s':SLUG[c],'l':LOC.get(nice(c),''),'m':n,'med':round(st.median([r[9] for r in g])) if g else 0,'w':change(c,6,9),'mo':change(c,24,30),'msp':msp.get(c),'below':below,'h':[ms.get(x) for x in months] if ms else None})
print('no monthly',nomon)
W=[];M={m:i for i,m in enumerate('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(),1)}
for x in ['mh','br','ka','kl','pb']:
    for r in csv.DictReader(open(G+f'wdra/{x}.csv',encoding='utf-8-sig')):
        d,m,y=r['Registration Valid Upto'].split('-'); v=f'{y}-{M[m]:02d}-{int(d):02d}'
        if r['Status']!='Active' or v<=latest or re.match(r'(?i)\s*(mr|mrs|smt|shri|sri)\b',r['WH Name']): continue
        t=re.sub(r'\s+',' ',r['WH Name']).strip(' ,'); t=t.title() if t.isupper() else t
        W.append([t,r['District'].title(),r['State'].title(),int(float(r['Capacity(in MT)'])),v])
print('warehouses',len(W),sum(w[3] for w in W),collections.Counter(w[2] for w in W))
dump=lambda f,a: open(O+f,'w').write('[\n'+',\n'.join(json.dumps(x,ensure_ascii=False,separators=(',',':')) for x in a)+'\n]\n')
dump('prices.json',out); dump('storage.json',W); dump('crops.json',K); dump('districts.json',D)
mk_=len({(r[0],r[2]) for r in good})
open(O+'meta.json','w').write(json.dumps({'states':S,'latest':latest,'read':idx['generated'],'markets':mk_,'prices':len(out),'crops':len(K),'fresh':len({(r[0],r[2]) for r in good if (L-date.fromisoformat(r[6])).days<=1})})+'\n')
