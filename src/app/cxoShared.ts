// Shared by the CxO Network member app and its admin console.
import { api } from '../lib/auth';

/** PDF or Word, 4 MB at most (the API checks again, including the file's real format). */
export const RESUME_ACCEPT = '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const RESUME_MAX = 4 * 1024 * 1024;

/** Uploads the signed-in person's own resume as the raw file. */
export function uploadResume(file: File): Promise<unknown> {
  return api('/api/network?upload=resume', { method: 'POST', body: file, headers: { 'content-type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) } });
}

/** Opens a resume in a new tab through a five-minute private link: your own, or (for an admin) a member's. */
export async function openResume(memberId = ''): Promise<void> {
  const tab = window.open('', '_blank');
  try {
    const r = await api<{ url: string }>(`/api/network?resume=${encodeURIComponent(memberId)}`);
    if (tab) { tab.opener = null; tab.location.href = r.url; } else location.assign(r.url);
  } catch (e) {
    tab?.close();
    window.alert(e instanceof Error ? e.message : 'Could not open the resume.');
  }
}
export interface Vocab {
  skills: string[]; industries: string[]; seniorities: { id: string; label: string }[]; roles: { id: string; label: string }[];
  certifications: string[]; creditKinds: string[]; takeRates: Record<string, number>; poolShares: Record<string, number>;
  weights: Record<string, number>; monthlyCreditCap: number;
  leads: {
    lanes: { id: string; label: string }[]; objectives: { id: string; label: string }[]; channels: string[]; regions: string[]; regulated: string[];
    weights: Record<string, number>; sla: { acceptBusinessHours: number; contactHours: number; findingsBusinessDays: number; missesToBench: number; missWindowDays: number; benchDays: number };
    limits: { selfUnderUsd: number; podOverUsd: number }; autoAssignUnderUsd: number;
  };
  engine?: {
    areas: { id: string; label: string }[]; fee: { USD: number; INR: number }; options: { id: string; label: string; scope: string }[];
    outcomeAtRisk: number; retainer: { share: number; minUsd: number; minInr: number; podShare: number };
  };
  league?: {
    tiers: readonly { id: string; label: string; min: number; unlocks: string }[];
    tracks: readonly { id: string; label: string; usd: number; inr: number; credits: number; who: string; taughtBy: string }[];
    cohort: { usd: number; inr: number }; royalty: number; teaching: number; creditShareMax: number; creditInr: number;
    league: { qualityFloor: number; collabPointsPerMember: number; collabMaxPoints: number; awardCredits: number; awardMinScore: number };
  };
}

/** 0.42 → "42%"; null → "–". */
export const pct = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${Math.round(v * 100)}%`);
export const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : '');
export const TIER_PILL: Record<string, string> = { platinum: 'pill-done', gold: 'pill-done', silver: 'pill-awaiting_approval', bronze: 'pill' };

const ACRONYMS: Record<string, string> = { ai: 'AI', llm: 'LLM', crm: 'CRM', hr: 'HR', cxo: 'CxO', devops: 'DevOps', qa: 'QA' };

/** "ai-strategy" → "AI strategy", "llm-apps" → "LLM apps"; keeps the vocabulary readable without a lookup table. */
export const nice = (s: string) => s.split('-').map((w, i) => ACRONYMS[w] ?? (i === 0 ? w.replace(/^./, (c) => c.toUpperCase()) : w)).join(' ');
