// Data for the simple home page (Dec 31). Landing.tsx is now hand-written; design/Landing.dc.html is the older layout.
import { DCLogic } from './dc.js';
import { HOME_FAQ } from './faq.js';

export class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { menuOpen: false };
  }
  renderVals() {
    return {
      bookHref: (this.props.bookingUrl || '').trim() || 'https://calendar.app.google/NoUzn3rFzoXdmwSh9',
      menuOpen: this.state.menuOpen,
      toggleMenu: () => this.setState({ menuOpen: !this.state.menuOpen }),
      faq: HOME_FAQ.map(([q, a]) => ({ q, a })),
      steps: [
        { n: '01', k: 'Tell us about your business', v: 'A guided profile: your offer, customers, numbers and goals.' },
        { n: '02', k: 'Agents plan and do the work', v: 'Your founder agent sets the plan; executive agents carry it out.' },
        { n: '03', k: 'You approve what goes out', v: 'Customer messages and spending wait for your yes.' },
        { n: '04', k: 'Results improve every week', v: 'Outcomes are measured and the agents learn from your edits.' }
      ],
      plans: [
        { who: 'Startups & small businesses', name: 'Founder', price: '$5,000', href: '/login?next=start', cta: 'Start my business',
          features: ['Founder agents: niche, strategy and roadmap', 'Built-in AI marketing agency', 'Daily briefing and approvals'] },
        { who: 'Medium businesses', name: 'Growth', price: '$20,000', href: '/login?next=scale', cta: 'Scale my business', hl: true,
          features: ['Everything in Founder', 'All 18 executive and department agents', 'Your existing systems connected'] },
        { who: 'Large businesses', name: 'Enterprise', price: '$50,000', href: '/login?next=run', cta: 'Run my business',
          features: ['AI governance and value map', 'Agents for each business unit', 'Single sign-on, audit trail, data residency'] }
      ]
    };
  }
}
