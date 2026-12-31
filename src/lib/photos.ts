// One photo per SIXXAB business line, used by the home page's business tiles and the admin Home cards.
// Every photo is a free Unsplash photo (Unsplash License, not Unsplash+), chosen to show the line's own work,
// with no brand marks, hot-linked the same way as brands.sixxab.ai/brands/house.
export interface Photo { id: string; alt: string }

export const unsplash = (id: string, w: number, h: number) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&h=${h}&q=80`;

export const BUSINESS_PHOTOS: Record<string, Photo> = {
  'SIXXAB AI': { id: 'photo-1753164597612-5e71b83fda91', alt: 'A business owner on a call at her laptop' },
  'SIXXAB CxO': { id: 'photo-1517048676732-d65bc937f952', alt: 'A leadership team planning around a table' },
  'SIXXAB Automation': { id: 'photo-1758691737124-05c5bffe46f0', alt: 'A team reviewing work together on a laptop' },
  'SIXXAB Relaunch': { id: 'photo-1753351052363-53ce102830eb', alt: 'A smiling owner standing in her coffee shop' },
  'SIXXAB Modernize': { id: 'photo-1785682117028-6fcf2c0b515b', alt: 'A technician working on server equipment with tools' },
  'SIXXAB Workforce': { id: 'photo-1712159018726-4564d92f3ec2', alt: 'A support agent with a headset helping a customer at a computer' },
  'SIXXAB Brands': { id: 'photo-1692624569166-675f068a059b', alt: 'A jar of farm honey on a wooden board outdoors' },
  'SIXXAB Brand House': { id: 'photo-1527192491265-7e15c55b1ed2', alt: 'People working at desks in a shared office' },
  'SIXXAB Money': { id: 'photo-1772588627373-729b0f47e5bb', alt: 'Someone reviewing bills with a calculator and laptop' },
  'SIXXAB School': { id: 'photo-1758270704080-e3556e6794a7', alt: 'A teacher leading a class of adult learners' },
  'SIXXAB Maker Lab': { id: 'photo-1678225867994-e7a5b071ebfd', alt: 'A small robot car with wheels and wires built in a robotics class' },
  'SIXXAB Library': { id: 'photo-1761384979966-546eb28f60a7', alt: 'A woman browsing books on shelves in a bookshop' },
  'Sunil Kattikar': { id: 'photo-1772396867158-e26d9e6256b2', alt: 'An open notebook with a pen on a wooden desk' },
  'SIXXAB Estates': { id: 'photo-1775733924031-521cd86c69cc', alt: 'A modern apartment building with balconies and greenery' },
  'SIXXAB Tech': { id: 'photo-1629904853893-c2c8981a1dc5', alt: 'Two people working on code at monitors in a bright office' },
  'SIXXAB Health': { id: 'photo-1758691462878-6edc3d3da1be', alt: 'A doctor talking with a patient in a clinic' },
  'SIXXAB Agri': { id: 'photo-1780359398039-cfbe87cbea57', alt: 'A farmer working in a green field' },
  'SIXXAB Finserv': { id: 'photo-1789088553848-1cb593b54569', alt: 'A person paying with a phone at a card terminal' },
  'SIXXAB Bazaar': { id: 'photo-1775433205046-86e060feff06', alt: 'A vendor selling colourful spices in a Delhi market' },
  'SIXXAB Campus': { id: 'photo-1760111085279-6c4b6d831acc', alt: 'Students walking through a university campus archway' },
  'SIXXAB Local': { id: 'photo-1647202152259-98fe50ad0618', alt: 'A woman ironing clothes on an ironing board' },
  'SIXXAB Energy': { id: 'photo-1624397640148-949b1732bb0a', alt: 'A worker installing a solar panel on a roof' },
  'SIXXAB Labs': { id: 'photo-1614935151651-0bea6508db6b', alt: 'A scientist pipetting samples into test tubes' },
  'SIXXAB Freight': { id: 'photo-1795353301568-b23e36bede56', alt: 'Two trucks on a highway at golden hour' },
  'SIXXAB Skills': { id: 'photo-1655337690778-694dda7f4454', alt: 'Adults attending a workshop in a sunlit room' },
  'SIXXAB Kitchens': { id: 'photo-1793571295980-fffd4916ddfd', alt: 'Two chefs cooking at a commercial kitchen station' },
  'SIXXAB Junction': { id: 'photo-1771028522794-a685aa76c7b5', alt: 'Two engineers in hard hats reviewing plans on a construction site' },
};
