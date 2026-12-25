# Builds content/campus/*.json from the two public lists. Run from the repo root:
# python3 scripts/import-campus.py <world_universities_and_domains.json> <colleges.json>
# World list: github.com/Hipo/university-domains-list (MIT). India: a 2020 copy of the AISHE register, github.com/VarthanV/Indian-Colleges-List.
import json,re,sys,collections as C
O='content/campus/';WORLD,INDIA=sys.argv[1:3]
REG={'Asia':'AF AM AZ BH BD BT BN KH CN GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE',
'Europe':'AL AD AT BY BE BA BG HR CY CZ DK EE FI FO FR DE GI GR VA HU IS IE IM IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB GG JE AX SJ',
'North America':'AG BS BB BZ BM CA KY CR CU DM DO SV GL GD GP GT HT HN JM MQ MX MS NI PA PR KN LC VC TT TC US VI VG AW CW SX AI',
'South America':'AR BO BR CL CO EC GF GY PY PE SR UY VE',
'Africa':'DZ AO BJ BW BF BI CM CV CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW EH SH',
'Oceania':'AS AU CK FJ PF GU KI MH FM NR NC NZ NU MP PW PG WS SB TO TV VU'}
R={c:r for r,s in REG.items() for c in s.split()}
FIX={'Korea, Republic of':'South Korea',"Korea, Democratic People's Republic of":'North Korea','Russian Federation':'Russia','Taiwan, Province of China':'Taiwan','Turkiye':'Türkiye','Viet Nam':'Vietnam','Syrian Arab Republic':'Syria','Palestine, State of':'Palestine','Venezuela, Bolivarian Republic of':'Venezuela','Bolivia, Plurinational State of':'Bolivia','Tanzania, United Republic of':'Tanzania','Moldova, Republic of':'Moldova','Congo, the Democratic Republic of the':'DR Congo','Macedonia, the former Yugoslav Republic of':'North Macedonia','Holy See (Vatican City State)':'Vatican City','Iran, Islamic Republic of':'Iran',"Lao People's Democratic Republic":'Laos','Brunei Darussalam':'Brunei'}
sq=lambda s:re.sub(r'\s+',' ',str(s or '')).strip()
d=json.load(open(WORLD));names={};seen=set();U=[]
for x in d:
  c=x['alpha_two_code'];n=sq(x['name']);k=(c,re.sub(r'\W','',n.lower()))
  if k in seen: continue
  seen.add(k);names.setdefault(c,FIX.get(x['country'],x['country']))
  w=(x['web_pages'] or [''])[0]; w=w if re.match(r'https?://[\w.-]+',w) else ''
  U.append([c,n,sq(x['state-province']),w])
U.sort(key=lambda r:(names[r[0]],r[1]))
cnt=C.Counter(r[0] for r in U);print('unmapped',[c for c in cnt if c not in R])
json_lines=lambda a:'[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in a)+'\n]\n'
open(O+'universities.json','w').write(json_lines(U))
K=[('Engineering and technology',r'engin|technolog|polytech|technic'),('Management and commerce',r'manage|business|\bmba\b|commerce'),('Medicine and health',r'medic|dental|physio|ayurved|homoe|unani|paramed|health'),('Nursing',r'nursing'),('Pharmacy',r'pharma'),('Teacher education',r'college of education|institute of education|teacher|b\.? ?ed\b|shikshak|training college'),('Law',r'\blaw\b|legal|vidhi'),('Agriculture',r'agricul|veterin|horticul|dairy|fisher|krishi'),('Architecture and design',r'architec|design|fashion|fine art'),('Computing',r'comput|informat|\bbca\b|\bmca\b')]
c=json.load(open(INDIA));ST=C.defaultdict(list);sfix={'Chhatisgarh':'Chhattisgarh','Uttrakhand':'Uttarakhand'}
cap=lambda s:s.title().replace("'S","'s") if s.isupper() and len(s)>12 else s
A=C.Counter()
for x in c:
  m=re.match(r'(.*?)\s*\(Id: (C-\d+)\)\s*$',sq(x['college']));n,code=(m[1],m[2]) if m else (sq(x['college']),'')
  a=[i for i,(k,r) in enumerate(K) if re.search(r,n.lower())]; A.update(a)
  u=re.sub(r'\s*\(Id: U-\d+\)','',sq(x['university']))
  ST[sfix.get(x['state'],x['state'])].append((cap(n),code,sq(x['district']),u,a))
meta=[]
for s,rows in sorted(ST.items()):
  f=re.sub(r'[^a-z]+','-',s.lower()).strip('-');D=sorted({r[2] for r in rows});V=sorted({r[3] for r in rows})
  open(O+'in/'+f+'.json','w').write('{"districts":%s,\n"universities":%s,\n"colleges":%s}\n'%(json.dumps(D),json.dumps(V,ensure_ascii=False),json_lines([[n,co,D.index(a),V.index(u),ar] for n,co,a,u,ar in sorted(rows)]).strip()))
  meta.append(dict(n=s,f=f,k=len(rows),d=dict(C.Counter(r[2] for r in rows))))
json.dump(dict(countries=[[k,names[k],R.get(k,'Other'),v] for k,v in cnt.most_common()],areas=[[k,A[i]] for i,(k,_) in enumerate(K)],states=meta,india=len(c),world=len(U)),open(O+'meta.json','w'),ensure_ascii=False,separators=(',',':'))
print(len(U),len(c),len(cnt),C.Counter(R.get(r[0]) for r in U),[(k,A[i]) for i,(k,_) in enumerate(K)])
