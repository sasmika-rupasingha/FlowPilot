export type PageId = "board" | "time" | "workload" | "invoices" | "automations" | "team";
export type Status = "todo" | "doing" | "review" | "done";

export interface Me {
  id: string;
  name: string;
  first: string;
  email: string;
  workspace: { id: string; name: string; currency: string; invoicePrefix: string } | null;
}

export interface Task {
  id: string;
  title: string;
  notes: string;
  status: Status;
  priority: 1 | 2 | 3;
  projectId: string | null;
  assigneeId: string | null;
  due: string | null;
  dueTime: string | null;
  estimate: number;
  tags: string[];
  position: number;
  createdAt: string;
  completedAt: string | null;
  /** Names of automations that ran on the last change. */
  automations?: string[];
}

export interface Person {
  id: string;
  name: string;
  email: string;
  role: string;
  hourlyRate: number;
  capacity: number;
  color: string;
}

export interface Client {
  id: string;
  name: string;
  email: string;
  address: string;
  hourlyRate: number | null;
}

export interface Project {
  id: string;
  name: string;
  clientId: string | null;
  color: string;
}

export interface Board {
  tasks: Task[];
  projects: Project[];
  people: Person[];
  clients: Client[];
  unread: number;
}

export interface TimeEntry {
  id: string;
  taskId: string | null;
  projectId: string | null;
  personId: string | null;
  date: string;
  minutes: number;
  note: string;
  billable: boolean;
  invoiceId: string | null;
}

export interface InvoiceLine {
  project: string;
  task: string;
  minutes: number;
  hours: number;
  rate: number;
  amount: number;
}

export interface Invoice {
  id: string;
  number: string;
  clientId: string;
  client: Client | null;
  issued: string;
  due: string;
  periodFrom: string;
  periodTo: string;
  lines: InvoiceLine[];
  total: number;
  currency: string;
  status: "draft" | "sent" | "paid";
}

export interface Trigger {
  event: "created" | "moved" | "overdue";
  status?: Status;
  projectId?: string;
  tag?: string;
  priority?: 1 | 2 | 3;
}

export interface Action {
  type: "assign" | "tag" | "due" | "move" | "priority" | "estimate" | "notify";
  personId?: string;
  tag?: string;
  days?: number;
  status?: Status;
  value?: 1 | 2 | 3;
  minutes?: number;
  message?: string;
}

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: Trigger;
  actions: Action[];
  runs: number;
  summary: string;
}

export interface Event {
  id: string;
  at: string;
  kind: "activity" | "automation" | "notify";
  text: string;
  taskId: string | null;
  read: boolean;
}

export interface Workload {
  days: string[];
  people: { id: string; name: string; color: string; capacity: number; load: Record<string, number>; unscheduled: number }[];
}
