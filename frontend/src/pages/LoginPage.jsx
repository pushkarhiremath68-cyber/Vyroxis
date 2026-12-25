import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ExternalLink, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { isAuthenticated, signInWithGoogle, authError, needsStandaloneLink, standaloneUrl } = useAuth();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSignIn = async () => {
    setSubmitting(true);
    try {
      const user = await signInWithGoogle();
      if (user) {
        navigate('/dashboard', { replace: true });
      }
    } catch {
      // Displayed via authError banner
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-canvas px-4 py-8">
      <div className="panel w-full max-w-sm p-6 sm:p-8">
        <div className="flex items-center gap-2.5">
          <Shield className="h-6 w-6 text-sky-400" />
          <h1 className="text-xl font-semibold tracking-tight text-white">Vyroxis</h1>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-400">
          Upload CSV or JSON network logs, detect anomalies with Isolation Forest, review alerts, and track response actions.
        </p>

        {authError && (
          <div className="mt-4 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200" role="alert">
            {authError}
          </div>
        )}

        <div className="mt-6 space-y-3">
          <button
            type="button"
            id="google-signin-btn"
            onClick={handleSignIn}
            disabled={submitting}
            className="btn-primary w-full"
          >
            {submitting ? 'Signing in...' : 'Sign in with Google'}
          </button>

          {needsStandaloneLink && (
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary w-full text-xs"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open in Browser to Sign In
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
