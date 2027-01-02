// Generated from the approved design artboard. Edit the design, then re-run scripts/convert-dc.mjs.
import { DCLogic } from './dc.js';
import { HOME_FAQ } from './faq.js';

export class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { menuOpen: false };
  }
  channels() {
    const digits = (v) => String(v || '').replace(/[^\d+]/g, '');
    // Sunil's published business number (set in Vercel, Jan 2, 2027), used until /api/config answers, so the number is
    // in the pre-rendered page too: search engines and the free audit read it without running scripts.
    const shownPhone = (this.props.contactPhone || '').trim() || '+91 86000 20434';
    const phone = digits(shownPhone), wa = digits((this.props.contactWhatsapp || '').trim() || '+91 86000 20434').replace(/^\+/, '');
    const book = (this.props.bookingUrl || '').trim() || 'https://calendar.app.google/NoUzn3rFzoXdmwSh9';
    const list = [
      { mark: 'AI', tint: '#0F766E', name: 'Chat with us now', detail: 'Our AI assistant answers in seconds, any time.', cta: 'Start a chat', href: '#chat', target: '_self' },
      wa ? { mark: 'WA', tint: '#1F8F4E', name: 'WhatsApp', detail: '+' + wa, cta: 'Message us', href: 'https://wa.me/' + wa, target: '_blank' } : null,
      phone ? { mark: 'CALL', tint: '#1E3A8A', name: 'Call us', detail: shownPhone, cta: 'Call now', href: 'tel:' + phone, target: '_self' } : null,
      phone ? { mark: 'SMS', tint: '#334155', name: 'Text us', detail: shownPhone, cta: 'Send a text', href: 'sms:' + phone, target: '_self' } : null,
      { mark: '@', tint: '#0B5E57', name: 'Email', detail: 'support@sunilkattikar.com', cta: 'Write to us', href: 'mailto:support@sunilkattikar.com?subject=SIXXAB%20AI', target: '_self' },
      { mark: 'CAL', tint: '#0F766E', name: 'Book a strategy call', detail: '30 minutes with founder Sunil Kattikar.', cta: 'Pick a time', href: book, target: '_blank' },
      { mark: 'IG', tint: '#B4235A', name: 'Instagram', detail: '@sixxab.ai', cta: 'Follow and DM', href: 'https://www.instagram.com/sixxab.ai/', target: '_blank' },
      { mark: 'in', tint: '#0A66C2', name: 'LinkedIn', detail: 'SIXXAB AI', cta: 'Follow', href: 'https://www.linkedin.com/company/sixxab-ai', target: '_blank' },
      { mark: 'YT', tint: '#B91C1C', name: 'YouTube', detail: '@sixxab-ai', cta: 'Watch', href: 'https://www.youtube.com/@sixxab-ai', target: '_blank' }
    ];
    return list.filter(Boolean);
  }
  renderVals() {
    const gold = '#0B5E57', mid = '#0B5E57', blue = '#0B5E57';
    return {
      bookHref: (this.props.bookingUrl || '').trim() || 'https://calendar.app.google/NoUzn3rFzoXdmwSh9',
      channels: this.channels(),
      freeTools: [
        { name: 'Free AI Business Audit', detail: 'Your website scored on leads, speed, reviews, search and AI, in a minute.', href: '/audit' },
        { name: 'Missed-call calculator', detail: 'See what unanswered calls may cost you each month.', href: '/audit' },
        { name: '14-day free trial', detail: 'AI Employee, AI Team or Partner. No card needed.', href: '/login?next=trial' },
        { name: 'Partner program', detail: 'Agencies and consultants: your brand, 3 free client seats for 60 days.', href: '/partners' }
      ],
      menuOpen: this.state.menuOpen,
      toggleMenu: () => this.setState({ menuOpen: !this.state.menuOpen }),
      faq: HOME_FAQ.map(([q, a]) => ({ q, a })),
      outcomes: [
        { tag: 'More customers', title: 'Marketing and sales that never stop', body: 'Agents write your posts, emails and replies, follow up on leads and track what works. You approve before anything goes out.', color: gold },
        { tag: 'More time', title: 'Operations and admin handled', body: 'A daily briefing, planned tasks and back-office work done for you, so you spend your day on customers and decisions.', color: mid },
        { tag: 'Clear growth', title: 'One plan from idea to $10M', body: 'A step-by-step roadmap with revenue milestones, costs and results you can see at a glance.', color: blue }
      ],
      steps: [
        { n: '01', k: 'Tell us about your business', v: 'A guided profile: your offer, customers, numbers and goals.' },
        { n: '02', k: 'Agents plan and do the work', v: 'Your founder agent sets the plan; executive agents carry it out.' },
        { n: '03', k: 'You approve what goes out', v: 'Customer messages and spending wait for your yes.' },
        { n: '04', k: 'Results improve every week', v: 'Outcomes are measured and the agents learn from your edits.' }
      ],
      proof: [
        'Pilots live with an orthopaedic hospital and a pathology lab',
        'Approved LinkedIn posts, comment replies and emails go out for real',
        'Approval rules enforced in the database, not left to the AI',
        'Every action recorded, with the AI cost of each task',
        'LinkedIn and Gmail today; WhatsApp, Google Business Profile and Instagram next'
      ],
      heads: [
        { n: '01', href: '/login?next=start', cta: 'Start my business', name: 'Start the business', stages: 'New and small · $0 to $10K a month', promise: 'From an idea to a validated offer and your first paying customers.', color: gold, border: 'rgba(94,234,212,.35)', bg: 'linear-gradient(180deg, rgba(94,234,212,.08), rgba(94,234,212,.015))' },
        { n: '02', href: '/login?next=scale', cta: 'Scale my business', name: 'Scale the business', stages: 'Growing · $10K to $100K a month', promise: 'Repeatable growth with a built-in AI marketing agency, sales and support.', color: mid, border: 'rgba(94,234,212,.3)', bg: 'linear-gradient(180deg, rgba(94,234,212,.07), rgba(94,234,212,.015))' },
        { n: '03', href: '/login?next=run', cta: 'Run my business', name: 'Run the business', stages: 'Established · $100K to $10M a month', promise: 'All 18 executive agents on one plan, running the business while you lead.', color: blue, border: 'rgba(15,118,110,.35)', bg: 'linear-gradient(180deg, rgba(15,118,110,.08), rgba(15,118,110,.015))' }
      ],
      selfServe: [
        { who: 'Solo owners', name: 'Free OS', price: '$0', inr: '₹0 in India', href: '/login?next=trial', cta: 'Start free', btnBg: 'transparent', btnInk: '#0F1F33',
          features: ['CRM, 1 booking link, 1 page', 'Free AI Business Audit', '50 AI actions a month'] },
        { who: 'Local businesses', name: 'AI Employee', price: '$297', inr: '₹9,999 a month in India', href: '/login?next=trial', cta: 'Try free for 14 days', btnBg: 'linear-gradient(180deg, #14897F, #0F766E)', btnInk: '#FFFFFF',
          features: ['AI receptionist and speed-to-lead', 'Unified inbox and booking', 'Reviews and 1 industry edition'] },
        { who: 'Growing businesses', name: 'AI Team', price: '$997', inr: '₹29,999 a month in India', href: '/login?next=trial', cta: 'Try free for 14 days', btnBg: 'transparent', btnInk: '#0F1F33',
          features: ['Everything in AI Employee', 'CMO, sales, support and finance agents', 'Funnels, campaigns, all editions'] },
        { who: 'Agencies and consultants', name: 'Partner', price: '$497', inr: '₹14,999 a month in India', href: '/login?next=trial', cta: 'Try free for 14 days', btnBg: 'transparent', btnInk: '#0F1F33',
          features: ['Everything in AI Team', 'Your brand on client workspaces', 'Revenue share on plans you sell'] }
      ],
      plans: [
        { who: 'Startups & small businesses', name: 'Founder', price: '$5,000', href: '/login?next=start', cta: 'Start my business', color: gold, border: 'rgba(94,234,212,.3)', bg: 'rgba(15,31,51,0.03)', btn: 'rgba(15,118,110,.6)', btnBg: 'transparent', btnInk: '#0F1F33',
          features: ['Founder agents: niche, strategy and roadmap', 'Built-in AI marketing agency', 'Daily briefing and approvals'] },
        { who: 'Medium businesses', name: 'Growth', price: '$20,000', href: '#begin', cta: 'Plan my growth', color: mid, border: 'rgba(94,234,212,.45)', bg: 'linear-gradient(180deg, rgba(94,234,212,.08), rgba(94,234,212,.02))', btn: '#0F766E', btnBg: 'linear-gradient(180deg, #14897F, #0F766E)', btnInk: '#FFFFFF',
          features: ['Everything in Founder', 'All 18 executive and department agents', 'Your existing systems connected'] },
        { who: 'Large businesses', name: 'Enterprise', price: '$50,000', href: '#begin', cta: 'Talk to us', color: blue, border: 'rgba(15,118,110,.4)', bg: 'rgba(15,31,51,0.03)', btn: 'rgba(15,118,110,.6)', btnBg: 'transparent', btnInk: '#0F1F33',
          features: ['AI governance and value map', 'Agents for each business unit', 'Single sign-on, audit trail, data residency'] }
      ]
    };
  }
}
