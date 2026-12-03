import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "./api/client";
import type { Board, Me, Task } from "./api/types";
import { uid } from "./lib/uid";
import type { ConfirmRequest, Toast } from "./ui";

const EMPTY: Board = { tasks: [], projects: [], people: [], clients: [], unread: 0 };

interface App {
  me: Me;
  setMe: (m: Me) => void;
  board: Board;
  setTasks: (fn: (t: Task[]) => Task[]) => void;
  refresh: () => Promise<void>;
  version: number;
  toast: (message: string, opts?: Omit<Toast, "id" | "message">) => void;
  toasts: Toast[];
  dismissToast: (id: string) => void;
  confirm: ConfirmRequest | null;
  askConfirm: (c: ConfirmRequest | null) => void;
  run: <T>(fn: () => Promise<T>, success?: string) => Promise<T | undefined>;
  money: (cents: number) => string;
  signOut: () => void;
}

const Ctx = createContext<App | null>(null);

export function AppProvider({ me: initialMe, onSignOut, children }: { me: Me; onSignOut: () => void; children: ReactNode }) {
  const [me, setMe] = useState(initialMe);
  const [board, setBoard] = useState<Board>(EMPTY);
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirm, askConfirm] = useState<ConfirmRequest | null>(null);

  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (message: string, opts: Omit<Toast, "id" | "message"> = {}) => {
      const id = uid();
      setToasts((t) => [...t.slice(-2), { id, message, ...opts }]);
      setTimeout(() => dismissToast(id), opts.duration || 5200);
    },
    [dismissToast],
  );

  const refresh = useCallback(async () => {
    setBoard(await api<Board>("GET", "/board"));
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    // Fire "overdue" automations once, then load the board.
    api<{ fired: number }>("POST", "/automations/check-overdue")
      .then((r) => r.fired && toast(`${r.fired} automation${r.fired === 1 ? "" : "s"} ran on overdue tasks.`))
      .catch(() => undefined)
      .finally(() => refresh().catch(() => toast("Couldn't load your board. Is the FlowPilot server running?", { tone: "warn" })));
  }, [refresh, toast]);

  const run = useCallback(
    async <T,>(fn: () => Promise<T>, success?: string) => {
      try {
        const out = await fn();
        if (success) toast(success);
        await refresh();
        return out;
      } catch (err) {
        toast((err as ApiError).message, { tone: "warn" });
        await refresh().catch(() => undefined);
        return undefined;
      }
    },
    [refresh, toast],
  );

  const currency = me.workspace?.currency ?? "LKR";
  const money = useCallback(
    (cents: number) => new Intl.NumberFormat("en-LK", { style: "currency", currency, maximumFractionDigits: 2 }).format(cents / 100),
    [currency],
  );

  const value: App = {
    me,
    setMe,
    board,
    setTasks: (fn) => setBoard((b) => ({ ...b, tasks: fn(b.tasks) })),
    refresh,
    version,
    toast,
    toasts,
    dismissToast,
    confirm,
    askConfirm,
    run,
    money,
    signOut: onSignOut,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside <AppProvider>");
  return v;
}

export function useData<T>(path: string | null) {
  const { version } = useApp();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    setLoading(true);
    api<T>("GET", path)
      .then((d) => {
        if (alive) {
          setData(d);
          setError(null);
        }
      })
      .catch((e: ApiError) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [path, version, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1) };
}
