import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { version } from "../../package.json";
import { usePreferences } from "../app/preferences";
import type { UserProfile } from "../features/profile/types";

const sections = [
  { page: "home", icon: "home" },
  { page: "inspections", icon: "assignment" },
  { page: "contacts", icon: "contacts" },
  { page: "agentChat", icon: "chat" },
  { page: "settings", icon: "settings" },
] as const;

export type Page = typeof sections[number]["page"] | "profile";

interface SidebarProps {
  user: UserProfile;
  page: Page;
  signOutBusy: boolean;
  onNavigate: (page: Page) => void;
  onSignOut: () => void;
}

const sidebarButton = "flex min-h-11 w-full items-center gap-3 rounded-lg border border-transparent px-3 py-2 text-left text-sm font-semibold text-muted hover:bg-subtle aria-[current=page]:border-line aria-[current=page]:bg-accent-soft aria-[current=page]:text-ink";

export function Brand() {
  return (
    <div className="flex items-center gap-3">
      <div className="size-10 shrink-0 overflow-hidden rounded-xl border border-line bg-white">
        <img alt="" className="size-full scale-125" height="40" src="/somai-logo.png" width="40" />
      </div>
      <p className="font-bold tracking-wide">SOMAI</p>
    </div>
  );
}

function Sidebar({ user, page, signOutBusy, onNavigate, onSignOut }: SidebarProps) {
  const { t } = usePreferences();
  const name = [user.first_name, user.last_name].filter(Boolean).join(" ");
  const initials = [user.first_name, user.last_name].filter(Boolean).map((part) => Array.from(part)[0]).join("");

  return (
    <>
      <nav aria-label={t("mainNavigation")} className="space-y-1">
        {sections.map((section) => (
          <button
            aria-current={page === section.page ? "page" : undefined}
            className={sidebarButton}
            key={section.page}
            onClick={() => onNavigate(section.page)}
            type="button"
          >
            <span className="material-icons app-icon" aria-hidden="true">{section.icon}</span>
            {t(section.page)}
          </button>
        ))}
      </nav>
      <div className="mt-auto space-y-2 border-t border-line pt-4">
        <p className="px-3 text-xs text-muted">{t("webVersion")} · v{version}</p>
        <button
          aria-current={page === "profile" ? "page" : undefined}
          aria-label={t("profile")}
          className={sidebarButton}
          onClick={() => onNavigate("profile")}
          type="button"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft font-bold text-accent uppercase" aria-hidden="true">
            {initials || <span className="material-icons app-icon">person</span>}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-ink">{name || t("profile")}</span>
            <span className="block truncate text-xs font-normal">{user.email}</span>
          </span>
        </button>
        <button className={sidebarButton} disabled={signOutBusy} onClick={onSignOut} type="button">
          <span className="material-icons app-icon" aria-hidden="true">logout</span>
          {t("signOut")}
        </button>
      </div>
    </>
  );
}

export function AppLayout({ children, ...sidebar }: SidebarProps & { children: ReactNode }) {
  const { t } = usePreferences();
  const menu = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 48rem)");
    function closeMenuOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) menu.current?.close();
    }
    desktop.addEventListener("change", closeMenuOnDesktop);
    return () => desktop.removeEventListener("change", closeMenuOnDesktop);
  }, []);

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-5 overflow-y-auto border-r border-line bg-surface p-4 md:flex">
        <Brand />
        <Sidebar {...sidebar} />
      </aside>
      <div className="min-w-0">
        <header className="flex items-center justify-between gap-2 border-b border-line bg-surface px-4 py-3 md:hidden">
          <Brand />
          <button
            aria-label={t("openMenu")}
            aria-haspopup="dialog"
            className="button px-2"
            onClick={() => menu.current?.showModal()}
            type="button"
          >
            <span className="material-icons app-icon" aria-hidden="true">menu</span>
          </button>
        </header>
        <dialog
          aria-label={t("mainNavigation")}
          className="fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[min(19rem,90vw)] max-w-none bg-surface text-ink backdrop:bg-black/55 md:hidden"
          ref={menu}
        >
          <div className="flex min-h-full flex-col gap-5 p-4">
            <div className="flex items-center justify-between gap-2">
              <Brand />
              <form method="dialog">
                <button aria-label={t("close")} className="button px-2" type="submit">
                  <span className="material-icons app-icon" aria-hidden="true">close</span>
                </button>
              </form>
            </div>
            <Sidebar
              {...sidebar}
              onNavigate={(page) => {
                menu.current?.close();
                sidebar.onNavigate(page);
              }}
              onSignOut={() => {
                menu.current?.close();
                sidebar.onSignOut();
              }}
            />
          </div>
        </dialog>
        <main className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
