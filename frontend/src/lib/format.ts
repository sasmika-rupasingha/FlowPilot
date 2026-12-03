import type { Task } from "../api/types";

export const toISODate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const parseDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (s: string, n: number) => {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return toISODate(d);
};

/** Monday of the week containing `s`. */
export const weekStart = (s: string) => {
  const d = parseDate(s);
  return addDays(s, -((d.getDay() + 6) % 7));
};

export function dueLabel(s: string, today = toISODate(new Date())) {
  const diff = Math.round((parseDate(s).getTime() - parseDate(today).getTime()) / 864e5);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1 && diff < 7) return parseDate(s).toLocaleDateString("en-GB", { weekday: "short" });
  return parseDate(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export const isOverdue = (t: Pick<Task, "due" | "status">, today = toISODate(new Date())) => !!t.due && t.due < today && t.status !== "done";

export function minutes(n: number) {
  if (n < 60) return `${n}m`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
