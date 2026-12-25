import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { errorMessage } from "../services/api";

export default function LoginPage() {
  const { signIn, user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await signIn(email, password);
      navigate(location.state?.from || "/", { replace: true });
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-page lg:grid-cols-[1fr_1fr]">
      <section className="relative flex min-h-72 flex-col justify-between overflow-hidden bg-navy p-6 text-white sm:p-10 lg:min-h-screen lg:p-14">
        <div className="absolute -right-24 -top-24 hidden h-96 w-96 rounded-full border-[44px] border-white/5 lg:block" />
        <div className="relative flex flex-wrap items-center gap-4">
          <img src="/MOURITech.jpg" alt="Mouri Tech" className="h-14 w-36 rounded bg-white object-contain px-2" />
          <div>
            <p className="text-lg font-bold tracking-tight">RioDesk</p>
            <p className="text-xs text-slate-300">Powered by Mouri Tech</p>
          </div>
        </div>
        <div className="relative mt-10 max-w-xl lg:my-auto">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
            Support that keeps your work moving.
          </h1>
          <p className="mt-5 max-w-lg leading-7 text-slate-200">
            Raise a request, follow every update, and get connected with the right support team.
          </p>
        </div>
        <p className="relative mt-8 text-xs text-slate-300">Internal Service Portal | Mouri Tech</p>
      </section>
      <section className="flex items-center justify-center bg-white px-5 py-12 sm:px-10">
        <div className="w-full max-w-md">
          <p className="text-sm font-semibold text-brand-blue">Welcome back</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-ink">Sign in to your workspace</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Use your configured Mouri Tech account to continue.</p>

          {error && <p role="alert" className="alert-error mt-6">{error}</p>}
          <form onSubmit={submit} className="mt-7 space-y-5">
            <div>
              <label className="field-label" htmlFor="email">Work email</label>
              <input
                id="email"
                type="email"
                autoComplete="username"
                className="field"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>
            <div>
              <label className="field-label" htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                className="field"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
              />
            </div>
            <button type="submit" className="btn-primary w-full" disabled={busy}>
              {busy ? "Signing in…" : "Sign In"}
            </button>
          </form>
          <p className="mt-6 text-xs leading-5 text-slate-400">
            Demo accounts are created from the backend <code>.env</code> configuration. See the README for local credentials.
          </p>
        </div>
      </section>
    </main>
  );
}
