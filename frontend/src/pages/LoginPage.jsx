import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function LoginPage() {
  const { isAuthenticated, login } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('admin@vyroxis.local');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      addToast(`Welcome back, ${user.full_name}`, 'success');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err?.response?.data?.error || 'Unable to sign in. Verify backend server is running.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail, demoPass) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setError('');
  };

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center bg-transparent p-3.5 sm:p-6">
      <div className="relative z-10 grid w-full max-w-[920px] grid-cols-1 overflow-hidden rounded-2xl border border-white/[0.15] bg-black/58 shadow-[0_24px_80px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl md:grid-cols-12">
        {/* Left Feature Column */}
        <div className="flex flex-col justify-between bg-black/45 p-6 sm:p-8 md:col-span-5 border-b md:border-b-0 md:border-r border-white/[0.09]">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-white/[0.07] border border-white/30">
                <ShieldCheck className="h-5 w-5 sm:h-6 sm:w-6 text-white" />
              </div>
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">
                  VYROXIS
                </h1>
                <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-sky-300">
                  Autonomous SOC
                </p>
              </div>
            </div>

            <h2 className="mt-6 sm:mt-8 font-display text-lg sm:text-xl font-semibold leading-snug text-white">
              AI-Powered Autonomous Cyber Threat Detection and Response System
            </h2>
            <p className="mt-2 font-medium text-xs text-emerald-300">
              &ldquo;See the Threat. Predict the Attack. Defend the Future.&rdquo;
            </p>
            <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">
              Monitor network activity metadata, isolate behavioral anomalies with Scikit-learn
              Isolation Forest, triage alerts, and approve safe simulated containment policies.
            </p>

            <div className="mt-5 sm:mt-7 hidden sm:block space-y-2.5 text-xs text-zinc-300">
              {[
                'Real-time Isolation Forest anomaly scoring & explanations',
                'Interactive Demo Mode with simulated attack vectors',
                'Incident workflow, simulated IP blocking & PDF/CSV reports',
              ].map((line) => (
                <div key={line} className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-white" />
                  <span>{line}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 sm:mt-8 rounded-xl border border-white/[0.12] bg-white/[0.04] p-3">
            <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-200">
              <KeyRound className="h-3.5 w-3.5 text-white" /> Safe Demo Mode
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
              Telemetry and simulated IP blocks stay inside demo storage with no destructive network changes.
            </p>
          </div>
        </div>

        {/* Right Form Column */}
        <div className="p-6 sm:p-9 md:col-span-7 flex flex-col justify-center">
          <div>
            <h3 className="font-display text-xl font-semibold text-white">Sign In</h3>
            <p className="mt-1 text-xs text-zinc-400">
              Authenticate to open the Vyroxis Security Operations Console.
            </p>
          </div>

          {error && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-400/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-300" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="login-email" className="soc-label">Email or Username</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="login-email"
                  type="text"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@vyroxis.local"
                  className="soc-input pl-10 h-11"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="soc-label">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="soc-input pl-10 pr-10 h-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 transition hover:text-white"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              id="login-submit-btn"
              disabled={submitting}
              className="group soc-btn-primary w-full h-11 text-sm mt-1"
            >
              {submitting ? 'Authenticating...' : 'Access SOC Console'}
              {!submitting && (
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              )}
            </button>
          </form>

          {/* Demo Credential Quick-Fill */}
          <div className="mt-6 border-t border-white/[0.09] pt-5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 mb-2.5">
              Demo Accounts (Click to fill)
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                id="demo-admin-fill"
                onClick={() => fillDemo('admin@vyroxis.local', 'Admin@12345')}
                className="group rounded-lg border border-white/[0.16] bg-white/[0.04] px-3.5 py-2.5 text-left transition-all duration-150 hover:-translate-y-[1px] hover:border-white/55 hover:bg-white/[0.11] active:translate-y-0 active:scale-[0.98]"
              >
                <p className="text-xs font-semibold text-white">Lead Admin</p>
                <p className="mt-0.5 font-mono text-[10px] text-zinc-300">admin@vyroxis.local</p>
                <p className="font-mono text-[10px] text-zinc-500 group-hover:text-zinc-300">Pass: Admin@12345</p>
              </button>
              <button
                type="button"
                id="demo-analyst-fill"
                onClick={() => fillDemo('analyst@vyroxis.local', 'Analyst@123')}
                className="group rounded-lg border border-white/[0.16] bg-white/[0.04] px-3.5 py-2.5 text-left transition-all duration-150 hover:-translate-y-[1px] hover:border-white/55 hover:bg-white/[0.11] active:translate-y-0 active:scale-[0.98]"
              >
                <p className="text-xs font-semibold text-white">SOC Analyst</p>
                <p className="mt-0.5 font-mono text-[10px] text-zinc-300">analyst@vyroxis.local</p>
                <p className="font-mono text-[10px] text-zinc-500 group-hover:text-zinc-300">Pass: Analyst@123</p>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
