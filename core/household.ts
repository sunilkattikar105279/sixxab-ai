// Homsaya as one app for a household (docs/local.md): who each service is for, and the everyday needs that local businesses in Pune
// will serve. A need is not for sale yet. Asking for one is counted by area, so SIXXAB knows which businesses to bring in first.
import type { BusinessId } from './local.js';

export const FOR = ['home', 'kids', 'women', 'men', 'parents', 'society', 'city', 'business'] as const;
export type ForWho = (typeof FOR)[number];
type Words = [string, string, string];
export const FOR_NAME: Record<ForWho, Words> = {
  home: ['Home', 'घर', 'घर'], kids: ['Kids', 'बच्चे', 'मुले'], women: ['Women', 'महिलाएँ', 'महिला'], men: ['Men', 'पुरुष', 'पुरुष'],
  parents: ['Parents', 'माता-पिता', 'आई-वडील'], society: ['Society', 'सोसायटी', 'सोसायटी'], city: ['City', 'शहर', 'शहर'], business: ['Business', 'व्यवसाय', 'व्यवसाय'],
};
/** Who each Homsaya service is for. */
export const SERVES: Record<BusinessId, ForWho[]> = {
  press: ['home'], homsaya: ['home', 'parents'], water: ['society'], waste: ['society'], homewatch: ['home'], career: ['women', 'men'],
  frontdesk: ['business'], office: ['society'], factory: ['business'], energy: ['society', 'home'], maker: ['kids'], care: ['parents'],
};
export interface Need { id: string; name: Words; who: ForWho[]; /** The kind of business that will serve it (core/smb-packs.ts). */ kind: string }
export const NEEDS: Need[] = [
  { id: 'repair', name: ['AC and appliance repair', 'AC और उपकरण मरम्मत', 'AC आणि उपकरण दुरुस्ती'], who: ['home', 'society'], kind: 'repair' },
  { id: 'fixer', name: ['Electrician and plumber', 'इलेक्ट्रीशियन और प्लंबर', 'इलेक्ट्रिशियन आणि प्लंबर'], who: ['home', 'society'], kind: 'repair' },
  { id: 'grocery', name: ['Groceries from a nearby shop', 'पास की दुकान से किराना', 'जवळच्या दुकानातून किराणा'], who: ['home'], kind: 'shop' },
  { id: 'meals', name: ['Tiffin and meals', 'टिफ़िन और भोजन', 'डबा आणि जेवण'], who: ['home', 'parents'], kind: 'food' },
  { id: 'tuition', name: ['Tuition and coaching', 'ट्यूशन और कोचिंग', 'शिकवणी आणि कोचिंग'], who: ['kids'], kind: 'class' },
  { id: 'hobby', name: ['Music, dance and art classes', 'संगीत, नृत्य और कला क्लास', 'संगीत, नृत्य आणि कला वर्ग'], who: ['kids', 'women', 'men'], kind: 'class' },
  { id: 'sport', name: ['Sports coaching', 'खेल कोचिंग', 'क्रीडा प्रशिक्षण'], who: ['kids'], kind: 'gym' },
  { id: 'birthday', name: ['Birthday and family events', 'जन्मदिन और पारिवारिक कार्यक्रम', 'वाढदिवस आणि कौटुंबिक कार्यक्रम'], who: ['kids', 'home'], kind: 'events' },
  { id: 'beauty', name: ['Salon and beauty', 'सैलून और ब्यूटी', 'सलून आणि ब्यूटी'], who: ['women', 'men'], kind: 'salon' },
  { id: 'haircut', name: ['Haircut and grooming', 'हेयरकट और ग्रूमिंग', 'हेअरकट आणि ग्रूमिंग'], who: ['men', 'women', 'kids'], kind: 'salon' },
  { id: 'fitness', name: ['Gym and yoga', 'जिम और योग', 'जिम आणि योग'], who: ['women', 'men', 'parents'], kind: 'gym' },
  { id: 'clinic', name: ['Clinic appointments', 'क्लिनिक अपॉइंटमेंट', 'क्लिनिक अपॉइंटमेंट'], who: ['parents', 'kids', 'women', 'men'], kind: 'clinic' },
  { id: 'festival', name: ['Society festivals and events', 'सोसायटी के त्योहार और कार्यक्रम', 'सोसायटीचे सण आणि कार्यक्रम'], who: ['society'], kind: 'events' },
  { id: 'eatout', name: ['Eating out', 'बाहर खाना', 'बाहेर जेवण'], who: ['city'], kind: 'food' },
  { id: 'ride', name: ['Taxi and travel', 'टैक्सी और यात्रा', 'टॅक्सी आणि प्रवास'], who: ['city', 'home'], kind: 'travel' },
  { id: 'papers', name: ['Property, CA and paperwork', 'प्रॉपर्टी, CA और काग़ज़ी काम', 'मालमत्ता, CA आणि कागदपत्रे'], who: ['city', 'business'], kind: 'firm' },
  { id: 'parts', name: ['Parts and fabrication', 'पुर्ज़े और फ़ैब्रिकेशन', 'सुटे भाग आणि फॅब्रिकेशन'], who: ['business'], kind: 'workshop' },
];
export const needOf = (id: unknown): Need | undefined => NEEDS.find((n) => n.id === id);

export interface Want { id: string; need: string; area: string }
/** How many people asked for each need in each area, most asked first. */
export function countWants(wants: Want[]): { need: string; area: string; people: number }[] {
  const n = new Map<string, number>();
  for (const w of wants) n.set(`${w.need}|${w.area}`, (n.get(`${w.need}|${w.area}`) ?? 0) + 1);
  return [...n].map(([k, people]) => ({ need: k.split('|')[0], area: k.split('|')[1], people })).sort((a, b) => b.people - a.people || a.need.localeCompare(b.need));
}
