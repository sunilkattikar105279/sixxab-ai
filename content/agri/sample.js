// Sample records for the preview. The people, farmer groups, offers, quotes and prices in this file are made up.
export const CATS = ['Drip and sprinklers', 'Tractors and machines', 'Solar pumps', 'Crates and packing', 'Sorting and grading', 'Cold rooms', 'Soil and residue tests', 'Drone and spray service', 'Transport', 'Software and weighing'];
export const sample = () => ({
  lots: [
    { id: 'l1', crop: 'Pomegranate', grade: 'A, 250 g and up', qty: 60, ask: 11500, days: 4, by: 'Sample farmer group, Atpadi', dist: 'Sangli', st: 'Maharashtra', members: 220 },
    { id: 'l2', crop: 'Turmeric', grade: 'Finger, polished', qty: 180, ask: 18500, days: 20, by: 'Sample farmer group, Miraj', dist: 'Sangli', st: 'Maharashtra', members: 410 },
    { id: 'l3', crop: 'Onion', grade: '45 mm and up', qty: 400, ask: 2100, days: 7, by: 'Sample farmer group, Niphad', dist: 'Nashik', st: 'Maharashtra', members: 560 },
    { id: 'l4', crop: 'Tomato', grade: 'Hybrid, firm', qty: 90, ask: 1900, days: 2, by: 'Sample farmer group, Kolar', dist: 'Kolar', st: 'Karnataka', members: 150 },
    { id: 'l5', crop: 'Soybean', grade: '10% moisture', qty: 300, ask: 7100, days: 15, by: 'Sample farmer group, Latur', dist: 'Latur', st: 'Maharashtra', members: 330 },
  ],
  needs: [
    { id: 'n1', crop: 'Onion', qty: 250, pay: 2300, days: 10, by: 'Sample retail chain', dist: 'Pune', st: 'Maharashtra', lic: true, stage: 'open', got: [] },
    { id: 'n2', crop: 'Turmeric', qty: 150, pay: 19000, days: 30, by: 'Sample spice maker', dist: 'Kolhapur', st: 'Maharashtra', lic: true, stage: 'open', got: [] },
    { id: 'n3', crop: 'Tomato', qty: 80, pay: 2000, days: 3, by: 'Sample sauce maker', dist: 'Bengaluru', st: 'Karnataka', lic: false, stage: 'open', got: [] },
    { id: 'n4', crop: 'Pomegranate', qty: 50, pay: 12200, days: 6, by: 'Sample exporter', dist: 'Nashik', st: 'Maharashtra', lic: true, stage: 'agreed', got: ['l1'] },
  ],
  rfqs: [
    { id: 'r1', cat: 0, what: 'Drip lines for 40 acres of sugarcane', city: 'Sangli', by: 'Sample farmer group, 410 members', pct: 6, stage: 'open', quotes: [
      { s: 'Sample supplier North', price: 1840000, tax: 5, warranty: 5, days: 12, service: 'Same district' }, { s: 'Sample supplier West', price: 1690000, tax: 5, warranty: 3, days: 20, service: '3 days' }, { s: 'Sample supplier South', price: 1915000, tax: 5, warranty: 7, days: 15, service: 'Next day' }] },
    { id: 'r2', cat: 3, what: '2,000 stackable crates', city: 'Nashik', by: 'Sample packhouse', pct: 5, stage: 'open', quotes: [] },
    { id: 'r3', cat: 5, what: '5-tonne solar cold room', city: 'Pune', by: 'Sample vegetable group', pct: 7, stage: 'ordered', win: 0, quotes: [{ s: 'Sample supplier West', price: 1150000, tax: 5, warranty: 2, days: 30, service: '2 days' }] },
  ],
  posts: [
    { id: 'p1', title: 'Turmeric, new crop', text: 'New turmeric from Sample Farmer Group, Sangli.\nGrade: polished finger\nPhone: 555 0142', status: 'waiting' },
    { id: 'p2', title: 'Tomato offer', text: 'Best organic tomatoes in India! 100% chemical free. Double your income guaranteed.', status: 'waiting' },
  ],
  leads: [
    { id: 'd1', name: 'Sample Grape Growers', city: 'Tasgaon', size: 180, stage: 'found' }, { id: 'd2', name: 'Sample Dairy Group', city: 'Kolhapur', size: 640, stage: 'contacted' },
    { id: 'd3', name: 'Sample Vegetable Company', city: 'Pune', size: 300, stage: 'meeting' }, { id: 'd4', name: 'Sample Pulses Group', city: 'Latur', size: 520, stage: 'joined' },
  ],
  stores: [], gates: { mh: { data: true } }, log: [],
});
// Well-known companies to approach first. None is a partner and none has been contacted.
export const SUPPLIERS = [['Jain Irrigation Systems', 'Jalgaon', [0, 2]], ['Mahindra & Mahindra', 'Mumbai', [1]], ['TAFE', 'Chennai', [1]], ['Escorts Kubota', 'Faridabad', [1]], ['VST Tillers Tractors', 'Bengaluru', [1]], ['Tirth Agro Technology (Shaktiman)', 'Rajkot', [1]], ['Shakti Pumps', 'Pithampur', [2]], ['Kirloskar Brothers', 'Pune', [2]], ['Nilkamal', 'Mumbai', [3]], ['Supreme Industries', 'Mumbai', [3]], ['Milltec Machinery', 'Bengaluru', [4]], ['Ecozen Solutions', 'Pune', [2, 5]], ['Blue Star', 'Mumbai', [5]], ['IoTechWorld Avigation', 'Gurugram', [7]], ['Garuda Aerospace', 'Chennai', [7]]];
export const BUYERS = [['ITC', 'Kolkata', 'Wheat, spices, fruit pulp'], ['Reliance Retail', 'Mumbai', 'Fruit and vegetables'], ['BigBasket', 'Bengaluru', 'Fruit and vegetables'], ['Ninjacart', 'Bengaluru', 'Fruit and vegetables'], ['Sahyadri Farms', 'Nashik', 'Grapes, tomato, other fruit'], ['AWL Agri Business', 'Ahmedabad', 'Oilseeds, rice, wheat'], ['McCain Foods India', 'Mehsana', 'Potato']];
export const LEAD = ['found', 'contacted', 'meeting', 'agreement', 'joined'];
