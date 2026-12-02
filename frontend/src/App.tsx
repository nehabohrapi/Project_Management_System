import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Dashboard from "./components/dashboard";
import Login from "./components/login";
import ProjectDetail from "./components/project-detail";
import Projects from "./components/projects";
import Register from "./components/register";
import TaskDetails from "./components/task-details";
import Tasks from "./components/tasks";
import Team from "./components/team";
import { AuthProvider } from "./lib/auth-context";
import { useAuth } from "./lib/auth-state";

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  return session ? children : <Navigate replace to="/login" />;
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Login />} path="/login" />
          <Route element={<Register />} path="/register" />
          <Route
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
            path="/dashboard"
          />
          <Route
            element={
              <ProtectedRoute>
                <Projects />
              </ProtectedRoute>
            }
            path="/projects"
          />
          <Route
            element={
              <ProtectedRoute>
                <ProjectDetail />
              </ProtectedRoute>
            }
            path="/projects/:projectId"
          />
          <Route
            element={
              <ProtectedRoute>
                <Tasks />
              </ProtectedRoute>
            }
            path="/tasks"
          />
          <Route
            element={
              <ProtectedRoute>
                <TaskDetails />
              </ProtectedRoute>
            }
            path="/tasks/:taskId"
          />
          <Route
            element={
              <ProtectedRoute>
                <Team />
              </ProtectedRoute>
            }
            path="/team"
          />
          <Route element={<Navigate replace to="/login" />} path="*" />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;