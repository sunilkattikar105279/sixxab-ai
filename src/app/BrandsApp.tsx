// The SIXXAB Brands founder dashboard at sixxab.ai/brands/app: home summary, Brand Co-founder chat, suppliers, the
// workspace (brand agents and progress), the store builder with its product catalog, orders and the plan.
// Same sign-in and data as the workspace (/app). Nothing here spends money or messages anyone: agents' messages wait
// for the founder's approval in the workspace, and customers' orders reach the founder on WhatsApp from their own phone.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, getSession, sessionFromRedirect, signOut, type Session } from '../lib/auth';
import { clearBrandPage, clearBrandStart, takeBrandPage, takeBrandStart } from '../lib/brandstart';
import type { BrandCategory, BrandHome, BrandOrder, BrandShop, BrandSupplier, StoreProduct } from '../../core/brandhub';
import { SUCCESS_FEE_TEXT, type MonthFee } from '../../core/brandfee-shared';
import { Mark, Spinner } from './ui';
import { money } from './AgentRun';
import { BrandPlans } from './BrandPlans';
import {
  KIND_LABEL, SHARED_SERVICE_IDS, SOURCE_LABEL, SUPPLIER_CATEGORIES, SUPPLIER_DIRECTORY_LABEL, SUPPLIER_DISCLAIMER, SUPPLIER_KINDS, SUPPLIER_LISTINGS,
  findSupplierCategory, isTraderOnly, sharedServiceSuppliers, suppliersFor, type SupplierKind, type SupplierListing,
} from '../../core/suppliers';
import { BACKED_CONSENT, BACKED_DISCLOSURE, BACKED_OFFER_INSTRUMENTS, BACKED_OFFER_TERMS, BACKED_STAGES, type BackedOffer, type BackedRecord, type BackedStage } from '../../core/brandbacked-shared';
import { BRAND_MILESTONES, type BrandMilestone } from '../../core/brandmilestones';

const SUPPLIER_LISTINGS_COUNT = SUPPLIER_LISTINGS.length;
const PRODUCT_SUPPLIER_CATEGORIES = SUPPLIER_CATEGORIES.filter((c) => !(SHARED_SERVICE_IDS as readonly string[]).includes(c.id));

interface Hub { home: BrandHome; shop: BrandShop | null; suppliers: BrandSupplier[]; orders: BrandOrder[]; categories: BrandCategory[]; brandStart: Record<string, string> | null; businessName: string; admin: boolean; backed?: BackedRecord | null; backedOffer?: BackedOffer | null; milestones?: BrandMilestone[]; fee?: { thisMonth: MonthFee; lastMonth: MonthFee } }
type Tab = 'home' | 'chat' | 'suppliers' | 'workspace' | 'store' | 'orders' | 'plan' | 'backed';
const TABS: [Tab, string][] = [['home', 'Home'], ['chat', 'Co-founder'], ['suppliers', 'Suppliers'], ['workspace', 'Workspace'], ['store', 'Store'], ['orders', 'Orders'], ['plan', 'Plan'], ['backed', 'Get investment']];
const TAB_KEY = 'sx-brands-tab';
const STORE_HOST = 'brands.sixxab.ai';
const inr = (n: number) => money(n, 'INR');
const post = <T,>(body: Record<string, unknown>) => api<T>('/api/brandhub', { method: 'POST', body: JSON.stringify(body) });
const errText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

function greeting(d = new Date()): string {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
function untilText(iso: string, now = Date.now()): string {
  const mins = Math.max(0, Math.round((Date.parse(iso) - now) / 60_000));
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export function BrandsLogo() {
  return (
    <a href="/brands/app" className="brand ba-brand" aria-label="SIXXAB Brands dashboard">
      <Mark />
      <span className="brand-wm">
        <span className="brand-word">SIXXAB</span>
        <span className="brand-ai"><i />BRANDS<i /></span>
      </span>
    </a>
  );
}

export default function BrandsApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [hub, setHub] = useState<Hub | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTabState] = useState<Tab>(() => {
    let t = new URLSearchParams(location.search).get('tab');
    // A tab asked for before sign-in (such as ?tab=backed from the Backed page) waits in this tab of the browser.
    if (!t) { try { t = sessionStorage.getItem(TAB_KEY); sessionStorage.removeItem(TAB_KEY); } catch { /* storage blocked */ } }
    return (TABS.some(([k]) => k === t) ? t : new URLSearchParams(location.search).has('brands') ? 'plan' : 'home') as Tab;
  });

  const load = useCallback(async () => {
    try { setHub(await api<Hub>('/api/brandhub')); setError(null); } catch (e) { setError(errText(e, 'Could not load your dashboard.')); }
  }, []);

  useEffect(() => {
    (async () => {
      const s = (await sessionFromRedirect()) ?? (await getSession());
      if (!s) {
        const want = new URLSearchParams(location.search).get('tab');
        if (want && TABS.some(([k]) => k === want)) { try { sessionStorage.setItem(TAB_KEY, want); } catch { /* storage blocked */ } }
        location.replace('/login?next=brands'); return;
      }
      setSession(s);
      // Answers from the brands page wait in this browser until they are saved to the account once.
      const draft = takeBrandStart();
      const page = takeBrandPage();
      if (draft || page) {
        await api('/api/profile', { method: 'POST', body: JSON.stringify({ ...(draft ? { brandStart: draft } : {}), ...(page ? { brandPage: page } : {}) }) })
          .then(() => { clearBrandStart(); clearBrandPage(); }).catch(() => { /* kept for the next visit */ });
      }
      await load();
    })();
  }, [load]);

  const setTab = (t: Tab) => {
    setTabState(t);
    const q = new URLSearchParams(location.search);
    q.delete('brands');
    if (t === 'home') q.delete('tab'); else q.set('tab', t);
    history.replaceState(null, '', `${location.pathname}${q.toString() ? `?${q}` : ''}`);
    window.scrollTo?.({ top: 0 });
  };

  if (!session) return <div className="center-page"><Spinner label="Opening your brand dashboard…" /></div>;
  const who = session.user.email ?? session.user.phone ?? 'Founder';

  return (
    <div className="app ba-app">
      <header className="app-top">
        <BrandsLogo />
        <div className="app-user">
          <span className="muted small">{who}</span>
          <a className="btn-ghost" href="/app">Full workspace</a>
          <button type="button" className="btn-ghost" onClick={async () => { await signOut(); location.replace('/brands'); }}>Sign out</button>
        </div>
      </header>
      <nav className="app-tabs" aria-label="Brand dashboard">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" className={tab === k ? 'app-tab on' : 'app-tab'} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{label}</button>
        ))}
      </nav>
      <main className="app-main">
        {error && <p className="error" role="alert">{error} <button type="button" className="link-btn" onClick={load}>Try again</button></p>}
        {!hub && !error && <Spinner label="Loading your dashboard…" />}
        {hub && tab === 'home' && <Home hub={hub} who={who} go={setTab} />}
        {hub && tab === 'chat' && <Chat hub={hub} onUsage={load} go={setTab} />}
        {hub && tab === 'suppliers' && <Suppliers hub={hub} onSaved={setHub} />}
        {hub && tab === 'workspace' && <Workspace hub={hub} go={setTab} />}
        {hub && tab === 'store' && <StoreBuilder hub={hub} onSaved={setHub} go={setTab} />}
        {hub && tab === 'orders' && <Orders hub={hub} onSaved={setHub} go={setTab} />}
        {hub && tab === 'plan' && <BrandPlans always back="brands" onChange={load} />}
        {hub && tab === 'backed' && <Backed hub={hub} onSaved={setHub} go={setTab} />}
      </main>
    </div>
  );
}

// ---- Home ----

function Home({ hub, who, go }: { hub: Hub; who: string; go: (t: Tab) => void }) {
  const { home } = hub;
  const name = hub.businessName || (who.includes('@') ? who.split('@')[0] : '');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);
  const storeLabel = home.store.status === 'live' ? 'Live' : home.store.status === 'draft' ? 'Draft' : 'Not started';
  return (
    <div className="ba-home">
      <section className="ba-hello">
        <h1>{greeting()}{name ? `, ${name}` : ''}</h1>
        <p className="muted">SIXXAB Brands is your AI co-founder for building a consumer brand in India. Here is how it works.</p>
      </section>
      <section className="ba-stats" aria-label="Summary">
        <div className="ba-stat glass-card">
          <p className="eyebrow">Current plan</p>
          <p className="ba-big">{home.planName}{hub.admin ? <span className="muted small"> (admin: Pro limits)</span> : null}</p>
          {home.tier !== 'pro' && <button type="button" className="btn-mini ba-up" onClick={() => go('plan')}>Upgrade</button>}
        </div>
        <div className="ba-stat glass-card">
          <p className="eyebrow">Co-founder questions today</p>
          <p className="ba-big">{home.chat.usedToday} / {home.chat.limit}</p>
          <p className="muted small">{home.chat.left} left · resets in {untilText(home.chat.resetsAt, now)}</p>
        </div>
        <div className="ba-stat glass-card">
          <p className="eyebrow">Chats started</p>
          <p className="ba-big">{home.chat.started}</p>
          <p className="muted small">{home.chat.startedLast7} in the last 7 days</p>
        </div>
        <div className="ba-stat glass-card">
          <p className="eyebrow">Your store</p>
          <p className="ba-big">{storeLabel}</p>
          <p className="muted small">{home.store.products} product{home.store.products === 1 ? '' : 's'}{home.store.name ? ` · ${home.store.name}` : ''}</p>
        </div>
        <div className="ba-stat glass-card">
          <p className="eyebrow">Orders · 30 days</p>
          <p className="ba-big">{home.orders30.count}</p>
          <p className="muted small">{home.orders30.count ? `${inr(home.orders30.total)} in orders` : 'No orders yet'}</p>
        </div>
        {hub.fee && (
          <div className="ba-stat glass-card" data-fee="home">
            <p className="eyebrow">SIXXAB fee · this month</p>
            <p className="ba-big">{inr(hub.fee.thisMonth.fee)}</p>
            <p className="muted small">{feeLine(hub.fee.thisMonth)}</p>
          </div>
        )}
      </section>
      <section className="ba-steps" aria-label="How it works">
        <Step n={1} title="Ask anything" text="Costs, materials, pricing and compliance, answered for your category by your Brand Co-founder." onClick={() => go('chat')} />
        <Step n={2} title="Plan the launch" text="Your budget becomes a first batch, a six-stage plan and the brand agents who do the work." onClick={() => go('workspace')} />
        <Step n={3} title="Find suppliers" text={`Browse ${SUPPLIER_LISTINGS_COUNT} public supplier listings by category, check them yourself, and track every maker here.`} onClick={() => go('suppliers')} />
        <Step n={4} title="Sell online" text="A store with your catalog that takes orders on WhatsApp with a UPI pay link." onClick={() => go('store')} />
      </section>
      <section className="panel glass-card" aria-label="Categories">
        <p className="eyebrow">Brand Co-founder</p>
        <h2>{hub.categories.length} categories</h2>
        <p className="muted small">One Brand Co-founder answers for each of these, with 18 brand agents behind it.</p>
        <div className="ba-chips">{hub.categories.map((c) => <span key={c.name} className="ba-chip">{c.name}</span>)}</div>
      </section>
    </div>
  );
}

function Step({ n, title, text, onClick }: { n: number; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" className="ba-step glass-card" onClick={onClick}>
      <span className="ba-num">{n}</span>
      <strong>{title}</strong>
      <span className="muted small">{text}</span>
    </button>
  );
}

// ---- Co-founder chat ----

interface Msg { role: 'user' | 'assistant'; text: string }
interface Convo { id: string; title: string; at: number; messages: Msg[] }
const CHAT_KEY = 'sixxab.brandsChat.v1';
const loadConvos = (): Convo[] => { try { return (JSON.parse(localStorage.getItem(CHAT_KEY) ?? '[]') as Convo[]).slice(0, 20); } catch { return []; } };
const saveConvos = (c: Convo[]) => { try { localStorage.setItem(CHAT_KEY, JSON.stringify(c.slice(0, 20))); } catch { /* storage full or blocked */ } };
const newConvo = (): Convo => ({ id: crypto.randomUUID(), title: 'New chat', at: Date.now(), messages: [] });

function Chat({ hub, onUsage, go }: { hub: Hub; onUsage: () => void; go: (t: Tab) => void }) {
  const [convos, setConvos] = useState<Convo[]>(() => loadConvos());
  const [currentId, setCurrentId] = useState<string | null>(() => convos[0]?.id ?? null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [chat, setChat] = useState(hub.home.chat);
  const end = useRef<HTMLDivElement>(null);
  const current = convos.find((c) => c.id === currentId) ?? null;
  const cat = hub.brandStart?.category;
  const ideas = [
    `What does it cost to launch ${cat ? `a ${cat.toLowerCase()} brand` : 'my brand'} with one hero product?`,
    'Which licences and labels do I need before I sell online?',
    'How should I price my first product for my own website and for marketplaces?',
  ];
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }); }, [current?.messages.length]);

  function update(next: Convo[]) { setConvos(next); saveConvos(next); }

  async function send(q: string) {
    const question = q.trim();
    if (!question || busy) return;
    setMsg(null);
    let convo = current ?? newConvo();
    if (convo.messages.length >= 39) { setMsg('This conversation is full. Start a new one to keep going.'); return; }
    convo = { ...convo, title: convo.messages.length ? convo.title : question.slice(0, 60), at: Date.now(), messages: [...convo.messages, { role: 'user', text: question }] };
    const others = convos.filter((c) => c.id !== convo.id);
    update([convo, ...others]);
    setCurrentId(convo.id);
    setText('');
    setBusy(true);
    try {
      const r = await post<{ answer: string; chat: Hub['home']['chat'] }>({ action: 'chat', conversationId: convo.id, messages: convo.messages });
      const done = { ...convo, messages: [...convo.messages, { role: 'assistant' as const, text: r.answer }] };
      update([done, ...others]);
      setChat(r.chat);
      onUsage();
    } catch (e) {
      // Take the unanswered question back off so the conversation stays answerable.
      update([{ ...convo, messages: convo.messages.slice(0, -1) }, ...others].filter((c) => c.messages.length));
      setText(question);
      setMsg(errText(e, 'The co-founder could not answer just now.'));
    } finally { setBusy(false); }
  }

  return (
    <div className="ba-chat">
      <aside className="ba-convos glass-card" aria-label="Your conversations">
        <button type="button" className="btn-primary" onClick={() => { setCurrentId(null); setMsg(null); }}>New chat</button>
        <ul>
          {convos.map((c) => (
            <li key={c.id}><button type="button" className={c.id === currentId ? 'on' : ''} onClick={() => setCurrentId(c.id)}>{c.title}</button></li>
          ))}
        </ul>
        <p className="muted small">Conversations are kept in this browser only.</p>
      </aside>
      <section className="panel glass-card ba-thread" aria-label="Brand Co-founder chat">
        <div className="ba-thread-head">
          <h2>Brand Co-founder</h2>
          <span className="muted small">{chat.left} of {chat.limit} questions left today{chat.left === 0 && hub.home.tier !== 'pro' ? ' · ' : ''}{chat.left === 0 && hub.home.tier !== 'pro' ? <button type="button" className="btn-link" onClick={() => go('plan')}>Get more</button> : null}</span>
        </div>
        {!current?.messages.length && (
          <div className="ba-ideas">
            <p className="muted">Ask about costs, materials, pricing, packaging and compliance for your category. Rough numbers are marked as rough.</p>
            {ideas.map((q) => <button key={q} type="button" className="ba-idea" disabled={busy || chat.left === 0} onClick={() => send(q)}>{q}</button>)}
          </div>
        )}
        <div className="ba-msgs" aria-live="polite">
          {current?.messages.map((m, i) => <div key={i} className={`ba-msg ${m.role}`}>{m.text}</div>)}
          {busy && <Spinner label="Your co-founder is thinking…" />}
          <div ref={end} />
        </div>
        {msg && <p className="error" role="alert">{msg}</p>}
        <form className="ba-compose" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
          <label className="sr-only" htmlFor="ba-q">Your question</label>
          <textarea id="ba-q" rows={2} maxLength={1500} value={text} placeholder={chat.left ? 'Ask your Brand Co-founder…' : 'No questions left today'} disabled={chat.left === 0}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(text); } }} />
          <button type="submit" className="btn-primary" disabled={busy || !text.trim() || chat.left === 0}>Ask</button>
        </form>
      </section>
    </div>
  );
}

// ---- Suppliers ----

const STATUSES: BrandSupplier['status'][] = ['shortlisted', 'contacted', 'sampling', 'approved', 'dropped'];
const blankSupplier = (): BrandSupplier => ({ id: crypto.randomUUID().slice(0, 8), name: '', city: '', makes: '', link: '', status: 'shortlisted', notes: '' });

function Suppliers({ hub, onSaved }: { hub: Hub; onSaved: (h: Hub) => void }) {
  const startCat = findSupplierCategory(hub.brandStart?.category)?.id ?? findSupplierCategory(hub.categories[0]?.name)?.id ?? PRODUCT_SUPPLIER_CATEGORIES[0].id;
  const [catId, setCatId] = useState(startCat);
  const [kind, setKind] = useState<SupplierKind | ''>('');
  const [search, setSearch] = useState('');
  const [list, setList] = useState<BrandSupplier[]>(hub.suppliers);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [scout, setScout] = useState<{ status: string; output: string; queued: number } | null>(null);
  const sc = SUPPLIER_CATEGORIES.find((x) => x.id === catId) ?? PRODUCT_SUPPLIER_CATEGORIES[0];
  const c = hub.categories.find((x) => findSupplierCategory(x.name)?.id === sc.id);
  const listings = useMemo(() => suppliersFor(sc.id, { kind: kind || undefined, search: search.trim() || undefined }), [sc.id, kind, search]);
  const shared = useMemo(() => sharedServiceSuppliers(), []);
  const dirty = JSON.stringify(list) !== JSON.stringify(hub.suppliers);
  const onList = (l: SupplierListing) => list.some((s) => s.link === l.url || s.name.toLowerCase() === l.name.toLowerCase());
  function addListing(l: SupplierListing) {
    if (onList(l) || list.length >= 100) return;
    const notes = [l.listedMinOrder ? `Listed minimum: ${l.listedMinOrder}` : '', l.note ?? ''].filter(Boolean).join('. ').slice(0, 400);
    setList((x) => [...x, { ...blankSupplier(), name: l.name.slice(0, 80), city: [l.city, l.state].filter(Boolean).join(', ').slice(0, 60), makes: l.makes.slice(0, 120), link: l.url.slice(0, 500), notes }]);
    setNote(`${l.name} is added to your makers below. Save your list to keep it.`);
  }

  async function runScout() {
    setBusy('scout'); setMsg(null); setScout(null);
    const where = c ? ` Start with the known clusters (${c.madeIn}).` : '';
    const goal = `Build a shortlist of 5 to 8 makers or contract manufacturers in India for a ${sc.name.toLowerCase()} brand.${where} For each maker give the name, city, what they make, typical minimum order and a public website or listing if you find one, and cite where you found it. Mark anything you could not confirm. Do not contact anyone.`;
    try {
      const r = await api<{ status: string; output: string | null; queued: number }>('/api/agents', { method: 'POST', body: JSON.stringify({ agentId: 'supplier-scout', goal }) });
      setScout({ status: r.status, output: r.output ?? '', queued: r.queued });
    } catch (e) { setMsg(errText(e, 'The Supplier Scout could not run just now.')); } finally { setBusy(null); }
  }

  async function save() {
    setBusy('save'); setMsg(null); setNote(null);
    try { const h = await post<Hub>({ action: 'saveSuppliers', suppliers: list }); onSaved(h); setList(h.suppliers); setNote('Your maker list is saved.'); }
    catch (e) { setMsg(errText(e, 'Could not save your makers.')); } finally { setBusy(null); }
  }
  const edit = (id: string, patch: Partial<BrandSupplier>) => setList((l) => l.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  return (
    <div className="stack">
      <section className="panel glass-card" aria-label="Find makers">
        <p className="eyebrow">Suppliers</p>
        <h2>Find makers for your category</h2>
        <div className="ba-filters">
          <label className="field">Category
            <select value={sc.id} onChange={(e) => { setCatId(e.target.value); setScout(null); }}>
              {PRODUCT_SUPPLIER_CATEGORIES.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <label className="field">Kind
            <select value={kind} onChange={(e) => setKind(e.target.value as SupplierKind | '')}>
              <option value="">All kinds</option>
              {SUPPLIER_KINDS.filter((k) => !['packaging', 'labels', 'testing-lab'].includes(k)).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </label>
          <label className="field">Search
            <input value={search} maxLength={60} placeholder="City, state or product" onChange={(e) => setSearch(e.target.value)} />
          </label>
        </div>
        {c && (
          <dl className="ba-facts">
            <div><dt>Made in</dt><dd>{c.madeIn}</dd></div>
            <div><dt>Gross margin</dt><dd>{c.margin} (rough)</dd></div>
            <div><dt>First order</dt><dd>{c.firstOrder} (rough)</dd></div>
          </dl>
        )}
        <p className="eyebrow">{SUPPLIER_DIRECTORY_LABEL} · {listings.length} for {sc.name.toLowerCase()}</p>
        <p className="notice small" data-supplier-disclaimer>{SUPPLIER_DISCLAIMER}</p>
        {listings.length === 0 && <p className="muted">No public listings match yet. Try another kind or search, or ask the Supplier Scout below.</p>}
        <div className="ba-listings">
          {listings.map((l) => <Listing key={l.id} l={l} added={onList(l)} onAdd={() => addListing(l)} />)}
        </div>
        <details className="ba-shared">
          <summary>Packaging, labels and testing labs for every brand ({shared.length})</summary>
          <div className="ba-listings">
            {shared.map((l) => <Listing key={l.id} l={l} added={onList(l)} onAdd={() => addListing(l)} />)}
          </div>
        </details>
        <button type="button" className="btn-ghost" disabled={!!busy} onClick={runScout}>{busy === 'scout' ? <Spinner label="The Supplier Scout is searching…" /> : 'Ask the Supplier Scout for more'}</button>
        <p className="muted small">The Supplier Scout searches the web and cites its sources. It contacts nobody: any message to a maker waits for your approval in the workspace.</p>
        {scout && (
          <div className="ba-output">
            <p className="eyebrow">Supplier Scout · {scout.status}</p>
            <p className="ba-pre">{scout.output || 'No shortlist came back. Try again in a minute.'}</p>
            {scout.queued > 0 && <p className="notice">{scout.queued} message{scout.queued === 1 ? ' waits' : 's wait'} for your approval in the <a href="/app?tab=approvals">workspace</a>.</p>}
          </div>
        )}
      </section>
      <section className="panel glass-card" aria-label="My makers">
        <h2>My makers</h2>
        <p className="muted small">Keep every maker you're talking to in one place, from shortlist to approved.</p>
        {list.length === 0 && <p className="muted">No makers yet. Add the ones from your shortlist, or makers you already know.</p>}
        <div className="ba-rows">
          {list.map((s) => (
            <div key={s.id} className="ba-row" data-supplier={s.id}>
              <input aria-label="Maker name" placeholder="Maker name" value={s.name} maxLength={80} onChange={(e) => edit(s.id, { name: e.target.value })} />
              <input aria-label="City" placeholder="City" value={s.city} maxLength={60} onChange={(e) => edit(s.id, { city: e.target.value })} />
              <input aria-label="What they make" placeholder="What they make" value={s.makes} maxLength={120} onChange={(e) => edit(s.id, { makes: e.target.value })} />
              <input aria-label="Website (https)" placeholder="https://…" value={s.link} maxLength={500} onChange={(e) => edit(s.id, { link: e.target.value })} />
              <select aria-label="Status" value={s.status} onChange={(e) => edit(s.id, { status: e.target.value as BrandSupplier['status'] })}>
                {STATUSES.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}
              </select>
              <input aria-label="Notes" placeholder="Notes (price, minimum order, samples)" value={s.notes} maxLength={400} onChange={(e) => edit(s.id, { notes: e.target.value })} />
              <button type="button" className="btn-mini" onClick={() => setList((l) => l.filter((x) => x.id !== s.id))}>Remove</button>
            </div>
          ))}
        </div>
        <div className="ba-actions">
          <button type="button" className="btn-ghost" disabled={list.length >= 100} onClick={() => setList((l) => [...l, blankSupplier()])}>Add a maker</button>
          <button type="button" className="btn-primary" disabled={!!busy || !dirty} onClick={save}>{busy === 'save' ? <Spinner label="Saving…" /> : 'Save my makers'}</button>
        </div>
        {note && <p className="notice" role="status">{note}</p>}
        {msg && <p className="error" role="alert">{msg}</p>}
      </section>
    </div>
  );
}

function Listing({ l, added, onAdd }: { l: SupplierListing; added: boolean; onAdd: () => void }) {
  const where = [l.city, l.state].filter(Boolean).join(', ') || 'Location not stated';
  return (
    <article className="ba-listing" data-listing={l.id}>
      <div className="ba-listing-head">
        <h3>{l.name}</h3>
        <span className="muted small">{where}</span>
      </div>
      <p className="small">{l.makes}</p>
      <p className="muted small">{l.kinds.map((k) => KIND_LABEL[k]).join(' · ')}{isTraderOnly(l) ? ' · sells, does not make' : ''}{l.listedMinOrder ? ` · Listed minimum: ${l.listedMinOrder}` : ''}</p>
      {l.note && <p className="muted small">Check: {l.note}</p>}
      <div className="ba-listing-foot">
        <a href={l.url} target="_blank" rel="noopener noreferrer nofollow">{SOURCE_LABEL[l.source]}</a>
        <span className="muted small">Read {l.checkedOn}</span>
        <button type="button" className="btn-mini" disabled={added} onClick={onAdd}>{added ? 'On my list' : 'Add to my list'}</button>
      </div>
    </article>
  );
}

// ---- Workspace ----

interface AgentInfo { id: string; name: string; job: string; product?: string; starter?: string; usesModel?: boolean }
function Workspace({ hub, go }: { hub: Hub; go: (t: Tab) => void }) {
  const [agents, setAgents] = useState<AgentInfo[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [out, setOut] = useState<{ id: string; status: string; output: string; queued: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    api<{ agents: AgentInfo[] }>('/api/agents').then((r) => setAgents(r.agents.filter((a) => a.product === 'brands'))).catch((e) => setMsg(errText(e, 'Could not load your brand agents.')));
  }, []);
  async function run(a: AgentInfo) {
    if (!a.starter) return;
    setBusy(a.id); setMsg(null); setOut(null);
    try {
      const r = await api<{ status: string; output: string | null; queued: number }>('/api/agents', { method: 'POST', body: JSON.stringify({ agentId: a.id, goal: a.starter }) });
      setOut({ id: a.id, status: r.status, output: r.output ?? '', queued: r.queued });
    } catch (e) { setMsg(errText(e, 'That agent could not run just now.')); } finally { setBusy(null); }
  }
  const b = hub.brandStart;
  return (
    <div className="stack">
      <section className="panel glass-card" aria-label="Your brand">
        <p className="eyebrow">Workspace</p>
        <h2>{hub.businessName || 'Your brand'}</h2>
        {b && Object.keys(b).length
          ? <dl className="ba-facts">{Object.entries(b).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k[0].toUpperCase() + k.slice(1)}</dt><dd>{v}</dd></div>)}</dl>
          : <p className="muted small">Tell the Brand Co-founder what you want to make, or fill in your business profile in the <a href="/app">full workspace</a>.</p>}
        <div className="ba-actions">
          <button type="button" className="btn-ghost" onClick={() => go('plan')}>Brand progress and plan</button>
          <a className="btn-ghost" href="/app?tab=approvals">Approvals</a>
          <a className="btn-ghost" href="/app">Full workspace</a>
        </div>
      </section>
      <section className="panel glass-card" aria-label="Brand agents">
        <h2>Your brand agents</h2>
        <p className="muted small">Each agent does one job for your brand. None can spend money; any message one drafts waits for your approval.</p>
        {msg && <p className="error" role="alert">{msg}</p>}
        {!agents && !msg && <Spinner label="Loading your agents…" />}
        <div className="ba-agents">
          {agents?.map((a) => (
            <div key={a.id} className="ba-agent" data-agent={a.id}>
              <strong>{a.name}</strong>
              <span className="muted small">{a.job}</span>
              {a.starter && a.usesModel && <button type="button" className="btn-mini" disabled={!!busy} onClick={() => run(a)}>{busy === a.id ? <Spinner label="Working…" /> : 'Run first task'}</button>}
              {out?.id === a.id && (
                <div className="ba-output">
                  <p className="eyebrow">{a.name} · {out.status}</p>
                  <p className="ba-pre">{out.output || 'Saved to your workspace.'}</p>
                  {out.queued > 0 && <p className="notice">{out.queued} item{out.queued === 1 ? ' waits' : 's wait'} for your approval in the <a href="/app?tab=approvals">workspace</a>.</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// ---- Store builder ----

type Draft = Omit<BrandShop, 'status' | 'updatedAt' | 'publishedAt' | 'admin' | 'products'> & { products: (Omit<StoreProduct, 'price' | 'mrp'> & { price: string; mrp: string })[] };
const toDraft = (s: BrandShop | null, fallbackName: string): Draft => ({
  name: s?.name ?? fallbackName, slug: s?.slug ?? '', tagline: s?.tagline ?? '', about: s?.about ?? '', city: s?.city ?? '', whatsapp: s?.whatsapp ?? '', upiId: s?.upiId ?? '', upiName: s?.upiName ?? '', payLink: s?.payLink ?? '',
  products: (s?.products ?? []).map((p) => ({ ...p, price: String(p.price), mrp: p.mrp ? String(p.mrp) : '' })),
});
const blankProduct = (): Draft['products'][number] => ({ id: crypto.randomUUID().slice(0, 8), name: '', price: '', mrp: '', description: '', imageUrl: '', inStock: true });
const slugOf = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

function StoreBuilder({ hub, onSaved, go }: { hub: Hub; onSaved: (h: Hub) => void; go: (t: Tab) => void }) {
  const [d, setD] = useState<Draft>(() => toDraft(hub.shop, hub.businessName));
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const limit = hub.home.limits.products;
  const saved = useMemo(() => JSON.stringify(toDraft(hub.shop, hub.businessName)), [hub.shop, hub.businessName]);
  const dirty = JSON.stringify(d) !== saved;
  const shop = hub.shop;
  const link = shop ? `https://${STORE_HOST}/s/${shop.slug}` : '';
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const setP = (id: string, patch: Partial<Draft['products'][number]>) => setD((x) => ({ ...x, products: x.products.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));

  async function save() {
    setBusy('save'); setMsg(null); setNote(null);
    try {
      const body = { ...d, slug: d.slug || slugOf(d.name), products: d.products.map((p) => ({ ...p, price: Number(p.price), mrp: Number(p.mrp) || 0 })) };
      const h = await post<Hub>({ action: 'saveStore', store: body });
      onSaved(h); setD(toDraft(h.shop, h.businessName)); setNote('Your store is saved.');
    } catch (e) { setMsg(errText(e, 'Could not save your store.')); } finally { setBusy(null); }
  }
  async function status(action: 'publish' | 'unpublish') {
    setBusy(action); setMsg(null); setNote(null);
    try { const h = await post<Hub>({ action }); onSaved(h); setNote(action === 'publish' ? 'Your store is live.' : 'Your store is offline. Customers can no longer open it.'); }
    catch (e) { setMsg(errText(e, 'Could not change your store.')); } finally { setBusy(null); }
  }

  return (
    <div className="stack">
      <section className="panel glass-card" aria-label="Store status">
        <p className="eyebrow">Store</p>
        <h2>{shop ? `${shop.name}: ${shop.status === 'live' ? 'Live' : 'Draft'}` : 'Build your store'}</h2>
        {shop?.status === 'live'
          ? <p>Customers order at <a href={link} target="_blank" rel="noopener noreferrer">{link.replace('https://', '')}</a>. Orders reach you on WhatsApp and show under Orders.</p>
          : <p className="muted small">Your store, your catalog and a link to share. Customers pick products and send the order to your WhatsApp, with a UPI link to pay you directly.</p>}
        {shop && (
          <div className="ba-actions">
            {shop.status === 'live'
              ? <button type="button" className="btn-ghost" disabled={!!busy || dirty} onClick={() => status('unpublish')}>{busy === 'unpublish' ? <Spinner label="Taking offline…" /> : 'Take offline'}</button>
              : hub.home.limits.publish
                ? <button type="button" className="btn-primary" disabled={!!busy || dirty} onClick={() => status('publish')}>{busy === 'publish' ? <Spinner label="Publishing…" /> : 'Publish my store'}</button>
                : <><button type="button" className="btn-primary" onClick={() => go('plan')}>Upgrade to publish</button><span className="muted small">Publishing comes with the Store plan. You can keep building and previewing on Free.</span></>}
            {dirty && <span className="muted small">Save your changes first.</span>}
          </div>
        )}
        {note && <p className="notice" role="status">{note}</p>}
        {msg && <p className="error" role="alert">{msg}</p>}
      </section>
      <section className="panel glass-card" aria-label="Store details">
        <h2>Store details</h2>
        <div className="ba-form">
          <label className="field">Store name<input value={d.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="field">Store link<span className="ba-prefix"><span className="muted small">{STORE_HOST}/s/</span><input value={d.slug} placeholder={slugOf(d.name) || 'your-brand'} maxLength={40} onChange={(e) => set({ slug: slugOf(e.target.value) })} /></span></label>
          <label className="field">Tagline<input value={d.tagline} maxLength={120} placeholder="One line on what makes your brand different" onChange={(e) => set({ tagline: e.target.value })} /></label>
          <label className="field">City<input value={d.city} maxLength={60} onChange={(e) => set({ city: e.target.value })} /></label>
          <label className="field ba-wide">About your brand<textarea rows={3} value={d.about} maxLength={800} onChange={(e) => set({ about: e.target.value })} /></label>
          <label className="field">WhatsApp number for orders<input value={d.whatsapp} inputMode="tel" placeholder="91 98765 43210" maxLength={20} onChange={(e) => set({ whatsapp: e.target.value })} /></label>
          <label className="field">UPI ID for payments<input value={d.upiId} placeholder="yourname@bank" maxLength={120} onChange={(e) => set({ upiId: e.target.value })} /></label>
          <label className="field">Name on UPI<input value={d.upiName} maxLength={60} onChange={(e) => set({ upiName: e.target.value })} /></label>
          <label className="field">Card and netbanking link (optional)<input value={d.payLink} placeholder="https://rzp.io/… or https://buy.stripe.com/…" maxLength={300} onChange={(e) => set({ payLink: e.target.value })} /></label>
          <p className="muted small">A payment page from your own Razorpay, Stripe, PayPal, Instamojo or Cashfree account. Shoppers see it after ordering; the money goes straight to your account, and SIXXAB never handles it.</p>
        </div>
        <p className="muted small">Your WhatsApp number and UPI ID show on your published store so customers can order and pay you.</p>
      </section>
      <section className="panel glass-card" aria-label="Product catalog">
        <h2>Product catalog</h2>
        <p className="muted small">{d.products.length} of {limit} products on your plan. Paste a link to each product photo for now; photo upload is coming soon.</p>
        <div className="ba-products">
          {d.products.map((p, i) => (
            <div key={p.id} className="ba-product" data-product={i}>
              <input aria-label={`Product ${i + 1} name`} placeholder="Product name" value={p.name} maxLength={80} onChange={(e) => setP(p.id, { name: e.target.value })} />
              <input aria-label={`Product ${i + 1} price in rupees`} placeholder="Price ₹" inputMode="decimal" value={p.price} onChange={(e) => setP(p.id, { price: e.target.value.replace(/[^\d.]/g, '') })} />
              <input aria-label={`Product ${i + 1} MRP in rupees`} placeholder="MRP ₹ (optional)" inputMode="decimal" value={p.mrp} onChange={(e) => setP(p.id, { mrp: e.target.value.replace(/[^\d.]/g, '') })} />
              <input aria-label={`Product ${i + 1} photo link`} placeholder="Photo link https://…" value={p.imageUrl} maxLength={500} onChange={(e) => setP(p.id, { imageUrl: e.target.value })} />
              <textarea aria-label={`Product ${i + 1} description`} placeholder="Short description" rows={2} value={p.description} maxLength={400} onChange={(e) => setP(p.id, { description: e.target.value })} />
              <label className="ba-check"><input type="checkbox" checked={p.inStock} onChange={(e) => setP(p.id, { inStock: e.target.checked })} /> In stock</label>
              <button type="button" className="btn-mini" onClick={() => setD((x) => ({ ...x, products: x.products.filter((y) => y.id !== p.id) }))}>Remove</button>
            </div>
          ))}
        </div>
        <div className="ba-actions">
          <button type="button" className="btn-ghost" disabled={d.products.length >= limit} onClick={() => setD((x) => ({ ...x, products: [...x.products, blankProduct()] }))}>Add a product</button>
          <button type="button" className="btn-primary" disabled={!!busy || !dirty} onClick={save}>{busy === 'save' ? <Spinner label="Saving…" /> : 'Save store'}</button>
        </div>
        {d.products.length >= limit && hub.home.tier !== 'pro' && <p className="muted small">That's the most your plan holds. <button type="button" className="btn-link" onClick={() => go('plan')}>Upgrade</button> for more products.</p>}
      </section>
      {d.products.some((p) => p.name) && (
        <section className="panel glass-card" aria-label="Preview">
          <p className="eyebrow">Preview</p>
          <h2>{d.name || 'Your store'}</h2>
          {d.tagline && <p className="muted">{d.tagline}</p>}
          <div className="ba-preview">
            {d.products.filter((p) => p.name).map((p) => (
              <div key={p.id} className="ba-card">
                {/^https:\/\//.test(p.imageUrl) ? <img src={p.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <div className="ba-noimg" aria-hidden="true" />}
                <strong>{p.name}</strong>
                <span>{p.price ? inr(Number(p.price)) : 'No price yet'}{Number(p.mrp) > Number(p.price) ? <s className="muted small"> {inr(Number(p.mrp))}</s> : null}</span>
                {!p.inStock && <span className="muted small">Out of stock</span>}
              </div>
            ))}
          </div>
          {hub.home.limits.badge && <p className="muted small">Your store shows a small "Made with SIXXAB Brands" badge. Pro removes it.</p>}
        </section>
      )}
    </div>
  );
}

// ---- Orders ----

/** One line on this month's success fee: what's counted and how far to ₹1 lakh. */
function feeLine(f: MonthFee): string {
  if (f.reached) return `${inr(f.sales)} in sales this month, so 1% applies.`;
  return f.sales ? `${inr(f.sales)} in sales this month. No fee until ₹1 lakh: ${inr(f.toGo)} to go.` : 'No fee until your store sells ₹1 lakh in a month.';
}

const ORDER_STATUSES: BrandOrder['status'][] = ['new', 'confirmed', 'paid', 'shipped', 'delivered', 'cancelled'];
function Orders({ hub, onSaved, go }: { hub: Hub; onSaved: (h: Hub) => void; go: (t: Tab) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  async function mark(orderId: string, status: string) {
    setBusy(orderId); setMsg(null);
    try { onSaved(await post<Hub>({ action: 'orderStatus', orderId, status })); } catch (e) { setMsg(errText(e, 'Could not update that order.')); } finally { setBusy(null); }
  }
  async function csv() {
    setBusy('csv'); setMsg(null);
    try {
      const r = await post<{ csv: string }>({ action: 'ordersCsv' });
      const url = URL.createObjectURL(new Blob([r.csv], { type: 'text/csv' }));
      const a = document.createElement('a'); a.href = url; a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setMsg(errText(e, 'Could not download your orders.')); } finally { setBusy(null); }
  }
  return (
    <section className="panel glass-card" aria-label="Orders">
      <p className="eyebrow">Orders</p>
      <h2>{hub.orders.length ? `${hub.orders.length} order${hub.orders.length === 1 ? '' : 's'}` : 'No orders yet'}</h2>
      {hub.fee && (
        <div className="ba-fee" data-fee="orders">
          <p className="small"><strong>SIXXAB fee this month: {inr(hub.fee.thisMonth.fee)}.</strong> {feeLine(hub.fee.thisMonth)}</p>
          {hub.fee.lastMonth.orders > 0 && <p className="muted small">Last month: {inr(hub.fee.lastMonth.sales)} in sales, fee {inr(hub.fee.lastMonth.fee)}.</p>}
          <p className="muted small">{SUCCESS_FEE_TEXT} Orders count once you mark them paid, shipped or delivered.</p>
        </div>
      )}
      {!hub.orders.length && (hub.shop?.status === 'live'
        ? <p className="muted">Share your store link. Each order a customer sends shows here, and the customer's message reaches you on WhatsApp.</p>
        : <p className="muted">Orders show here once your store is live. <button type="button" className="btn-link" onClick={() => go('store')}>Build your store</button></p>)}
      {hub.orders.length > 0 && (
        <>
          <ul className="ba-orders">
            {hub.orders.map((o) => (
              <li key={o.id} data-order={o.number}>
                <div>
                  <strong>{o.number}</strong> <span className="muted small">{new Date(o.at).toLocaleString()}</span>
                  <p className="small">{o.items.map((x) => `${x.qty} x ${x.name}`).join(', ')}</p>
                  <p className="muted small">{o.customer}{o.area ? `, ${o.area}` : ''}{o.note ? ` · ${o.note}` : ''}</p>
                </div>
                <strong>{inr(o.total)}</strong>
                <select aria-label={`Status of order ${o.number}`} value={o.status} disabled={busy === o.id} onChange={(e) => mark(o.id, e.target.value)}>
                  {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
                </select>
              </li>
            ))}
          </ul>
          {hub.home.limits.csv
            ? <button type="button" className="btn-ghost" disabled={!!busy} onClick={csv}>{busy === 'csv' ? <Spinner label="Preparing…" /> : 'Download as spreadsheet (CSV)'}</button>
            : <p className="muted small">Downloading orders as a spreadsheet comes with Pro.</p>}
        </>
      )}
      {msg && <p className="error" role="alert">{msg}</p>}
    </section>
  );
}

// ---- Get investment (SIXXAB Investing, formerly Backed by SIXXAB) ----


/** An offer the reviewer chose to show. Accepting puts it in the founder's own Fundraising tab; nothing is signed here. */
function OfferCard({ offer, onSaved }: { offer: BackedOffer; onSaved: (h: Hub) => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const inst = BACKED_OFFER_INSTRUMENTS.find((i) => i.id === offer.instrument);
  async function accept() {
    setBusy(true); setMsg(null);
    try { onSaved(await post<Hub>({ action: 'acceptOffer' })); } catch (err) { setMsg(errText(err, 'Could not accept the offer. Try again.')); } finally { setBusy(false); }
  }
  return (
    <section className="panel glass-card" aria-label="Offer from SIXXAB Investing">
      <p className="eyebrow">Offer from SIXXAB Investing</p>
      <h2>{inr(offer.amount)} as {inst?.label.toLowerCase() ?? offer.instrument}</h2>
      {offer.valuation ? <p>{inst?.valuation ?? 'Valuation'}: {inr(offer.valuation)}</p> : null}
      {offer.note && <p className="muted">{offer.note}</p>}
      {offer.acceptedAt ? (
        <p className="notice" role="status">You accepted on {new Date(offer.acceptedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}. The terms are in your Fundraising tab. <a className="btn-link" href="/app?tab=raise">Open Fundraising</a></p>
      ) : (
        <>
          <p className="muted small">{BACKED_OFFER_TERMS}</p>
          <button type="button" className="btn-primary" disabled={busy} onClick={accept}>{busy ? <Spinner label="Adding…" /> : 'Accept and set up my round'}</button>
        </>
      )}
      {msg && <p className="error" role="alert">{msg}</p>}
    </section>
  );
}

interface BackedForm { brandName: string; founderName: string; city: string; category: string; stage: BackedStage | ''; product: string; costPrice: string; sellPrice: string; sales: string; useOfMoney: string; licences: string; links: string; consent: boolean }

function Backed({ hub, onSaved, go }: { hub: Hub; onSaved: (h: Hub) => void; go: (t: Tab) => void }) {
  const prev = hub.backed ?? null;
  const [d, setD] = useState<BackedForm>(() => ({
    brandName: prev?.brandName ?? hub.businessName ?? '', founderName: prev?.founderName ?? '', city: prev?.city ?? hub.shop?.city ?? '',
    category: prev?.category ?? hub.brandStart?.category ?? '', stage: prev?.stage ?? '', product: prev?.product ?? '',
    costPrice: prev?.costPrice != null ? String(prev.costPrice) : '', sellPrice: prev?.sellPrice != null ? String(prev.sellPrice) : '',
    sales: prev?.sales ?? '', useOfMoney: prev?.useOfMoney ?? '', licences: prev?.licences ?? '', links: prev?.links ?? '', consent: false,
  }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const set = (p: Partial<BackedForm>) => { setD((x) => ({ ...x, ...p })); setNote(null); };
  const done = new Set(hub.milestones ?? []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null); setNote(null);
    try {
      const h = await post<Hub>({ action: 'applyBacked', application: { ...d, costPrice: d.costPrice || null, sellPrice: d.sellPrice || null } });
      onSaved(h); setD((x) => ({ ...x, consent: false }));
      setNote('Thank you. Your application is saved, and Sunil will review it. Nothing is promised by applying, and you can update it here any time.');
    } catch (err) { setMsg(errText(err, 'Could not send your application. Try again.')); } finally { setBusy(false); }
  }
  return (
    <div className="stack">
      <section className="panel glass-card" aria-label="SIXXAB Investing">
        <p className="eyebrow">SIXXAB Investing</p>
        <h2>Real products. Real buyers. Apply for investment.</h2>
        <p className="muted">Sunil Kattikar invests his own money in brands building on SIXXAB Brands, and promotes the brands he backs. He looks for a product people pay for, a founder who shows up every day, and honest numbers, even small ones.</p>
        <p className="ba-label" style={{ marginTop: 12 }}>Your progress, as you marked it</p>
        <ul className="ba-ticks" aria-label="Your progress">
          {BRAND_MILESTONES.map((m) => <li key={m.id} data-done={done.has(m.id) ? 'yes' : 'no'}>{done.has(m.id) ? '✓' : '○'} {m.label}</li>)}
        </ul>
        <p className="muted small">Mark your progress in <button type="button" className="btn-link" onClick={() => go('plan')}>Brand progress and plan</button>. It goes with your application.</p>
        {prev && <p className="notice" role="status">You applied on {new Date(prev.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}. Send the form again to update it.</p>}
      </section>
      {hub.backedOffer && <OfferCard offer={hub.backedOffer} onSaved={onSaved} />}
      <section className="panel glass-card" aria-label="Fundraising">
        <p className="eyebrow">Raising from others too</p>
        <h2>Your Fundraising tab</h2>
        <p className="muted">Your workspace has a Fundraising tab for any round: the terms in rupees, the investors you are talking to, agent-drafted steps from the financial model to monthly investor updates, and a list of Indian consumer and food funds. Every investor email waits for your approval.</p>
        <p><a className="btn-ghost" href="/app?tab=raise">Open Fundraising</a></p>
      </section>
      <form className="panel glass-card" aria-label="Application" onSubmit={submit}>
        <h2>{prev ? 'Update your application' : 'Your application'}</h2>
        <div className="ba-form">
          <label className="field">Brand name<input required value={d.brandName} maxLength={80} onChange={(e) => set({ brandName: e.target.value })} /></label>
          <label className="field">Your name<input required value={d.founderName} maxLength={80} autoComplete="name" onChange={(e) => set({ founderName: e.target.value })} /></label>
          <label className="field">City and state<input value={d.city} maxLength={80} onChange={(e) => set({ city: e.target.value })} /></label>
          <label className="field">Category
            <input required list="ba-backed-cats" value={d.category} maxLength={80} placeholder="Farm honey, spices, skincare…" onChange={(e) => set({ category: e.target.value })} />
            <datalist id="ba-backed-cats">{hub.categories.map((c) => <option key={c.name} value={c.name} />)}</datalist>
          </label>
          <fieldset className="field ba-wide">
            <legend>Where your brand is today</legend>
            {BACKED_STAGES.map((s) => (
              <label key={s.id} className="ba-check"><input type="radio" name="ba-backed-stage" required checked={d.stage === s.id} onChange={() => set({ stage: s.id })} /> {s.label} <span className="muted small">({s.hint})</span></label>
            ))}
          </fieldset>
          <label className="field ba-wide">What you make<textarea required rows={3} value={d.product} maxLength={400} placeholder="Your hero product, who buys it and why they come back" onChange={(e) => set({ product: e.target.value })} /></label>
          <label className="field">Cost per unit, in ₹ (optional)<input inputMode="decimal" value={d.costPrice} maxLength={12} onChange={(e) => set({ costPrice: e.target.value })} /></label>
          <label className="field">Selling price, in ₹ (optional)<input inputMode="decimal" value={d.sellPrice} maxLength={12} onChange={(e) => set({ sellPrice: e.target.value })} /></label>
          <label className="field ba-wide">Sales so far (optional)<textarea rows={2} value={d.sales} maxLength={400} placeholder="Orders, repeat buyers and monthly sales, as they really are" onChange={(e) => set({ sales: e.target.value })} /></label>
          <label className="field ba-wide">What the money would be for<textarea required rows={3} value={d.useOfMoney} maxLength={600} placeholder="The next batch, packaging, a channel, a licence…" onChange={(e) => set({ useOfMoney: e.target.value })} /></label>
          <label className="field">Licences you hold (optional)<input value={d.licences} maxLength={300} placeholder="FSSAI, GST and others for your category" onChange={(e) => set({ licences: e.target.value })} /></label>
          <label className="field">Store or social links (optional)<input value={d.links} maxLength={300} onChange={(e) => set({ links: e.target.value })} /></label>
          <label className="ba-check ba-wide"><input type="checkbox" required checked={d.consent} onChange={(e) => set({ consent: e.target.checked })} /> {BACKED_CONSENT}</label>
        </div>
        <div className="ba-actions">
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? <Spinner label="Sending…" /> : prev ? 'Update application' : 'Apply for investment'}</button>
        </div>
        {note && <p className="notice" role="status">{note}</p>}
        {msg && <p className="error" role="alert">{msg}</p>}
        <p className="muted small">{BACKED_DISCLOSURE}</p>
      </form>
    </div>
  );
}
