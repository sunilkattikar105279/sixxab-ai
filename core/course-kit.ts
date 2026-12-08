// Shared shape and helpers for the role courses in core/courses/. See core/role-courses.ts for how they are used.

export interface CourseQuestion { q: string; options: string[]; answer: number }
export interface CourseLesson { title: string; minutes: number; ideas: string[]; steps: string[]; exercise: string }
export interface CourseModule {
  id: string; phase: string; title: string; outcome: string;
  /** Responsibility ids this module teaches. */
  covers: string[];
  lessons: CourseLesson[]; assignment: string; rubric: string[]; quiz: CourseQuestion[]; capstone?: boolean;
}
export interface Responsibility { id: string; area: string; what: string }
export interface RoleCourse {
  role: string; title: string; summary: string; forWho: string; outcomes: string[];
  responsibilities: Responsibility[]; modules: CourseModule[]; badge: string;
}

export const L = (title: string, minutes: number, ideas: string[], steps: string[], exercise: string): CourseLesson => ({ title, minutes, ideas, steps, exercise });

/** Write the right answer first; the options are turned by a fixed amount per question so it is not always first. */
export function Q(q: string, options: [string, string, string]): CourseQuestion {
  let h = 0;
  for (const c of q) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const k = h % options.length;
  return { q, options: [...options.slice(options.length - k), ...options.slice(0, options.length - k)], answer: k };
}

export const BADGE = (title: string) => `Finish all eleven modules, pass each quiz and the final exam, and have every assignment and the capstone approved. The Head of Coaching then reviews your work and decides the ${title} badge.`;

