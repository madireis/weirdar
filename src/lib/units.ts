import type { UnitType } from '../types/model';

export const UNIT_TO_MM: Record<UnitType, number> = {
  mm: 1,
  cm: 10,
  in: 25.4,
  m: 1000,
};

export const MM_TO_METERS = 0.001;

export function toMm(value: number, unit: UnitType): number {
  return value * UNIT_TO_MM[unit];
}

export function fromMm(mm: number, unit: UnitType): number {
  return mm / UNIT_TO_MM[unit];
}

export function formatDimension(mm: number, unit: UnitType): string {
  const val = fromMm(mm, unit);
  if (unit === 'mm') return val.toFixed(1).replace(/\.0$/, '');
  if (unit === 'cm') return val.toFixed(2).replace(/\.?0+$/, '');
  if (unit === 'in') return val.toFixed(2).replace(/\.?0+$/, '');
  return val.toFixed(3).replace(/\.?0+$/, '');
}

export function parseThreeMfUnit(unitAttr: string | null): UnitType {
  switch ((unitAttr ?? '').toLowerCase()) {
    case 'centimeter':
      return 'cm';
    case 'inch':
      return 'in';
    case 'meter':
      return 'm';
    case 'millimeter':
    default:
      return 'mm';
  }
}
