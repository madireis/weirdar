import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ArrowLeft, Box, Wifi } from 'lucide-react';
import { DropzoneScreen } from './components/DropzoneScreen';
import { Viewport3D } from './components/Viewport3D';
import { CalibrationDrawer } from './components/CalibrationDrawer';
import { ModelViewerAR, type ModelViewerARHandle } from './components/ModelViewerAR';
import { CameraFallbackAR } from './components/CameraFallbackAR';
import { WebXRAR } from './components/WebXRAR';
import { QrHandoffModal } from './components/QrHandoffModal';
import {
  applySingleColorToGroup,
  countTriangles,
  decimateGroup,
  exportToMeterScaledGlb,
  exportToUsdz,
  parseModelFile,
} from './lib/modelPipeline';
import { createSampleModelFile } from './lib/sampleModels';
import { startReceiverSession, type HandoffPayload, type HandoffStatus } from './lib/webrtcHandoff';
import { formatDimension } from './lib/units';
import type { DimensionsMm, ParsedModelInfo, ReferencePropType, UnitType } from './types/model';

export function App() {
  const [originalGroup, setOriginalGroup] = useState<THREE.Group | null>(null);
  const [activeGroup, setActiveGroup] = useState<THREE.Group | null>(null);
  const [info, setInfo] = useState<ParsedModelInfo | null>(null);
  const [dimensionsMm, setDimensionsMm] = useState<DimensionsMm>({ x: 100, y: 100, z: 100 });
  const [unit, setUnit] = useState<UnitType>('mm');
  const [uniformLock, setUniformLock] = useState(true);
  const [arScaleLocked, setArScaleLocked] = useState(true);
  const [referenceProp, setReferenceProp] = useState<ReferencePropType>('none');
  const [selectedColor, setSelectedColor] = useState('#E6C79C');
  const [decimationRatio, setDecimationRatio] = useState(1);
  const [activeTriangles, setActiveTriangles] = useState(0);

  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [glbUrl, setGlbUrl] = useState<string | null>(null);
  const [usdzUrl, setUsdzUrl] = useState<string | null>(null);
  const [isQrOpen, setIsQrOpen] = useState(false);
  const [isWebXROpen, setIsWebXROpen] = useState(false);
  const [isFallbackArOpen, setIsFallbackArOpen] = useState(false);

  const [incomingStatus, setIncomingStatus] = useState<HandoffStatus | null>(null);

  const modelViewerRef = useRef<ModelViewerARHandle>(null);
  const iosQuickLookRef = useRef<HTMLAnchorElement>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  // Revoke object URLs on cleanup
  useEffect(() => {
    return () => {
      if (glbUrl) URL.revokeObjectURL(glbUrl);
      if (usdzUrl) URL.revokeObjectURL(usdzUrl);
    };
  }, [glbUrl, usdzUrl]);

  const loadFile = useCallback(async (file: File) => {
    setIsLoading(true);
    setError(null);
    try {
      const parsed = await parseModelFile(file);
      setOriginalGroup(parsed.root);
      setActiveGroup(parsed.root);
      setInfo(parsed.info);
      setDimensionsMm(parsed.info.originalDimensionsMm);
      setUnit(parsed.info.defaultUnit);
      setDecimationRatio(1);
      setActiveTriangles(parsed.info.triangleCount);
      setSelectedColor(parsed.info.detectedColors[0] ?? '#E6C79C');
      setReferenceProp('none');
      setArScaleLocked(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse 3D model.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Handle incoming ?peer=<id> WebRTC QR Handoff
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const peerId = params.get('peer');
    if (!peerId) return;

    const destroy = startReceiverSession(
      peerId,
      (status, detail) => {
        setIncomingStatus(status);
        if (status === 'error' && detail) {
          setError(detail);
        }
      },
      (file) => {
        // Clean URL param without reload
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('peer');
        window.history.replaceState({}, '', cleanUrl.toString());
        setIncomingStatus(null);
        loadFile(file);
      }
    );

    return destroy;
  }, [loadFile]);

  // Compile meter-scaled .glb + .usdz blobs whenever model/dimensions/color change
  useEffect(() => {
    if (!activeGroup) return;
    let cancelled = false;

    const timer = setTimeout(async () => {
      try {
        const glbBlob = await exportToMeterScaledGlb(activeGroup, dimensionsMm);
        if (cancelled) return;
        const nextGlbUrl = URL.createObjectURL(glbBlob);
        setGlbUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return nextGlbUrl;
        });

        const usdzBlob = await exportToUsdz(activeGroup, dimensionsMm);
        if (cancelled) return;
        if (usdzBlob) {
          const nextUsdzUrl = URL.createObjectURL(usdzBlob);
          setUsdzUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return nextUsdzUrl;
          });
        }
      } catch {
        // Non-fatal background export error
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeGroup, dimensionsMm, selectedColor]);

  const handleSelectSample = async (kind: 'cube' | 'benchy') => {
    setIsLoading(true);
    setError(null);
    try {
      const file = await createSampleModelFile(kind);
      await loadFile(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate sample model.');
      setIsLoading(false);
    }
  };

  const handleChangeDimension = (axis: 'x' | 'y' | 'z', valueMm: number) => {
    setDimensionsMm((prev) => {
      if (!uniformLock) {
        return { ...prev, [axis]: valueMm };
      }
      const ratio = prev[axis] > 0 ? valueMm / prev[axis] : 1;
      return {
        x: Math.max(0.1, prev.x * ratio),
        y: Math.max(0.1, prev.y * ratio),
        z: Math.max(0.1, prev.z * ratio),
      };
    });
  };

  const handleSelectColor = (hex: string) => {
    setSelectedColor(hex);
    if (activeGroup) {
      applySingleColorToGroup(activeGroup, hex);
    }
    if (originalGroup) {
      applySingleColorToGroup(originalGroup, hex);
    }
  };

  const handleChangeDecimation = (ratio: number) => {
    setDecimationRatio(ratio);
    if (!originalGroup) return;
    const decimated = decimateGroup(originalGroup, ratio);
    if (info && !info.hasVertexColors && !info.hasMultiMaterial) {
      applySingleColorToGroup(decimated, selectedColor);
    }
    setActiveGroup(decimated);
    setActiveTriangles(countTriangles(decimated));
  };

  const handleLaunchAR = () => {
    if (!activeGroup) return;

    const ua = navigator.userAgent || '';
    const isIOS =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    // On iOS Safari, launch native Apple AR Quick Look (surface-snapping 1:1 USDZ)
    if (isIOS && usdzUrl && iosQuickLookRef.current) {
      iosQuickLookRef.current.click();
      return;
    }

    // On Android Chrome / WebXR devices, launch direct Three.js WebXR Hit-Test surface AR
    if (window.isSecureContext && 'xr' in navigator) {
      setIsWebXROpen(true);
      return;
    }

    // Fallback to live camera overlay
    setIsFallbackArOpen(true);
  };

  const handleWebXRUnsupported = useCallback(
    (reason: string) => {
      setIsWebXROpen(false);
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      if (isMobile) {
        showToast(`${reason} Opening camera overlay.`);
        setIsFallbackArOpen(true);
      } else {
        showToast('Surface AR requires a mobile device. Scan QR to open on your phone!');
        setIsQrOpen(true);
      }
    },
    [showToast]
  );

  const handleDownloadGlb = async () => {
    if (!activeGroup || !info) return;
    setIsExporting(true);
    try {
      const blob = await exportToMeterScaledGlb(activeGroup, dimensionsMm);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${info.name.replace(/\.[^.]+$/, '')}_1to1.glb`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Exported 1:1 meter-scaled .GLB');
    } finally {
      setIsExporting(false);
    }
  };

  const getHandoffPayload = useCallback(async (): Promise<HandoffPayload> => {
    if (!activeGroup || !info) {
      throw new Error('No model loaded');
    }
    const blob = await exportToMeterScaledGlb(activeGroup, dimensionsMm);
    const glbBuffer = await blob.arrayBuffer();
    return {
      fileName: info.name,
      glbBuffer,
    };
  }, [activeGroup, info, dimensionsMm]);

  // Show incoming WebRTC transfer screen if opened via QR code
  if (incomingStatus && !activeGroup) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#141311] px-6 text-center text-[#F5EFE6]">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E6C79C]/15 text-[#E6C79C]">
          <Wifi className="h-7 w-7 animate-pulse" />
        </div>
        <h2 className="mb-1 text-xl font-bold">Receiving 1:1 Model from Desktop</h2>
        <p className="text-sm text-[#A69E91]">
          {incomingStatus === 'receiving'
            ? 'Downloading meter-scaled .GLB via WebRTC...'
            : 'Connecting to desktop browser...'}
        </p>
      </div>
    );
  }

  if (!activeGroup || !info) {
    return (
      <DropzoneScreen
        onFileSelected={loadFile}
        onSelectSample={handleSelectSample}
        isLoading={isLoading}
        error={error}
      />
    );
  }

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#141311] lg:flex-row">
      {/* 3D Viewport Area (Top 58% on mobile, full flex-1 on desktop) */}
      <div className="relative h-[56%] w-full shrink-0 lg:h-full lg:flex-1">
        {/* Top Floating Bar */}
        <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between p-3 sm:p-4">
          <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-[#E6C79C]/20 bg-[#141311]/85 px-3 py-2 backdrop-blur-md">
            <button
              type="button"
              onClick={() => {
                setActiveGroup(null);
                setOriginalGroup(null);
                setInfo(null);
              }}
              className="rounded-lg p-1 text-[#E6C79C] transition hover:bg-[#26231E]"
              title="Upload another file"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2">
              <Box className="hidden h-4 w-4 text-[#E6C79C] sm:block" />
              <span className="max-w-[150px] truncate text-xs font-semibold text-[#F5EFE6] sm:max-w-[260px] sm:text-sm">
                {info.name}
              </span>
              <span className="rounded-md bg-[#E6C79C]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#E6C79C]">
                .{info.format}
              </span>
            </div>
          </div>

          <div className="pointer-events-auto hidden items-center gap-2 rounded-2xl border border-[#E6C79C]/20 bg-[#141311]/85 px-3 py-2 text-xs font-medium text-[#D8CFC2] backdrop-blur-md sm:flex">
            <span>
              {formatDimension(dimensionsMm.x, unit)} × {formatDimension(dimensionsMm.z, unit)} ×{' '}
              {formatDimension(dimensionsMm.y, unit)} {unit}
            </span>
          </div>
        </header>

        <Viewport3D
          modelGroup={activeGroup}
          dimensionsMm={dimensionsMm}
          referenceProp={referenceProp}
          modelColorTrigger={selectedColor}
        />

        {/* Toast Notification */}
        {toast && (
          <div className="absolute bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-xl border border-[#E6C79C]/30 bg-[#141311]/95 px-4 py-2 text-center text-xs font-medium text-[#E6C79C] shadow-xl backdrop-blur-md">
            {toast}
          </div>
        )}
      </div>

      {/* Calibration & AR Drawer (Bottom 44% on mobile, 380px sidebar on desktop) */}
      <div className="h-[44%] w-full lg:h-full lg:w-[390px] lg:shrink-0">
        <CalibrationDrawer
          info={info}
          dimensionsMm={dimensionsMm}
          unit={unit}
          uniformLock={uniformLock}
          arScaleLocked={arScaleLocked}
          referenceProp={referenceProp}
          selectedColor={selectedColor}
          decimationRatio={decimationRatio}
          activeTriangles={activeTriangles}
          isExporting={isExporting}
          onChangeDimension={handleChangeDimension}
          onChangeUnit={setUnit}
          onToggleUniformLock={() => setUniformLock((v) => !v)}
          onToggleArScaleLock={() => setArScaleLocked((v) => !v)}
          onResetDimensions={() => setDimensionsMm(info.originalDimensionsMm)}
          onSelectReferenceProp={setReferenceProp}
          onSelectColor={handleSelectColor}
          onChangeDecimation={handleChangeDecimation}
          onLaunchAR={handleLaunchAR}
          onOpenQrHandoff={() => setIsQrOpen(true)}
          onDownloadGlb={handleDownloadGlb}
        />
      </div>

      {/* Hidden <model-viewer> AR Engine */}
      <ModelViewerAR
        ref={modelViewerRef}
        glbUrl={glbUrl}
        usdzUrl={usdzUrl}
        arScaleLocked={arScaleLocked}
        modelName={info.name}
      />

      {/* Desktop-to-Phone QR Handoff Modal */}
      <QrHandoffModal
        isOpen={isQrOpen}
        onClose={() => setIsQrOpen(false)}
        getPayload={getHandoffPayload}
      />

      {/* Hidden iOS AR Quick Look anchor (requires <img> child for iOS Safari) */}
      {usdzUrl && (
        <a
          ref={iosQuickLookRef}
          rel="ar"
          href={`${usdzUrl}${arScaleLocked ? '#allowsContentScaling=0' : ''}`}
          download={`${info.name.replace(/\.[^.]+$/, '')}.usdz`}
          className="hidden"
        >
          <img
            src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
            alt=""
          />
        </a>
      )}

      {/* Surface-Snapping WebXR Hit-Test AR (Android Chrome) */}
      {isWebXROpen && (
        <WebXRAR
          modelGroup={activeGroup}
          dimensionsMm={dimensionsMm}
          onUnsupported={handleWebXRUnsupported}
          onClose={() => setIsWebXROpen(false)}
        />
      )}

      {/* Live Camera AR Overlay Fallback */}
      {isFallbackArOpen && (
        <CameraFallbackAR
          modelGroup={activeGroup}
          dimensionsMm={dimensionsMm}
          isSecureContext={window.isSecureContext}
          onClose={() => setIsFallbackArOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
