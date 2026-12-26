import React, { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ExternalLink, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const ALLOWED_DESTINATIONS = new Set(['/dashboard', '/upload', '/alerts', '/history']);

export default function LoginPage() {
  const { isAuthenticated, signInWithGoogle, authError, needsStandaloneLink, standaloneUrl } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [submitting, setSubmitting] = useState(false);

  const requestedFrom = location.state?.from;
  const destination = ALLOWED_DESTINATIONS.has(requestedFrom) ? requestedFrom : '/dashboard';

  if (isAuthenticated) {
    return <Navigate to={destination} replace />;
  }

  const handleSignIn = async () => {
    setSubmitting(true);
    try {
      const user = await signInWithGoogle();
      if (user) {
        navigate(destination, { replace: true });
      }
    } catch {
      // Displayed via authError banner
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center bg-transparent px-4 py-8">
      <div className="w-full max-w-sm rounded-2xl border border-white/[0.15] bg-black/55 p-6 shadow-[0_24px_80px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/30 bg-white/[0.07]">
            <Shield className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-white">Vyroxis</h1>
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-zinc-400">
              Cyber Threat Detection
            </p>
          </div>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-zinc-300">
          Upload CSV or JSON network logs, detect anomalies with Isolation Forest, review alerts, and track response actions.
        </p>

        {authError && (
          <div className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200" role="alert">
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
