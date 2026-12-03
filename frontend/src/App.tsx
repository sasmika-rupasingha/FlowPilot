import { useEffect, useState, type ComponentType } from "react";
import type { Event, Me, PageId } from "./api/types";
import { ApiError, api } from "./api/client";
import { Avatar, ConfirmHost, Icon, MobileNav, Panel, Sidebar, Skeleton, Toasts, useHashRoute, type NavItem } from "./ui";
import { AppProvider, useApp, useData } from "./state";
import { Empty, Mark } from "./components/art";
import { SignIn } from "./pages/SignIn";
import { BoardPage } from "./pages/Board";
import { TimePage } from "./pages/Time";
import { WorkloadPage } from "./pages/Workload";
import { InvoicesPage } from "./pages/Invoices";
import { AutomationsPage } from "./pages/Automations";
import { TeamPage } from "./pages/Team";

const NAV: NavItem<PageId>[] = [
  { id: "board", label: "Board", short: "Board", icon: "board" },
  { id: "time", label: "Time", short: "Time", icon: "timer" },
  { id: "workload", label: "Workload", short: "Load", icon: "chart" },
  { id: "invoices", label: "Invoices", short: "Invoices", icon: "note" },
  { id: "automations", label: "Automations", short: "Rules", icon: "bolt" },
  { id: "team", label: "Team & clients", short: "Team", icon: "people", desktopOnly: true },
];

const PAGES: Record<PageId, ComponentType> = {
  board: BoardPage,
  time: TimePage,
  workload: WorkloadPage,
  invoices: InvoicesPage,
  automations: AutomationsPage,
  team: TeamPage,
};

const KIND_ICON = { activity: "check", automation: "bolt", notify: "bell" } as const;

function Feed({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { run } = useApp();
  const { data } = useData<Event[]>(open ? "/events" : null);
  return (
    <Panel
      open={open}
      onClose={onClose}
      eyebrow="Activity"
      title="What happened"
      footer={
        <button type="button" className="btn btn--quiet" onClick={() => run(() => api("POST", "/events/read"))}>
          Mark all as read
        </button>
      }
    >
      {!data?.length ? (
        <Empty title="Nothing yet">Changes, automation runs and notifications appear here.</Empty>
      ) : (
        <ol className="feed">
          {data.map((e) => (
            <li key={e.id} className={`feed__item feed__item--${e.kind} ${e.read ? "" : "is-new"}`}>
              <Icon name={KIND_ICON[e.kind]} size={16} />
              <p>{e.text}</p>
              <time dateTime={e.at}>{new Date(e.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function Shell() {
  const [page] = useHashRoute(NAV.map((n) => n.id));
  const { me, board, toasts, dismissToast, confirm, askConfirm } = useApp();
  const [feed, setFeed] = useState(false);
  const Page = PAGES[page];
  return (
    <div className="app">
      <button type="button" className="skip" onClick={() => document.getElementById("main-content")?.focus()}>
        Skip to content
      </button>
      <Sidebar
        items={NAV}
        page={page}
        brand={
          <>
            <Mark className="brand__mark" />
            <span className="brand__name">FlowPilot</span>
          </>
        }
        tagline={
          <>
            {me.workspace?.name}
            <br />
            <small>{board.people.length} people</small>
          </>
        }
      />
      <div className="app__col">
        <header className="topbar">
          <div className="topbar__date">
            <span className="topbar__wd">{me.workspace?.name}</span>
            <span className="topbar__d">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</span>
          </div>
          <a href="#board" className="topbar__brand">
            <Mark className="brand__mark" />
            FlowPilot
          </a>
          <div className="topbar__right">
            <button type="button" className="icon-btn bell" onClick={() => setFeed(true)} aria-label={board.unread ? `Activity, ${board.unread} new` : "Activity"}>
              <Icon name="bell" size={22} />
              {board.unread > 0 && (
                <span className="bell__badge" aria-hidden="true">
                  {board.unread}
                </span>
              )}
            </button>
            <a href="#team" className="me" aria-label="Team and settings">
              <Avatar person={{ name: me.name }} size="sm" />
              <span className="me__name">{me.first}</span>
            </a>
          </div>
        </header>
        <main id="main-content" className="main" tabIndex={-1}>
          <div key={page} className="enter">
            <Page />
          </div>
        </main>
      </div>
      <MobileNav items={NAV} page={page} />
      <Feed open={feed} onClose={() => setFeed(false)} />
      <ConfirmHost request={confirm} onClose={() => askConfirm(null)} />
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

type Boot = { stage: "checking" } | { stage: "signin"; offline: boolean } | { stage: "ready"; me: Me };

export function App() {
  const [boot, setBoot] = useState<Boot>({ stage: "checking" });
  useEffect(() => {
    api<Me>("GET", "/auth/me")
      .then((me) => setBoot({ stage: "ready", me }))
      .catch((err: ApiError) => setBoot({ stage: "signin", offline: err.status === 0 || err.status >= 500 }));
  }, []);
  if (boot.stage === "checking") return <Skeleton label="Opening FlowPilot" />;
  if (boot.stage === "signin") return <SignIn offline={boot.offline} onSignedIn={(me) => setBoot({ stage: "ready", me })} />;
  return (
    <AppProvider key={boot.me.id} me={boot.me} onSignOut={() => api("POST", "/auth/logout").finally(() => setBoot({ stage: "signin", offline: false }))}>
      <Shell />
    </AppProvider>
  );
}
