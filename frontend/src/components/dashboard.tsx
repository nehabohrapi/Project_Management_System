import axios from "axios";
import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth-state";
import { api, type ApiResponse } from "../lib/api";
import WorkspaceSidebar from "./workspace-sidebar";

type TaskStatus = "Todo" | "In Progress" | "Completed";
type TaskPriority = "Low" | "Medium" | "High";

interface DashboardTask {
  id: number;
  project_id: number;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
}

interface DashboardData {
  user: {
    id: number;
    name: string;
    email: string;
    created_at: string;
  };
  project_count: number;
  task_summary: {
    total: number;
    todo: number;
    in_progress: number;
    completed: number;
  };
  recent_tasks: DashboardTask[];
  assigned_tasks: DashboardTask[];
}

interface DashboardProject {
  id: number;
  name: string;
  description: string | null;
  member_count: number;
  task_count: number;
}

interface DashboardProjectPage {
  items: DashboardProject[];
  pagination: {
    total: number;
  };
}

interface CreatedProject {
  name: string;
}

interface ApiError {
  message?: string;
}

const statusStyles: Record<TaskStatus, string> = {
  Todo: "bg-slate-100 text-slate-700",
  "In Progress": "bg-blue-100 text-blue-700",
  Completed: "bg-emerald-100 text-emerald-700",
};

const priorityStyles: Record<TaskPriority, string> = {
  Low: "text-slate-500",
  Medium: "text-amber-600",
  High: "text-rose-600",
};

function getErrorMessage(error: unknown) {
  if (axios.isAxiosError<ApiError>(error)) {
    return (
      error.response?.data.message ??
      (error.response
        ? "Could not load dashboard data."
        : "Could not connect to the server. Check that the backend is running.")
    );
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "An unexpected error occurred.";
}

function formatDueDate(value: string | null) {
  if (!value) {
    return "No due date";
  }
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function Dashboard() {
  const { session, signOut } = useAuth();
  const location = useLocation();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [projectSearchInput, setProjectSearchInput] = useState("");
  const [projectSearch, setProjectSearch] = useState<string | null>(null);
  const [projectResults, setProjectResults] = useState<DashboardProject[]>([]);
  const [projectResultTotal, setProjectResultTotal] = useState(0);
  const [isSearchingProjects, setIsSearchingProjects] = useState(false);
  const [projectSearchError, setProjectSearchError] = useState("");
  const [projectSearchRetry, setProjectSearchRetry] = useState(0);
  const [isCreateFormOpen, setIsCreateFormOpen] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [createProjectError, setCreateProjectError] = useState("");
  const [notice, setNotice] = useState("");
  const accessToken = session?.access_token;

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    let isCurrent = true;

    const loadDashboard = async () => {
      try {
        const response = await api.get<ApiResponse<DashboardData>>(
          "/api/dashboard",
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          },
        );
        if (isCurrent) {
          setData(response.data.data);
        }
      } catch (requestError: unknown) {
        if (isCurrent) {
          setError(getErrorMessage(requestError));
        }
      } finally {
        if (isCurrent) {
          setIsLoading(false);
        }
      }
    };

    void loadDashboard();

    return () => {
      isCurrent = false;
    };
  }, [accessToken, retry]);

  useEffect(() => {
    if (!accessToken || projectSearch === null) {
      return;
    }

    let isCurrent = true;
    const searchProjects = async () => {
      setIsSearchingProjects(true);
      setProjectSearchError("");

      try {
        const response = await api.get<ApiResponse<DashboardProjectPage>>(
          "/api/projects",
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            params: { page: 1, limit: 6, search: projectSearch },
          },
        );
        if (isCurrent) {
          setProjectResults(response.data.data.items);
          setProjectResultTotal(response.data.data.pagination.total);
        }
      } catch (requestError: unknown) {
        if (isCurrent) {
          setProjectSearchError(getErrorMessage(requestError));
        }
      } finally {
        if (isCurrent) {
          setIsSearchingProjects(false);
        }
      }
    };

    void searchProjects();

    return () => {
      isCurrent = false;
    };
  }, [accessToken, projectSearch, projectSearchRetry]);

  useEffect(() => {
    if (location.hash === "#recent-tasks" && data) {
      document
        .getElementById("recent-tasks")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [data, location.hash]);

  useEffect(() => {
    if (!notice) {
      return;
    }

    const timeoutId = window.setTimeout(() => setNotice(""), 3000);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);

  const handleProjectSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = projectSearchInput.trim();
    setProjectSearchError("");
    setProjectResults([]);
    setProjectResultTotal(0);
    setProjectSearchRetry((attempt) => attempt + 1);
    setProjectSearch(query || null);
  };

  const handleCreateProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateProjectError("");
    setNotice("");
    setIsCreatingProject(true);

    try {
      const response = await api.post<ApiResponse<CreatedProject>>(
        "/api/projects",
        {
          name: projectName.trim(),
          description: projectDescription.trim() || null,
        },
        {
          headers: { Authorization: `Bearer ${session?.access_token}` },
        },
      );
      const createdName = response.data.data.name;
      setNotice(`Project created: ${createdName}`);
      setProjectName("");
      setProjectDescription("");
      setIsCreateFormOpen(false);
      setProjectSearchInput("");
      setProjectResults([]);
      setProjectResultTotal(0);
      setProjectSearch(null);
      setData((currentData) =>
        currentData
          ? {
              ...currentData,
              project_count: currentData.project_count + 1,
            }
          : currentData,
      );
    } catch (requestError: unknown) {
      setCreateProjectError(getErrorMessage(requestError));
    } finally {
      setIsCreatingProject(false);
    }
  };

  if (!session) {
    return <Navigate replace to="/login" />;
  }

  const completedPercentage =
    data && data.task_summary.total > 0
      ? Math.round(
          (data.task_summary.completed / data.task_summary.total) * 100,
        )
      : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 md:flex">
      <WorkspaceSidebar
        activeItem="dashboard"
        onSignOut={signOut}
        user={session.user}
      />

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
        <header
          className="mb-6 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between"
          id="overview"
        >
          <div>
            <p className="text-sm font-medium text-indigo-600"></p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              Welcome
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Here&apos;s what&apos;s happening with your projects.
            </p>
          </div>
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center lg:w-auto">
            <form
              className="flex w-full gap-2 sm:w-80"
              onSubmit={handleProjectSearch}
            >
              <label className="sr-only" htmlFor="dashboard-project-search">
                Search projects by name
              </label>
              <div className="relative min-w-0 flex-1">
                <svg
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.8"
                  viewBox="0 0 24 24"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m16 16 4 4" />
                </svg>
                <input
                  className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  id="dashboard-project-search"
                  maxLength={150}
                  onChange={(event) => setProjectSearchInput(event.target.value)}
                  placeholder="Search projects..."
                  type="search"
                  value={projectSearchInput}
                />
              </div>
              <button
                className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                type="submit"
              >
                Search
              </button>
            </form>
            <button
              aria-expanded={isCreateFormOpen}
              aria-haspopup="dialog"
              className="whitespace-nowrap rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
              onClick={() => {
                setIsCreateFormOpen(true);
                setCreateProjectError("");
              }}
              type="button"
            >
              Create project
            </button>
            <button
              className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              onClick={signOut}
              type="button"
            >
              Sign out
            </button>
          </div>
        </header>

        {isLoading && (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
            Loading your dashboard...
          </p>
        )}

        {error && (
          <div
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
            role="alert"
          >
            <span>{error}</span>
            <button
              className="font-semibold underline underline-offset-2"
              onClick={() => {
                setError("");
                setIsLoading(true);
                setRetry((attempt) => attempt + 1);
              }}
              type="button"
            >
              Try again
            </button>
          </div>
        )}

        {(projectSearchError || projectSearch !== null) && (
          <section
            aria-label="Project search results"
            className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            {projectSearchError && (
              <div
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
                role="alert"
              >
                <span>{projectSearchError}</span>
                <button
                  className="font-semibold underline underline-offset-2"
                  onClick={() =>
                    setProjectSearchRetry((attempt) => attempt + 1)
                  }
                  type="button"
                >
                  Try again
                </button>
              </div>
            )}

            {projectSearch !== null && (
              <div aria-live="polite">
                <h3 className="mb-3 text-sm font-semibold text-slate-700">
                  Search results for &ldquo;{projectSearch}&rdquo;
                </h3>
                {isSearchingProjects ? (
                  <p className="text-sm text-slate-500">
                    Searching projects...
                  </p>
                ) : projectSearchError ? null : projectResults.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No projects match that name.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                    {projectResults.map((project) => (
                      <li
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                        key={project.id}
                      >
                        <div className="min-w-0">
                          <Link
                            className="font-medium text-indigo-700 hover:underline"
                            to={`/projects/${project.id}`}
                          >
                            {project.name}
                          </Link>
                          <p className="mt-1 truncate text-sm text-slate-500">
                            {project.description || "No description provided."}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs text-slate-500">
                          {project.task_count} tasks · {project.member_count}{" "}
                          members
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {!isSearchingProjects &&
                  !projectSearchError &&
                  projectResultTotal > projectResults.length && (
                    <Link
                      className="mt-3 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-700"
                      to="/projects"
                    >
                      Browse all projects
                    </Link>
                  )}
              </div>
            )}
          </section>
        )}

        {notice && (
          <div
            className="fixed right-4 top-4 z-[60] rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-lg"
            role="status"
          >
            {notice}
          </div>
        )}

        {data && (
          <div className="space-y-6">
            <section
              aria-label="Project statistics"
              className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
            >
              <article
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                id="projects"
              >
                <p className="text-sm font-medium text-slate-500">
                  My projects
                </p>
                <p className="mt-3 text-3xl font-bold">{data.project_count}</p>
                <p className="mt-2 text-xs text-slate-500">
                  Projects you belong to
                </p>
              </article>
              <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">Total tasks</p>
                <p className="mt-3 text-3xl font-bold">
                  {data.task_summary.total}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Across your projects
                </p>
              </article>
              <article className="rounded-2xl border border-blue-100 bg-blue-50 p-5">
                <p className="text-sm font-medium text-blue-700">In progress</p>
                <p className="mt-3 text-3xl font-bold text-blue-900">
                  {data.task_summary.in_progress}
                </p>
                <p className="mt-2 text-xs text-blue-700">
                  Tasks being worked on
                </p>
              </article>
              <article className="rounded-2xl border border-emerald-100 bg-emerald-50 p-5">
                <p className="text-sm font-medium text-emerald-700">
                  Completed
                </p>
                <p className="mt-3 text-3xl font-bold text-emerald-900">
                  {data.task_summary.completed}
                </p>
                <p className="mt-2 text-xs text-emerald-700">
                  Tasks finished
                </p>
              </article>
            </section>

            <section
              aria-labelledby="assigned-tasks-heading"
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
              id="assigned-tasks"
            >
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
                <div>
                  <h2
                    className="font-semibold"
                    id="assigned-tasks-heading"
                  >
                    Assigned to you
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Tasks assigned directly to your account
                  </p>
                </div>
                <Link
                  className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
                  to="/tasks?assigned=me"
                >
                  View all assigned tasks
                </Link>
              </header>
              {data.assigned_tasks.length === 0 ? (
                <p className="px-6 py-8 text-center text-sm text-slate-500">
                  No tasks are currently assigned to you.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.assigned_tasks.map((task) => (
                    <li
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6"
                      key={task.id}
                    >
                      <div>
                        <Link
                          className="font-medium text-indigo-700 hover:underline"
                          to={`/tasks/${task.id}`}
                        >
                          {task.title}
                        </Link>
                        <p className="mt-1 text-xs text-slate-500">
                          Project #{task.project_id}
                        </p>
                      </div>
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[task.status]}`}
                      >
                        {task.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.8fr)]">
              <div
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                id="recent-tasks"
              >
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
                  <div>
                    <h2 className="font-semibold">Recent tasks</h2>
                    <p className="mt-1 text-sm text-slate-500">
                      The latest activity across your projects
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                    {data.recent_tasks.length} tasks
                  </span>
                </div>

                {data.recent_tasks.length === 0 ? (
                  <p className="px-6 py-10 text-center text-sm text-slate-500">
                    No tasks yet. Tasks assigned to your projects will appear
                    here.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-6 py-3 font-semibold">Task</th>
                          <th className="px-4 py-3 font-semibold">Priority</th>
                          <th className="px-4 py-3 font-semibold">Due date</th>
                          <th className="px-6 py-3 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.recent_tasks.map((task) => (
                          <tr key={task.id} className="hover:bg-slate-50">
                            <td className="px-6 py-4">
                              <Link
                                className="font-medium text-indigo-700 hover:underline"
                                to={`/tasks/${task.id}`}
                              >
                                {task.title}
                              </Link>
                              <p className="mt-1 text-xs text-slate-500">
                                Project #{task.project_id}
                              </p>
                            </td>
                            <td
                              className={`px-4 py-4 font-medium ${priorityStyles[task.priority]}`}
                            >
                              {task.priority}
                            </td>
                            <td className="px-4 py-4 text-slate-600">
                              {formatDueDate(task.due_date)}
                            </td>
                            <td className="px-6 py-4">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[task.status]}`}
                              >
                                {task.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <h2 className="font-semibold">Task progress</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Completion across all your tasks
                </p>
                <div className="mt-6 flex items-end justify-between">
                  <span className="text-3xl font-bold">
                    {completedPercentage}%
                  </span>
                  <span className="pb-1 text-sm text-slate-500">
                    {data.task_summary.completed} of {data.task_summary.total}
                  </span>
                </div>
                <div
                  aria-label={`${completedPercentage}% of tasks completed`}
                  className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100"
                  role="img"
                >
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all"
                    style={{ width: `${completedPercentage}%` }}
                  />
                </div>
                <div className="mt-6 space-y-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-slate-600">
                      <span className="h-2 w-2 rounded-full bg-slate-400" />
                      To do
                    </span>
                    <span className="font-semibold">
                      {data.task_summary.todo}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-slate-600">
                      <span className="h-2 w-2 rounded-full bg-blue-500" />
                      In progress
                    </span>
                    <span className="font-semibold">
                      {data.task_summary.in_progress}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-slate-600">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      Completed
                    </span>
                    <span className="font-semibold">
                      {data.task_summary.completed}
                    </span>
                  </div>
                </div>
              </aside>
            </section>
          </div>
        )}

      </main>
      {isCreateFormOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isCreatingProject) {
              setIsCreateFormOpen(false);
              setCreateProjectError("");
            }
          }}
        >
          <section
            aria-labelledby="dashboard-create-project-title"
            aria-modal="true"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
            role="dialog"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2
                  className="text-xl font-bold"
                  id="dashboard-create-project-title"
                >
                  Create a project
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Add a project to organize your team&apos;s work.
                </p>
              </div>
              <button
                aria-label="Close create project form"
                className="rounded-lg px-2 py-1 text-lg text-slate-500 hover:bg-slate-100"
                disabled={isCreatingProject}
                onClick={() => {
                  setIsCreateFormOpen(false);
                  setCreateProjectError("");
                }}
                type="button"
              >
                x
              </button>
            </div>
            <form
              id="dashboard-create-project"
              onSubmit={handleCreateProject}
            >
              <div className="grid gap-4">
                <div>
                  <label
                    className="mb-2 block text-sm font-medium text-slate-700"
                    htmlFor="dashboard-project-name"
                  >
                    Project name
                  </label>
                  <input
                    autoFocus
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    id="dashboard-project-name"
                    maxLength={150}
                    onChange={(event) => setProjectName(event.target.value)}
                    placeholder="e.g. Website redesign"
                    required
                    value={projectName}
                  />
                </div>
                <div>
                  <label
                    className="mb-2 block text-sm font-medium text-slate-700"
                    htmlFor="dashboard-project-description"
                  >
                    Description <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <textarea
                    className="min-h-24 w-full resize-y rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    id="dashboard-project-description"
                    onChange={(event) =>
                      setProjectDescription(event.target.value)
                    }
                    placeholder="What is this project about?"
                    rows={3}
                    value={projectDescription}
                  />
                </div>
              </div>
              {createProjectError && (
                <p className="mt-4 text-sm text-rose-700" role="alert">
                  {createProjectError}
                </p>
              )}
              <div className="mt-6 flex justify-end gap-3">
                <button
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  disabled={isCreatingProject}
                  onClick={() => {
                    setIsCreateFormOpen(false);
                    setCreateProjectError("");
                  }}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isCreatingProject}
                  type="submit"
                >
                  {isCreatingProject ? "Creating..." : "Create project"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

export default Dashboard;
