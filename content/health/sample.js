// Sample records for the preview. People, clinics, quotes and prices here are made up.
export const KINDS = ['Eye', 'Dental', 'Mother and child', 'Bones and joints', 'Heart', 'Kidney', 'Cancer', 'Brain and mind', 'ENT', 'Skin', 'Tests and scans', 'AYUSH', 'Diabetes', 'Physiotherapy and rehab'];
export const CATS = ['Patient monitors and ICU', 'Imaging and X-ray', 'Lab machines and reagents', 'Gloves, syringes and disposables', 'Beds and furniture', 'Orthopaedic instruments', 'Software and billing', 'Repair and calibration', 'Staffing and training', 'Solar, oxygen and power'];
export const sample = () => ({
  enquiries: [
    { id: 'e1', c: 'in', who: 'Sample person A', need: 'Bones and joints', city: 'Sangli', lang: 'Marathi', hours: 3, stage: 'new' },
    { id: 'e2', c: 'in', who: 'Sample person B', need: 'Mother and child', city: 'Sangli', lang: 'Marathi', hours: 0.5, stage: 'new' },
    { id: 'e3', c: 'in', who: 'Sample person C', need: 'Physiotherapy and rehab', city: 'Miraj', lang: 'Hindi', hours: 26, stage: 'replied' },
    { id: 'e4', c: 'in', who: 'Sample person D', need: 'Bones and joints', city: 'Tasgaon', lang: 'Marathi', hours: 50, stage: 'booked' },
  ],
  rfqs: [
    { id: 'r1', c: 'in', cat: 0, what: '6 patient monitors, 5-para', city: 'Pune', by: 'Sample hospital, 30 beds', pct: 6, stage: 'open', quotes: [
      { s: 'Sample supplier North', price: 228000, tax: 5, warranty: 3, days: 7, service: 'Next day' }, { s: 'Sample supplier West', price: 204000, tax: 5, warranty: 1, days: 14, service: '3 days' }, { s: 'Sample supplier South', price: 246000, tax: 5, warranty: 5, days: 10, service: 'Next day' }] },
    { id: 'r2', c: 'in', cat: 3, what: 'Gloves and syringes, monthly', city: 'Sangli', by: 'Sample clinic, 12 beds', pct: 5, stage: 'open', quotes: [] },
    { id: 'r3', c: 'in', cat: 4, what: '10 semi-electric beds', city: 'Nagpur', by: 'Sample nursing home', pct: 7, stage: 'ordered', win: 0, quotes: [{ s: 'Sample supplier West', price: 385000, tax: 5, warranty: 2, days: 12, service: '2 days' }] },
  ],
  posts: [
    { id: 'p1', c: 'in', title: 'New physiotherapy room', text: 'Physiotherapy room now open at Sample Clinic, Sangli.\nHours: 9 am to 7 pm\nPhone: 555 0142', status: 'waiting' },
    { id: 'p2', c: 'in', title: 'Knee camp', text: 'Best knee surgeon in Sangli! 100% guaranteed results. 20% off this week. Hurry!', status: 'waiting' },
  ],
  leads: [
    { id: 'l1', name: 'Sample Eye Centre', city: 'Kolhapur', beds: 10, stage: 'found' }, { id: 'l2', name: 'Sample Maternity Home', city: 'Satara', beds: 20, stage: 'contacted' },
    { id: 'l3', name: 'Sample Multispeciality', city: 'Pune', beds: 60, stage: 'meeting' }, { id: 'l4', name: 'Sample Diagnostics', city: 'Solapur', beds: 0, stage: 'joined' },
  ],
  gates: { in: { ads: true } }, log: [],
});
// Well-known companies to approach first. None is a partner and none has been contacted. City is the India base.
export const COMPANIES = [['Trivitron Healthcare', 'Chennai', [1, 2]], ['BPL Medical Technologies', 'Bengaluru', [0, 1]], ['Skanray Technologies', 'Mysuru', [0, 1]], ['Allengers Medical Systems', 'Chandigarh', [1]], ['Transasia Bio-Medicals', 'Mumbai', [2]], ['Agappe Diagnostics', 'Kochi', [2]], ['Poly Medicure', 'Faridabad', [3]], ['Hindustan Syringes and Medical Devices', 'Faridabad', [3]], ['Romsons', 'Agra', [3]], ['Phoenix Medical Systems', 'Chennai', [0]], ['Meril', 'Vapi', [5]], ['Midmark India', 'Mumbai', [4]]];
export const LEAD = ['found', 'contacted', 'meeting', 'agreement', 'joined'];
