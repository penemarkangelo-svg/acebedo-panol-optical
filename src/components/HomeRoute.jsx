import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../lib/supabaseClient";
import LandingPage from "../pages/LandingPage";

export default function HomeRoute({ children, loadingFallback, errorFallback }) {
  const { user, loading } = useAuth();
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const userId = user?.id;

  useEffect(() => {
    if (!userId || loading) return undefined;
    let active = true;
    supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle()
      .then(({ data, error }) => {
        if (active) setResult({ userId, role: data?.role, error: Boolean(error) });
      })
      .catch(() => {
        if (active) setResult({ userId, error: true });
      });
    return () => { active = false; };
  }, [userId, loading, retry]);

  if (loading || (userId && result?.userId !== userId)) {
    return loadingFallback || (
      <div className="grid min-h-screen place-items-center bg-[var(--acebedo-background)]" role="status">
        <span className="h-8 w-8 rounded-full border-4 border-[#B8242F] border-t-transparent motion-safe:animate-spin" aria-hidden="true" />
        <span className="sr-only">Loading the home page</span>
      </div>
    );
  }
  if (!userId) return <LandingPage />;
  if (result.error) {
    const retryAccess = () => { setResult(null); setRetry((count) => count + 1); };
    if (errorFallback) return errorFallback(retryAccess);
    return (
      <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-3 px-6 text-center">
        <p role="alert">Your account could not be checked right now. Please try again.</p>
        <button type="button" className="rounded border px-4 py-2" onClick={retryAccess}>Try again</button>
      </div>
    );
  }
  return result.role === "admin" ? <Navigate to="/admin" replace /> : (children ?? <LandingPage />);
}
