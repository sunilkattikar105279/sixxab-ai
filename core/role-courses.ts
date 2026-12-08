// Full courses for the fractional CxO role tracks. Each course is mapped to the real responsibilities of the seat and to the
// six SIXXAB phases a member goes through (Startup, Struggle, Scale, Success, Significance, SIXXAB): understand the seat,
// package it, win clients in it, deliver every part of the job, run several clients, then prove it all in a capstone.
//
// Every module has three lessons (key ideas to teach, steps, an exercise), an assignment the Head of Coaching reviews
// against a rubric, and a quiz. The capstone's quiz is the course's final exam. A role badge stays a person's call.
// Roles without a full course yet keep the short three-module track built in academy.ts.

import type { RoleCourse, Responsibility } from './course-kit.js';
import { CTO } from './courses/cto.js';
import { CMO } from './courses/cmo.js';
import { CEO } from './courses/ceo.js';
import { COO } from './courses/coo.js';
import { CFO } from './courses/cfo.js';
import { CIO } from './courses/cio.js';
import { CRO } from './courses/cro.js';
import { CDO } from './courses/cdo.js';
import { CAIO } from './courses/caio.js';
import { CHRO } from './courses/chro.js';
import { CISO } from './courses/ciso.js';
import { CPO } from './courses/cpo.js';
import { CSO } from './courses/cso.js';
import { CLO } from './courses/clo.js';
import { CCO } from './courses/cco.js';
import { SCM } from './courses/scm.js';
import { ESG } from './courses/esg.js';

export type { CourseLesson, CourseModule, CourseQuestion, Responsibility, RoleCourse } from './course-kit.js';

export const ROLE_COURSES: RoleCourse[] = [CTO, CMO, CEO, COO, CFO, CIO, CRO, CDO, CAIO, CHRO, CISO, CPO, CSO, CLO, CCO, SCM, ESG];
export const courseFor = (role: string) => ROLE_COURSES.find((c) => c.role === role) ?? null;

/** What the portal shows above a role track: the course map, outcomes and how each responsibility is taught. */
export interface CourseOverview {
  role: string; title: string; summary: string; forWho: string; outcomes: string[]; badge: string;
  modules: number; lessons: number; minutes: number;
  responsibilities: (Responsibility & { modules: string[] })[];
  phases: { phase: string; modules: string[] }[];
}

export function courseOverview(c: RoleCourse): CourseOverview {
  const phases: { phase: string; modules: string[] }[] = [];
  for (const m of c.modules) {
    const p = phases.find((x) => x.phase === m.phase);
    if (p) p.modules.push(m.id); else phases.push({ phase: m.phase, modules: [m.id] });
  }
  return {
    role: c.role, title: c.title, summary: c.summary, forWho: c.forWho, outcomes: c.outcomes, badge: c.badge,
    modules: c.modules.length,
    lessons: c.modules.reduce((n, m) => n + m.lessons.length, 0),
    minutes: c.modules.reduce((n, m) => n + m.lessons.reduce((k, l) => k + l.minutes, 0), 0),
    responsibilities: c.responsibilities.map((r) => ({ ...r, modules: c.modules.filter((m) => m.covers.includes(r.id)).map((m) => m.id) })),
    phases,
  };
}
