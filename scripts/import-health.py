# Rebuilds content/health/*.json from public registers. Usage: python3 scripts/import-health.py <folder with the source files>, run in an empty folder.
# Sources, licences and file names: docs/health.md
import csv,json,re,collections as C,sys
D=sys.argv[1].rstrip('/')+'/'
rd=lambda p,e='utf-8':list(csv.DictReader(open(D+p,encoding=e,errors='replace')))
KIND=[('Eye',r'\beye|netra|ophthal|optic|vision|retina|nayan'),('Dental',r'dent|\btooth|\bteeth|smile'),('Mother and child',r'matern|women|gyn|child|paed|pedia|neonat|prasuti|mother|\bivf|fertil|infant|\bbal\b|mahila'),
('Bones and joints',r'ortho|bone|fractur|joint|spine|trauma|accident'),('Heart',r'heart|cardi|hruday|hriday'),('Kidney',r'kidney|nephro|urolog|dialys'),('Cancer',r'cancer|onco|tumou?r'),('Brain and mind',r'neuro|brain|psych|mental|\bmind'),
('ENT',r'\bent\b|\be\.n\.t|\bear\b'),('Skin',r'skin|derma'),('Tests and scans',r'diagnos|patholog|\blab|scan|imaging|x-?ray|radiolog'),('AYUSH',r'ayur|homoe?o|unani|siddha|naturo|yoga|panch'),('Diabetes',r'diabet|endocr'),('Physiotherapy and rehab',r'physio|rehab|nursing and residential')]
def kinds(s): s=s.lower(); return [i for i,(k,p) in enumerate(KIND) if re.search(p,s)]
def nm(s):
    s=re.sub(r'([a-z])and([A-Z])',r'\1 and \2',s or ''); s=re.sub(r'\s+',' ',s.replace('\\n',' ')).strip(' ,.-')
    if s.isupper() or s.islower(): s=re.sub(r"[A-Za-z][A-Za-z']*",lambda m:m[0] if len(m[0])<3 and m[0].isupper() and m[0] not in('OF','ST','DR') else m[0].capitalize(),s)
    return re.sub(r'\b(Of|And|The|De|Du|Et|La|Des)\b(?!$)',lambda m:m[0].lower() if m.start() else m[0],s)[:90]
z=lambda v:'' if (v or '').strip() in('0','','nan','Not Available') else v.strip()
def save(f,rows,meta):
    rows.sort(key=lambda r:(r[2],r[1],r[0]))
    open(f'{f}.json','w',encoding='utf-8').write('[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in rows)+'\n]\n'); print(f,len(rows),meta)
# row = [name, place(district/city), state/region, postcode, kind ids, type, extra]
ALIAS={'Uttaranchal':'Uttarakhand','Orissa':'Odisha','North Twenty Four Parganas':'West Bengal'}
seen=set();out=[];junk=0
for r in rd('in.csv'):
    n=nm(r['Hospital_Name']); d=nm(z(r['District'])); s=ALIAS.get(r['State'],r['State']); p=z(r['Pincode'])
    if len(n)<4 or not re.search('[A-Za-z]{3}',n): junk+=1; continue
    k=(re.sub('[^a-z0-9]','',n.lower()),d.lower(),p)
    if k in seen: junk+=1; continue
    seen.add(k); sp=z(r['Specialties']).replace('\\n',' ')
    t='Government' if 'Public' in r['Hospital_Category'] or re.search(r'\b(phc|chc|govt|government|civil hosp|district hosp|primary health|community health)',n,re.I) else 'Private' if r['Hospital_Category']=='Private' else ''
    if r['State']=='North Twenty Four Parganas': d='North 24 Parganas'
    out.append([n,d,s,p if re.fullmatch(r'\d{6}',p) else '',kinds(n+' '+sp),t,re.sub(r'\s+',' ',z(r['Location']))[:80]])
save('in',out,junk)
ST=dict(l.split('=') for l in "AL=Alabama|AK=Alaska|AZ=Arizona|AR=Arkansas|CA=California|CO=Colorado|CT=Connecticut|DE=Delaware|DC=District of Columbia|FL=Florida|GA=Georgia|HI=Hawaii|ID=Idaho|IL=Illinois|IN=Indiana|IA=Iowa|KS=Kansas|KY=Kentucky|LA=Louisiana|ME=Maine|MD=Maryland|MA=Massachusetts|MI=Michigan|MN=Minnesota|MS=Mississippi|MO=Missouri|MT=Montana|NE=Nebraska|NV=Nevada|NH=New Hampshire|NJ=New Jersey|NM=New Mexico|NY=New York|NC=North Carolina|ND=North Dakota|OH=Ohio|OK=Oklahoma|OR=Oregon|PA=Pennsylvania|RI=Rhode Island|SC=South Carolina|SD=South Dakota|TN=Tennessee|TX=Texas|UT=Utah|VT=Vermont|VA=Virginia|WA=Washington|WV=West Virginia|WI=Wisconsin|WY=Wyoming|PR=Puerto Rico|GU=Guam|VI=US Virgin Islands|AS=American Samoa|MP=Northern Mariana Islands".split('|'))
out=[]
for r in rd('us.csv','cp1252'):
    out.append([nm(r['Facility Name']),nm(r['City/Town']),ST.get(r['State'],r['State']),r['ZIP Code'].zfill(5),kinds(r['Facility Name']+' '+r['Hospital Type']),'Government' if re.search('Gov|Veter|Defense|Tribal',r['Hospital Ownership']) else 'Non-profit' if 'non-profit' in r['Hospital Ownership'].lower() else 'Private',{'rating':z(r['Hospital overall rating']),'er':r['Emergency Services']=='Yes','t':r['Hospital Type'].replace('Childrens',"Children's")}])
save('us',out,'')
PV=dict(ab='Alberta',bc='British Columbia',mb='Manitoba',nb='New Brunswick',nl='Newfoundland and Labrador',ns='Nova Scotia',nt='Northwest Territories',nu='Nunavut',on='Ontario',pe='Prince Edward Island',qc='Quebec',sk='Saskatchewan',yt='Yukon')
out=[]
for r in rd('ca.csv','cp1252'):
    t=r['odhf_facility_type']; out.append([nm(r['facility_name']),nm(z(r['city']) or z(r['CSDname'])),PV.get(r['province'],r['province']),z(r['postal_code']),kinds(r['facility_name']),'',{'t':{'H':'Hospital','A':'Clinic or outpatient care'}.get(t[0],'Nursing or residential care')}])
save('ca',out,'')
A=rd('af.csv'); 
c=next(k for k in A[0] if 'ountry' in k); 

import unicodedata
def fix(s): return re.sub('\ufffd','é',s)
out=[]
for r in A:
    if re.search(r'hosp|hôp|hop\b',r['Facility t']+' '+('' if r['Facility t'] else r['Facility n']),re.I):
        o=r['Ownership'].strip(); out.append([fix(nm(r['Facility n'])),nm(fix(r['Admin1'])),r['Country'],'',kinds(r['Facility n']),'Government' if re.search('gov|moh|local|public',o,re.I) else 'Faith-based' if re.search('fbo|faith|mission',o,re.I) else 'Non-profit' if 'ngo' in o.lower() else '',{'t':nm(fix(r['Facility t']))}])
save('af',out,C.Counter(r[2] for r in out).most_common(12))
S={f:len(json.load(open(f+'.json'))) for f in('in','us','ca','af')}
inn=json.load(open('in.json'))
json.dump({'counts':S,'countries':1+1+1+len({r[2] for r in out}-{'Zanzibar'}),'inStates':C.Counter(r[2] for r in inn).most_common(12)},open('stats.json','w')); print(open('stats.json').read())
