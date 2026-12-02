import axios from "axios";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api, type ApiResponse } from "../lib/api";

type RegisteredUser = {
  id: number;
  name: string;
  email: string;
  created_at: string;
};

type ApiError = {
  message?: string;
};

function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await api.post<ApiResponse<RegisteredUser>>(
        "/api/auth/register",
        { name, email, password },
      );
      setNotice(`${response.data.message}. You can now log in.`);
      setPassword("");
      setConfirmPassword("");
    } catch (requestError: unknown) {
      if (axios.isAxiosError<ApiError>(requestError)) {
        setError(
          requestError.response?.data.message ??
            (requestError.response
              ? "Registration failed. Please try again."
              : "Could not connect to the server. Check that the backend is running."),
        );
      } else if (requestError instanceof Error) {
        setError(requestError.message);
      } else {
        setError("An unexpected error occurred.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-100 px-4 py-10">
      <section className="w-full max-w-md rounded-xl bg-white p-8 shadow-lg">
        <h1 className="mb-2 text-center text-3xl font-bold">Create Account</h1>
        <p className="mb-8 text-center text-gray-500">
          Join your Project Management System
        </p>

        <form className="space-y-5" onSubmit={handleSubmit}>
          <div>
            <label className="mb-2 block font-medium" htmlFor="register-name">
              Full Name
            </label>
            <input
              autoComplete="name"
              className="w-full rounded-lg border border-gray-300 p-3 outline-none focus:ring-2 focus:ring-blue-500"
              id="register-name"
              onChange={(event) => setName(event.target.value)}
              placeholder="Enter your full name"
              required
              value={name}
            />
          </div>

          <div>
            <label className="mb-2 block font-medium" htmlFor="register-email">
              Email Address
            </label>
            <input
              autoComplete="email"
              className="w-full rounded-lg border border-gray-300 p-3 outline-none focus:ring-2 focus:ring-blue-500"
              id="register-email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Enter your email"
              required
              type="email"
              value={email}
            />
          </div>

          <div>
            <label
              className="mb-2 block font-medium"
              htmlFor="register-password"
            >
              Password
            </label>
            <input
              autoComplete="new-password"
              className="w-full rounded-lg border border-gray-300 p-3 outline-none focus:ring-2 focus:ring-blue-500"
              id="register-password"
              minLength={8}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Create a password (at least 8 characters)"
              required
              type="password"
              value={password}
            />
          </div>

          <div>
            <label
              className="mb-2 block font-medium"
              htmlFor="register-confirm-password"
            >
              Confirm Password
            </label>
            <input
              autoComplete="new-password"
              className="w-full rounded-lg border border-gray-300 p-3 outline-none focus:ring-2 focus:ring-blue-500"
              id="register-confirm-password"
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="Re-enter your password"
              required
              type="password"
              value={confirmPassword}
            />
          </div>

          {error && (
            <p className="text-sm text-red-600" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="text-sm text-blue-700" role="status">
              {notice}
            </p>
          )}

          <button
            className="w-full rounded-lg bg-blue-600 py-3 font-semibold text-white transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting ? "Creating account..." : "Create Account"}
          </button>
        </form>

        <p className="mt-6 text-center text-gray-500">
          Already have an account?
          <Link className="ml-1 text-blue-600 hover:text-blue-700" to="/login">
            Log in
          </Link>
        </p>
      </section>
    </main>
  );
}

export default Register;