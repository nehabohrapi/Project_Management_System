import axios from "axios";
import { useEffect, useState } from "react";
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
    if (location.hash === "#recent-tasks" && data) {
      document
        .getElementById("recent-tasks")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [data, location.hash]);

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
          className="mb-8 flex items-center justify-between gap-4"
          id="overview"
        >
          <div>
            <p className="text-sm font-medium text-indigo-600">Workspace</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              Dashboard
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Here&apos;s what&apos;s happening with your projects.
            </p>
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
    </div>
  );
}

export default Dashboard;
