import React, { useEffect, useState } from 'react';
import {
  Award,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  Terminal,
  Trophy,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  AuthUser,
  claimAdminAccount,
  fetchAdminStatus,
  fetchLeaderboard,
  LeaderboardEntry,
  loginAdmin,
  loginPlayer,
  registerPlayer,
  VerifiedPlayerProfile,
} from '../services/apiClient';

export type AccountModalTab = 'account' | 'admin' | 'leaderboard';

interface AuthAccountModalProps {
  initialTab?: AccountModalTab;
  authUser: AuthUser | null;
  playerProfile: VerifiedPlayerProfile | null;
  onClose: () => void;
  onAuthSuccess: (user: AuthUser) => void;
  onLogout: () => void;
  onOpenAdminConsole: () => void;
}

export const AuthAccountModal: React.FC<AuthAccountModalProps> = ({
  initialTab = 'account',
  authUser,
  playerProfile,
  onClose,
  onAuthSuccess,
  onLogout,
  onOpenAdminConsole,
}) => {
  const [tab, setTab] = useState<AccountModalTab>(initialTab);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [adminStatus, setAdminStatus] = useState<{
    loaded: boolean;
    adminConfigured: boolean;
    envPasscodeActive: boolean;
  }>({ loaded: false, adminConfigured: true, envPasscodeActive: false });

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(false);

  useEffect(() => {
    setTab(initialTab);
    setErrorMsg(null);
    setInfoMsg(null);
  }, [initialTab]);

  useEffect(() => {
    let active = true;
    fetchAdminStatus().then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        setAdminStatus({
          loaded: true,
          adminConfigured: res.data.adminConfigured,
          envPasscodeActive: res.data.envPasscodeActive,
        });
      } else {
        setAdminStatus({ loaded: true, adminConfigured: true, envPasscodeActive: false });
      }
    });
    return () => {
      active = false;
    };
  }, [authUser]);

  useEffect(() => {
    if (tab !== 'leaderboard') return;
    let active = true;
    setLoadingBoard(true);
    fetchLeaderboard().then((res) => {
      if (!active) return;
      setLoadingBoard(false);
      if (res.ok && res.data) {
        setLeaderboard(res.data.leaderboard);
      }
    });
    return () => {
      active = false;
    };
  }, [tab]);

  const handlePlayerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);

    const res =
      authMode === 'register'
        ? await registerPlayer(username.trim(), password)
        : await loginPlayer(username.trim(), password);

    setBusy(false);
    if (!res.ok || !res.data) {
      setErrorMsg(res.error ?? 'Authentication failed.');
      return;
    }

    setPassword('');
    onAuthSuccess(res.data.user);
    setInfoMsg(
      authMode === 'register'
        ? 'Account created with standard player permissions.'
        : 'Signed in. Matches are now server-verified.'
    );
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);

    const isClaim = adminStatus.loaded && !adminStatus.adminConfigured && !adminStatus.envPasscodeActive;
    const res = isClaim
      ? await claimAdminAccount(adminPassword)
      : await loginAdmin(adminPassword);

    setBusy(false);
    if (!res.ok || !res.data) {
      setErrorMsg(res.error ?? 'Administrator sign-in failed.');
      return;
    }

    setAdminPassword('');
    setAdminStatus((prev) => ({ ...prev, adminConfigured: true }));
    onAuthSuccess(res.data.user);
    onOpenAdminConsole();
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#04060b]/90 p-4">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#090d16] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0d1422] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Arena Account & Ranked Access
              </h2>
              <p className="text-[11px] text-slate-400">
                Server-verified combat history, competitive XP & protected admin controls
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Account Modal"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-white/10 bg-[#0b101b] px-4 pt-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setTab('account');
            }}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 font-semibold transition-colors ${
              tab === 'account'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" />
            Player Account
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setTab('leaderboard');
            }}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 font-semibold transition-colors ${
              tab === 'leaderboard'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            Leaderboard
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setTab('admin');
            }}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 font-semibold transition-colors ${
              tab === 'admin'
                ? 'border-cyan-400 text-cyan-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            Admin Access
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {errorMsg && (
            <div className="rounded-md border border-red-500/40 bg-red-950/60 px-3.5 py-2.5 text-red-200">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-md border border-emerald-500/40 bg-emerald-950/60 px-3.5 py-2.5 text-emerald-200">
              {infoMsg}
            </div>
          )}

          {tab === 'account' && (
            <>
              {authUser && authUser.role === 'player' ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between rounded-lg border border-amber-500/30 bg-[#0d1422] p-4">
                    <div>
                      <div className="text-[11px] text-slate-400">Signed-in Fighter</div>
                      <div className="font-display text-lg font-bold text-white">
                        {authUser.username}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-amber-300">
                        <Award className="h-3.5 w-3.5" />
                        <span>{playerProfile?.rankTier ?? 'Initiate'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{playerProfile?.xp ?? 0} XP</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onLogout}
                      className="flex items-center gap-1.5 rounded-md border border-white/15 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </div>

                  {playerProfile && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-lg border border-white/10 bg-[#080d16] p-3">
                        <div className="text-[11px] text-slate-400">Matches</div>
                        <div className="font-mono-num text-lg font-bold text-white">
                          {playerProfile.matchesPlayed}
                        </div>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-[#080d16] p-3">
                        <div className="text-[11px] text-slate-400">W / L / D</div>
                        <div className="font-mono-num text-lg font-bold text-emerald-300">
                          {playerProfile.wins}-{playerProfile.losses}-{playerProfile.draws}
                        </div>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-[#080d16] p-3">
                        <div className="text-[11px] text-slate-400">Best Combo</div>
                        <div className="font-mono-num text-lg font-bold text-amber-300">
                          {playerProfile.bestCombo}x
                        </div>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-[#080d16] p-3">
                        <div className="text-[11px] text-slate-400">Total Damage</div>
                        <div className="font-mono-num text-lg font-bold text-cyan-300">
                          {playerProfile.totalDamage}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="rounded-lg border border-emerald-500/25 bg-[#080d16] p-3.5 text-[11px] text-slate-300">
                    All ranked matches completed while signed in are verified on the server from your
                    combat event log before XP, rank, and leaderboard entries are updated.
                  </div>
                </div>
              ) : authUser && authUser.role === 'admin' ? (
                <div className="space-y-4">
                  <div className="rounded-lg border border-cyan-500/30 bg-[#0c121e] p-4">
                    <div className="font-semibold text-cyan-300">
                      Administrator Session Active ({authUser.username})
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300">
                      You are currently signed in with administrator privileges. Sign out to play
                      ranked matches under a player account.
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={onOpenAdminConsole}
                        className="flex items-center gap-1.5 rounded-md bg-cyan-600 px-3 py-2 font-semibold text-white hover:bg-cyan-500"
                      >
                        <Terminal className="h-3.5 w-3.5" />
                        Open Developer Console
                      </button>
                      <button
                        type="button"
                        onClick={onLogout}
                        className="flex items-center gap-1.5 rounded-md border border-white/15 bg-slate-800 px-3 py-2 font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={handlePlayerSubmit} className="space-y-4">
                  <div className="flex rounded-lg border border-white/10 bg-[#080d16] p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setErrorMsg(null);
                      }}
                      className={`flex-1 rounded-md py-2 font-semibold transition-colors ${
                        authMode === 'login'
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('register');
                        setErrorMsg(null);
                      }}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-2 font-semibold transition-colors ${
                        authMode === 'register'
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Create Player Account
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                        Fighter Username
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={24}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="e.g. aarav_striker"
                        className="w-full rounded-md border border-white/15 bg-[#080d16] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                        Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={authMode === 'register' ? 8 : 1}
                        maxLength={128}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          authMode === 'register'
                            ? 'Min 8 chars with letter & number'
                            : 'Enter password'
                        }
                        className="w-full rounded-md border border-white/15 bg-[#080d16] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-md bg-amber-500 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-50"
                  >
                    {busy
                      ? 'Verifying...'
                      : authMode === 'register'
                      ? 'Create Account & Sign In'
                      : 'Sign In for Ranked Play'}
                  </button>

                  <p className="text-[11px] text-slate-400">
                    Self-registration always creates a standard player profile. You can also play
                    without signing in using Local Practice mode.
                  </p>
                </form>
              )}
            </>
          )}

          {tab === 'leaderboard' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">Verified Arena Rankings</span>
                <span className="text-[11px] text-slate-400">Server-computed XP & records</span>
              </div>

              {loadingBoard ? (
                <div className="rounded-lg border border-white/10 bg-[#080d16] p-4 text-center text-slate-400">
                  Loading leaderboard...
                </div>
              ) : leaderboard.length === 0 ? (
                <div className="rounded-lg border border-white/10 bg-[#080d16] p-4 text-center text-slate-400">
                  No verified player matches recorded yet. Sign in and finish a 3-round fight to
                  claim #1.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-white/10 bg-[#080d16]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="border-b border-white/10 text-slate-400">
                      <tr>
                        <th className="px-3 py-2">#</th>
                        <th className="px-3 py-2">Fighter</th>
                        <th className="px-3 py-2">Tier</th>
                        <th className="px-3 py-2 text-right">XP</th>
                        <th className="px-3 py-2 text-right">W-L-D</th>
                        <th className="px-3 py-2 text-right">Max Combo</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono-num divide-y divide-white/5">
                      {leaderboard.map((row, idx) => (
                        <tr key={row.username} className="text-slate-200">
                          <td className="px-3 py-2 text-amber-300">{idx + 1}</td>
                          <td className="px-3 py-2 font-sans font-semibold text-white">
                            {row.username}
                          </td>
                          <td className="px-3 py-2 font-sans text-cyan-300">{row.rankTier}</td>
                          <td className="px-3 py-2 text-right font-bold text-amber-300">
                            {row.xp}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {row.wins}-{row.losses}-{row.draws}
                          </td>
                          <td className="px-3 py-2 text-right">{row.bestCombo}x</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'admin' && (
            <>
              {authUser?.role === 'admin' ? (
                <div className="space-y-4">
                  <div className="rounded-lg border border-cyan-500/35 bg-[#0c121e] p-4">
                    <div className="flex items-center gap-2 font-semibold text-cyan-300">
                      <ShieldCheck className="h-4 w-4" />
                      Administrator Verified
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300">
                      Your session is authorized for the Developer Console, AI simulation suite,
                      tuning overrides, and security monitoring.
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={onOpenAdminConsole}
                        className="flex items-center gap-1.5 rounded-md bg-cyan-600 px-3.5 py-2 font-bold text-white hover:bg-cyan-500"
                      >
                        <Terminal className="h-3.5 w-3.5" />
                        Open Developer Console
                      </button>
                      <button
                        type="button"
                        onClick={onLogout}
                        className="flex items-center gap-1.5 rounded-md border border-white/15 bg-slate-800 px-3 py-2 font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleAdminSubmit} className="space-y-4">
                  <div className="rounded-lg border border-cyan-500/30 bg-[#0c121e] p-3.5">
                    <div className="flex items-center gap-2 font-semibold text-cyan-300">
                      <KeyRound className="h-4 w-4" />
                      {adminStatus.loaded &&
                      !adminStatus.adminConfigured &&
                      !adminStatus.envPasscodeActive
                        ? 'First-Run Administrator Setup'
                        : 'Administrator Sign In Required'}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                      {adminStatus.loaded &&
                      !adminStatus.adminConfigured &&
                      !adminStatus.envPasscodeActive
                        ? 'No administrator password has been claimed on this server yet. Set a strong password (10+ characters) to claim the single admin account. This setup locks permanently once claimed.'
                        : adminStatus.envPasscodeActive
                        ? 'Enter the server administrator passcode configured in environment secrets to unlock the Developer Console.'
                        : 'Enter the administrator password to access the Developer Console, AI tuning controls, and security alerts.'}
                    </p>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                      {adminStatus.loaded &&
                      !adminStatus.adminConfigured &&
                      !adminStatus.envPasscodeActive
                        ? 'New Administrator Password (min 10 chars)'
                        : 'Administrator Password'}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={
                        adminStatus.loaded &&
                        !adminStatus.adminConfigured &&
                        !adminStatus.envPasscodeActive
                          ? 10
                          : 1
                      }
                      maxLength={128}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Enter administrator password"
                      className="w-full rounded-md border border-white/15 bg-[#080d16] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !adminStatus.loaded}
                    className="w-full rounded-md bg-cyan-600 py-2.5 text-sm font-bold text-white transition-colors hover:bg-cyan-500 disabled:opacity-50"
                  >
                    {busy
                      ? 'Verifying...'
                      : adminStatus.loaded &&
                        !adminStatus.adminConfigured &&
                        !adminStatus.envPasscodeActive
                      ? 'Claim Admin Access & Open Console'
                      : 'Sign In as Administrator'}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
