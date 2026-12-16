import type { NavSection } from './platform.ts';

export type VoiceActionValue =
  | string
  | number
  | boolean
  | null
  | VoiceActionValue[]
  | { [key: string]: VoiceActionValue };

export type VoiceActionTab = Exclude<NavSection, 'developer-dashboard' | 'developer-reports'>;

export interface VoiceAction {
  id: string;
  targetTab: VoiceActionTab;
  operation: string;
  summary: string;
  fields: Record<string, VoiceActionValue>;
}

export interface VoiceActionResult {
  ok: boolean;
  message: string;
}
