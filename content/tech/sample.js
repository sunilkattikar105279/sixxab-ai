// Sample records for the preview. Businesses, people, prices and dates here are made up.
const mile = (a, state, late = 0) => ({ n: a[0], v: a[1], state, late });
export const sample = () => ({
  projects: [
    { id: 'p1', c: 'in', kind: 0, title: 'Order app for a furniture maker', by: 'Sample manufacturer, 40 staff', city: 'Pune', pct: 7, stage: 'open', text: 'Orders arrive on WhatsApp and some are lost. We need one place for orders, stock and delivery dates.', proposals: [
      { s: 'Sample IT company North', price: 1850000, tax: 18, weeks: 14, proof: 4, care: 3, gap: 'Data import from old sheets not included' }, { s: 'Sample IT company West', price: 1420000, tax: 18, weeks: 18, proof: 2, care: 1, gap: 'No named team lead' }, { s: 'SIXXAB pod', own: true, price: 2150000, tax: 18, weeks: 13, proof: 3, care: 3, gap: 'Marathi screens cost extra' }] },
    { id: 'p2', c: 'in', kind: 4, title: 'Security test before an audit', by: 'Sample lender', city: 'Mumbai', pct: 6, stage: 'open', text: 'We have an audit in ten weeks. Test two apps and our cloud account, then test the fixes.', proposals: [] },
    { id: 'p3', c: 'us', kind: 1, title: 'Move 12 servers to the cloud', by: 'Sample clinic group', city: 'Dallas', pct: 8, stage: 'live', win: 0, text: 'Move the billing system with no more than two hours of downtime at a weekend.', proposals: [{ s: 'Sample cloud company', price: 64000, tax: 0, weeks: 10, proof: 5, care: 6, gap: 'None found' }], miles: [mile(['Plan and test copy', 16000], 'invoiced'), mile(['First six servers', 24000], 'paid'), mile(['Final move and handover', 24000], 'doing', 5)] },
    { id: 'p4', c: 'in', kind: 5, title: 'ERP for a city transport office', by: 'Sample public office', city: 'Nashik', pct: 0, gov: true, stage: 'open', text: 'Buses, fuel, staff and spare parts in one system.', proposals: [] },
  ],
  bench: [
    { id: 'b1', skill: 'Java', years: 7, city: 'Pune', rate: 185000, free: 0, consent: true }, { id: 'b2', skill: 'React', years: 4, city: 'Indore', rate: 120000, free: 7, consent: true }, { id: 'b3', skill: 'Data engineering', years: 6, city: 'Bengaluru', rate: 210000, free: 14, consent: true }, { id: 'b4', skill: 'SAP', years: 9, city: 'Hyderabad', rate: 260000, free: 0, consent: true },
    { id: 'b5', skill: 'Testing', years: 3, city: 'Nagpur', rate: 85000, free: 0, consent: true }, { id: 'b6', skill: 'AI and LLM', years: 5, city: 'Chennai', rate: 240000, free: 21, consent: true }, { id: 'b7', skill: 'Cloud and DevOps', years: 8, city: 'Noida', rate: 230000, free: 10, consent: true }, { id: 'b8', skill: 'Java', years: 3, city: 'Kolhapur', rate: 95000, free: 0, consent: false },
  ],
  posts: [
    { id: 'a1', title: 'Case study: stock app', text: 'How a parts dealer stopped counting stock by hand\nThe problem: Two people spent every Monday counting.\nWhat we built: A phone app with barcode scanning.\nResult: The count now takes one hour. Measured over eight weeks in 2026.', status: 'waiting' },
    { id: 'a2', title: 'LinkedIn post', text: 'We are the best AI company in Pune! 100% guaranteed results. Trusted by Fortune 500 brands. 10x ROI in 30 days!', status: 'waiting' },
  ],
  licences: [{ n: 'Sample HR software, 60 users', v: 360000, pct: 15 }, { n: 'Sample helpdesk software, 12 users', v: 96000, pct: 20 }],
  leads: [{ id: 'l1', name: 'Sample Cloud Works', city: 'Pune', stage: 'found' }, { id: 'l2', name: 'Sample Data Studio', city: 'Indore', stage: 'contacted' }, { id: 'l3', name: 'Sample Security Lab', city: 'Kochi', stage: 'meeting' }, { id: 'l4', name: 'Sample App House', city: 'Ahmedabad', stage: 'joined' }],
  gates: { in: { data: true } }, log: [],
});
export const SKILLS = ['Java', 'React', 'Data engineering', 'SAP', 'Testing', 'AI and LLM', 'Cloud and DevOps'];
export const LEAD = ['found', 'contacted', 'meeting', 'checked', 'joined'];
