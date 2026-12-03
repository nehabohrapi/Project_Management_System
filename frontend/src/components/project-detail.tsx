import axios from "axios";
import { useEffect, useRef, useState } from "react";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { api, type ApiResponse } from "../lib/api";
import { useAuth } from "../lib/auth-state";
import WorkspaceSidebar from "./workspace-sidebar";

type TaskStatus = "Todo" | "In Progress" | "Completed";
type TaskPriority = "Low" | "Medium" | "High";

interface ProjectMember {
  user_id: number;
  name: string;
  joined_at: string;
}

interface TaskAssigneeOption {
  user_id: number;
  name: string;
}

interface ProjectDetailData {
  id: number;
  name: string;
  description: string | null;
  owner_id: number;
  created_at: string;
  updated_at: string;
  members: ProjectMember[] | null;
  task_counts: {
    total: number;
    todo: number;
    in_progress: number;
    completed: number;
  } | null;
}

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

interface UpdatedProject {
  id: number;
  name: string;
  description: string | null;
  owner_id: number;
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

interface ApiError {
  message?: string;
}

const taskStatusStyles: Record<TaskStatus, string> = {
  Todo: "bg-slate-100 text-slate-700",
  "In Progress": "bg-blue-100 text-blue-700",
  Completed: "bg-emerald-100 text-emerald-700",
};

function getErrorMessage(error: unknown) {
  if (axios.isAxiosError<ApiError>(error)) {
    return (
      error.response?.data.message ??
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

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function ProjectDetail() {
  const { projectId: projectIdParam } = useParams();
  const { session, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const teamSectionRef = useRef<HTMLElement>(null);
  const projectId = Number(projectIdParam);
  const accessToken = session?.access_token;
  const [project, setProject] = useState<ProjectDetailData | null>(null);
  const isProjectOwner = Boolean(
    project && session && project.owner_id === session.user.id,
  );
  const [taskPage, setTaskPage] = useState<TaskPage | null>(null);
  const [taskPageNumber, setTaskPageNumber] = useState(1);
  const [reload, setReload] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [isTaskFormOpen, setIsTaskFormOpen] = useState(false);
  const [isEditingProject, setIsEditingProject] = useState(false);
  const [editProjectName, setEditProjectName] = useState("");
  const [editProjectDescription, setEditProjectDescription] = useState("");
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [isDeletingProject, setIsDeletingProject] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskPriority, setTaskPriority] = useState<TaskPriority>("Medium");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskAssigneeId, setTaskAssigneeId] = useState("");
  const [taskAssigneeOptions, setTaskAssigneeOptions] = useState<
    TaskAssigneeOption[]
  >([]);
  const [taskAssigneeProjectId, setTaskAssigneeProjectId] = useState<
    number | null
  >(null);
  const [taskAssigneeLoadError, setTaskAssigneeLoadError] = useState<{
    projectId: number;
    message: string;
  } | null>(null);
  const [isSavingTask, setIsSavingTask] = useState(false);
  const [memberName, setMemberName] = useState("");
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [updatingTaskId, setUpdatingTaskId] = useState<number | null>(null);
  const [assigningTaskId, setAssigningTaskId] = useState<number | null>(null);
  const [removingMemberId, setRemovingMemberId] = useState<number | null>(null);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const currentProjectId = project?.id;

  useEffect(() => {
    if (!accessToken || !Number.isInteger(projectId) || projectId < 1) {
      return;
    }

    let isCurrent = true;
    const loadProject = async () => {
      try {
        const headers = { Authorization: `Bearer ${accessToken}` };
        const [projectResult, taskResult] = await Promise.allSettled([
          api.get<ApiResponse<ProjectDetailData>>(`/api/projects/${projectId}`, {
            headers,
          }),
          api.get<ApiResponse<TaskPage>>(
            `/api/projects/${projectId}/tasks`,
            {
              headers,
              params: { page: taskPageNumber, limit: 10 },
            },
          ),
        ]);
        if (!isCurrent) {
          return;
        }

        if (projectResult.status === "rejected") {
          throw projectResult.reason;
        }
        setProject(projectResult.value.data.data);

        if (taskResult.status === "fulfilled") {
          setTaskPage(taskResult.value.data.data);
        } else {
          setLoadError(getErrorMessage(taskResult.reason));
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

    void loadProject();

    return () => {
      isCurrent = false;
    };
  }, [accessToken, projectId, reload, taskPageNumber]);

  useEffect(() => {
    if (!accessToken || isProjectOwner || !currentProjectId) {
      return;
    }

    let isCurrent = true;

    const loadTaskAssignees = async () => {
      try {
        const response = await api.get<ApiResponse<TaskAssigneeOption[]>>(
          `/api/projects/${currentProjectId}/assignees`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          },
        );
        if (isCurrent) {
          setTaskAssigneeOptions(response.data.data);
          setTaskAssigneeProjectId(currentProjectId);
          setTaskAssigneeLoadError(null);
        }
      } catch (requestError: unknown) {
        if (isCurrent) {
          setTaskAssigneeLoadError({
            projectId: currentProjectId,
            message: getErrorMessage(requestError),
          });
        }
      }
    };

    void loadTaskAssignees();
    return () => {
      isCurrent = false;
    };
  }, [accessToken, currentProjectId, isProjectOwner]);

  useEffect(() => {
    if (
      project &&
      !isProjectOwner &&
      location.hash === "#team"
    ) {
      navigate(`${location.pathname}#overview`, { replace: true });
      return;
    }
    if (!project || !["#overview", "#tasks", "#team"].includes(location.hash)) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      const section =
        location.hash === "#team"
          ? teamSectionRef.current
          : document.getElementById(location.hash.slice(1));
      section?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [
    isProjectOwner,
    location.hash,
    location.pathname,
    navigate,
    project,
  ]);

  if (!session) {
    return <Navigate replace to="/login" />;
  }

  if (!Number.isInteger(projectId) || projectId < 1) {
    return <Navigate replace to="/projects" />;
  }

  const refreshProject = () => {
    setLoadError("");
    setIsLoading(true);
    setReload((attempt) => attempt + 1);
  };

  const handleCreateTask = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setActionError("");
    setNotice("");
    setIsSavingTask(true);

    try {
      const response = await api.post<ApiResponse<Task>>(
        `/api/projects/${projectId}/tasks`,
        {
          title: taskTitle.trim(),
          description: taskDescription.trim() || null,
          assignee_id: taskAssigneeId ? Number(taskAssigneeId) : null,
          priority: taskPriority,
          due_date: taskDueDate || null,
        },
        {
          headers: { Authorization: `Bearer ${session.access_token}` },
        },
      );
      setNotice(`Task created: ${response.data.data.title}`);
      setTaskTitle("");
      setTaskDescription("");
      setTaskPriority("Medium");
      setTaskDueDate("");
      setTaskAssigneeId("");
      setIsTaskFormOpen(false);
      setTaskPageNumber(1);
      refreshProject();
    } catch (requestError: unknown) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setIsSavingTask(false);
    }
  };

  const handleUpdateProject = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (!project) {
      return;
    }

    setActionError("");
    setNotice("");
    setIsSavingProject(true);
    try {
      const response = await api.put<ApiResponse<UpdatedProject>>(
        `/api/projects/${projectId}`,
        {
          name: editProjectName.trim(),
          description: editProjectDescription.trim() || null,
        },
        {
          headers: { Authorization: `Bearer ${session.access_token}` },
        },
      );
      setProject((current) =>
        current ? { ...current, ...response.data.data } : current,
      );
      setIsEditingProject(false);
      setNotice("Project updated.");
    } catch (requestError: unknown) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setIsSavingProject(false);
    }
  };

  const handleDeleteProject = async () => {
    if (
      !project ||
      !window.confirm(
        `Delete "${project.name}" and its tasks? This cannot be undone.`,
      )
    ) {
      return;
    }

    setActionError("");
    setIsDeletingProject(true);
    try {
      await api.delete(`/api/projects/${projectId}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      navigate("/projects", { replace: true });
    } catch (requestError: unknown) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setIsDeletingProject(false);
    }
  };

  const handleAddMember = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setActionError("");
    setNotice("");
    setIsAddingMember(true);

    try {
      const response = await api.post<ApiResponse<ProjectMember>>(
        `/api/projects/${projectId}/members`,
        { name: memberName.trim() },
        {
          headers: { Authorization: `Bearer ${session.access_token}` },
        },
      );
      setProject((current) =>
        current?.members
          ? {
              ...current,
              members: [...current.members, response.data.data],
            }
          : current,
      );
      setNotice(`${response.data.data.name} added to the project.`);
      setMemberName("");
    } catch (requestError: unknown) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setIsAddingMember(false);
    }
  };

  const handleRemoveMember = async (member: ProjectMember) => {
    if (!window.confirm(`Remove ${member.name} from this project?`)) {
      return;
    }

    setActionError("");
    setNotice("");
    setRemovingMemberId(member.user_id);
    try {
      await api.delete(
        `/api/projects/${projectId}/members/${member.user_id}`,
        {
          headers: { Authorization: `Bearer ${session.access_token}` },
        },
      );
      setProject((current) =>
        current?.members
          ? {
              ...current,
              members: current.members.filter(
                (currentMember) => currentMember.user_id !== member.user_id,
              ),
            }
          : current,
      );
      setNotice(`${member.name} removed from the project.`);
      refreshProject();
    } catch (requestError: unknown) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setRemovingMemberId(null);
    }
  };

  const handleTaskStatusChange = async (
    task: Task,
    status: TaskStatus,
  ) => {
    setActionError("");
    setNotice("");
    if (
      status === "Completed" &&
      (!task.title.trim() || !task.assignee_id || !task.description?.trim())
    ) {
      setActionError(
        "Add a task title, assignee, and description before completing this task.",
      );
      return;
    }

    setUpdatingTaskId(task.id);
    try {
      await api.patch<ApiResponse<Task>>(
        `/api/tasks/${task.id}`,
        { status },
        {
          headers: { Authorization: `Bearer ${session.access_token}` },
        },
      );
      setNotice("Task status updated.");
      refreshProject();
    } catch (requestError: unknown) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleTaskAssigneeChange = async (
    task: Task,
    assigneeValue: string,
  ) => {
    setActionError("");
    setNotice("");
    setAssigningTaskId(task.id);

    try {
      const response = await api.patch<ApiResponse<Task>>(
        `/api/tasks/${task.id}`,
        { assignee_id: assigneeValue ? Number(assigneeValue) : null },
        {
          headers: { Authorization: `Bearer ${session.access_token}` },
        },
      );
      setSelectedTask((current) =>
        current?.id === task.id ? response.data.data : current,
      );
      const assigneeName =
        projectMembers.find(
          (member) => member.user_id === Number(assigneeValue),
        )?.name ??
        taskAssigneeOptions.find(
          (member) => member.user_id === Number(assigneeValue),
        )?.name;
      setNotice(
        assigneeValue
          ? `Task assigned to ${assigneeName ?? "member"}.`
          : "Task unassigned.",
      );
      refreshProject();
    } catch (requestError: unknown) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setAssigningTaskId(null);
    }
  };

  const changeTaskPage = (nextPage: number) => {
    setTaskPageNumber(nextPage);
    setLoadError("");
    setIsLoading(true);
  };

  const canManageMembers = project?.owner_id === session.user.id;
  const projectMembers = project?.members ?? [];
  const assigneeErrorForProject = taskAssigneeLoadError;
  const currentTaskAssigneeError =
    assigneeErrorForProject &&
    assigneeErrorForProject.projectId === currentProjectId
      ? assigneeErrorForProject.message
      : "";
  const isLoadingTaskAssignees =
    !isProjectOwner &&
    currentProjectId !== undefined &&
    taskAssigneeProjectId !== currentProjectId &&
    !currentTaskAssigneeError;
  const taskAssignees = isProjectOwner
    ? projectMembers
    : taskAssigneeProjectId === currentProjectId
      ? taskAssigneeOptions
      : [];
  const canCreateTask =
    isProjectOwner ||
    (!isLoadingTaskAssignees &&
      !currentTaskAssigneeError &&
      taskAssigneeProjectId === currentProjectId &&
      taskAssigneeOptions.length > 0);
  const completionRate =
    project?.task_counts && project.task_counts.total > 0
      ? Math.round(
          (project.task_counts.completed / project.task_counts.total) * 100,
        )
      : 0;
  const activeSection = (
    isProjectOwner
      ? ["overview", "tasks", "team"]
      : ["overview", "tasks"]
  ).includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : "overview";
  const sectionTabClass = (section: string) =>
    `shrink-0 border-b-2 px-4 py-3 text-sm font-medium transition ${
      activeSection === section
        ? "border-indigo-600 font-semibold text-indigo-700"
        : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900"
    }`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 md:flex">
      <WorkspaceSidebar
        activeItem="projects"
        onSignOut={signOut}
        user={session.user}
      />

      <main className="mx-auto min-w-0 w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
        <div className="mb-6">
          <Link
            className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
            to="/projects"
          >
            Back to projects
          </Link>
        </div>

        {isLoading && !project && (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
            Loading project...
          </p>
        )}

        {loadError && (
          <div
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
            role="alert"
          >
            <span>{loadError}</span>
            <button
              className="font-semibold underline underline-offset-2"
              onClick={refreshProject}
              type="button"
            >
              Try again
            </button>
          </div>
        )}

        {project && (
          <>
            <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                <div className="hidden h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700 sm:flex">
                  <svg
                    aria-hidden="true"
                    className="h-9 w-9"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                    viewBox="0 0 24 24"
                  >
                    <path d="M3 8.5 12 4l9 4.5-9 4.5zM6 10v5.5c3.5 2.5 8.5 2.5 12 0V10M21 8.5v6" />
                    <path d="M21 14.5c-1.5 1-2.5 2.5-2.5 4" />
                  </svg>
                </div>
                <div className="min-w-0">
                  {isProjectOwner && (
                    <p className="text-xs font-medium text-slate-500">
                      Project #{project.id}
                    </p>
                  )}
                  <h1 className="mt-0.5 truncate text-2xl font-bold tracking-tight sm:text-3xl">
                    {project.name}
                  </h1>
                  <p className="mt-1 max-w-2xl text-sm text-slate-600">
                    {project.description || "No description provided."}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isProjectOwner && (
                  <>
                    <button
                      className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
                      onClick={() => {
                        setEditProjectName(project.name);
                        setEditProjectDescription(project.description ?? "");
                        setIsEditingProject((isEditing) => !isEditing);
                        setActionError("");
                      }}
                      type="button"
                    >
                      {isEditingProject ? "Cancel edit" : "Edit Project"}
                    </button>
                    <button
                      aria-label="Delete project"
                      className="rounded-lg border border-rose-200 bg-white px-3 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                      disabled={isDeletingProject}
                      onClick={() => void handleDeleteProject()}
                      type="button"
                    >
                      {isDeletingProject ? "Deleting..." : "Delete"}
                    </button>
                  </>
                )}
                <button
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  onClick={() => {
                    if (!isTaskFormOpen) {
                      navigate(`${location.pathname}#tasks`);
                      if (!isProjectOwner) {
                        setTaskAssigneeId("");
                      }
                    }
                    setIsTaskFormOpen((isOpen) => !isOpen);
                    setActionError("");
                  }}
                  type="button"
                >
                  {isTaskFormOpen ? "Close task form" : "New Task"}
                </button>
              </div>
            </header>

            {isProjectOwner && (
              <section
                aria-label="Project summary"
                className="mb-4 grid overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm sm:grid-cols-2 xl:grid-cols-4"
              >
              <div className="border-b border-slate-100 px-4 py-4 sm:border-r xl:border-b-0">
                <p className="text-xs font-medium text-slate-500">
                  Created
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-800">
                  {formatDate(project.created_at)}
                </p>
              </div>
              <div className="border-b border-slate-100 px-4 py-4 xl:border-b-0 xl:border-r">
                <p className="text-xs font-medium text-slate-500">
                  Last updated
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-800">
                  {formatDate(project.updated_at)}
                </p>
              </div>
              <div className="border-b border-slate-100 px-4 py-4 sm:border-r sm:border-b-0">
                <p className="text-xs font-medium text-slate-500">Team members</p>
                <p className="mt-1 text-sm font-semibold text-slate-800">
                  {projectMembers.length} member
                  {projectMembers.length === 1 ? "" : "s"}
                </p>
              </div>
              <div className="px-4 py-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-medium text-slate-500">Progress</p>
                  <p className="text-sm font-bold text-slate-900">
                    {completionRate}%
                  </p>
                </div>
                <div
                  aria-label={`${completionRate}% complete`}
                  className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"
                  role="img"
                >
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all"
                    style={{ width: `${completionRate}%` }}
                  />
                </div>
              </div>
              </section>
            )}

            <nav
              aria-label="Project sections"
              className="mb-5 flex gap-2 overflow-x-auto border-b border-slate-200"
            >
              <Link
                className={sectionTabClass("overview")}
                to={`${location.pathname}#overview`}
              >
                Overview
              </Link>
              <Link
                className={sectionTabClass("tasks")}
                to={`${location.pathname}#tasks`}
              >
                Tasks
                {isProjectOwner && (
                  <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-xs text-violet-700">
                    {project.task_counts?.total ?? 0}
                  </span>
                )}
              </Link>
              {isProjectOwner && (
                <Link
                  className={sectionTabClass("team")}
                  to={`${location.pathname}#team`}
                >
                  Team
                  <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-xs text-violet-700">
                    {project.members?.length ?? 0}
                  </span>
                </Link>
              )}
            </nav>

            {isEditingProject && isProjectOwner && (
              <form
                className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
                onSubmit={handleUpdateProject}
              >
                <h2 className="mb-4 font-semibold">Edit project</h2>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label
                      className="mb-2 block text-sm font-medium text-slate-700"
                      htmlFor="edit-project-name"
                    >
                      Project name
                    </label>
                    <input
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                      id="edit-project-name"
                      maxLength={150}
                      onChange={(event) =>
                        setEditProjectName(event.target.value)
                      }
                      required
                      value={editProjectName}
                    />
                  </div>
                  <div>
                    <label
                      className="mb-2 block text-sm font-medium text-slate-700"
                      htmlFor="edit-project-description"
                    >
                      Description
                    </label>
                    <textarea
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                      id="edit-project-description"
                      onChange={(event) =>
                        setEditProjectDescription(event.target.value)
                      }
                      rows={2}
                      value={editProjectDescription}
                    />
                  </div>
                </div>
                <div className="mt-4 flex justify-end">
                  <button
                    className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                    disabled={isSavingProject}
                    type="submit"
                  >
                    {isSavingProject ? "Saving..." : "Save changes"}
                  </button>
                </div>
              </form>
            )}

            {notice && (
              <p
                className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
                role="status"
              >
                {notice}
              </p>
            )}
            {actionError && (
              <p
                className="mb-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                role="alert"
              >
                {actionError}
              </p>
            )}
            {currentTaskAssigneeError && (
              <p
                className="mb-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                role="alert"
              >
                Could not load eligible project assignees:{" "}
                {currentTaskAssigneeError}
              </p>
            )}
            {isLoadingTaskAssignees && !isTaskFormOpen && (
              <p className="mb-5 text-sm text-slate-500" role="status">
                Loading eligible project assignees...
              </p>
            )}

            {activeSection === "tasks" && isTaskFormOpen && (
              <form
                className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
                onSubmit={handleCreateTask}
              >
                <h2 className="mb-4 font-semibold">Create a task</h2>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label
                      className="mb-2 block text-sm font-medium text-slate-700"
                      htmlFor="task-title"
                    >
                      Title
                    </label>
                    <input
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                      id="task-title"
                      maxLength={200}
                      onChange={(event) => setTaskTitle(event.target.value)}
                      placeholder="What needs to be done?"
                      required
                      value={taskTitle}
                    />
                  </div>
                  <div>
                    <label
                      className="mb-2 block text-sm font-medium text-slate-700"
                      htmlFor="task-description"
                    >
                      Description
                    </label>
                    <textarea
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                      id="task-description"
                      onChange={(event) =>
                        setTaskDescription(event.target.value)
                      }
                      placeholder="Add task details"
                      rows={2}
                      value={taskDescription}
                    />
                  </div>
                  <div>
                    <label
                      className="mb-2 block text-sm font-medium text-slate-700"
                      htmlFor="task-assignee"
                    >
                      Assignee
                    </label>
                    <select
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                      id="task-assignee"
                      onChange={(event) => setTaskAssigneeId(event.target.value)}
                      value={taskAssigneeId}
                    >
                      <option value="">Unassigned</option>
                      {taskAssignees.map((member) => (
                        <option key={member.user_id} value={member.user_id}>
                          {member.name}
                          {member.user_id === session.user.id ? " (You)" : ""}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-xs text-slate-500">
                      Tasks need a title, assignee, and description to be completed.
                    </p>
                    {isLoadingTaskAssignees && (
                      <p className="mt-1 text-xs text-slate-500">
                        Loading project members...
                      </p>
                    )}
                    {currentTaskAssigneeError && (
                      <p className="mt-1 text-xs text-rose-700" role="alert">
                        Could not load project members:{" "}
                        {currentTaskAssigneeError}
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        className="mb-2 block text-sm font-medium text-slate-700"
                        htmlFor="task-priority"
                      >
                        Priority
                      </label>
                      <select
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                        id="task-priority"
                        onChange={(event) =>
                          setTaskPriority(event.target.value as TaskPriority)
                        }
                        value={taskPriority}
                      >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                      </select>
                    </div>
                    <div>
                      <label
                        className="mb-2 block text-sm font-medium text-slate-700"
                        htmlFor="task-due-date"
                      >
                        Due date
                      </label>
                      <input
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                        id="task-due-date"
                        onChange={(event) => setTaskDueDate(event.target.value)}
                        type="date"
                        value={taskDueDate}
                      />
                    </div>
                  </div>
                </div>
                <div className="mt-4 flex justify-end">
                  <button
                    className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                    disabled={isSavingTask || !canCreateTask}
                    type="submit"
                  >
                    {isSavingTask ? "Creating..." : "Create task"}
                  </button>
                </div>
              </form>
            )}

            {activeSection === "overview" && (
              <>
              <section
                className={`mb-5 scroll-mt-6 items-start gap-4 ${
                  isProjectOwner
                    ? "grid xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.8fr)]"
                    : ""
                }`}
                id="overview"
              >
              <div className="space-y-4">
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <h2 className="flex items-center gap-2 font-semibold">
                    <svg
                      aria-hidden="true"
                      className="h-5 w-5 text-indigo-600"
                      fill="none"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.8"
                      viewBox="0 0 24 24"
                    >
                      <path d="M6 3h8l4 4v14H6zM14 3v5h5M9 12h6M9 16h6" />
                    </svg>
                    Project Overview
                  </h2>
                  <p className="mt-3 text-sm leading-6 text-slate-600">
                    {project.description || "No description provided."}
                  </p>
                  {isProjectOwner && (
                    <p className="mt-3 text-xs text-slate-500">
                      Project #{project.id} · Created{" "}
                      {formatDate(project.created_at)}
                    </p>
                  )}
                </article>

                {isProjectOwner && (
                  <>
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <h2 className="flex items-center gap-2 font-semibold">
                    <svg
                      aria-hidden="true"
                      className="h-5 w-5 text-indigo-600"
                      fill="none"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.8"
                      viewBox="0 0 24 24"
                    >
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 11v5M12 8h.01" />
                    </svg>
                    Key Details
                  </h2>
                  <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="min-w-0">
                      <dt className="text-xs font-medium text-slate-500">
                        Project Owner
                      </dt>
                      <dd className="mt-1 truncate text-sm font-semibold text-slate-800">
                        {projectMembers.find(
                          (member) => member.user_id === project.owner_id,
                        )?.name ?? `User #${project.owner_id}`}
                        {project.owner_id === session.user.id && " (You)"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">
                        Team Members
                      </dt>
                      <dd className="mt-1 text-sm font-semibold text-slate-800">
                        {projectMembers.length}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">
                        Tasks
                      </dt>
                      <dd className="mt-1 text-sm font-semibold text-slate-800">
                        {project.task_counts?.total ?? 0}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500">
                        Last Updated
                      </dt>
                      <dd className="mt-1 text-sm font-semibold text-slate-800">
                        {formatDate(project.updated_at)}
                      </dd>
                    </div>
                  </dl>
                </article>

                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="font-semibold">Project Progress</h2>
                    <span className="text-sm font-bold text-slate-800">
                      {completionRate}%
                    </span>
                  </div>
                  <div
                    aria-label={`${completionRate}% of project tasks completed`}
                    className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-100"
                    role="img"
                  >
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${completionRate}%` }}
                    />
                  </div>
                  <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      Completed ({project.task_counts?.completed ?? 0})
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-blue-500" />
                      In Progress ({project.task_counts?.in_progress ?? 0})
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-slate-300" />
                      To Do ({project.task_counts?.todo ?? 0})
                    </span>
                  </div>
                </article>
                  </>
                )}
              </div>

              {isProjectOwner && (
              <aside className="space-y-4">
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-semibold">
                      Members ({projectMembers.length})
                    </h2>
                    <Link
                      className="shrink-0 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                      to={`${location.pathname}#team`}
                    >
                      View all &rarr;
                    </Link>
                  </div>
                  {projectMembers.length === 0 ? (
                    <p className="mt-4 text-sm text-slate-500">
                      No team members yet.
                    </p>
                  ) : (
                    <ul className="mt-4 flex flex-wrap gap-2">
                      {projectMembers.slice(0, 6).map((member) => (
                        <li key={member.user_id}>
                          <span
                            aria-label={member.name}
                            className="flex h-10 w-10 items-center justify-center rounded-full bg-violet-100 text-xs font-semibold text-violet-700 ring-2 ring-white"
                            title={member.name}
                          >
                            {member.name
                              .trim()
                              .split(/\s+/)
                              .slice(0, 2)
                              .map((part) => part[0] ?? "")
                              .join("")
                              .toUpperCase()}
                          </span>
                        </li>
                      ))}
                      {projectMembers.length > 6 && (
                        <li className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                          +{projectMembers.length - 6}
                        </li>
                      )}
                    </ul>
                  )}
                  {canManageMembers && (
                    <Link
                      className="mt-4 inline-flex rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      to={`${location.pathname}#team`}
                    >
                      Manage team
                    </Link>
                  )}
                </article>

                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="font-semibold">Project Timeline</h2>
                  <ol className="mt-4 space-y-4 border-l border-slate-200 pl-4">
                    <li className="relative">
                      <span className="absolute -left-[21px] top-1 h-3 w-3 rounded-full bg-emerald-500 ring-4 ring-white" />
                      <p className="text-sm font-medium text-slate-800">
                        Project Created
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatDate(project.created_at)}
                      </p>
                    </li>
                    <li className="relative">
                      <span className="absolute -left-[21px] top-1 h-3 w-3 rounded-full bg-indigo-500 ring-4 ring-white" />
                      <p className="text-sm font-medium text-slate-800">
                        Last Updated
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatDate(project.updated_at)}
                      </p>
                    </li>
                  </ol>
                </article>
              </aside>
              )}
              </section>

              {isProjectOwner && (
              <section className="mb-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                  <div>
                    <h2 className="font-semibold">Recent Activity</h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Latest tasks created in this project
                    </p>
                  </div>
                  <Link
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                    to={`${location.pathname}#tasks`}
                  >
                    View all &rarr;
                  </Link>
                </div>
                {taskPage?.items.length ? (
                  <ul className="divide-y divide-slate-100">
                    {[...taskPage.items]
                      .sort(
                        (first, second) =>
                          new Date(second.created_at).getTime() -
                          new Date(first.created_at).getTime(),
                      )
                      .slice(0, 3)
                      .map((task) => {
                        const creator = projectMembers.find(
                          (member) => member.user_id === task.created_by,
                        );
                        return (
                          <li
                            className="flex items-center gap-3 px-5 py-3"
                            key={task.id}
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-100 text-xs font-semibold text-violet-700">
                              {(creator?.name ?? `U${task.created_by}`)
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((part) => part[0] ?? "")
                                .join("")
                                .toUpperCase()}
                            </span>
                            <p className="min-w-0 flex-1 truncate text-sm text-slate-700">
                              {creator?.name ?? `User #${task.created_by}`}{" "}
                              created a task:{" "}
                              <Link
                                className="font-medium text-indigo-700 hover:underline"
                                to={`/tasks/${task.id}`}
                              >
                                {task.title}
                              </Link>
                            </p>
                            <time
                              className="hidden shrink-0 text-xs text-slate-400 sm:block"
                              dateTime={task.created_at}
                            >
                              {formatDate(task.created_at)}
                            </time>
                          </li>
                        );
                      })}
                  </ul>
                ) : (
                  <p className="px-5 py-8 text-center text-sm text-slate-500">
                    No task activity yet.
                  </p>
                )}
              </section>
              )}
              </>
            )}

            {activeSection === "tasks" && (
              <section
                className="scroll-mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                id="tasks"
              >
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                  <div>
                    <h2 className="font-semibold">Tasks</h2>
                    {isProjectOwner && project.task_counts && (
                      <p className="mt-1 text-sm text-slate-500">
                        {project.task_counts.total} task
                        {project.task_counts.total === 1 ? "" : "s"} in this
                        project
                      </p>
                    )}
                  </div>
                  {isProjectOwner && project.task_counts && (
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                      {project.task_counts.completed} completed
                    </span>
                  )}
                </div>

                {isLoading && !taskPage && (
                  <p className="p-5 text-sm text-slate-500">Loading tasks...</p>
                )}
                {!isLoading && taskPage?.items.length === 0 && (
                  <p className="px-6 py-10 text-center text-sm text-slate-500">
                    No tasks yet. Create a task to get this project moving.
                  </p>
                )}
                {taskPage && taskPage.items.length > 0 && (
                  <div className="divide-y divide-slate-100">
                    {taskPage.items.map((task) => {
                      const canEdit =
                        task.created_by === session.user.id ||
                        task.assignee_id === session.user.id;
                      return (
                        <article
                          className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                          key={task.id}
                        >
                          <div className="min-w-0">
                            <h3>
                              <button
                                className="text-left font-medium text-slate-800 hover:text-indigo-700 hover:underline"
                                onClick={() => setSelectedTask(task)}
                                type="button"
                              >
                                {task.title}
                              </button>
                            </h3>
                            <p className="mt-1 text-sm text-slate-500">
                              {task.description || "No description"}
                            </p>
                            <p className="mt-2 text-xs text-slate-400">
                              {task.priority} priority
                              {" · Assigned to "}
                              {task.assignee_id
                                ? taskAssignees.find(
                                    (member) =>
                                      member.user_id === task.assignee_id,
                                  )?.name ?? "Project member"
                                : "Unassigned"}
                              {task.due_date
                                ? ` · Due ${formatDate(`${task.due_date}T00:00:00`)}`
                                : ""}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                            {(isProjectOwner || canEdit) && (
                              <select
                                aria-label={`Assign ${task.title} to a member`}
                                className="max-w-48 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                                disabled={
                                  assigningTaskId === task.id ||
                                  (!isProjectOwner &&
                                    (isLoadingTaskAssignees ||
                                      Boolean(currentTaskAssigneeError)))
                                }
                                onChange={(event) =>
                                  void handleTaskAssigneeChange(
                                    task,
                                    event.target.value,
                                  )
                                }
                                value={task.assignee_id?.toString() ?? ""}
                              >
                                <option value="">Unassigned</option>
                                {taskAssignees.map((member) => (
                                  <option
                                    key={member.user_id}
                                    value={member.user_id}
                                  >
                                    {member.name}
                                  </option>
                                ))}
                              </select>
                            )}
                            {canEdit ? (
                              <select
                                aria-label={`Status for ${task.title}`}
                                className={`w-fit rounded-full border-0 px-3 py-1.5 text-xs font-semibold outline-none focus:ring-2 focus:ring-indigo-500 ${taskStatusStyles[task.status]}`}
                                disabled={updatingTaskId === task.id}
                                onChange={(event) =>
                                  void handleTaskStatusChange(
                                    task,
                                    event.target.value as TaskStatus,
                                  )
                                }
                                value={task.status}
                              >
                                <option value="Todo">Todo</option>
                                <option value="In Progress">In Progress</option>
                                <option
                                  disabled={
                                    !task.title.trim() ||
                                    !task.assignee_id ||
                                    !task.description?.trim()
                                  }
                                  value="Completed"
                                >
                                  Completed
                                </option>
                              </select>
                            ) : (
                              <span
                                className={`w-fit rounded-full px-3 py-1.5 text-xs font-semibold ${taskStatusStyles[task.status]}`}
                              >
                                {task.status}
                              </span>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {taskPage && taskPage.pagination.total_pages > 1 && (
                  <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
                    <span className="text-sm text-slate-500">
                      Page {taskPage.pagination.page} of{" "}
                      {taskPage.pagination.total_pages}
                    </span>
                    <div className="flex gap-2">
                      <button
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-50"
                        disabled={taskPageNumber <= 1 || isLoading}
                        onClick={() => changeTaskPage(taskPageNumber - 1)}
                        type="button"
                      >
                        Previous
                      </button>
                      <button
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-50"
                        disabled={
                          taskPageNumber >= taskPage.pagination.total_pages ||
                          isLoading
                        }
                        onClick={() => changeTaskPage(taskPageNumber + 1)}
                        type="button"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {activeSection === "team" && isProjectOwner && (
              <section
                className="scroll-mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm"
                id="team"
                ref={teamSectionRef}
              >
                <div className="border-b border-slate-100 px-5 py-4">
                  <h2 className="font-semibold">Members</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {projectMembers.length} member
                    {projectMembers.length === 1 ? "" : "s"} in this project
                  </p>
                </div>

                {canManageMembers && (
                  <form
                    className="border-b border-slate-100 p-4"
                    onSubmit={handleAddMember}
                  >
                    <label
                      className="mb-2 block text-sm font-medium text-slate-700"
                      htmlFor="member-name"
                    >
                      Add an existing user by name
                    </label>
                    <div className="flex gap-2">
                      <input
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                        id="member-name"
                        onChange={(event) => setMemberName(event.target.value)}
                        placeholder="Enter member name"
                        required
                        type="text"
                        value={memberName}
                      />
                      <button
                        className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                        disabled={isAddingMember}
                        type="submit"
                      >
                        {isAddingMember ? "Adding..." : "Add"}
                      </button>
                    </div>
                  </form>
                )}

                <ul className="divide-y divide-slate-100">
                  {projectMembers.map((member) => (
                    <li
                      className="flex items-center gap-3 px-5 py-4"
                      key={member.user_id}
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700">
                        {member.name
                          .trim()
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((part) => part[0] ?? "")
                          .join("")
                          .toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-800">
                          {member.name}
                          {member.user_id === project.owner_id && (
                            <span className="ml-2 text-xs font-normal text-indigo-600">
                              Owner
                            </span>
                          )}
                        </p>
                      </div>
                      {canManageMembers &&
                        member.user_id !== project.owner_id && (
                          <button
                            aria-label={`Remove ${member.name}`}
                            className="rounded-md px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                            disabled={removingMemberId === member.user_id}
                            onClick={() => void handleRemoveMember(member)}
                            type="button"
                          >
                            {removingMemberId === member.user_id
                              ? "Removing..."
                              : "Remove"}
                          </button>
                        )}
                    </li>
                  ))}
                </ul>
                {!canManageMembers && (
                  <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
                    Only the project owner can manage members.
                  </p>
                )}
              </section>
            )}

            {selectedTask && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
                <section
                  aria-labelledby="task-detail-title"
                  aria-modal="true"
                  className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
                  role="dialog"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-indigo-600">
                        Task details
                      </p>
                      <h2
                        className="mt-1 text-xl font-bold"
                        id="task-detail-title"
                      >
                        {selectedTask.title}
                      </h2>
                    </div>
                    <button
                      aria-label="Close task details"
                      className="rounded-lg px-2 py-1 text-lg text-slate-500 hover:bg-slate-100"
                      onClick={() => setSelectedTask(null)}
                      type="button"
                    >
                      x
                    </button>
                  </div>
                  <p className="mt-4 whitespace-pre-wrap text-sm text-slate-600">
                    {selectedTask.description || "No description provided."}
                  </p>
                  <dl className="mt-6 grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 text-sm">
                    <div>
                      <dt className="text-xs font-medium uppercase text-slate-500">
                        Status
                      </dt>
                      <dd className="mt-1 font-semibold">
                        {selectedTask.status}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium uppercase text-slate-500">
                        Priority
                      </dt>
                      <dd className="mt-1 font-semibold">
                        {selectedTask.priority}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium uppercase text-slate-500">
                        Assignee
                      </dt>
                      <dd className="mt-1 font-semibold">
                        {selectedTask.assignee_id
                          ? projectMembers.find(
                          (member) =>
                            member.user_id === selectedTask.assignee_id,
                            )?.name ?? "Project member"
                          : "Unassigned"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium uppercase text-slate-500">
                        Due date
                      </dt>
                      <dd className="mt-1 font-semibold">
                        {selectedTask.due_date
                          ? formatDate(`${selectedTask.due_date}T00:00:00`)
                          : "Not set"}
                      </dd>
                    </div>
                  </dl>
                  <Link
                    className="mt-5 inline-flex text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                    to={`/tasks/${selectedTask.id}`}
                  >
                    Open full task page
                  </Link>
                </section>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default ProjectDetail;
