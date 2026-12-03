import { Link } from "react-router-dom";

interface WorkspaceSidebarProps {
  activeItem: "dashboard" | "projects" | "tasks" | "team";
  user: {
    name: string;
    email: string;
  };
  onSignOut: () => void;
}

function SidebarIcon({
  kind,
}: {
  kind: "overview" | "projects" | "team" | "tasks";
}) {
  return (
    <svg
      aria-hidden="true"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      {kind === "overview" && (
        <>
          <rect height="7" rx="1.5" width="7" x="3" y="3" />
          <rect height="7" rx="1.5" width="7" x="14" y="3" />
          <rect height="7" rx="1.5" width="7" x="3" y="14" />
          <rect height="7" rx="1.5" width="7" x="14" y="14" />
        </>
      )}
      {kind === "projects" && (
        <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h5l2 2h8A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
      )}
      {kind === "team" && (
        <>
          <circle cx="9" cy="8" r="3" />
          <path d="M3.5 20a5.5 5.5 0 0 1 11 0" />
          <path d="M16 5.5a3 3 0 0 1 0 5.8" />
          <path d="M18 14a5 5 0 0 1 2.5 4.3" />
        </>
      )}
      {kind === "tasks" && (
        <>
          <path d="m4 7 1.5 1.5L8 6" />
          <path d="M11 7h9" />
          <path d="m4 13 1.5 1.5L8 12" />
          <path d="M11 13h9" />
          <path d="M4 19h4" />
          <path d="M11 19h9" />
        </>
      )}
    </svg>
  );
}

function getLinkClass(isActive: boolean) {
  return isActive
    ? "flex shrink-0 items-center gap-3 rounded-lg bg-indigo-50 px-3 py-2.5 text-sm font-semibold text-indigo-700"
    : "flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100";
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

function WorkspaceSidebar({
  activeItem,
  user,
  onSignOut,
}: WorkspaceSidebarProps) {
  return (
    <aside className="border-b border-slate-200 bg-white md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:border-b-0 md:border-r">
      <div className="flex items-center justify-between gap-3 px-5 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-lg font-bold text-white">
            P
          </div>
          <div>
            <p className="font-bold tracking-tight">Project Management</p>
            <p className="text-xs text-slate-500">Project workspace</p>
          </div>
        </div>
        <button
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 md:hidden"
          onClick={onSignOut}
          type="button"
        >
          Sign out
        </button>
      </div>

      <div className="px-5 pb-2 pt-4 text-xs font-semibold uppercase tracking-wider text-slate-400">
        Workspace
      </div>
      <nav
        aria-label="Workspace navigation"
        className="flex gap-2 overflow-x-auto px-3 pb-4 md:block md:space-y-1"
      >
        <Link
          aria-current={activeItem === "dashboard" ? "page" : undefined}
          className={getLinkClass(activeItem === "dashboard")}
          to="/dashboard"
        >
          <SidebarIcon kind="overview" />
          Overview
        </Link>
        <Link
          aria-current={activeItem === "projects" ? "page" : undefined}
          className={getLinkClass(activeItem === "projects")}
          to="/projects"
        >
          <SidebarIcon kind="projects" />
          Projects
        </Link>
        <Link
          aria-current={activeItem === "team" ? "page" : undefined}
          className={getLinkClass(activeItem === "team")}
          to="/team"
        >
          <SidebarIcon kind="team" />
          Team
        </Link>
        <Link
          aria-current={activeItem === "tasks" ? "page" : undefined}
          className={getLinkClass(activeItem === "tasks")}
          to="/tasks"
        >
          <SidebarIcon kind="tasks" />
          Tasks
        </Link>
      </nav>

      <div className="mt-auto hidden border-t border-slate-200 p-4 md:block">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
            {getInitials(user.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>
        </div>
        <button
          className="mt-4 w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          onClick={onSignOut}
          type="button"
        >
          Sign out
        </button>
      </div>
    </aside>
  );
}

export default WorkspaceSidebar;
