import axios from "axios";
import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { api, type ApiResponse } from "../lib/api";
import { useAuth } from "../lib/auth-state";
import WorkspaceSidebar from "./workspace-sidebar";

interface ProjectOption {
  id: number;
  name: string;
  owner_id: number;
}

interface ProjectPage {
  items: ProjectOption[];
}

interface ProjectMember {
  user_id: number;
  name: string;
  joined_at: string;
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

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function Team() {
  const { session, signOut } = useAuth();
  const accessToken = session?.access_token;
  const userId = session?.user.id;
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [members, setMembers] = useState<ProjectMember[] | null>(null);
  const [projectsReload, setProjectsReload] = useState(0);
  const [membersReload, setMembersReload] = useState(0);
  const [isProjectsLoading, setIsProjectsLoading] = useState(true);
  const [isMembersLoading, setIsMembersLoading] = useState(true);
  const [projectsError, setProjectsError] = useState("");
  const [membersError, setMembersError] = useState("");

  useEffect(() => {
    if (!accessToken || userId === undefined) {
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
          const ownedProjects = response.data.data.items.filter(
            (project) => project.owner_id === userId,
          );
          setProjects(ownedProjects);
          setSelectedProjectId((current) =>
            current || String(ownedProjects[0]?.id ?? ""),
          );
        }
      } catch (requestError: unknown) {
        if (isCurrent) {
          setProjectsError(getErrorMessage(requestError));
        }
      } finally {
        if (isCurrent) {
          setIsProjectsLoading(false);
        }
      }
    };

    void loadProjects();
    return () => {
      isCurrent = false;
    };
  }, [accessToken, projectsReload, userId]);

  useEffect(() => {
    if (!accessToken || !selectedProjectId) {
      return;
    }

    let isCurrent = true;
    const loadMembers = async () => {
      try {
        const response = await api.get<ApiResponse<ProjectMember[]>>(
          `/api/projects/${selectedProjectId}/members`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          },
        );
        if (isCurrent) {
          setMembers(response.data.data);
        }
      } catch (requestError: unknown) {
        if (isCurrent) {
          setMembersError(getErrorMessage(requestError));
        }
      } finally {
        if (isCurrent) {
          setIsMembersLoading(false);
        }
      }
    };

    void loadMembers();
    return () => {
      isCurrent = false;
    };
  }, [accessToken, membersReload, selectedProjectId]);

  if (!session) {
    return <Navigate replace to="/login" />;
  }

  const selectedProject = projects.find(
    (project) => String(project.id) === selectedProjectId,
  );

  const refresh = () => {
    setProjectsError("");
    setMembersError("");
    setIsProjectsLoading(true);
    setIsMembersLoading(true);
    setProjectsReload((attempt) => attempt + 1);
    setMembersReload((attempt) => attempt + 1);
  };

  const handleProjectChange = (projectId: string) => {
    setSelectedProjectId(projectId);
    setMembers(null);
    setMembersError("");
    setIsMembersLoading(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 md:flex">
      <WorkspaceSidebar
        activeItem="team"
        onSignOut={signOut}
        user={session.user}
      />

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-indigo-600">Workspace</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              Team
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Manage members of projects you own.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="sr-only" htmlFor="team-project">
              Select project
            </label>
            <select
              className="max-w-64 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              disabled={isProjectsLoading || projects.length === 0}
              id="team-project"
              onChange={(event) => handleProjectChange(event.target.value)}
              value={selectedProjectId}
            >
              {projects.length === 0 && <option value="">No projects</option>}
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
            <button
              className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              disabled={isProjectsLoading || isMembersLoading}
              onClick={refresh}
              type="button"
            >
              Refresh
            </button>
          </div>
        </header>

        {projectsError && (
          <p
            className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
            role="alert"
          >
            {projectsError}
          </p>
        )}

        {!isProjectsLoading && !projectsError && projects.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
            <h2 className="font-semibold">No projects to manage</h2>
            <p className="mt-2 text-sm text-slate-500">
              You can view the overview and tasks of projects you have joined.
            </p>
            <Link
              className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              to="/projects"
            >
              Go to projects
            </Link>
          </div>
        )}

        {isProjectsLoading && (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
            Loading projects...
          </p>
        )}

        {!isProjectsLoading && projects.length > 0 && selectedProject && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
              <div>
                <h2 className="font-semibold">{selectedProject.name}</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {members?.length ?? 0} member
                  {members?.length === 1 ? "" : "s"}
                </p>
              </div>
              <Link
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                to={`/projects/${selectedProject.id}#team`}
              >
                Manage team
              </Link>
            </div>

            {membersError && (
              <p
                className="m-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
                role="alert"
              >
                {membersError}
              </p>
            )}

            {isMembersLoading && (
              <p className="p-6 text-sm text-slate-600">Loading members...</p>
            )}

            {!isMembersLoading && members && members.length === 0 && (
              <p className="p-6 text-sm text-slate-500">
                This project does not have any members yet.
              </p>
            )}

            {!isMembersLoading && members && members.length > 0 && (
              <ul className="divide-y divide-slate-100">
                {members.map((member) => (
                  <li
                    className="flex items-center gap-3 px-5 py-4 sm:px-6"
                    key={member.user_id}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-semibold text-indigo-700">
                      {getInitials(member.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-800">
                        {member.name}
                        {member.user_id === selectedProject.owner_id && (
                          <span className="ml-2 text-xs font-normal text-indigo-600">
                            Owner
                          </span>
                        )}
                      </p>
                    </div>
                    <p className="hidden text-xs text-slate-400 sm:block">
                      Joined {formatDate(member.joined_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

export default Team;
