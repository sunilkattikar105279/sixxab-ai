// Sample records for the preview. People, businesses, offers, quotes and prices here are made up.
export const NEEDS = ['Home loan', 'Business loan', 'Vehicle or tractor loan', 'Education loan', 'Gold loan', 'Savings or current account', 'Health insurance', 'Term life insurance', 'Motor insurance', 'Shop or crop insurance'];
export const CATS = ['Core banking and apps', 'Identity checks and loan processing', 'Cyber security and audit', 'ATMs, safes and CCTV', 'Payments and UPI', 'Accounting and tax', 'Training and staffing', 'Marketing and customer calls'];
export const OFFERS = [{ s: 'Sample Bank A', rate: 10.5, fee: 2, other: 5900 }, { s: 'Sample Bank B', rate: 10.95, fee: 0.5, other: 0 }, { s: 'Sample NBFC C', rate: 11.25, fee: 0, other: 0 }];
export const LEAD = ['found', 'contacted', 'meeting', 'agreement', 'joined'];
export const sample = () => ({
  loan: { p: 500000, m: 36, by: 'apr' }, offers: OFFERS.map((o) => ({ ...o })),
  enquiries: [
    { id: 'e1', who: 'Sample person A', need: 'Business loan', city: 'Sangli', lang: 'Marathi', hours: 3, stage: 'new' },
    { id: 'e2', who: 'Sample person B', need: 'Vehicle or tractor loan', city: 'Tasgaon', lang: 'Marathi', hours: 0.5, stage: 'new' },
    { id: 'e3', who: 'Sample person C', need: 'Home loan', city: 'Pune', lang: 'Hindi', hours: 26, stage: 'replied' },
    { id: 'e4', who: 'Sample person D', need: 'Education loan', city: 'Miraj', lang: 'English', hours: 50, stage: 'passed' }],
  files: [
    { id: 'f1', who: 'Sample person C', product: 'Home loan', missing: ['Last 6 months’ bank statement', 'Sale agreement'], days: 5 },
    { id: 'f2', who: 'Sample person D', product: 'Education loan', missing: ['Admission letter'], days: 1 },
    { id: 'f3', who: 'Sample person E', product: 'Business loan', missing: [], days: 2 }],
  policies: [
    { id: 'p1', who: 'Sample person F', kind: 'Motor insurance', days: 5 }, { id: 'p2', who: 'Sample person G', kind: 'Health insurance', days: 24 }, { id: 'p3', who: 'Sample person H', kind: 'Term life insurance', days: 88 }],
  rfqs: [
    { id: 'r1', cat: 2, what: 'Yearly security audit, 12 branches', city: 'Sangli', by: 'Sample co-operative bank', pct: 8, stage: 'open', quotes: [{ s: 'Sample vendor North', price: 420000, tax: 18, years: 1, days: 21, service: '2 visits' }, { s: 'Sample vendor West', price: 365000, tax: 18, years: 1, days: 35, service: '1 visit' }, { s: 'Sample vendor South', price: 510000, tax: 18, years: 1, days: 14, service: '4 visits and a help line' }] },
    { id: 'r2', cat: 3, what: '8 CCTV sets for branches', city: 'Kolhapur', by: 'Sample credit society', pct: 6, stage: 'open', quotes: [] },
    { id: 'r3', cat: 1, what: 'Online identity checks, 1 year', city: 'Pune', by: 'Sample NBFC', pct: 7, stage: 'ordered', win: 0, quotes: [{ s: 'Sample vendor West', price: 640000, tax: 18, years: 1, days: 10, service: 'Phone and email' }] }],
  posts: [
    { id: 'q1', kind: 'know', title: 'What is a Key Facts Statement?', text: 'Good to know: ask for the Key Facts Statement before you sign a loan. It shows the yearly cost with fees.', status: 'waiting' },
    { id: 'q2', kind: 'loan', firm: '', title: 'Festival loan offer', text: 'Guaranteed approval in 5 minutes! Lowest rate 9.9%. No CIBIL. Hurry, today only!', status: 'waiting' }],
  leads: [
    { id: 'l1', name: 'Sample Urban Co-operative Bank', city: 'Sangli', kind: 'Bank, 12 branches', stage: 'found' }, { id: 'l2', name: 'Sample Loan Advisers', city: 'Pune', kind: 'Loan agent, 6 people', stage: 'contacted' },
    { id: 'l3', name: 'Sample Insurance Agency', city: 'Kolhapur', kind: 'Insurance agent, 2 people', stage: 'meeting' }, { id: 'l4', name: 'Sample Credit Society', city: 'Satara', kind: 'Society, 4 branches', stage: 'joined' }],
  gates: { in: {} }, open: { loan: false, cover: false }, log: [],
});

// Real companies. None is a partner and none has been contacted.
export const VENDORS = [['Infosys Finacle', 'Bengaluru', [0]], ['TCS BaNCS', 'Mumbai', [0]], ['Intellect Design Arena', 'Chennai', [0]], ['Oracle Financial Services Software', 'Mumbai', [0]], ['Netwin Systems and Software', 'Nashik', [0]], ['Sarvatra Technologies', 'Pune', [0, 4]], ['Perfios', 'Bengaluru', [1]], ['Signzy', 'Bengaluru', [1]], ['CMS Info Systems', 'Mumbai', [3]], ['Godrej Security Solutions', 'Mumbai', [3]], ['NPCI', 'Mumbai', [4]], ['Quick Heal, Seqrite', 'Pune', [2]]];
// RBI's largest NBFCs, upper layer list for 2026-27, plus two kept on it.
export const NBFC = [['REC', 'Infrastructure finance'], ['Power Finance Corporation', 'Infrastructure finance'], ['Indian Railway Finance Corporation', 'Infrastructure finance'], ['Bajaj Finance', 'Loans, takes deposits'], ['Shriram Finance', 'Loans, takes deposits'], ['LIC Housing Finance', 'Home loans, takes deposits'], ['Cholamandalam Investment and Finance', 'Loans'], ['Tata Capital', 'Loans'], ['Tata Sons', 'Holding company'], ['Muthoot Finance', 'Loans'], ['Aditya Birla Capital', 'Loans'], ['Housing and Urban Development Corporation', 'Infrastructure finance'], ['Mahindra & Mahindra Financial Services', 'Loans, takes deposits'], ['L&T Finance', 'Loans'], ['Bajaj Housing Finance', 'Home loans'], ['HDB Financial Services', 'Loans'], ['Piramal Finance', 'Loans'], ['PNB Housing Finance', 'Home loans, takes deposits'], ['Sammaan Capital', 'Loans']];
const I = (kind, t) => t.split('|').map((x) => { const [n, c] = x.split('~'); return [n, c, kind]; });
export const INSURERS = [
  ...I('Life', 'Life Insurance Corporation of India~Mumbai|HDFC Life~Mumbai|Axis Max Life~Delhi|ICICI Prudential Life~Mumbai|Kotak Life~Mumbai|Aditya Birla Sun Life~Mumbai|Tata AIA Life~Mumbai|SBI Life~Mumbai|Bajaj Life~Pune|PNB MetLife~Mumbai|Reliance Nippon Life~Mumbai|Aviva Life~Gurugram|Sahara India Life~Lucknow|Shriram Life~Hyderabad|Bharti AXA Life~Mumbai|Generali Central Life~Mumbai|Ageas Federal Life~Mumbai|Canara HSBC Life~Gurugram|Bandhan Life~Mumbai|Pramerica Life~Gurugram|Star Union Dai-ichi Life~Mumbai|IndiaFirst Life~Mumbai|Edelweiss Life~Mumbai|CreditAccess Life~Bengaluru|Acko Life~Bengaluru|Go Digit Life~Pune'),
  ...I('General', 'Acko General~Mumbai|Agriculture Insurance Company of India~New Delhi|Bajaj General~Pune|Cholamandalam MS General~Chennai|Navi General~Bengaluru|Go Digit General~Pune|Zuno General~Mumbai|ECGC~Mumbai|Generali Central General~Mumbai|HDFC ERGO General~Mumbai|ICICI Lombard~Mumbai|IFFCO Tokio General~Gurugram|Zurich Kotak General~Mumbai|Liberty General~Mumbai|Magma General~Mumbai|National Insurance~Kolkata|New India Assurance~Mumbai|Raheja QBE General~Mumbai|Reliance General~Mumbai|Royal Sundaram General~Chennai|SBI General~Mumbai|Shriram General~Jaipur|Tata AIG General~Mumbai|Oriental Insurance~New Delhi|United India Insurance~Chennai|Universal Sompo General~Mumbai|Kshema General~Hyderabad|Kiwi General~'),
  ...I('Health', 'Star Health and Allied~Chennai|Care Health~Gurugram|Niva Bupa Health~New Delhi|Aditya Birla Health~Mumbai|ManipalCigna Health~Mumbai|Galaxy Health~Chennai|Narayana Health Insurance~Bengaluru'),
];
