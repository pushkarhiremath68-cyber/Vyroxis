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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-obsidian p-4 sm:p-6">
      <div className="pointer-events-none absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-cyber-blue/10 blur-[110px]" />
      <div className="pointer-events-none absolute -bottom-32 right-1/4 h-96 w-96 rounded-full bg-cyber-green/10 blur-[110px]" />

      <div className="relative z-10 grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-2xl border border-slate-700/50 bg-navy-900/85 shadow-2xl backdrop-blur-xl md:grid-cols-12">
        {/* Left Feature Column */}
        <div className="flex flex-col justify-between bg-navy-950/90 p-8 md:col-span-5 border-b md:border-b-0 md:border-r border-slate-800/80">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-cyber-green/20 to-cyber-blue/20 border border-cyber-green/40 shadow-glowGreen">
                <ShieldCheck className="h-6 w-6 text-cyber-green" />
              </div>
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-white">
                  Vyro<span className="text-cyber-blue">xis</span>
                </h1>
                <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-cyber-green">
                  Autonomous SOC
                </p>
              </div>
            </div>

            <h2 className="mt-8 font-display text-xl font-semibold leading-snug text-white">
              Enterprise Cyber Threat Detection &amp; Response
            </h2>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              Monitor network activity metadata, isolate behavioral anomalies with Scikit-learn
              Isolation Forest, investigate alerts, and approve safe simulated containment policies.
            </p>

            <div className="mt-7 space-y-3 text-xs text-slate-300">
              {[
                'Real-time Isolation Forest anomaly scoring & explanations',
                'Interactive Demo Mode with simulated attack vectors',
                'Incident workflow, simulated IP blocking & PDF/CSV reports',
              ].map((line) => (
                <div key={line} className="flex items-start gap-2.5">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-cyber-green" />
                  <span>{line}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 rounded-xl border border-sky-500/25 bg-sky-500/5 p-3.5">
            <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-sky-300">
              <KeyRound className="h-3.5 w-3.5" /> Safe Demo Environment
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              All pre-seeded telemetry and simulated IP blocks operate strictly in demo mode with no
              destructive network changes.
            </p>
          </div>
        </div>

        {/* Right Form Column */}
        <div className="p-8 sm:p-10 md:col-span-7 flex flex-col justify-center">
          <div>
            <h3 className="font-display text-xl font-semibold text-white">Operator Sign In</h3>
            <p className="mt-1 text-xs text-slate-400">
              Authenticate to access the Vyroxis Security Operations Console.
            </p>
          </div>

          {error && (
            <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="soc-label">Email or Username</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="login-email"
                  type="text"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@vyroxis.local"
                  className="soc-input pl-10"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="soc-label">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="soc-input pl-10 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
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
              className="soc-btn-primary w-full py-2.5 text-sm shadow-glowBlue mt-2"
            >
              {submitting ? 'Authenticating...' : 'Access SOC Console'}
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          {/* Demo Credential Quick-Fill */}
          <div className="mt-7 border-t border-slate-800/80 pt-5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-3">
              Demo Credentials (Click to auto-fill)
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                id="demo-admin-fill"
                onClick={() => fillDemo('admin@vyroxis.local', 'Admin@12345')}
                className="rounded-lg border border-cyber-blue/30 bg-cyber-blue/5 px-3 py-2.5 text-left transition hover:border-cyber-blue/60 hover:bg-cyber-blue/10"
              >
                <p className="text-xs font-semibold text-sky-300">Lead Admin</p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-400">admin@vyroxis.local</p>
                <p className="font-mono text-[10px] text-slate-500">Pass: Admin@12345</p>
              </button>
              <button
                type="button"
                id="demo-analyst-fill"
                onClick={() => fillDemo('analyst@vyroxis.local', 'Analyst@123')}
                className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2.5 text-left transition hover:border-emerald-400/60 hover:bg-emerald-500/10"
              >
                <p className="text-xs font-semibold text-cyber-green">SOC Analyst</p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-400">analyst@vyroxis.local</p>
                <p className="font-mono text-[10px] text-slate-500">Pass: Analyst@123</p>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
