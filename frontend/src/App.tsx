import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Dashboard from "./components/dashboard";
import Login from "./components/login";
import ProjectDetail from "./components/project-detail";
import Projects from "./components/projects";
import Register from "./components/register";
import { AuthProvider } from "./lib/auth-context";

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Login />} path="/login" />
          <Route element={<Register />} path="/register" />
          <Route element={<Dashboard />} path="/dashboard" />
          <Route element={<ProjectDetail />} path="/projects/:projectId" />
          <Route element={<Projects />} path="/projects" />
          <Route element={<Navigate replace to="/login" />} path="*" />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;