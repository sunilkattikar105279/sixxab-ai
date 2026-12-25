# Usage, from content/finserv: python3 ../../scripts/import-finserv.py <folder holding clones of razorpay/ifsc and snarayanank2/indian_banks> --save
# Builds banks.json, stats.json and in/<state>.json from razorpay/ifsc (MIT, Sep 2026) and a 2016 public copy of RBI's IFSC sheet.
# A branch is kept only if its IFSC still exists in the 2026 list.
import csv,json,re,collections as C,os,glob,sys
D=sys.argv[1].rstrip('/')+'/'
cur=json.load(open(D+'ifsc/src/IFSC.json')); names=json.load(open(D+'ifsc/src/banknames.json')); info=json.load(open(D+'ifsc/src/banks.json'))
live={k+'0'+str(c).zfill(6) for k,v in cur.items() for c in v}
print('current codes',len(live),'banks with own codes',len(cur),'names',len(names),C.Counter(v.get('type') for v in info.values()).most_common())
def t(s):
    s=re.sub(r'\s+',' ',s or '').strip(' ,.-*')
    return re.sub(r"[A-Za-z][A-Za-z']*",lambda m:m[0] if m[0] in('RTGS','HO','MIDC','GIDC','SME','IIT','NRI','APMC','BKC','HSR','BTM','JNTU','IT','HAL') else m[0].capitalize(),s)
ST={'ORISSA':'Odisha','PONDICHERRY':'Puducherry','UTTARANCHAL':'Uttarakhand','CHATTISGARH':'Chhattisgarh','NEW DELHI':'Delhi','CHHATISGARH':'Chhattisgarh','ANDAMAN AND NICOBAR ISLAND':'Andaman and Nicobar Islands','ANDAMAN AND NICOBAR ISLANDS':'Andaman and Nicobar Islands','JAMMU AND KASHMIR':'Jammu and Kashmir','DAMAN AND DIU':'Daman and Diu','DADRA AND NAGAR HAVELI':'Dadra and Nagar Haveli'}
rows=list(csv.DictReader(open(D+'indian_banks/bank_branches.csv',encoding='utf-8',errors='replace')))
raw=C.Counter(r['state'].strip().upper() for r in rows); print(len(raw),raw.most_common(60))
keep=[r for r in rows if r['ifsc'] in live]; print('2016',len(rows),'still live',len(keep))
print(C.Counter(r['bank_name'] for r in rows if r['ifsc'] not in live).most_common(12))
TG=set('HYDERABAD|RANGAREDDY|RANGA REDDY|RANGAREDDI|RANGAREDDY DIST|K.V.RANGAREDDY|K.V. RANGAREDDY|K V RANGAREDDY|MEDAK|NIZAMABAD|ADILABAD|KARIMNAGAR|WARANGAL|KHAMMAM|NALGONDA|MAHBUBNAGAR|MAHABUBNAGAR|MAHABOOBNAGAR|MEHBOOBNAGAR|SECUNDERABAD|HYDERABAD URBAN'.split('|'))
def state(r):
    s=r['state'].strip().upper(); d=r['district'].strip().upper()
    if s=='ANDHRA PRADESH' and d in TG: return 'Telangana'
    if s=='CHANDIGARH' and d not in('CHANDIGARH','CHANDIGARH UT','CHANDIGARH (UT)','UT OF CHANDIGARH'): 
        if d in('MOHALI','SAS NAGAR','RUPNAGAR','ROPAR'): return 'Punjab'
        if d in('PANCHKULA',): return 'Haryana'
        return 'Chhattisgarh'
    return {'MH':'Maharashtra','KARANATAKA':'Karnataka','DAMAN AND DIU':'Dadra and Nagar Haveli and Daman and Diu','DADRA AND NAGAR HAVELI':'Dadra and Nagar Haveli and Daman and Diu'}.get(s) or ST.get(s) or ' '.join(w if w=='and' else w.capitalize() for w in s.lower().split())
if '--look' in sys.argv:
    print(C.Counter(r['district'] for r in keep if r['state'].upper()=='CHANDIGARH').most_common(40)); print(C.Counter(r['district'] for r in keep if state(r)=='Andhra Pradesh').most_common(45)); print(C.Counter(state(r) for r in keep))
TYPE={'PSB':'Public sector bank','Private':'Private bank','Foreign':'Foreign bank','SFB':'Small finance bank','PB':'Payments bank','RRB':'Regional rural bank','S-UCB':'Urban co-operative bank','O-UCB':'Urban co-operative bank','UCB':'Urban co-operative bank','DCCB':'District co-operative bank','SCB':'State co-operative bank','LAB':'Local area bank'}
if '--save' in sys.argv:
    seen=C.Counter(); by=C.defaultdict(list)
    per=C.Counter(r['ifsc'][:4] for r in keep)
    codes=[c for c in names if not re.match(r'^(RBIS|NPCI)$',c)]
    B=[]
    for c in codes:
        ty=TYPE.get((info.get(c) or {}).get('type')); 
        if not ty and c not in cur: continue
        if not ty:
            n=names[c].lower()
            if re.search(r'deposit insurance|clearing|reserve bank|national bank for agri|export import',n): continue
            ty='Regional rural bank' if re.search('gramin|grameena',n) else 'Small finance bank' if 'small finance' in n else 'Payments bank' if 'payments' in n else 'Local area bank' if 'local area' in n else 'State co-operative bank' if re.search(r'state co|apex|uttar pradesh co|rajya',n) else 'District co-operative bank' if 'central co' in n else 'Urban co-operative bank' if re.search('co-?operative|sahakari|jaoli',n) else 'Foreign bank'
        B.append([names[c],c,ty or 'Bank',len(cur.get(c,[])) if c in cur else 0,1 if (info.get(c) or {}).get('upi') else 0])
    B.sort(key=lambda b:(-b[3],b[0])); idx={b[1]:i for i,b in enumerate(B)}
    miss=C.Counter()
    for r in keep:
        i=idx.get(r['ifsc'][:4]); 
        if i is None: miss[r['ifsc'][:4]]+=1; continue
        by[state(r)].append([i,t(r['branch']),t(r['city']),t(r['district']),r['ifsc'][5:]])
    print('missing',miss)
    wr=lambda f,R:open(f,'w').write('[\n'+',\n'.join(json.dumps(x,ensure_ascii=False,separators=(',',':')) for x in R)+'\n]\n')
    os.makedirs('in',exist_ok=True)
    for f in glob.glob('in/*.json'): os.remove(f)
    S=[]
    for s,R in sorted(by.items()):
        R.sort(key=lambda x:(x[3],x[2],x[0],x[1])); k=re.sub('[^a-z]+','-',s.lower()).strip('-'); wr(f'in/{k}.json',R); S.append([s,k,len(R)])
    wr('banks.json',B)
    T=C.Counter(b[2] for b in B)
    json.dump({'banks':len(B),'types':T.most_common(),'codes':len(live),'branches':sum(x[2] for x in S),'states':S},open('stats.json','w'),ensure_ascii=False)
    print(len(B),T,S,[b[:4] for b in B[:12]])
