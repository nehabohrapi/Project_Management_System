import axios from "axios";
import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { api, type ApiResponse } from "../lib/api";
import { useAuth } from "../lib/auth-state";
import WorkspaceSidebar from "./workspace-sidebar";

interface Project {
  id: number;
  name: string;
  description: string | null;
  owner_id: number;
  created_at: string;
  updated_at: string;
  member_count: number;
  task_count: number;
}

interface ProjectPage {
  items: Project[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

interface CreatedProject {
  id: number;
  name: string;
  description: string | null;
  owner_id: number;
  created_at: string;
  updated_at: string;
}

interface ApiError {
  message?: string;
}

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

function Projects() {
  const { session, signOut } = useAuth();
  const [projectPage, setProjectPage] = useState<ProjectPage | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [isCreateFormOpen, setIsCreateFormOpen] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [description, setDescription] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [createError, setCreateError] = useState("");
  const [notice, setNotice] = useState("");
  const accessToken = session?.access_token;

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
            params: {
              page,
              limit: 9,
              ...(search ? { search } : {}),
            },
          },
        );
        if (isCurrent) {
          setProjectPage(response.data.data);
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

    void loadProjects();

    return () => {
      isCurrent = false;
    };
  }, [accessToken, page, reload, search]);

  useEffect(() => {
    if (!notice) {
      return;
    }

    const timeoutId = window.setTimeout(() => setNotice(""), 3000);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);

  if (!session) {
    return <Navigate replace to="/login" />;
  }

  const handleSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPage(1);
    setLoadError("");
    setIsLoading(true);
    setSearch(searchInput.trim());
    setReload((attempt) => attempt + 1);
  };

  const handleCreateProject = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setCreateError("");
    setNotice("");
    setIsSaving(true);

    try {
      const response = await api.post<ApiResponse<CreatedProject>>(
        "/api/projects",
        {
          name: projectName,
          description: description.trim() || null,
        },
        {
          headers: { Authorization: `Bearer ${session.access_token}` },
        },
      );
      setNotice(`${response.data.message}: ${response.data.data.name}`);
      setProjectName("");
      setDescription("");
      setIsCreateFormOpen(false);
      setPage(1);
      setLoadError("");
      setIsLoading(true);
      setReload((attempt) => attempt + 1);
    } catch (requestError: unknown) {
      setCreateError(getErrorMessage(requestError));
    } finally {
      setIsSaving(false);
    }
  };

  const changePage = (nextPage: number) => {
    setPage(nextPage);
    setLoadError("");
    setIsLoading(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 md:flex">
      <WorkspaceSidebar
        activeItem="projects"
        onSignOut={signOut}
        user={session.user}
      />

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-indigo-600">Workspace</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              Projects
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Organize your work and see project activity at a glance.
            </p>
          </div>
          <button
            aria-expanded={isCreateFormOpen}
            aria-haspopup="dialog"
            className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
            onClick={() => {
              setIsCreateFormOpen(true);
              setCreateError("");
            }}
            type="button"
          >
            New project
          </button>
        </header>

        {notice && (
          <div
            className="fixed right-4 top-4 z-[60] rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-lg"
            role="status"
          >
            {notice}
          </div>
        )}

        <section className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold">All projects</h2>
            <p className="mt-1 text-sm text-slate-500">
              {projectPage
                ? `${projectPage.pagination.total} project${projectPage.pagination.total === 1 ? "" : "s"}`
                : "Projects you belong to"}
            </p>
          </div>
          <form className="flex w-full gap-2 sm:w-auto" onSubmit={handleSearch}>
            <label className="sr-only" htmlFor="project-search">
              Search projects
            </label>
            <input
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 sm:w-64"
              id="project-search"
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search projects"
              value={searchInput}
            />
            <button
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              type="submit"
            >
              Search
            </button>
          </form>
        </section>

        {loadError && (
          <div
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
            role="alert"
          >
            <span>{loadError}</span>
            <button
              className="font-semibold underline underline-offset-2"
              onClick={() => {
                setLoadError("");
                setIsLoading(true);
                setReload((attempt) => attempt + 1);
              }}
              type="button"
            >
              Try again
            </button>
          </div>
        )}

        {isLoading && !projectPage && (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
            Loading projects...
          </p>
        )}

        {!isLoading && projectPage?.items.length === 0 && !loadError && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-lg font-bold text-indigo-700">
              P
            </div>
            <h3 className="mt-4 font-semibold">
              {search ? "No matching projects" : "No projects yet"}
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
              {search
                ? "Try another search or clear the search field."
                : "Create your first project to start organizing tasks and collaborating with your team."}
            </p>
            {!search && (
              <button
                className="mt-5 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                onClick={() => setIsCreateFormOpen(true)}
                type="button"
              >
                Create your first project
              </button>
            )}
          </div>
        )}

        {projectPage && projectPage.items.length > 0 && (
          <>
            <section
              aria-label="Projects"
              className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
            >
              {projectPage.items.map((project) => (
                <article
                  className="flex min-h-56 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"
                  key={project.id}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-sm font-bold text-indigo-700">
                      {project.name.trim().charAt(0).toUpperCase()}
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                      Updated {formatDate(project.updated_at)}
                    </span>
                  </div>
                  <h3 className="mt-4 truncate text-lg font-semibold">
                    {project.name}
                  </h3>
                  <p className="mt-2 line-clamp-2 min-h-10 text-sm text-slate-500">
                    {project.description || "No description provided."}
                  </p>
                  <div className="mt-auto flex items-center gap-5 border-t border-slate-100 pt-4 text-sm text-slate-600">
                    <span>
                      <strong className="font-semibold text-slate-800">
                        {project.task_count}
                      </strong>{" "}
                      tasks
                    </span>
                    <span>
                      <strong className="font-semibold text-slate-800">
                        {project.member_count}
                      </strong>{" "}
                      members
                    </span>
                  </div>
                  <Link
                    className="mt-4 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
                    to={`/projects/${project.id}`}
                  >
                    Open project
                  </Link>
                </article>
              ))}
            </section>

            {projectPage.pagination.total_pages > 1 && (
              <div className="mt-6 flex items-center justify-between">
                <p className="text-sm text-slate-500">
                  Page {projectPage.pagination.page} of{" "}
                  {projectPage.pagination.total_pages}
                </p>
                <div className="flex gap-2">
                  <button
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={page <= 1 || isLoading}
                    onClick={() => changePage(page - 1)}
                    type="button"
                  >
                    Previous
                  </button>
                  <button
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={
                      page >= projectPage.pagination.total_pages || isLoading
                    }
                    onClick={() => changePage(page + 1)}
                    type="button"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </main>
      {isCreateFormOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSaving) {
              setIsCreateFormOpen(false);
              setCreateError("");
            }
          }}
        >
          <section
            aria-labelledby="create-project-title"
            aria-modal="true"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
            role="dialog"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold" id="create-project-title">
                  Create a project
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Add a project to organize your team&apos;s work.
                </p>
              </div>
              <button
                aria-label="Close create project form"
                className="rounded-lg px-2 py-1 text-lg text-slate-500 hover:bg-slate-100"
                disabled={isSaving}
                onClick={() => {
                  setIsCreateFormOpen(false);
                  setCreateError("");
                }}
                type="button"
              >
                x
              </button>
            </div>
            <form onSubmit={handleCreateProject}>
              <div className="grid gap-4">
                <div>
                  <label
                    className="mb-2 block text-sm font-medium text-slate-700"
                    htmlFor="project-name"
                  >
                    Project name
                  </label>
                  <input
                    autoFocus
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    id="project-name"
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
                    htmlFor="project-description"
                  >
                    Description <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <textarea
                    className="min-h-24 w-full resize-y rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    id="project-description"
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="What is this project about?"
                    rows={3}
                    value={description}
                  />
                </div>
              </div>
              {createError && (
                <p className="mt-4 text-sm text-rose-700" role="alert">
                  {createError}
                </p>
              )}
              <div className="mt-6 flex justify-end gap-3">
                <button
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  disabled={isSaving}
                  onClick={() => {
                    setIsCreateFormOpen(false);
                    setCreateError("");
                  }}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isSaving}
                  type="submit"
                >
                  {isSaving ? "Creating..." : "Create project"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

export default Projects;
