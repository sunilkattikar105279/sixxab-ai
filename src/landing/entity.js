// The SIXXAB family as one linked graph (schema.org @graph): every brand carries the same name, description and logo
// on every SIXXAB site, and links to its founder and to SIXXAB AI, so search engines and AI assistants treat SIXXAB
// and Sunil Kattikar as one known entity. Keep this file identical across sixxab-ai, sixxab-money and the static sites.
export const FAMILY = {
  "logo": "https://sixxab.ai/icons/icon-512.png",
  "person": {
    "@type": "Person",
    "@id": "https://sunilkattikar.com/#person",
    "name": "Sunil Kattikar",
    "url": "https://sunilkattikar.com/",
    "jobTitle": "Founder and CEO",
    "description": "Founder of SIXXAB AI, SIXXAB School, SIXXAB Library, SIXXAB Money and SIXXAB Brands, with 26 years in digital transformation, business, finance and economics.",
    "sameAs": [
      "https://www.linkedin.com/in/sunil-kattikar-6290945b/",
      "https://www.instagram.com/sunil.kattikar/"
    ]
  },
  "orgs": {
    "ai": {
      "@type": "ProfessionalService",
      "@id": "https://sixxab.ai/#org",
      "name": "SIXXAB AI",
      "url": "https://sixxab.ai/",
      "description": "The AI-powered business operating system: every customer answered, every deal followed up, your business run by AI agents across marketing, sales, operations and finance. You approve every move.",
      "email": "support@sunilkattikar.com",
      "areaServed": ["US", "IN"],
      "sameAs": [
        "https://www.instagram.com/sixxab.ai/",
        "https://www.linkedin.com/company/sixxab-ai",
        "https://www.youtube.com/@sixxab-ai"
      ]
    },
    "school": {
      "@type": "EducationalOrganization",
      "@id": "https://school.sixxab.com/#org",
      "name": "SIXXAB School",
      "alternateName": "The School of Real Life",
      "url": "https://school.sixxab.com/",
      "description": "Map yourself across 12 life areas, find your SIXXAB stage, get a 90-day growth plan and learn from real stories in the SIXXAB Library."
    },
    "library": {
      "@type": "Organization",
      "@id": "https://library.sixxab.com/#org",
      "name": "SIXXAB Library",
      "url": "https://library.sixxab.com/",
      "description": "51 practical books from real life across three shelves, plus kits and a founding membership. The textbooks of SIXXAB School."
    },
    "money": {
      "@type": "Organization",
      "@id": "https://money.sixxab.com/#org",
      "name": "SIXXAB Money",
      "url": "https://money.sixxab.com/",
      "description": "A free personal money coach for the US and India: plain-English market briefs, a 90-day plan for your goal and a 6-stage money journey from age 11. Education, not investment advice.",
      "sameAs": [
        "https://www.instagram.com/sixxab_money/"
      ]
    },
    "brands": {
      "@type": "Organization",
      "@id": "https://brands.sixxab.ai/#org",
      "name": "SIXXAB Brands",
      "url": "https://brands.sixxab.ai/brands",
      "description": "Start, scale and run your D2C brand from India: an AI brand co-founder, verified Indian makers, your own website and stores, operations and customer CRM."
    }
  }
};

export function familyGraph(extra = []) {
  const person = { ...FAMILY.person, worksFor: { '@id': FAMILY.orgs.ai['@id'] } };
  const orgs = Object.entries(FAMILY.orgs).map(([key, o]) => ({ ...o, logo: FAMILY.logo, founder: { '@id': person['@id'] }, ...(key === 'ai' ? {} : { parentOrganization: { '@id': FAMILY.orgs.ai['@id'] } }) }));
  return `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': [person, ...orgs, ...extra] })}</script>`;
}
