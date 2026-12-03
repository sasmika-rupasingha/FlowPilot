/**
 * Natural-language quick add.
 *
 *   "Call Kamal fri 3pm #client ~30m @ravindu +tea !high"
 *   -> title "Call Kamal", due next Friday 15:00, tags [client], estimate 30, assignee Ravindu,
 *      project "Tea shop website", priority 1
 *
 * Understood:
 *   dates   today, tomorrow, tmrw, mon..sun / monday.., next week, in 3 days, in 2 weeks,
 *           5 dec / dec 5 / december 5, 2026-12-05, 5/12 (day/month)
 *   times   3pm, 3:30pm, 15:00, at 9
 *   #tag    tags (letters, numbers, - and _)
 *   @name   assignee (matches the start of a team member's name)
 *   +name   project (matches the start of a project's name)
 *   ~2h ~30m ~1.5h   estimate
 *   !high !1 !low !3  priority
 */

export interface Named {
  id: string;
  name: string;
}

export interface Parsed {
  title: string;
  due: string | null;
  dueTime: string | null;
  tags: string[];
  estimate: number;
  priority: 1 | 2 | 3;
  assigneeId: string | null;
  projectId: string | null;
  /** The bits that were understood, for the preview chips. */
  found: { kind: "date" | "time" | "tag" | "estimate" | "priority" | "assignee" | "project"; text: string }[];
}

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

function dayIndex(word: string) {
  const w = word.toLowerCase();
  if (w.length < 3) return -1;
  return DAYS.findIndex((d) => d.startsWith(w) && (w.length >= 3 && (w.length <= d.length)));
}

function monthIndex(word: string) {
  const w = word.toLowerCase().replace(/\.$/, "");
  if (w.length < 3) return -1;
  return MONTHS.findIndex((m) => m.startsWith(w));
}

/** Next date with that day/month on or after today (rolls into next year if needed). */
function dayMonth(day: number, month: number, today: Date) {
  if (day < 1 || day > 31 || month < 0 || month > 11) return null;
  let d = new Date(today.getFullYear(), month, day);
  if (d.getMonth() !== month) return null; // e.g. 31 Feb
  if (d < new Date(today.getFullYear(), today.getMonth(), today.getDate())) d = new Date(today.getFullYear() + 1, month, day);
  return d;
}

function match(list: Named[], query: string): Named | null {
  const q = query.toLowerCase();
  return list.find((x) => x.name.toLowerCase().startsWith(q)) ?? list.find((x) => x.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q))) ?? null;
}

export function parseTask(input: string, opts: { today?: Date; people?: Named[]; projects?: Named[] } = {}): Parsed {
  const today = opts.today ?? new Date();
  const out: Parsed = { title: "", due: null, dueTime: null, tags: [], estimate: 0, priority: 2, assigneeId: null, projectId: null, found: [] };
  const words = input.trim().split(/\s+/).filter(Boolean);
  const keep: string[] = [];

  const setDate = (d: Date | null, text: string) => {
    if (!d || out.due) return false;
    out.due = iso(d);
    out.found.push({ kind: "date", text });
    return true;
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const lw = w.toLowerCase().replace(/[,.]$/, "");
    const next = words[i + 1]?.toLowerCase().replace(/[,.]$/, "");

    // #tag
    if (/^#[\w-]{1,30}$/.test(w)) {
      const tag = w.slice(1).toLowerCase();
      if (!out.tags.includes(tag)) out.tags.push(tag);
      out.found.push({ kind: "tag", text: `#${tag}` });
      continue;
    }
    // ~2h ~30m ~1.5h
    const est = /^~(\d+(?:\.\d+)?)(h|m|min|hr|hrs)?$/i.exec(w);
    if (est) {
      const n = parseFloat(est[1]);
      out.estimate = Math.round(/^m/i.test(est[2] ?? "m") ? n : n * 60);
      if (!est[2]) out.estimate = Math.round(n); // "~45" means minutes
      out.found.push({ kind: "estimate", text: w });
      continue;
    }
    // !high !1
    const pr = /^!(high|h|1|normal|n|2|low|l|3)$/i.exec(w);
    if (pr) {
      const v = pr[1].toLowerCase();
      out.priority = v.startsWith("h") || v === "1" ? 1 : v.startsWith("l") || v === "3" ? 3 : 2;
      out.found.push({ kind: "priority", text: w });
      continue;
    }
    // @person
    if (/^@[\w.-]{2,}$/.test(w) && opts.people) {
      const p = match(opts.people, w.slice(1));
      if (p) {
        out.assigneeId = p.id;
        out.found.push({ kind: "assignee", text: p.name });
        continue;
      }
    }
    // +project
    if (/^\+[\w.-]{2,}$/.test(w) && opts.projects) {
      const p = match(opts.projects, w.slice(1));
      if (p) {
        out.projectId = p.id;
        out.found.push({ kind: "project", text: p.name });
        continue;
      }
    }
    // times: 3pm 3:30pm 15:00, optionally after "at"
    const tm = /^(\d{1,2})(?::(\d{2}))?(am|pm)?$/i.exec(lw === "at" && next ? next : lw);
    if (tm && (tm[3] || tm[2]) && !out.dueTime) {
      let h = Number(tm[1]);
      const m = Number(tm[2] ?? 0);
      if (tm[3]?.toLowerCase() === "pm" && h < 12) h += 12;
      if (tm[3]?.toLowerCase() === "am" && h === 12) h = 0;
      if (h <= 23 && m <= 59) {
        out.dueTime = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
        out.found.push({ kind: "time", text: lw === "at" ? `at ${next}` : w });
        if (lw === "at") i++;
        continue;
      }
    }
    if (lw === "at" && next && /^\d{1,2}$/.test(next) && !out.dueTime) {
      const h = Number(next);
      // "at 9" -> 9:00, "at 3" -> 15:00 (working hours guess)
      const hour = h >= 1 && h <= 7 ? h + 12 : h;
      if (hour <= 23) {
        out.dueTime = `${String(hour).padStart(2, "0")}:00`;
        out.found.push({ kind: "time", text: `at ${next}` });
        i++;
        continue;
      }
    }
    // dates
    if ((lw === "today" || lw === "tonight") && setDate(today, w)) continue;
    if ((lw === "tomorrow" || lw === "tmrw" || lw === "tmr") && setDate(addDays(today, 1), w)) continue;
    if (lw === "next" && next === "week" && setDate(addDays(today, ((8 - today.getDay()) % 7) || 7), "next week")) {
      i++;
      continue;
    }
    if (lw === "in" && next && /^\d+$/.test(next)) {
      const unit = words[i + 2]?.toLowerCase().replace(/[,.]$/, "");
      const n = Number(next);
      if (unit && /^days?$/.test(unit) && setDate(addDays(today, n), `in ${n} ${unit}`)) {
        i += 2;
        continue;
      }
      if (unit && /^weeks?$/.test(unit) && setDate(addDays(today, n * 7), `in ${n} ${unit}`)) {
        i += 2;
        continue;
      }
    }
    const isoM = /^(\d{4})-(\d{2})-(\d{2})$/.exec(lw);
    if (isoM && setDate(new Date(Number(isoM[1]), Number(isoM[2]) - 1, Number(isoM[3])), w)) continue;
    const dm = /^(\d{1,2})\/(\d{1,2})$/.exec(lw);
    if (dm && setDate(dayMonth(Number(dm[1]), Number(dm[2]) - 1, today), w)) continue;
    // "5 dec" / "5th dec"
    const dayNum = /^(\d{1,2})(st|nd|rd|th)?$/.exec(lw);
    if (dayNum && next && monthIndex(next) >= 0 && setDate(dayMonth(Number(dayNum[1]), monthIndex(next), today), `${w} ${words[i + 1]}`)) {
      i++;
      continue;
    }
    // "dec 5"
    if (monthIndex(lw) >= 0 && next && /^\d{1,2}(st|nd|rd|th)?$/.test(next) && setDate(dayMonth(parseInt(next, 10), monthIndex(lw), today), `${w} ${words[i + 1]}`)) {
      i++;
      continue;
    }
    // weekday names: "fri", "friday", "on friday"
    const di = dayIndex(lw);
    if (di >= 0 && !out.due) {
      const ahead = (di - today.getDay() + 7) % 7 || 7; // next occurrence, never today
      setDate(addDays(today, ahead), w);
      if (keep[keep.length - 1]?.toLowerCase() === "on") keep.pop();
      continue;
    }
    keep.push(w);
  }

  // Drop a dangling "by" / "on" / "at" / "due" left at the end, e.g. "Send invoice by"
  while (keep.length && /^(by|on|at|due|for)$/i.test(keep[keep.length - 1])) keep.pop();
  out.title = keep.join(" ");
  return out;
}
