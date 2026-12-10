import React from 'react';
import {
  Lock,
  Unlock,
  RotateCcw,
  Camera,
  QrCode,
  Layers,
  Sliders,
  Download,
  Palette,
} from 'lucide-react';
import { fromMm, toMm } from '../lib/units';
import { REFERENCE_PROP_OPTIONS } from '../lib/referenceProps';
import type { DimensionsMm, ParsedModelInfo, ReferencePropType, UnitType } from '../types/model';

const FILAMENT_SWATCHES = [
  { name: 'Sandy Beige', hex: '#E6C79C' },
  { name: 'Matte Charcoal', hex: '#2D2A26' },
  { name: 'Arctic White', hex: '#F3EFEA' },
  { name: 'Coral Red', hex: '#D9534F' },
  { name: 'Cobalt Blue', hex: '#3B82F6' },
  { name: 'Emerald', hex: '#10B981' },
  { name: 'Amber', hex: '#F59E0B' },
];

const UNITS: UnitType[] = ['mm', 'cm', 'in', 'm'];

interface CalibrationDrawerProps {
  info: ParsedModelInfo;
  dimensionsMm: DimensionsMm;
  unit: UnitType;
  uniformLock: boolean;
  arScaleLocked: boolean;
  referenceProp: ReferencePropType;
  selectedColor: string;
  decimationRatio: number;
  activeTriangles: number;
  isExporting: boolean;
  onChangeDimension: (axis: 'x' | 'y' | 'z', valueMm: number) => void;
  onChangeUnit: (unit: UnitType) => void;
  onToggleUniformLock: () => void;
  onToggleArScaleLock: () => void;
  onResetDimensions: () => void;
  onSelectReferenceProp: (prop: ReferencePropType) => void;
  onSelectColor: (hex: string) => void;
  onChangeDecimation: (ratio: number) => void;
  onLaunchAR: () => void;
  onOpenQrHandoff: () => void;
  onDownloadGlb: () => void;
}

export const CalibrationDrawer: React.FC<CalibrationDrawerProps> = ({
  info,
  dimensionsMm,
  unit,
  uniformLock,
  arScaleLocked,
  referenceProp,
  selectedColor,
  decimationRatio,
  activeTriangles,
  isExporting,
  onChangeDimension,
  onChangeUnit,
  onToggleUniformLock,
  onToggleArScaleLock,
  onResetDimensions,
  onSelectReferenceProp,
  onSelectColor,
  onChangeDecimation,
  onLaunchAR,
  onOpenQrHandoff,
  onDownloadGlb,
}) => {
  const handleAxisInput = (axis: 'x' | 'y' | 'z', rawValue: string) => {
    const parsed = parseFloat(rawValue);
    if (Number.isNaN(parsed) || parsed <= 0) return;
    onChangeDimension(axis, toMm(parsed, unit));
  };

  const formatInputVal = (mm: number) => {
    const val = fromMm(mm, unit);
    if (unit === 'mm') return Number(val.toFixed(1));
    if (unit === 'cm' || unit === 'in') return Number(val.toFixed(2));
    return Number(val.toFixed(3));
  };

  const showDecimation = info.triangleCount > 50000;

  return (
    <aside className="flex h-full w-full flex-col justify-between overflow-y-auto border-t border-[#E6C79C]/15 bg-[#1A1815] px-4 py-3.5 text-[#F5EFE6] lg:border-l lg:border-t-0 lg:px-5 lg:py-5">
      <div className="space-y-4">
        {/* Unit Switcher + Reset + Poly Count */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-[#E6C79C]/15 bg-[#12110F] p-1">
            {UNITS.map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => onChangeUnit(u)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold uppercase transition ${
                  unit === u
                    ? 'bg-[#E6C79C] text-[#141311]'
                    : 'text-[#A69E91] hover:text-[#F5EFE6]'
                }`}
              >
                {u}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`rounded-lg px-2 py-1 text-[11px] font-medium ${
                activeTriangles > 400000
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-[#26231E] text-[#B8AFA2]'
              }`}
            >
              {activeTriangles.toLocaleString()} tris
            </span>
            <button
              type="button"
              onClick={onResetDimensions}
              title="Reset to original dimensions"
              className="flex items-center gap-1 rounded-lg border border-[#E6C79C]/15 bg-[#24211C] px-2.5 py-1 text-xs text-[#E6C79C] transition hover:bg-[#2F2B24]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Dimensions Bar */}
        <div className="rounded-2xl border border-[#E6C79C]/15 bg-[#141311] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A69E91]">
              Physical Dimensions ({unit})
            </span>
            <button
              type="button"
              onClick={onToggleUniformLock}
              className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                uniformLock
                  ? 'bg-[#E6C79C]/20 text-[#E6C79C]'
                  : 'bg-[#26231E] text-[#8E8679]'
              }`}
            >
              {uniformLock ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              <span>{uniformLock ? 'Uniform Lock' : 'Unlocked'}</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { axis: 'x', label: 'Width (X)' },
                { axis: 'z', label: 'Depth (Y)' },
                { axis: 'y', label: 'Height (Z)' },
              ] as const
            ).map(({ axis, label }) => (
              <label key={axis} className="flex flex-col gap-1">
                <span className="text-[10px] font-medium text-[#8E8679]">{label}</span>
                <div className="flex items-center rounded-xl border border-[#E6C79C]/20 bg-[#1D1B18] px-2.5 py-1.5 focus-within:border-[#E6C79C]">
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    value={formatInputVal(dimensionsMm[axis])}
                    onChange={(e) => handleAxisInput(axis, e.target.value)}
                    className="w-full bg-transparent text-sm font-semibold text-[#F5EFE6] outline-none"
                  />
                  <span className="ml-1 text-[10px] text-[#8E8679]">{unit}</span>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Color / Material Pill */}
        <div className="rounded-2xl border border-[#E6C79C]/15 bg-[#141311] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#A69E91]">
              <Palette className="h-3.5 w-3.5 text-[#E6C79C]" />
              {info.hasVertexColors || info.hasMultiMaterial
                ? 'Detected Filament Colors'
                : 'Filament Color'}
            </span>
            {info.slicerPaintDetected && (
              <span className="rounded-full bg-[#E6C79C]/15 px-2 py-0.5 text-[10px] font-medium text-[#E6C79C]">
                Slicer Paint
              </span>
            )}
          </div>

          {info.hasVertexColors || info.hasMultiMaterial ? (
            <div className="flex flex-wrap items-center gap-2">
              {info.detectedColors.map((hex) => (
                <div
                  key={hex}
                  className="flex items-center gap-1.5 rounded-full border border-[#E6C79C]/20 bg-[#1D1B18] px-2.5 py-1"
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-white/20"
                    style={{ backgroundColor: hex }}
                  />
                  <span className="font-mono text-[11px] text-[#D8CFC2]">{hex}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {FILAMENT_SWATCHES.map((swatch) => (
                <button
                  key={swatch.hex}
                  type="button"
                  title={swatch.name}
                  onClick={() => onSelectColor(swatch.hex)}
                  className={`h-7 w-7 rounded-full border-2 transition ${
                    selectedColor.toUpperCase() === swatch.hex.toUpperCase()
                      ? 'scale-110 border-[#E6C79C] ring-2 ring-[#E6C79C]/30'
                      : 'border-white/15 hover:scale-105'
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                />
              ))}
            </div>
          )}
        </div>

        {/* 1:1 Reference Props */}
        <div className="rounded-2xl border border-[#E6C79C]/15 bg-[#141311] p-3">
          <span className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#A69E91]">
            <Layers className="h-3.5 w-3.5 text-[#E6C79C]" />
            1:1 Scale Reference Prop
          </span>
          <div className="flex flex-wrap gap-1.5">
            {REFERENCE_PROP_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectReferenceProp(opt.id)}
                className={`rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                  referenceProp === opt.id
                    ? 'bg-[#E6C79C] text-[#141311]'
                    : 'border border-[#E6C79C]/15 bg-[#1D1B18] text-[#D8CFC2] hover:border-[#E6C79C]/40'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Optional High-Poly Mesh Decimation */}
        {showDecimation && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-3">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-amber-200">
                <Sliders className="h-3.5 w-3.5" />
                Mobile AR Mesh Decimation
              </span>
              <span className="font-mono text-amber-300">{Math.round(decimationRatio * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.25}
              max={1}
              step={0.15}
              value={decimationRatio}
              onChange={(e) => onChangeDecimation(parseFloat(e.target.value))}
              className="w-full accent-[#E6C79C]"
            />
          </div>
        )}

        {/* AR Scale Lock Switch */}
        <div className="flex items-center justify-between rounded-2xl border border-[#E6C79C]/15 bg-[#141311] px-3 py-2.5">
          <div>
            <div className="text-xs font-semibold text-[#F5EFE6]">
              {arScaleLocked ? 'True 1:1 Scale Locked' : 'Free Pinch Resize'}
            </div>
            <div className="text-[11px] text-[#8E8679]">
              {arScaleLocked
                ? 'Prevents accidental pinch-to-zoom in AR'
                : 'Allows two-finger pinch rescaling in AR'}
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleArScaleLock}
            className={`relative h-6 w-11 rounded-full transition-colors ${
              arScaleLocked ? 'bg-[#E6C79C]' : 'bg-[#34302A]'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-[#141311] transition-transform ${
                arScaleLocked ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Primary Actions */}
      <div className="mt-4 space-y-2 border-t border-[#E6C79C]/10 pt-3">
        <button
          type="button"
          disabled={isExporting}
          onClick={onLaunchAR}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#E6C79C] px-5 py-3.5 text-sm font-bold text-[#141311] shadow-lg transition hover:bg-[#f0d6b2] active:scale-[0.99] disabled:opacity-60"
        >
          <Camera className="h-4 w-4 stroke-[2.3]" />
          <span>{isExporting ? 'Preparing 1:1 AR Model...' : 'Place in Room (AR)'}</span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onOpenQrHandoff}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E6C79C]/25 bg-[#221F1B] px-3 py-2.5 text-xs font-semibold text-[#F5EFE6] transition hover:border-[#E6C79C]/60 hover:bg-[#2B2722]"
          >
            <QrCode className="h-3.5 w-3.5 text-[#E6C79C]" />
            <span>Send to Phone</span>
          </button>

          <button
            type="button"
            onClick={onDownloadGlb}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E6C79C]/25 bg-[#221F1B] px-3 py-2.5 text-xs font-semibold text-[#F5EFE6] transition hover:border-[#E6C79C]/60 hover:bg-[#2B2722]"
          >
            <Download className="h-3.5 w-3.5 text-[#E6C79C]" />
            <span>Export .GLB</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
