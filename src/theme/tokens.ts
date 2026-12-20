/**
 * Canonical CHATOFF AI theme tokens matching Android Color.kt, Theme.kt, and Type.kt.
 * Single source of truth for Light/Dark palettes and reading text scale multipliers.
 */

import type { TextScale } from '../types/chat';

export const ANDROID_LIGHT_TOKENS = {
  canvas: '#F4FAF7',
  surface: '#FFFFFF',
  surfaceVariant: '#E7F4ED',
  primary: '#059669',
  onPrimary: '#FFFFFF',
  primaryContainer: '#E7F4ED',
  onPrimaryContainer: '#064E3B',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  border: '#D5E6DD',
  error: '#DC2626',
} as const;

export const ANDROID_DARK_TOKENS = {
  canvas: '#0B1215',
  surface: '#121E23',
  surfaceVariant: '#192A30',
  primary: '#10B981',
  onPrimary: '#042F21',
  primaryContainer: '#10372B',
  onPrimaryContainer: '#A7F3D0',
  textPrimary: '#EDF4F0',
  textSecondary: '#94A8A0',
  border: '#22363D',
  error: '#F87171',
} as const;

export const TEXT_SCALE_MULTIPLIERS: Record<TextScale, number> = {
  small: 0.9,
  standard: 1.0,
  large: 1.15,
};

/**
 * Known drifted hex values identified in the Phase 9 audit that must not
 * reappear in Web component styles.
 */
export const FORBIDDEN_DRIFTED_HEXES = [
  '#14332A',
  '#132924',
  '#6EE7B7',
  '#D6E6DD',
  '#E3EFE8',
  '#E6F1EB',
  '#1E3038',
  '#21353E',
  '#233740',
  '#101B20',
  '#0E181C',
  '#172830',
  '#192A31',
  '#1A2A31',
  '#ECF7F1',
  '#64748B',
] as const;
