// Shared by the CxO Network member app and its admin console.
export interface Vocab {
  skills: string[]; industries: string[]; seniorities: { id: string; label: string }[]; roles: { id: string; label: string }[];
  certifications: string[]; creditKinds: string[]; takeRates: Record<string, number>; poolShares: Record<string, number>;
  weights: Record<string, number>; monthlyCreditCap: number;
  leads: {
    lanes: { id: string; label: string }[]; objectives: { id: string; label: string }[]; channels: string[]; regions: string[]; regulated: string[];
    weights: Record<string, number>; sla: { acceptBusinessHours: number; contactHours: number; findingsBusinessDays: number; missesToBench: number; missWindowDays: number; benchDays: number };
    limits: { selfUnderUsd: number; podOverUsd: number }; autoAssignUnderUsd: number;
  };
}

const ACRONYMS: Record<string, string> = { ai: 'AI', llm: 'LLM', crm: 'CRM', hr: 'HR', cxo: 'CxO', devops: 'DevOps', qa: 'QA' };

/** "ai-strategy" → "AI strategy", "llm-apps" → "LLM apps"; keeps the vocabulary readable without a lookup table. */
export const nice = (s: string) => s.split('-').map((w, i) => ACRONYMS[w] ?? (i === 0 ? w.replace(/^./, (c) => c.toUpperCase()) : w)).join(' ');
