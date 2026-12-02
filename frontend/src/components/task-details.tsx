import axios from "axios";
import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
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
  const accessToken = session?.access_token;
  const [task, setTask] = useState<TaskDetailsData | null>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!accessToken || !Number.isSafeInteger(taskId) || taskId < 1) {
      return;
    }

    let isCurrent = true;
    const loadTask = async () => {
      try {
        const response = await api.get<ApiResponse<TaskDetailsData>>(
          `/api/tasks/${taskId}`,
          { headers: { Authorization: `Bearer ${accessToken}` } },
        );
        if (isCurrent) {
          setTask(response.data.data);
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

  if (!session) {
    return <Navigate replace to="/login" />;
  }

  const isValidTaskId = Number.isSafeInteger(taskId) && taskId > 0;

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
            </article>
          )}
        </div>
      </main>
    </div>
  );
}

export default TaskDetails;
