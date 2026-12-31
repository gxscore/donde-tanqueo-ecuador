import type { FuelType } from '../types';

export const BLUEPRINT_LIMITS = {
  id: 128,
  stationName: 160,
  brand: 80,
  address: 240,
  city: 80,
  province: 80,
  hours: 160,
  note: 300,
  displayName: 120,
  email: 180,
  minPriceUsd: 0.5,
  maxPriceUsd: 15.0,
} as const;

export function isValidEcuadorCoordinates(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -5.5 &&
    lat <= 2.0 &&
    lng >= -92.5 &&
    lng <= -74.5
  );
}

export function isValidPriceUsd(price: number): boolean {
  return (
    Number.isFinite(price) &&
    price >= BLUEPRINT_LIMITS.minPriceUsd &&
    price <= BLUEPRINT_LIMITS.maxPriceUsd
  );
}

export function isValidFuelType(value: string): value is FuelType {
  return ['extra', 'ecopais', 'super', 'diesel_premium'].includes(value);
}

export function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function isValidUrlOrEmpty(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
