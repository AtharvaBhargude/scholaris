import { useState, type FormEvent } from 'react';
import { Building2, LogOut } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PlatformUser } from '../types/platform.ts';

interface UniversityJoinViewProps {
  user: PlatformUser;
  onJoined: () => Promise<void>;
  onLogout: () => Promise<void>;
  onSkip: () => void;
}

export function UniversityJoinView({ user, onJoined, onLogout, onSkip }: UniversityJoinViewProps) {
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setJoining(true);
    try {
      const response = await authFetch('/api/universities/join', {
        method: 'POST',
        body: JSON.stringify({ joinCode }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not join this university.');
      await onJoined();
    } catch (joinError) {
      setError(joinError instanceof Error ? joinError.message : 'Could not join this university.');
    } finally {
      setJoining(false);
    }
  }

  return (
    <section className="mx-auto w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-7 dark:border-[#1E293B] dark:bg-[#111827]">
      <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/40">
        <Building2 className="h-5 w-5" />
      </div>
      <p className="text-xs font-medium uppercase tracking-wide text-[#2563EB]">University feature</p>
      <h1 className="mt-1 font-display text-2xl font-bold">Join to continue</h1>
      <p className="mt-2 text-sm text-[#475569] dark:text-[#94A3B8]">
        {user.fullName}, this feature uses university courses and academic data. Enter your university code to continue, or skip and keep using the other features.
      </p>
      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="university-code" className="mb-1 block text-xs font-medium">University join code</label>
          <input
            id="university-code"
            type="text"
            required
            value={joinCode}
            onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
            autoComplete="off"
            className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm font-mono uppercase tracking-wider focus:border-[#2563EB] focus:outline-none dark:border-[#1E293B] dark:bg-[#0B1120]"
          />
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
        <button
          type="submit"
          disabled={joining}
          className="w-full rounded-lg bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {joining ? 'Joining...' : 'Join University'}
        </button>
      </form>
      <button
        type="button"
        onClick={onSkip}
        className="mt-4 w-full text-xs font-medium text-[#2563EB] hover:text-blue-700 dark:text-blue-300 dark:hover:text-blue-200"
      >
        Not now — continue to other features
      </button>
      <button
        type="button"
        onClick={onLogout}
        className="mt-5 inline-flex w-full items-center justify-center gap-2 text-xs font-medium text-[#475569] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-white"
      >
        <LogOut className="h-3.5 w-3.5" />
        Sign out
      </button>
    </section>
  );
}
