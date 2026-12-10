import React, { useRef, useState } from 'react';
import { Upload, Box, Sparkles, ShieldCheck, Smartphone } from 'lucide-react';

interface DropzoneScreenProps {
  onFileSelected: (file: File) => void;
  onSelectSample: (kind: 'cube' | 'benchy') => void;
  isLoading: boolean;
  error: string | null;
}

export const DropzoneScreen: React.FC<DropzoneScreenProps> = ({
  onFileSelected,
  onSelectSample,
  isLoading,
  error,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onFileSelected(files[0]);
  };

  return (
    <div
      className="relative flex h-full w-full flex-col items-center justify-between bg-[#141311] px-5 py-8 text-[#F5EFE6]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
    >
      {/* Top Header */}
      <header className="flex w-full max-w-2xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E6C79C] text-[#141311] shadow-md">
            <Box className="h-5 w-5 stroke-[2.2]" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[#F5EFE6]">ScaleAR</h1>
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#E6C79C]/80">
              1:1 True-Scale 3D Print AR
            </p>
          </div>
        </div>
        <div className="hidden items-center gap-1.5 rounded-full border border-[#E6C79C]/20 bg-[#1E1C18] px-3 py-1 text-xs text-[#E6C79C]/90 sm:flex">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>100% Client-Side • Zero Upload</span>
        </div>
      </header>

      {/* Main Dropzone */}
      <main className="my-auto flex w-full max-w-xl flex-col items-center">
        <div
          onClick={() => !isLoading && inputRef.current?.click()}
          className={`group flex w-full cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-12 text-center transition-all duration-200 sm:py-16 ${
            isDragging
              ? 'scale-[1.01] border-[#E6C79C] bg-[#E6C79C]/10'
              : 'border-[#E6C79C]/30 bg-[#1C1A17] hover:border-[#E6C79C]/70 hover:bg-[#221F1B]'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".3mf,.stl,.obj,.glb,.gltf"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />

          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E6C79C]/15 text-[#E6C79C] transition-transform group-hover:scale-105">
            {isLoading ? (
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#E6C79C] border-t-transparent" />
            ) : (
              <Upload className="h-7 w-7" />
            )}
          </div>

          <h2 className="mb-2 text-xl font-semibold tracking-tight text-[#F5EFE6] sm:text-2xl">
            {isLoading ? 'Parsing 3D Mesh...' : 'Drop your 3D print file'}
          </h2>
          <p className="mb-6 max-w-sm text-sm leading-relaxed text-[#B8AFA2]">
            Supports <span className="font-medium text-[#E6C79C]">.3MF</span> (OrcaSlicer / Bambu
            paint), <span className="font-medium text-[#E6C79C]">.STL</span>,{' '}
            <span className="font-medium text-[#E6C79C]">.OBJ</span>, and{' '}
            <span className="font-medium text-[#E6C79C]">.GLB</span>. Auto-calibrated in
            millimeters.
          </p>

          <button
            type="button"
            disabled={isLoading}
            className="rounded-xl bg-[#E6C79C] px-6 py-3 text-sm font-semibold text-[#141311] shadow-lg transition hover:bg-[#f0d6b2] active:scale-[0.98] disabled:opacity-50"
          >
            Choose File
          </button>
        </div>

        {error && (
          <div className="mt-4 w-full rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {/* Quick Sample Models */}
        <div className="mt-6 flex w-full flex-col items-center gap-2.5">
          <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-[#9A9184]">
            <Sparkles className="h-3.5 w-3.5 text-[#E6C79C]" />
            Try an instant 1:1 sample
          </span>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => onSelectSample('cube')}
              className="rounded-xl border border-[#E6C79C]/25 bg-[#1C1A17] px-4 py-2 text-xs font-medium text-[#F5EFE6] transition hover:border-[#E6C79C]/60 hover:bg-[#25221D] disabled:opacity-50"
            >
              26cm Calibration Cube
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => onSelectSample('benchy')}
              className="rounded-xl border border-[#E6C79C]/25 bg-[#1C1A17] px-4 py-2 text-xs font-medium text-[#F5EFE6] transition hover:border-[#E6C79C]/60 hover:bg-[#25221D] disabled:opacity-50"
            >
              Calibration Benchy (60mm)
            </button>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="flex w-full max-w-2xl flex-wrap items-center justify-center gap-4 text-xs text-[#887F72]">
        <span className="flex items-center gap-1.5">
          <Smartphone className="h-3.5 w-3.5 text-[#E6C79C]/70" />
          Android Scene Viewer & iOS Quick Look
        </span>
        <span>•</span>
        <span>PC-to-Phone WebRTC QR Handoff</span>
      </footer>
    </div>
  );
};
