# Rebuilds content/bazaar/{brands,markets,meta}.json. Usage: python3 scripts/import-bazaar.py <folder>
# Without agm (a 2017 copy that no longer changes) the market list already in content/bazaar is kept.
# <folder> holds two clones: nsi (osmlab/name-suggestion-index) and agm (iancovert/Agmarknet). Sources: docs/bazaar.md
import json,glob,os,re,csv,collections,sys
R=sys.argv[1].rstrip('/')+'/'; O=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','content','bazaar','')
G={'Food and grocery':'supermarket convenience greengrocer butcher bakery pastry confectionery dairy beverages tea coffee spices cheese deli frozen_food seafood chocolate nuts health_food farm water country_store',
'Fashion and jewellery':'clothes shoes bag jewelry watches fashion_accessories leather fabric craft baby_goods boutique',
'Home and hardware':'furniture doityourself hardware houseware kitchen bed paint tiles lighting interior_decoration flooring carpet curtain bathroom_furnishing garden_centre household_linen electrical power_tools glaziery doors window_blind candles pottery florist frame vacuum_cleaner',
'Electronics and phones':'electronics mobile_phone computer appliance hifi camera telecommunication video_games mobile_phone_accessories printer_ink photo',
'Health and beauty':'cosmetics chemist beauty optician perfumery medical_supply nutrition_supplements herbalist hearing_aids hairdresser_supply',
'Vehicles and parts':'car car_parts tyres motorcycle bicycle truck tractor caravan boat',
'Books, toys and leisure':'books toys sports stationery gift pet outdoor music musical_instrument games party art model anime fishing newsagent',
'Department and value stores':'department_store variety_store general mall kiosk catalogue second_hand',
'Wholesale and trade supply':'wholesale trade agrarian safety_equipment'}
cat={k:i for i,(g,ks) in enumerate(G.items()) for k in ks.split()}
kinds=[];brands=[];cc=collections.Counter()
for f in sorted(glob.glob(R+'nsi/data/brands/shop/*.json')):
    k=os.path.basename(f)[:-5]
    if k not in cat: continue
    for i in json.load(open(f))['items']:
        if 'locationSet' not in i: continue
        t=i['tags'];cs=[]
        for x in i['locationSet'].get('include',[]):
            if not isinstance(x,str): continue
            x=x.lower()
            if x=='fx': c='FR'
            elif x=='001': c='*'
            elif re.fullmatch(r'[a-z]{2}',x): c=x.upper()
            elif re.match(r'[a-z]{2}-',x): c=x[:2].upper()
            else: continue
            if c not in cs: cs.append(c)
        if not cs: continue
        n=i['displayName'];en=t.get('name:en') or t.get('brand:en') or ''
        if k not in kinds: kinds.append(k)
        brands.append([n,kinds.index(k),' '.join(cs),t.get('brand:wikidata',''),en if en!=n else ''])
seen=set();b2=[]
for b in brands:
    key=(b[0].lower(),b[1],b[2])
    if key in seen: continue
    seen.add(key);b2.append(b)
brands=b2
for b in brands:
    for c in b[2].split(): cc[c]+=1
if os.path.isdir(R+'agm'):
    crops=sorted(d for d in os.listdir(R+'agm') if os.path.isdir(R+'agm/'+d) and d!='.git')
    M={}
    for ci,c in enumerate(crops):
        for f in glob.glob(R+'agm/'+c+'/*.csv'):
            for r in csv.reader(open(f,encoding='utf-8',errors='replace')):
                if len(r)<10: continue
                s,d,m=[re.sub(r'\s+',' ',x).strip() for x in r[:3]]
                y=re.search(r'(20\d\d)',r[-1])
                if not s or not m or not y: continue
                e=M.setdefault((s,d,m),[set(),0]);e[0].add(ci);e[1]=max(e[1],int(y[1]))
    FIX={'Chattisgarh':'Chhattisgarh','Uttrakhand':'Uttarakhand','NCT of Delhi':'Delhi','Pondicherry':'Puducherry','Orissa':'Odisha'}
    mk=sorted([FIX.get(s,s),d,m,sorted(v[0]),v[1]] for (s,d,m),v in M.items())
else:
    mk=json.load(open(O+'markets.json')); crops=json.load(open(O+'meta.json'))['crops']
json.dump(brands,open(O+'brands.json','w'),ensure_ascii=False,separators=(',',':'))
open(O+'markets.json','w').write('['+',\n'.join(json.dumps(x,ensure_ascii=False,separators=(',',':')) for x in mk)+']')
open(O+'brands.json','w').write('['+',\n'.join(json.dumps(x,ensure_ascii=False,separators=(',',':')) for x in brands)+']')
gc=collections.Counter(cat[kinds[b[1]]] for b in brands)
meta={'groups':[[g,gc[i]] for i,g in enumerate(G)],'kinds':[[k,cat[k]] for k in kinds],'crops':crops,'brands':len(brands),'markets':len(mk),'states':sorted(collections.Counter(x[0] for x in mk).items()),'countries':cc.most_common()}
json.dump(meta,open(O+'meta.json','w'),ensure_ascii=False)
print(meta['groups'],len(brands),len(mk),meta['states'],len(cc),cc.most_common(12),collections.Counter(x[4] for x in mk),crops,sep='\n')
