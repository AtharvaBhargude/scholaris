import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { executeVoiceAction } from './executeVoiceAction.ts';
import type { VoiceAction, VoiceActionResult, VoiceActionTab } from '../types/voice.ts';

interface VoiceActionContextValue {
  requestAction: (action: VoiceAction) => Promise<VoiceActionResult>;
}

const VoiceActionContext = createContext<VoiceActionContextValue | null>(null);

const VALID_VOICE_ACTION_TABS: ReadonlySet<VoiceActionTab> = new Set([
  'dashboard',
  'admission',
  'students',
  'quizzes',
  'practice',
  'performance',
  'resume',
  'career',
  'learning',
  'interview',
  'settings',
]);

export function VoiceActionProvider({
  children,
  onNavigate,
  onActionCompleted,
  isDeveloper,
}: {
  children: ReactNode;
  onNavigate: (tab: VoiceActionTab) => void;
  onActionCompleted: (tab: VoiceActionTab) => void;
  isDeveloper: boolean;
}) {
  const requestAction = useCallback(async (action: VoiceAction): Promise<VoiceActionResult> => {
    if (isDeveloper) {
      return { ok: false, message: 'Voice editing is not enabled for developer controls.' };
    }
    if (!VALID_VOICE_ACTION_TABS.has(action.targetTab)) {
      return { ok: false, message: 'This voice action is not available in the requested tab.' };
    }

    onNavigate(action.targetTab);
    try {
      const result = await executeVoiceAction(action);
      onActionCompleted(action.targetTab);
      return result;
    } catch (error: unknown) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'The requested voice action failed.',
      };
    }
  }, [isDeveloper, onActionCompleted, onNavigate]);

  return (
    <VoiceActionContext.Provider value={{ requestAction }}>
      {children}
    </VoiceActionContext.Provider>
  );
}

export function useVoiceActionRequest() {
  return useContext(VoiceActionContext)?.requestAction ?? null;
}
