import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  Database,
  RefreshCw,
  ShieldBan,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';

type DeveloperPage = 'dashboard' | 'reports';

interface DeveloperConsoleModuleProps {
  page: DeveloperPage;
  onNavigate: (page: DeveloperPage) => void;
  onDemoLoginSettingChange: (enabled: boolean) => void;
}

interface DeveloperMetrics {
  users: number;
  bannedUsers: number;
  universities: number;
  onlineUsers: number;
  apiRequests24h: number;
  aiRequests24h: number;
  sandboxApiRequests24h: number;
  ratingCount: number;
  averageRating: number;
  openReports: number;
  databaseRecords: number;
  databaseSizeBytes: number;
}

interface DeveloperUser {
  id: number;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  createdAt: string;
  universityName: string | null;
}

interface UserReport {
  id: number;
  category: string;
  message: string;
  createdAt: string;
  reporterName: string;
  reporterEmail: string;
  universityName: string | null;
}

interface ApiRoute {
  path: string;
  requests: number;
}

const numberFormat = new Intl.NumberFormat();

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${numberFormat.format(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`;
}

export function DeveloperConsoleModule({ page, onNavigate, onDemoLoginSettingChange }: DeveloperConsoleModuleProps) {
  const [metrics, setMetrics] = useState<DeveloperMetrics | null>(null);
  const [routes, setRoutes] = useState<ApiRoute[]>([]);
  const [users, setUsers] = useState<DeveloperUser[]>([]);
  const [reports, setReports] = useState<UserReport[]>([]);
  const [demoLoginEnabled, setDemoLoginEnabled] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingUserId, setSavingUserId] = useState<number | null>(null);
  const [savingDemoLogin, setSavingDemoLogin] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchJson = useCallback(async <T,>(url: string, init?: RequestInit): Promise<T> => {
    const response = await authFetch(url, init);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || `Request failed (${response.status}).`);
    return body as T;
  }, []);

  const loadPage = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (page === 'dashboard') {
        const [metricData, userData, settingsData] = await Promise.all([
          fetchJson<{ metrics: DeveloperMetrics; busiestApiRoutes: ApiRoute[] }>('/api/developer/metrics'),
          fetchJson<{ users: DeveloperUser[] }>('/api/developer/users'),
          fetchJson<{ demoLoginEnabled: boolean }>('/api/developer/settings'),
        ]);
        setMetrics(metricData.metrics);
        setRoutes(metricData.busiestApiRoutes);
        setUsers(userData.users);
        setDemoLoginEnabled(settingsData.demoLoginEnabled);
        onDemoLoginSettingChange(settingsData.demoLoginEnabled);
      } else {
        const reportData = await fetchJson<{ reports: UserReport[] }>('/api/developer/reports');
        setReports(reportData.reports);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load developer data.');
    } finally {
      setLoading(false);
    }
  }, [fetchJson, onDemoLoginSettingChange, page]);

  useEffect(() => {
    void loadPage();
    if (page !== 'dashboard') return;
    const intervalId = window.setInterval(() => void loadPage(), 30_000);
    return () => window.clearInterval(intervalId);
  }, [loadPage, page]);

  async function setUserActive(user: DeveloperUser) {
    const isActive = !user.isActive;
    setSavingUserId(user.id);
    setError(null);
    setNotice(null);
    try {
      await fetchJson(`/api/developer/users/${user.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive }),
      });
      setUsers((current) => current.map((item) => item.id === user.id ? { ...item, isActive } : item));
      setNotice(`${user.fullName} ${isActive ? 'unbanned' : 'banned'} successfully.`);
      const metricData = await fetchJson<{ metrics: DeveloperMetrics }>('/api/developer/metrics');
      setMetrics(metricData.metrics);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Could not update user status.');
    } finally {
      setSavingUserId(null);
    }
  }

  async function clearAllReports() {
    if (!window.confirm('Permanently delete all user reports? This cannot be undone.')) return;
    setClearing(true);
    setError(null);
    setNotice(null);
    try {
      const result = await fetchJson<{ cleared: number }>('/api/developer/reports', { method: 'DELETE' });
      setReports([]);
      setNotice(`${numberFormat.format(result.cleared)} report${result.cleared === 1 ? '' : 's'} cleared.`);
      const metricData = await fetchJson<{ metrics: DeveloperMetrics }>('/api/developer/metrics');
      setMetrics(metricData.metrics);
    } catch (clearError) {
      setError(clearError instanceof Error ? clearError.message : 'Could not clear reports.');
    } finally {
      setClearing(false);
    }
  }

  async function updateDemoLoginSetting() {
    if (demoLoginEnabled === null) return;
    const enabled = !demoLoginEnabled;
    setSavingDemoLogin(true);
    setError(null);
    setNotice(null);
    try {
      const result = await fetchJson<{ demoLoginEnabled: boolean }>('/api/developer/settings/demo-login', {
        method: 'PUT',
        body: JSON.stringify({ enabled }),
      });
      setDemoLoginEnabled(result.demoLoginEnabled);
      onDemoLoginSettingChange(result.demoLoginEnabled);
      setNotice(`Mock login ${result.demoLoginEnabled ? 'enabled' : 'disabled'}.`);
    } catch (settingError) {
      setError(settingError instanceof Error ? settingError.message : 'Could not update mock login setting.');
    } finally {
      setSavingDemoLogin(false);
    }
  }

  const metricCards = metrics ? [
    { label: 'Registered users', value: metrics.users, icon: Users, note: 'Excludes demo and developer accounts' },
    { label: 'Online now', value: metrics.onlineUsers, icon: Activity, note: 'Active in the last 5 minutes' },
    { label: 'API requests', value: metrics.apiRequests24h, icon: Activity, note: 'All users, incl. sandbox · last 24h' },
    { label: 'AI API requests', value: metrics.aiRequests24h, icon: Activity, note: 'All users, incl. sandbox · last 24h' },
    { label: 'Sandbox API hits', value: metrics.sandboxApiRequests24h, icon: Activity, note: 'Demo accounts · last 24 hours' },
    {
      label: 'App rating',
      value: metrics.ratingCount > 0 ? `${metrics.averageRating.toFixed(1)} / 5` : 'No ratings',
      icon: Star,
      note: `${numberFormat.format(metrics.ratingCount)} submitted rating${metrics.ratingCount === 1 ? '' : 's'}`,
    },
    { label: 'Universities', value: metrics.universities, icon: Building2, note: 'Registered institutions' },
    { label: 'Banned users', value: metrics.bannedUsers, icon: ShieldBan, note: 'Non-demo accounts' },
    { label: 'Database size', value: formatBytes(metrics.databaseSizeBytes), icon: Database, note: `${numberFormat.format(metrics.databaseRecords)} tracked records` },
    { label: 'Open reports', value: metrics.openReports, icon: ShieldBan, note: 'Submitted by users' },
  ] : [];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-5 dark:border-[#1E293B] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-[#2563EB]">Private developer console</p>
          <h1 className="mt-1 font-display text-2xl font-bold">{page === 'reports' ? 'User Reports' : 'Platform Metrics'}</h1>
          <p className="mt-1 text-sm text-[#475569] dark:text-[#94A3B8]">
            Platform-wide monitoring. Sandbox API traffic is counted separately; demo accounts are excluded from user management.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            aria-pressed={page === 'dashboard'}
            className={`rounded-lg border px-3 py-2 text-xs font-semibold ${page === 'dashboard' ? 'border-[#2563EB] bg-blue-50 text-[#1D4ED8] dark:bg-blue-950/30 dark:text-blue-300' : 'border-[#E2E8F0] dark:border-[#1E293B]'}`}
          >
            Metrics &amp; Users
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            aria-pressed={page === 'reports'}
            className={`rounded-lg border px-3 py-2 text-xs font-semibold ${page === 'reports' ? 'border-[#2563EB] bg-blue-50 text-[#1D4ED8] dark:bg-blue-950/30 dark:text-blue-300' : 'border-[#E2E8F0] dark:border-[#1E293B]'}`}
          >
            Reports
          </button>
          <button
            type="button"
            onClick={() => void loadPage()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs font-medium dark:border-[#1E293B]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{notice}</p>}

      {loading && !metrics && page === 'dashboard' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((item) => <div key={item} className="h-28 animate-pulse rounded-xl border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#111827]" />)}
        </div>
      ) : page === 'dashboard' ? (
        <div className="space-y-8">
          <section className="flex flex-col gap-4 rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1E293B] dark:bg-[#111827] sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-semibold">Mock sandbox login</h2>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                When disabled, demo login buttons are hidden and the server rejects sandbox sign-ins.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={demoLoginEnabled === true}
              disabled={demoLoginEnabled === null || savingDemoLogin}
              onClick={() => void updateDemoLoginSetting()}
              className={`inline-flex min-w-28 items-center justify-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold disabled:opacity-50 ${
                demoLoginEnabled
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#CBD5E1]'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${demoLoginEnabled ? 'bg-emerald-500' : 'bg-slate-400'}`} />
              {savingDemoLogin ? 'Saving...' : demoLoginEnabled === null ? 'Loading...' : demoLoginEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </section>

          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {metricCards.map(({ label, value, icon: Icon, note }) => (
              <article key={label} className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1E293B] dark:bg-[#111827]">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{label}</p>
                  <Icon className="h-4 w-4 text-[#2563EB]" />
                </div>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums">{typeof value === 'number' ? numberFormat.format(value) : value}</p>
                <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">{note}</p>
              </article>
            ))}
          </section>

          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1E293B] dark:bg-[#111827]">
            <h2 className="font-display text-base font-semibold">Most-used API routes · last 24 hours</h2>
            <div className="mt-4 divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
              {routes.length ? routes.map((route) => (
                <div key={route.path} className="flex items-center justify-between gap-4 py-2.5 text-xs">
                  <code className="truncate text-[#475569] dark:text-[#CBD5E1]">{route.path}</code>
                  <span className="font-mono font-semibold tabular-nums">{numberFormat.format(route.requests)}</span>
                </div>
              )) : <p className="py-3 text-xs text-[#64748B]">No recorded API requests in this period.</p>}
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#111827]">
            <div className="border-b border-[#E2E8F0] px-5 py-4 dark:border-[#1E293B]">
              <h2 className="font-display text-base font-semibold">User access</h2>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">Ban or restore a non-demo account. The developer account cannot be modified here.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] dark:bg-[#0B1120] dark:text-[#94A3B8]">
                  <tr><th className="px-5 py-3 font-medium">User</th><th className="px-5 py-3 font-medium">University</th><th className="px-5 py-3 font-medium">Role</th><th className="px-5 py-3 font-medium">Status</th><th className="px-5 py-3 text-right font-medium">Action</th></tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                  {users.map((user) => (
                    <tr key={user.id}>
                      <td className="px-5 py-3"><p className="font-semibold">{user.fullName}</p><p className="mt-0.5 text-[#64748B]">{user.email}</p></td>
                      <td className="px-5 py-3 text-[#475569] dark:text-[#CBD5E1]">{user.universityName || 'Legacy / unassigned'}</td>
                      <td className="px-5 py-3 capitalize">{user.role}</td>
                      <td className="px-5 py-3"><span className={user.isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}>{user.isActive ? 'Active' : 'Banned'}</span></td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          disabled={savingUserId === user.id}
                          onClick={() => void setUserActive(user)}
                          className={`rounded-md px-3 py-1.5 font-semibold disabled:opacity-50 ${user.isActive ? 'bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/30 dark:text-red-300' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-300'}`}
                        >
                          {savingUserId === user.id ? 'Saving...' : user.isActive ? 'Ban' : 'Unban'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!users.length && <tr><td colSpan={5} className="px-5 py-8 text-center text-[#64748B]">No registered users yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : (
        <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-4 border-b border-[#E2E8F0] px-5 py-4 dark:border-[#1E293B]">
            <div>
              <h2 className="font-display text-base font-semibold">Submitted reports</h2>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">Visible only in this developer console.</p>
            </div>
            <button
              type="button"
              onClick={() => void clearAllReports()}
              disabled={clearing || reports.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/30"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {clearing ? 'Clearing...' : 'Clear all'}
            </button>
          </div>
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
            {reports.map((report) => (
              <article key={report.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">{report.category}</span>
                    <p className="mt-2 text-xs font-semibold">{report.reporterName} <span className="font-normal text-[#64748B]">· {report.reporterEmail}</span></p>
                    <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">{report.universityName || 'Legacy / unassigned'} · {new Date(report.createdAt).toLocaleString()}</p>
                  </div>
                </div>
                <p className="mt-3 whitespace-pre-wrap text-sm text-[#334155] dark:text-[#CBD5E1]">{report.message}</p>
              </article>
            ))}
            {!reports.length && <p className="p-8 text-center text-sm text-[#64748B] dark:text-[#94A3B8]">No reports have been submitted.</p>}
          </div>
        </section>
      )}
    </div>
  );
}
