import axios from "axios";
import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { api, type ApiResponse } from "../lib/api";
import { useAuth } from "../lib/auth-state";
import WorkspaceSidebar from "./workspace-sidebar";

type TaskStatus = "Todo" | "In Progress" | "Completed";
type TaskPriority = "Low" | "Medium" | "High";

interface TaskDetailsData {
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

interface ProjectData {
  owner_id: number;
}

interface ApiError {
  message?: string;
  detail?: string;
}

const statusStyles: Record<TaskStatus, string> = {
  Todo: "bg-slate-100 text-slate-700",
  "In Progress": "bg-blue-100 text-blue-700",
  Completed: "bg-emerald-100 text-emerald-700",
};

const priorityStyles: Record<TaskPriority, string> = {
  Low: "text-slate-600",
  Medium: "text-amber-700",
  High: "text-rose-700",
};

function getErrorMessage(error: unknown) {
  if (axios.isAxiosError<ApiError>(error)) {
    return (
      error.response?.data.message ??
      error.response?.data.detail ??
      (error.response
        ? "Could not load this task."
        : "Could not connect to the server. Check that the backend is running.")
    );
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "An unexpected error occurred.";
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function TaskDetails() {
  const { taskId: taskIdParam } = useParams();
  const taskId = Number(taskIdParam);
  const { session, signOut } = useAuth();
  const navigate = useNavigate();
  const accessToken = session?.access_token;
  const [task, setTask] = useState<TaskDetailsData | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [projectOwnerId, setProjectOwnerId] = useState<number | null>(null);
  const [projectOwnerError, setProjectOwnerError] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPriority, setEditPriority] = useState<TaskPriority>("Medium");
  const [editStatus, setEditStatus] = useState<TaskStatus>("Todo");
  const [editDueDate, setEditDueDate] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!accessToken || !Number.isSafeInteger(taskId) || taskId < 1) {
      return;
    }

    let isCurrent = true;
    const loadTask = async () => {
      try {
        const headers = { Authorization: `Bearer ${accessToken}` };
        const taskResponse = await api.get<ApiResponse<TaskDetailsData>>(
          `/api/tasks/${taskId}`,
          { headers },
        );
        if (!isCurrent) {
          return;
        }
        const loadedTask = taskResponse.data.data;
        setTask(loadedTask);
        try {
          const projectResponse = await api.get<ApiResponse<ProjectData>>(
            `/api/projects/${loadedTask.project_id}`,
            { headers },
          );
          if (isCurrent) {
            setProjectOwnerId(projectResponse.data.data.owner_id);
            setProjectOwnerError("");
          }
        } catch (projectError: unknown) {
          if (isCurrent) {
            setProjectOwnerError(getErrorMessage(projectError));
          }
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

    void loadTask();
    return () => {
      isCurrent = false;
    };
  }, [accessToken, taskId]);

  const startEditing = () => {
    if (!task) {
      return;
    }
    setEditTitle(task.title);
    setEditDescription(task.description ?? "");
    setEditPriority(task.priority);
    setEditStatus(task.status);
    setEditDueDate(task.due_date ?? "");
    setActionError("");
    setNotice("");
    setIsEditing(true);
  };

  const handleUpdateTask = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (!task || !accessToken) {
      return;
    }
    if (
      editStatus === "Completed" &&
      (!editTitle.trim() || !task.assignee_id || !editDescription.trim())
    ) {
      setActionError(
        "Add a task title, assignee, and description before completing this task.",
      );
      return;
    }

    setActionError("");
    setNotice("");
    setIsSaving(true);
    try {
      const response = await api.patch<ApiResponse<TaskDetailsData>>(
        `/api/tasks/${task.id}`,
        {
          title: editTitle.trim(),
          description: editDescription.trim() || null,
          priority: editPriority,
          status: editStatus,
          due_date: editDueDate || null,
        },
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      setTask(response.data.data);
      setIsEditing(false);
      setNotice("Task updated.");
    } catch (requestError: unknown) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTask = async () => {
    if (
      !task ||
      !accessToken ||
      projectOwnerId !== session?.user.id ||
      task.status !== "Todo"
    ) {
      return;
    }
    if (!window.confirm("Delete this Todo task? This cannot be undone.")) {
      return;
    }

    setActionError("");
    setIsDeleting(true);
    try {
      await api.delete(`/api/tasks/${task.id}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      navigate(`/projects/${task.project_id}#tasks`);
    } catch (requestError: unknown) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setIsDeleting(false);
    }
  };

  if (!session) {
    return <Navigate replace to="/login" />;
  }

  const isValidTaskId = Number.isSafeInteger(taskId) && taskId > 0;
  const canEditTask = Boolean(
    task &&
      (task.created_by === session.user.id ||
        task.assignee_id === session.user.id),
  );
  const canDeleteTask = Boolean(
    task &&
      task.status === "Todo" &&
      projectOwnerId === session.user.id,
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 md:flex">
      <WorkspaceSidebar
        activeItem="tasks"
        onSignOut={signOut}
        user={session.user}
      />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
        <div className="mx-auto max-w-3xl">
          <Link
            className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
            to="/tasks"
          >
            &larr; Back to tasks
          </Link>

          <header className="mb-6 mt-5">
            <p className="text-sm font-medium text-indigo-600">Task details</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              {task?.title ?? "Task"}
            </h1>
          </header>

          {!isValidTaskId && (
            <p
              className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
              role="alert"
            >
              Invalid task ID.
            </p>
          )}

          {isLoading && isValidTaskId && (
            <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
              Loading task...
            </p>
          )}

          {error && (
            <p
              className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
              role="alert"
            >
              {error}
            </p>
          )}

          {projectOwnerError && (
            <p
              className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
              role="alert"
            >
              Could not verify the project owner. Task deletion is unavailable:
              {" "}
              {projectOwnerError}
            </p>
          )}

          {notice && (
            <p
              className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
              role="status"
            >
              {notice}
            </p>
          )}

          {actionError && (
            <p
              className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
              role="alert"
            >
              {actionError}
            </p>
          )}

          {task && (
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyles[task.status]}`}
                >
                  {task.status}
                </span>
                <Link
                  className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
                  to={`/projects/${task.project_id}`}
                >
                  View project
                </Link>
              </div>

              <div className="mt-5 flex flex-wrap justify-end gap-2">
                {canEditTask && !isEditing && (
                  <button
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    onClick={startEditing}
                    type="button"
                  >
                    Edit task
                  </button>
                )}
                {canDeleteTask && (
                  <button
                    className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                    disabled={isDeleting}
                    onClick={() => void handleDeleteTask()}
                    type="button"
                  >
                    {isDeleting ? "Deleting..." : "Delete Todo task"}
                  </button>
                )}
              </div>

              {isEditing ? (
                <form className="mt-5 space-y-4" onSubmit={handleUpdateTask}>
                  <label className="block text-sm font-medium text-slate-700">
                    Title
                    <input
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                      maxLength={200}
                      onChange={(event) => setEditTitle(event.target.value)}
                      required
                      value={editTitle}
                    />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Description
                    <textarea
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                      onChange={(event) =>
                        setEditDescription(event.target.value)
                      }
                      rows={4}
                      value={editDescription}
                    />
                  </label>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <label className="block text-sm font-medium text-slate-700">
                      Status
                      <select
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                        onChange={(event) =>
                          setEditStatus(event.target.value as TaskStatus)
                        }
                        value={editStatus}
                      >
                        <option value="Todo">Todo</option>
                        <option value="In Progress">In Progress</option>
                        <option
                          disabled={
                            editStatus !== "Completed" &&
                            (!editTitle.trim() ||
                              !task.assignee_id ||
                              !editDescription.trim())
                          }
                          value="Completed"
                        >
                          Completed
                        </option>
                      </select>
                    </label>
                    <label className="block text-sm font-medium text-slate-700">
                      Priority
                      <select
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                        onChange={(event) =>
                          setEditPriority(event.target.value as TaskPriority)
                        }
                        value={editPriority}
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
                        onChange={(event) => setEditDueDate(event.target.value)}
                        type="date"
                        value={editDueDate}
                      />
                    </label>
                  </div>
                  <p className="text-xs text-slate-500">
                    A task needs a title, assignee, and description before it
                    can be completed.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      disabled={isSaving}
                      onClick={() => setIsEditing(false)}
                      type="button"
                    >
                      Cancel
                    </button>
                    <button
                      className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                      disabled={isSaving}
                      type="submit"
                    >
                      {isSaving ? "Saving..." : "Save task"}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <p className="mt-5 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                    {task.description || "No description provided."}
                  </p>

                  <dl className="mt-7 grid gap-5 border-t border-slate-100 pt-5 sm:grid-cols-2">
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        Priority
                      </dt>
                      <dd
                        className={`mt-1 text-sm font-semibold ${priorityStyles[task.priority]}`}
                      >
                        {task.priority}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        Assignee
                      </dt>
                      <dd className="mt-1 text-sm font-semibold text-slate-800">
                        {task.assignee_id
                          ? `Member #${task.assignee_id}`
                          : "Unassigned"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        Due date
                      </dt>
                      <dd className="mt-1 text-sm font-semibold text-slate-800">
                        {task.due_date
                          ? formatDate(`${task.due_date}T00:00:00`)
                          : "Not set"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        Created
                      </dt>
                      <dd className="mt-1 text-sm font-semibold text-slate-800">
                        {formatDate(task.created_at)}
                      </dd>
                    </div>
                  </dl>
                </>
              )}
            </article>
          )}
        </div>
      </main>
    </div>
  );
}

export default TaskDetails;
