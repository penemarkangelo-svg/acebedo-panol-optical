import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import PageLoading from "./PageLoading";

export default function ProtectedRoute({ children, loadingFallback }) {
  const { user, loading } = useAuth();

  if (loading) {
    return loadingFallback || <PageLoading />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}
