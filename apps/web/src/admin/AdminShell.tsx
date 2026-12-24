import { can, COPY, freshnessLabel, type PermissionKey } from "@mmi/shared";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type SVGProps } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { db, type PrintOnce, type SnapshotMeta, type StaffProfile } from "../lib/db";
import { formatSnapshotTime } from "../lib/format";
import { printWithMode } from "../lib/print";
import { supabase } from "../lib/supabase";
import { refreshSnapshot, replayQueue } from "../lib/sync";
import { ConfirmDangerDialog } from "../ui/Dialog";
import { PrintSheet } from "../ui/PrintSheet";
import { StaffCodeShare } from "../ui/StaffCodeShare";

type StaffAccess = {
  profile: StaffProfile | null;
  can: (key: PermissionKey) => boolean;
};

const StaffContext = createContext<StaffAccess>({
  profile: null,
  can: () => false,
});

export function useStaff() {
  return useContext(StaffContext);
}

export function ForbiddenNotice() {
  return (
    <section className="stack">
      <h1>{COPY.forbidden}</h1>
    </section>
  );
}

export function RequireKey({
  permission,
  children,
}: {
  permission: PermissionKey | readonly PermissionKey[];
  children: ReactNode;
}) {
  const { can: allow } = useStaff();
  const keys = Array.isArray(permission) ? permission : [permission];
  if (!keys.some((key) => allow(key))) return <ForbiddenNotice />;
  return children;
}

const NARROW_QUERY = "(max-width: 720px)";
const SIDEBAR_KEY = "mmi-sidebar-collapsed";

function readCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "1";
  } catch {
    return false;
  }
}

function storeCollapsed(value: boolean) {
  try {
    localStorage.setItem(SIDEBAR_KEY, value ? "1" : "0");
  } catch {
    /* the rail still toggles for this visit */
  }
}

function useNarrowScreen() {
  const [narrow, setNarrow] = useState(() =>
    typeof window.matchMedia === "function" ? window.matchMedia(NARROW_QUERY).matches : false,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(NARROW_QUERY);
    const apply = () => setNarrow(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  return narrow;
}

export function AdminShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const narrow = useNarrowScreen();
  const [meta, setMeta] = useState<SnapshotMeta | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [blocked, setBlocked] = useState(0);
  const [prints, setPrints] = useState<PrintOnce[]>([]);
  const [ready, setReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [discardOnExit, setDiscardOnExit] = useState(false);
  const [barHeight, setBarHeight] = useState(0);
  const barRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuWasOpen = useRef(false);

  async function reloadMeta() {
    const [snapshot, pending, attention, storedCodes] = await Promise.all([
      db.meta.get("snapshot"),
      db.outbox.where("status").anyOf("pending", "sending").count(),
      db.outbox.where("status").equals("needs_attention").count(),
      db.printOnce.toArray(),
    ]);
    const here = pathname;
    const readyToPrint: PrintOnce[] = [];
    for (const row of storedCodes) {
      if (!row.path) {
        const stamped = { ...row, path: here };
        await db.printOnce.put(stamped);
        readyToPrint.push(stamped);
      } else if (row.path === here) {
        readyToPrint.push(row);
      } else {
        await db.printOnce.delete(row.idempotencyKey);
      }
    }
    setMeta(snapshot ?? null);
    setWaiting(pending);
    setBlocked(attention);
    setPrints(readyToPrint);
  }

  useEffect(() => {
    let cancel = false;
    async function boot() {
      const session = supabase ? (await supabase.auth.getSession()).data.session : null;
      const snapshot = await db.meta.get("snapshot");
      if (!session && !snapshot?.profile) {
        navigate("/admin/entrar");
        return;
      }
      if (!cancel) {
        await reloadMeta();
        setReady(true);
      }
      if (session && navigator.onLine) {
        await replayQueue().catch(() => undefined);
        if (!cancel) await reloadMeta();
      }
    }
    void boot();
    const onOnline = () => {
      void replayQueue().finally(reloadMeta);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("mmi-desk", onOnline);
    return () => {
      cancel = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("mmi-desk", onOnline);
    };
  }, [navigate]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!narrow) setMenuOpen(false);
  }, [narrow]);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!narrow || !bar) {
      setBarHeight(0);
      return;
    }
    const apply = () => setBarHeight(bar.getBoundingClientRect().height);
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [narrow, ready]);

  useEffect(() => {
    if (!narrow) {
      menuWasOpen.current = false;
      return;
    }
    if (menuOpen) {
      document.querySelector<HTMLElement>("#admin-nav a")?.focus();
    } else if (menuWasOpen.current) {
      toggleRef.current?.focus();
    }
    menuWasOpen.current = menuOpen;
  }, [menuOpen, narrow]);

  if (!ready) return <p className="admin-main">Cargando…</p>;

  const profile = meta?.profile ?? null;
  const allow = (key: PermissionKey) => can(profile, key);
  const when = meta?.downloadedAt ? formatSnapshotTime(meta.downloadedAt) : "sin copia todavía";
  const queued = waiting + blocked;
  const accountName = profile?.display_name ?? "Personal";
  const drawerHidden = narrow && !menuOpen;
  const rail = collapsed && !narrow;
  const shellClass = ["admin-shell", menuOpen ? "menu-open" : "", rail ? "is-collapsed" : ""].filter(Boolean).join(" ");

  function toggleRail() {
    setCollapsed((current) => {
      const next = !current;
      storeCollapsed(next);
      return next;
    });
  }

  async function refreshCopy() {
    if (!navigator.onLine) {
      setRefreshError(COPY.snapshotRefreshOffline);
      return;
    }
    setRefreshing(true);
    setRefreshError(null);
    try {
      await refreshSnapshot();
      window.dispatchEvent(new Event("mmi-desk"));
      await reloadMeta();
    } catch (error) {
      setRefreshError(error instanceof Error ? error.message : "No se pudo actualizar la copia.");
    } finally {
      setRefreshing(false);
    }
  }

  async function finishSignOut() {
    setDiscardOnExit(false);
    await supabase?.auth.signOut();
    await db.delete();
    navigate("/admin/entrar");
  }

  async function signOut() {
    const stored = await db.outbox.count();
    if (stored > 0) {
      setDiscardOnExit(true);
      return;
    }
    await finishSignOut();
  }

  return (
    <StaffContext.Provider value={{ profile, can: allow }}>
    <div
      className={shellClass}
      style={narrow && barHeight > 0 ? { ["--admin-bar-height" as string]: `${barHeight}px` } : undefined}
    >
      <header className="admin-bar no-print" ref={barRef}>
        <button
          ref={toggleRef}
          className="menu-toggle"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="admin-nav"
          aria-label={narrow && queued > 0 ? `${menuOpen ? "Cerrar" : "Menú"}, ${queued} pendientes` : undefined}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <NavIcon name={menuOpen ? "close" : "menu"} />
          {menuOpen ? "Cerrar" : "Menú"}
          {narrow && queued > 0 ? <span className="nav-count">{queued}</span> : null}
        </button>
        <div className="admin-status">
          <p className="status-copy rail-label">{meta?.downloadedAt ? freshnessLabel(when) : "Sin copia descargada"}</p>
          {narrow ? null : (
            <div className="admin-status-actions">
              <NavLink
                to="/admin/pendientes"
                title={rail ? "Pendientes" : undefined}
                className={({ isActive }) => (isActive ? "sidebar-button is-active" : "sidebar-button")}
              >
                <NavIcon name="pending" />
                <span className="rail-label">Pendientes</span>
                {queued > 0 ? <span className="nav-count">{queued}</span> : null}
              </NavLink>
              <button
                className="sidebar-button"
                type="button"
                title={rail ? "Actualizar" : undefined}
                onClick={() => void refreshCopy()}
                disabled={refreshing}
              >
                <NavIcon name="refresh" />
                <span className="rail-label">{refreshing ? "Actualizando…" : "Actualizar"}</span>
              </button>
            </div>
          )}
        </div>
      </header>
      <aside className="admin-drawer no-print" inert={drawerHidden ? true : undefined}>
        <button
          className="sidebar-collapse"
          type="button"
          aria-expanded={!rail}
          aria-controls="admin-nav"
          title={rail ? "Ampliar menú" : "Contraer menú"}
          onClick={toggleRail}
        >
          <NavIcon name={rail ? "expand" : "collapse"} />
          <span className="rail-label">{rail ? "Ampliar menú" : "Contraer menú"}</span>
        </button>
        <nav id="admin-nav" className="admin-nav" aria-label="Registro">
          {allow("patients.search") ? (
            <NavLink
              to="/admin"
              end
              title={rail ? "Buscar" : undefined}
              className={({ isActive }) => (isActive ? "nav-link is-active" : "nav-link")}
              onClick={() => setMenuOpen(false)}
            >
              <NavIcon name="search" />
              <span className="rail-label">Buscar</span>
            </NavLink>
          ) : null}
          {allow("patients.register") ? (
            <NavLink
              to="/admin/registrar"
              title={rail ? "Registrar" : undefined}
              className={({ isActive }) => (isActive ? "nav-link is-active" : "nav-link")}
              onClick={() => setMenuOpen(false)}
            >
              <NavIcon name="register" />
              <span className="rail-label">Registrar</span>
            </NavLink>
          ) : null}
          {allow("days.manage") || allow("capacity.manage") ? (
            <NavLink
              to="/admin/eventos"
              title={rail ? COPY.eventsNav : undefined}
              className={({ isActive }) => (isActive ? "nav-link is-active" : "nav-link")}
              onClick={() => setMenuOpen(false)}
            >
              <NavIcon name="days" />
              <span className="rail-label">{COPY.eventsNav}</span>
            </NavLink>
          ) : null}
          {profile?.is_super_admin ? (
            <NavLink
              to="/admin/permisos"
              title={rail ? "Permisos" : undefined}
              className={({ isActive }) => (isActive ? "nav-link is-active" : "nav-link")}
              onClick={() => setMenuOpen(false)}
            >
              <NavIcon name="permissions" />
              <span className="rail-label">Permisos</span>
            </NavLink>
          ) : null}
        </nav>
        {narrow ? (
          <div className="drawer-status">
            <NavLink
              to="/admin/pendientes"
              className={({ isActive }) => (isActive ? "sidebar-button is-active" : "sidebar-button")}
              onClick={() => setMenuOpen(false)}
            >
              <NavIcon name="pending" />
              <span className="rail-label">Pendientes</span>
              {queued > 0 ? <span className="nav-count">{queued}</span> : null}
            </NavLink>
            <button
              className="sidebar-button"
              type="button"
              onClick={() => {
                setMenuOpen(false);
                void refreshCopy();
              }}
              disabled={refreshing}
            >
              <NavIcon name="refresh" />
              <span className="rail-label">{refreshing ? "Actualizando…" : "Actualizar"}</span>
            </button>
          </div>
        ) : null}
        <div className="account">
          <p className="account-name rail-label">{accountName}</p>
          <button className="sidebar-button" type="button" title={rail ? "Salir" : undefined} onClick={() => void signOut()}>
            <NavIcon name="logout" />
            <span className="rail-label">Salir</span>
          </button>
        </div>
      </aside>
      {narrow && menuOpen ? (
        <button className="sidebar-backdrop no-print" type="button" aria-label="Cerrar menú" onClick={() => setMenuOpen(false)} />
      ) : null}
      <div className="admin-stage">
        {refreshError ? (
          <p className="notice notice-error no-print" role="alert">
            {refreshError}
          </p>
        ) : null}
        {blocked > 0 ? (
          <p className="banner no-print">
            Hay una acción que el servidor no aceptó. <NavLink to="/admin/pendientes">Revísela</NavLink>.
          </p>
        ) : null}
        {prints.map((item) =>
          item.purpose === "share" || !item.patientName ? (
            <StaffCodeShare
              key={item.idempotencyKey}
              code={item.secretCode}
              phone={item.phone}
              patientName={item.patientName}
              onDismiss={() => {
                void db.printOnce.delete(item.idempotencyKey).then(reloadMeta);
              }}
            />
          ) : (
            <PrintSheet
              key={item.idempotencyKey}
              variant="registration"
              patientName={item.patientName}
              cedula={item.cedula}
              serviceDate={item.serviceDate}
              secretCode={item.secretCode}
              listCode={item.listCode}
              actions={
                <>
                  <button className="primary" type="button" onClick={() => printWithMode("hoja")}>
                    Imprimir ahora
                  </button>
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => {
                      void db.printOnce.delete(item.idempotencyKey).then(reloadMeta);
                    }}
                  >
                    Ya imprimí, borrar código de este dispositivo
                  </button>
                </>
              }
            />
          ),
        )}
        <div className="admin-main">{children}</div>
      </div>
      {discardOnExit ? (
        <ConfirmDangerDialog
          title="Salir"
          body={COPY.discardQueueBody}
          checkboxLabel={COPY.confirmDiscardQueue}
          confirmLabel="Salir"
          onClose={() => setDiscardOnExit(false)}
          onConfirm={() => void finishSignOut()}
        />
      ) : null}
    </div>
    </StaffContext.Provider>
  );
}

function NavIcon({
  name,
}: {
  name: "search" | "register" | "days" | "permissions" | "pending" | "menu" | "close" | "refresh" | "logout" | "collapse" | "expand";
}) {
  const common: SVGProps<SVGSVGElement> = {
    className: "nav-icon",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };
  if (name === "search") {
    return (
      <svg {...common}>
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16.5 20 20.5" />
      </svg>
    );
  }
  if (name === "register") {
    return (
      <svg {...common}>
        <circle cx="10" cy="8" r="3" />
        <path d="M4.5 19.5c.6-3 2.7-4.5 5.5-4.5s4.9 1.5 5.5 4.5" />
        <path d="M18 8.5v5M15.5 11h5" />
      </svg>
    );
  }
  if (name === "days") {
    return (
      <svg {...common}>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M8 3.5v3M16 3.5v3M4 10h16" />
      </svg>
    );
  }
  if (name === "permissions") {
    return (
      <svg {...common}>
        <circle cx="8" cy="12" r="3" />
        <path d="M11 12h9l-2 2 2 2h-3" />
      </svg>
    );
  }
  if (name === "pending") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v4.5l3 2" />
      </svg>
    );
  }
  if (name === "refresh") {
    return (
      <svg {...common}>
        <path d="M20 12a8 8 0 1 1-2.2-5.5" />
        <path d="M20 4.5V9h-4.5" />
      </svg>
    );
  }
  if (name === "logout") {
    return (
      <svg {...common}>
        <path d="M10 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19H10" />
        <path d="M13 16l4-4-4-4" />
        <path d="M9 12h8" />
      </svg>
    );
  }
  if (name === "collapse") {
    return (
      <svg {...common}>
        <rect x="3.5" y="4" width="17" height="16" rx="2" />
        <path d="M9 4v16" />
        <path d="M14.5 9.5 12 12l2.5 2.5" />
      </svg>
    );
  }
  if (name === "expand") {
    return (
      <svg {...common}>
        <rect x="3.5" y="4" width="17" height="16" rx="2" />
        <path d="M9 4v16" />
        <path d="M12 9.5 14.5 12 12 14.5" />
      </svg>
    );
  }
  if (name === "close") {
    return (
      <svg {...common}>
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

export function useDeskData() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const onChange = () => setVersion((value) => value + 1);
    const timer = window.setInterval(onChange, 2000);
    window.addEventListener("mmi-desk", onChange);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("mmi-desk", onChange);
    };
  }, []);
  return version;
}
