import { useColorScheme } from 'react-native';

export interface AppPalette {
  bg: string;
  card: string;
  cardAlt: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  primarySoft: string;
  primaryText: string;
  amber: string;
  amberSoft: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
}

export const LIGHT_PALETTE: AppPalette = {
  bg: '#F6F5F0',
  card: '#FFFFFF',
  cardAlt: '#EFECE4',
  text: '#1C1B18',
  textMuted: '#6A675E',
  border: '#E4E0D5',
  primary: '#1E7466',
  primarySoft: '#E3F2EF',
  primaryText: '#FFFFFF',
  amber: '#B45309',
  amberSoft: '#FEF3C7',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
  success: '#15803D',
  successSoft: '#DCFCE7',
};

export const DARK_PALETTE: AppPalette = {
  bg: '#141413',
  card: '#1E1E1C',
  cardAlt: '#292926',
  text: '#F5F4EF',
  textMuted: '#A19E94',
  border: '#32322E',
  primary: '#3AA695',
  primarySoft: '#163530',
  primaryText: '#0E1413',
  amber: '#F59E0B',
  amberSoft: '#3B2B10',
  danger: '#F87171',
  dangerSoft: '#3E1919',
  success: '#4ADE80',
  successSoft: '#15321F',
};

export function useAppPalette(): AppPalette {
  const scheme = useColorScheme();
  return scheme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
}
