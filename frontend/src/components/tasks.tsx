import axios from "axios";
import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { api, type ApiResponse } from "../lib/api";
import { useAuth } from "../lib/auth-state";
import WorkspaceSidebar from "./workspace-sidebar";

type TaskStatus = "Todo" | "In Progress" | "Completed";
type TaskPriority = "Low" | "Medium" | "High";
type StatusFilter = "All" | TaskStatus;

interface Task {
  id: number;
  project_id: number;
  title: string;
  description: string | null;
  created_by: number;
  assignee_id: number | null;
  priority: TaskPriority;
  status: TaskStatus;
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

interface TaskPage {
  items: Task[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

interface ProjectOption {
  id: number;
  name: string;
  owner_id: number;
}

interface TaskAssigneeOption {
  user_id: number;
  name: string;
}

interface ProjectPage {
  items: ProjectOption[];
}

interface ApiError {
  message?: string;
  detail?: string;
}

const taskStatuses: TaskStatus[] = ["Todo", "In Progress", "Completed"];

const statusLabels: Record<TaskStatus, string> = {
  Todo: "To Do",
  "In Progress": "In Progress",
  Completed: "Completed",
};

const statusStyles: Record<TaskStatus, { badge: string; dot: string }> = {
  Todo: {
    badge: "bg-slate-100 text-slate-700",
    dot: "bg-indigo-600",
  },
  "In Progress": {
    badge: "bg-blue-100 text-blue-700",
    dot: "bg-blue-500",
  },
  Completed: {
    badge: "bg-emerald-100 text-emerald-700",
    dot: "bg-emerald-500",
  },
};

const priorityStyles: Record<TaskPriority, string> = {
  Low: "bg-emerald-100 text-emerald-800",
  Medium: "bg-amber-100 text-amber-800",
  High: "bg-rose-100 text-rose-800",
};

function getErrorMessage(error: unknown) {
  if (axios.isAxiosError<ApiError>(error)) {
    return (
      error.response?.data.message ??
      error.response?.data.detail ??
      (error.response
        ? "The request failed. Please try again."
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

function HighlightedText({
  text,
  query,
}: {
  text: string;
  query: string;
}): ReactNode {
  const normalizedQuery = query.trim();
  if (!normalizedQuery) {
    return text;
  }

  const escapedQuery = normalizedQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matchingText = normalizedQuery.toLocaleLowerCase();
  return text.split(new RegExp(`(${escapedQuery})`, "gi")).map((part, index) =>
    part.toLocaleLowerCase() === matchingText ? (
      <mark
        className="rounded-sm bg-amber-200 px-0.5 text-slate-900"
        key={`${index}-${part}`}
      >
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function TaskStat({
  icon,
  label,
  value,
}: {
  icon: "total" | "todo" | "progress" | "completed";
  label: string;
  value: number;
}) {
  const iconStyles = {
    total: "bg-violet-100 text-violet-600",
    todo: "bg-blue-100 text-blue-600",
    progress: "bg-amber-100 text-amber-600",
    completed: "bg-emerald-100 text-emerald-600",
  };

  return (
    <article className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-sm sm:px-5">
      <div
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${iconStyles[icon]}`}
      >
        <svg
          aria-hidden="true"
          className="h-6 w-6"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          viewBox="0 0 24 24"
        >
          {icon === "total" && (
            <>
              <rect height="17" rx="2" width="15" x="4.5" y="4" />
              <path d="M9 4V2.8h6V4M8 11l1.5 1.5L13 9M8 16h8" />
            </>
          )}
          {icon === "todo" && (
            <>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </>
          )}
          {icon === "progress" && (
            <>
              <circle cx="12" cy="12" r="9" />
              <path d="m10 8 6 4-6 4z" />
            </>
          )}
          {icon === "completed" && (
            <>
              <circle cx="12" cy="12" r="9" />
              <path d="m8 12 2.5 2.5L16 9" />
            </>
          )}
        </svg>
      </div>
      <div>
        <p className="text-2xl font-bold leading-none text-slate-900">{value}</p>
        <p className="mt-1 text-sm text-slate-500">{label}</p>
      </div>
    </article>
  );
}

function Tasks() {
  const { session, signOut } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const accessToken = session?.access_token;
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [taskSummary, setTaskSummary] = useState({
    total: 0,
    todo: 0,
    inProgress: 0,
    completed: 0,
  });
  const assignmentFilter =
    searchParams.get("assigned") === "me" ? "mine" : "all";
  const [activeStatus, setActiveStatus] = useState<StatusFilter>("All");
  const [searchTerm, setSearchTerm] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "All">(
    "All",
  );
  const [sortBy, setSortBy] = useState<"due_date" | "created_at">("due_date");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [projectsError, setProjectsError] = useState("");
  const [taskActionError, setTaskActionError] = useState("");
  const [reload, setReload] = useState(0);
  const [deletingTaskId, setDeletingTaskId] = useState<number | null>(null);
  const [isCreateFormOpen, setIsCreateFormOpen] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [assigneeProjectId, setAssigneeProjectId] = useState("");
  const [assigneeOptions, setAssigneeOptions] = useState<
    TaskAssigneeOption[]
  >([]);
  const [isLoadingAssignees, setIsLoadingAssignees] = useState(false);
  const [assigneeLoadError, setAssigneeLoadError] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("Medium");
  const [dueDate, setDueDate] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [createError, setCreateError] = useState("");

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    let isCurrent = true;
    const loadTasks = async () => {
      try {
        const headers = { Authorization: `Bearer ${accessToken}` };
        const dashboardResponse = await api.get<
          ApiResponse<{
            task_summary: {
              total: number;
              todo: number;
              in_progress: number;
              completed: number;
            };
          }>
        >("/api/dashboard", { headers });
        const firstPage = await api.get<ApiResponse<TaskPage>>("/api/tasks", {
          headers,
          params: { page: 1, limit: 100 },
        });

        const allTasks = [...firstPage.data.data.items];
        const totalPages = firstPage.data.data.pagination.total_pages;
        for (let page = 2; page <= totalPages; page += 1) {
          if (!isCurrent) {
            return;
          }
          const nextPage = await api.get<ApiResponse<TaskPage>>("/api/tasks", {
            headers,
            params: { page, limit: 100 },
          });
          allTasks.push(...nextPage.data.data.items);
        }

        if (isCurrent) {
          setTasks(allTasks);
          setTaskSummary({
            total: dashboardResponse.data.data.task_summary.total,
            todo: dashboardResponse.data.data.task_summary.todo,
            inProgress:
              dashboardResponse.data.data.task_summary.in_progress,
            completed: dashboardResponse.data.data.task_summary.completed,
          });
        }
      } catch (requestError: unknown) {
        if (isCurrent) {
          setLoadError(getErrorMessage(requestError));
        }
      } finally {
        if (isCurrent) {
          setIsLoading(false);
        }
      }
    };

    void loadTasks();
    return () => {
      isCurrent = false;
    };
  }, [accessToken, reload]);

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    let isCurrent = true;
    const loadProjects = async () => {
      try {
        const response = await api.get<ApiResponse<ProjectPage>>(
          "/api/projects",
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            params: { page: 1, limit: 100 },
          },
        );
        if (isCurrent) {
          setProjects(response.data.data.items);
          setProjectId((current) =>
            current || String(response.data.data.items[0]?.id ?? ""),
          );
        }
      } catch (requestError: unknown) {
        if (isCurrent) {
          setProjectsError(getErrorMessage(requestError));
        }
      }
    };

    void loadProjects();
    return () => {
      isCurrent = false;
    };
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken || !projectId || !isCreateFormOpen) {
      return;
    }

    let isCurrent = true;

    const loadAssigneeOptions = async () => {
      try {
        const response = await api.get<ApiResponse<TaskAssigneeOption[]>>(
          `/api/projects/${projectId}/assignees`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          },
        );
        if (isCurrent) {
          setAssigneeOptions(response.data.data);
          setAssigneeProjectId(projectId);
        }
      } catch (requestError: unknown) {
        if (isCurrent) {
          setAssigneeLoadError(getErrorMessage(requestError));
        }
      } finally {
        if (isCurrent) {
          setIsLoadingAssignees(false);
        }
      }
    };

    void loadAssigneeOptions();
    return () => {
      isCurrent = false;
    };
  }, [accessToken, isCreateFormOpen, projectId]);

  const filteredTasks = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLocaleLowerCase();
    const filtered = tasks.filter(
      (task) =>
        (assignmentFilter === "all" ||
          task.assignee_id === session?.user.id) &&
        (activeStatus === "All" || task.status === activeStatus) &&
        (priorityFilter === "All" || task.priority === priorityFilter) &&
        (!normalizedSearch ||
          task.title.toLocaleLowerCase().includes(normalizedSearch) ||
          task.description?.toLocaleLowerCase().includes(normalizedSearch)),
    );
    return filtered.sort((first, second) => {
      if (normalizedSearch) {
        const firstTitleMatch = first.title
          .toLocaleLowerCase()
          .includes(normalizedSearch);
        const secondTitleMatch = second.title
          .toLocaleLowerCase()
          .includes(normalizedSearch);
        if (firstTitleMatch !== secondTitleMatch) {
          return firstTitleMatch ? -1 : 1;
        }
      }
      if (sortBy === "created_at") {
        return (
          new Date(second.created_at).getTime() -
          new Date(first.created_at).getTime()
        );
      }
      if (!first.due_date) {
        return second.due_date ? 1 : 0;
      }
      if (!second.due_date) {
        return -1;
      }
      return first.due_date.localeCompare(second.due_date);
    });
  }, [
    activeStatus,
    assignmentFilter,
    priorityFilter,
    searchTerm,
    session?.user,
    sortBy,
    tasks,
  ]);

  if (!session) {
    return <Navigate replace to="/login" />;
  }

  const openCreateForm = () => {
    setCreateError("");
    setAssigneeProjectId("");
    setAssigneeOptions([]);
    setAssigneeLoadError("");
    setIsLoadingAssignees(Boolean(projectId));
    setAssigneeId("");
    setIsCreateFormOpen(true);
  };

  const updateAssignmentFilter = (filter: "all" | "mine") => {
    const nextParams = new URLSearchParams(searchParams);
    if (filter === "mine") {
      nextParams.set("assigned", "me");
    } else {
      nextParams.delete("assigned");
    }
    setSearchParams(nextParams, { replace: true });
  };

  const closeCreateForm = () => {
    if (!isSaving) {
      setIsCreateFormOpen(false);
      setCreateError("");
      setIsLoadingAssignees(false);
    }
  };

  const handleCreateTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accessToken || !projectId) {
      setCreateError("Choose a project for this task.");
      return;
    }

    setIsSaving(true);
    setCreateError("");
    try {
      await api.post<ApiResponse<Task>>(
        `/api/projects/${projectId}/tasks`,
        {
          title: title.trim(),
          description: description.trim() || null,
          assignee_id: assigneeId ? Number(assigneeId) : null,
          priority,
          due_date: dueDate || null,
        },
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      setTitle("");
      setDescription("");
      setAssigneeId("");
      setPriority("Medium");
      setDueDate("");
      setIsCreateFormOpen(false);
      setLoadError("");
      setReload((attempt) => attempt + 1);
      setIsLoading(true);
    } catch (requestError: unknown) {
      setCreateError(getErrorMessage(requestError));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTask = async (task: Task) => {
    const project = projects.find((item) => item.id === task.project_id);
    if (
      !accessToken ||
      !project ||
      project.owner_id !== session?.user.id ||
      task.status !== "Todo"
    ) {
      return;
    }
    if (!window.confirm(`Delete "${task.title}"? This cannot be undone.`)) {
      return;
    }

    setTaskActionError("");
    setDeletingTaskId(task.id);
    try {
      await api.delete(`/api/tasks/${task.id}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      setLoadError("");
      setIsLoading(true);
      setReload((attempt) => attempt + 1);
    } catch (requestError: unknown) {
      setTaskActionError(getErrorMessage(requestError));
    } finally {
      setDeletingTaskId(null);
    }
  };

  const displayedStatuses =
    activeStatus === "All" ? [...taskStatuses] : [activeStatus];
  if (searchTerm.trim() && activeStatus === "All") {
    displayedStatuses.sort(
      (first, second) =>
        filteredTasks.findIndex((task) => task.status === first) -
        filteredTasks.findIndex((task) => task.status === second),
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 md:flex">
      <WorkspaceSidebar
        activeItem="tasks"
        onSignOut={signOut}
        user={session.user}
      />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
        <div className="mx-auto max-w-7xl">
          <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Tasks
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Track and manage your project tasks efficiently.
              </p>
            </div>
            <button
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
              onClick={openCreateForm}
              type="button"
            >
              <span aria-hidden="true" className="text-lg leading-none">
                +
              </span>
              New Task
            </button>
          </header>

          <section
            aria-label="Task statistics"
            className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
          >
            <TaskStat
              icon="total"
              label="Total Tasks"
              value={taskSummary.total}
            />
            <TaskStat icon="todo" label="To Do" value={taskSummary.todo} />
            <TaskStat
              icon="progress"
              label="In Progress"
              value={taskSummary.inProgress}
            />
            <TaskStat
              icon="completed"
              label="Completed"
              value={taskSummary.completed}
            />
          </section>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <div
                aria-label="Filter tasks by assignment"
                className="flex flex-wrap gap-2"
                role="group"
              >
                <button
                  aria-label="Show only tasks assigned to me"
                  aria-pressed={assignmentFilter === "mine"}
                  className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                    assignmentFilter === "mine"
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-indigo-200 hover:text-indigo-700"
                  }`}
                  onClick={() =>
                    updateAssignmentFilter(
                      assignmentFilter === "mine" ? "all" : "mine",
                    )
                  }
                  type="button"
                >
                  Assigned to me
                </button>
              </div>
              <div
                aria-label="Filter tasks by status"
                className="flex flex-wrap gap-2"
                role="group"
              >
                {(["All", ...taskStatuses] as StatusFilter[]).map((status) => (
                  <button
                    aria-pressed={activeStatus === status}
                    className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                      activeStatus === status
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-indigo-200 hover:text-indigo-700"
                    }`}
                    key={status}
                    onClick={() => setActiveStatus(status)}
                    type="button"
                  >
                    {status === "All" ? "All" : statusLabels[status]}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor="task-search">
                Search tasks by title or description
              </label>
              <div className="relative">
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
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 sm:w-56"
                  id="task-search"
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Search tasks..."
                  type="search"
                  value={searchTerm}
                />
              </div>
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
                <span className="whitespace-nowrap">Sort by:</span>
                <select
                  aria-label="Sort tasks"
                  className="max-w-36 bg-transparent font-medium outline-none"
                  onChange={(event) =>
                    setSortBy(event.target.value as "due_date" | "created_at")
                  }
                  value={sortBy}
                >
                  <option value="due_date">Due Date</option>
                  <option value="created_at">Recently Created</option>
                </select>
              </label>
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
                <svg
                  aria-hidden="true"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.8"
                  viewBox="0 0 24 24"
                >
                  <path d="M4 5h16l-6.5 7.5V19l-3 1v-7.5z" />
                </svg>
                <span className="sr-only">Filter by priority</span>
                <select
                  aria-label="Filter by priority"
                  className="max-w-28 bg-transparent outline-none"
                  onChange={(event) =>
                    setPriorityFilter(
                      event.target.value as TaskPriority | "All",
                    )
                  }
                  value={priorityFilter}
                >
                  <option value="All">Priority</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </label>
            </div>
          </div>

          {loadError && (
            <p
              className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
              role="alert"
            >
              {loadError}
            </p>
          )}

          {taskActionError && (
            <p
              className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
              role="alert"
            >
              {taskActionError}
            </p>
          )}

          {isLoading && (
            <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
              Loading tasks...
            </p>
          )}

          {!isLoading && !loadError && filteredTasks.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <h2 className="font-semibold text-slate-800">No tasks found</h2>
              <p className="mt-2 text-sm text-slate-500">
                {assignmentFilter === "mine"
                  ? searchTerm.trim()
                    ? "No assigned tasks match your search and filters."
                    : "No tasks are currently assigned to you."
                  : tasks.length === 0
                  ? "Create a task to get your projects moving."
                  : searchTerm.trim()
                    ? "No tasks match your search."
                    : "Try changing the status or priority filters."}
              </p>
            </div>
          )}

          {!isLoading && !loadError && filteredTasks.length > 0 && (
            <div className="space-y-4">
              {displayedStatuses.map((status) => {
                const groupTasks = filteredTasks.filter(
                  (task) => task.status === status,
                );
                if (groupTasks.length === 0) {
                  return null;
                }
                const shownTasks =
                  activeStatus === "All" && assignmentFilter === "all"
                    ? groupTasks.slice(0, 3)
                    : groupTasks;

                return (
                  <section
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                    key={status}
                  >
                    <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 sm:px-5">
                      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 sm:text-base">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${statusStyles[status].dot}`}
                        />
                        {statusLabels[status]} ({groupTasks.length})
                      </h2>
                      {activeStatus === "All" && groupTasks.length > 3 && (
                        <button
                          className="text-xs font-medium text-indigo-600 hover:text-indigo-700 sm:text-sm"
                          onClick={() => setActiveStatus(status)}
                          type="button"
                        >
                          View all &rarr;
                        </button>
                      )}
                    </header>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[760px] text-left text-sm">
                        <thead className="sr-only">
                          <tr>
                            <th scope="col">Status</th>
                            <th scope="col">Task</th>
                            <th scope="col">Project</th>
                            <th scope="col">Due date</th>
                            <th scope="col">Priority</th>
                            <th scope="col">Assignee</th>
                            <th scope="col">Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {shownTasks.map((task) => (
                            <tr
                              className="transition hover:bg-slate-50"
                              key={task.id}
                            >
                              <td className="w-10 pl-4 sm:pl-5">
                                <span
                                  aria-label={
                                    task.status === "Completed"
                                      ? "Completed"
                                      : statusLabels[task.status]
                                  }
                                  className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                                    task.status === "Completed"
                                      ? "border-indigo-600 bg-indigo-600 text-white"
                                      : "border-slate-300"
                                  }`}
                                >
                                  {task.status === "Completed" && (
                                    <svg
                                      aria-hidden="true"
                                      className="h-3 w-3"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2.5"
                                      viewBox="0 0 16 16"
                                    >
                                      <path d="m3 8 3 3 7-7" />
                                    </svg>
                                  )}
                                </span>
                              </td>
                              <td className="max-w-64 px-3 py-3">
                                <Link
                                  className={`font-medium hover:text-indigo-700 hover:underline ${
                                    task.status === "Completed"
                                      ? "text-slate-500 line-through"
                                      : "text-slate-800"
                                  }`}
                                  to={`/tasks/${task.id}`}
                                >
                                  <HighlightedText
                                    query={searchTerm}
                                    text={task.title}
                                  />
                                </Link>
                                {searchTerm.trim() &&
                                  task.description
                                    ?.toLocaleLowerCase()
                                    .includes(searchTerm.trim().toLocaleLowerCase()) && (
                                    <p className="mt-1 truncate text-xs text-slate-500">
                                      <HighlightedText
                                        query={searchTerm}
                                        text={task.description}
                                      />
                                    </p>
                                  )}
                              </td>
                              <td className="px-3 py-3">
                                <Link
                                  className="inline-block max-w-44 truncate rounded-full bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700 hover:bg-violet-100"
                                  to={`/projects/${task.project_id}`}
                                >
                                  {projects.find(
                                    (project) => project.id === task.project_id,
                                  )?.name ?? `Project #${task.project_id}`}
                                </Link>
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                                <span className="inline-flex items-center gap-2">
                                  <svg
                                    aria-hidden="true"
                                    className="h-4 w-4 text-slate-500"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth="1.7"
                                    viewBox="0 0 24 24"
                                  >
                                    <rect
                                      height="16"
                                      rx="2"
                                      width="18"
                                      x="3"
                                      y="5"
                                    />
                                    <path d="M16 3v4M8 3v4M3 10h18" />
                                  </svg>
                                  {formatDueDate(task.due_date)}
                                </span>
                              </td>
                              <td className="px-3 py-3">
                                <span
                                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${priorityStyles[task.priority]}`}
                                >
                                  {task.priority}
                                </span>
                              </td>
                              <td className="px-3 py-3">
                                <span
                                  aria-label={
                                    task.assignee_id
                                      ? task.assignee_id === session.user.id
                                        ? "Assigned to you"
                                        : `Assigned to member ${task.assignee_id}`
                                      : "Unassigned"
                                  }
                                  className={`flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-xs font-semibold ${
                                    task.assignee_id
                                      ? "bg-violet-100 text-violet-700"
                                      : "text-slate-500"
                                  }`}
                                  title={
                                    task.assignee_id
                                      ? task.assignee_id === session.user.id
                                        ? "Assigned to you"
                                        : `Member #${task.assignee_id}`
                                      : "Unassigned"
                                  }
                                >
                                  {task.assignee_id === session.user.id
                                    ? "You"
                                    : task.assignee_id
                                      ? "U"
                                      : "—"}
                                </span>
                              </td>
                              <td className="px-3 py-3 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <Link
                                    aria-label={`View ${task.title}`}
                                    className="rounded px-2 py-1 font-bold tracking-widest text-slate-500 hover:bg-slate-100 hover:text-indigo-700"
                                    to={`/tasks/${task.id}`}
                                  >
                                    ...
                                  </Link>
                                  {task.status === "Todo" &&
                                    projects.find(
                                      (project) =>
                                        project.id === task.project_id,
                                    )?.owner_id === session.user.id && (
                                      <button
  aria-label={`Delete ${task.title}`}
  className="inline-flex items-center justify-center rounded-lg bg-rose-600 px-4 py-2 text-base font-semibold text-white shadow-sm transition hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-300 focus:ring-offset-1 active:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-60"
  disabled={deletingTaskId === task.id}
  onClick={() => void handleDeleteTask(task)}
  type="button"
>
  {deletingTaskId === task.id ? "Deleting..." : "Delete"}
</button>
                                    )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {activeStatus === "All" && groupTasks.length > 3 && (
                      <button
                        className="border-t border-slate-100 px-5 py-3 text-sm font-medium text-indigo-600 hover:text-indigo-700"
                        onClick={() => setActiveStatus(status)}
                        type="button"
                      >
                        View all {groupTasks.length} {statusLabels[status]} tasks
                      </button>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {isCreateFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <section
            aria-labelledby="create-task-title"
            aria-modal="true"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
            role="dialog"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold" id="create-task-title">
                  Create a task
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Add a task to one of your projects.
                </p>
              </div>
              <button
                aria-label="Close create task form"
                className="rounded-lg px-2 py-1 text-lg text-slate-500 hover:bg-slate-100"
                disabled={isSaving}
                onClick={closeCreateForm}
                type="button"
              >
                x
              </button>
            </div>

            {projectsError && (
              <p
                className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
                role="alert"
              >
                {projectsError}
              </p>
            )}
            {createError && (
              <p
                className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
                role="alert"
              >
                {createError}
              </p>
            )}

            <form className="space-y-4" onSubmit={handleCreateTask}>
              <label className="block text-sm font-medium text-slate-700">
                Project
                <select
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  onChange={(event) => {
                    setProjectId(event.target.value);
                    setAssigneeProjectId("");
                    setAssigneeOptions([]);
                    setIsLoadingAssignees(Boolean(event.target.value));
                    setAssigneeLoadError("");
                    setAssigneeId("");
                  }}
                  required
                  value={projectId}
                >
                  <option value="">Select a project</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Task title
                <input
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  maxLength={200}
                  onChange={(event) => setTitle(event.target.value)}
                  required
                  value={title}
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Description
                <textarea
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  onChange={(event) => setDescription(event.target.value)}
                  rows={3}
                  value={description}
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Assignee
                <select
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  disabled={
                    isLoadingAssignees ||
                    Boolean(assigneeLoadError) ||
                    assigneeProjectId !== projectId
                  }
                  onChange={(event) => setAssigneeId(event.target.value)}
                  value={assigneeId}
                >
                  <option value="">Unassigned</option>
                  {assigneeProjectId === projectId &&
                    assigneeOptions.map((assignee) => (
                      <option key={assignee.user_id} value={assignee.user_id}>
                        {assignee.name}
                        {assignee.user_id === session.user.id ? " (You)" : ""}
                      </option>
                    ))}
                </select>
                <span className="mt-1 block text-xs font-normal text-slate-500">
                  Tasks need a title, assignee, and description to be completed.
                </span>
                {(isLoadingAssignees ||
                  (Boolean(projectId) &&
                    assigneeProjectId !== projectId &&
                    !assigneeLoadError)) && (
                  <span className="mt-1 block text-xs font-normal text-slate-500">
                    Loading project members...
                  </span>
                )}
                {assigneeLoadError && (
                  <span className="mt-1 block text-xs font-normal text-rose-700">
                    Could not load project members: {assigneeLoadError}
                  </span>
                )}
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-700">
                  Priority
                  <select
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    onChange={(event) =>
                      setPriority(event.target.value as TaskPriority)
                    }
                    value={priority}
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                  </select>
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Due date
                  <input
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    onChange={(event) => setDueDate(event.target.value)}
                    type="date"
                    value={dueDate}
                  />
                </label>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  disabled={isSaving}
                  onClick={closeCreateForm}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  disabled={
                    isSaving ||
                    projects.length === 0 ||
                    isLoadingAssignees ||
                    Boolean(assigneeLoadError) ||
                    assigneeProjectId !== projectId
                  }
                  type="submit"
                >
                  {isSaving ? "Creating..." : "Create task"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

export default Tasks;
