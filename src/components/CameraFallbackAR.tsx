import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { X, RotateCw, AlertTriangle, MoveVertical, Sparkles } from 'lucide-react';
import { buildMeterScaledScene } from '../lib/modelPipeline';
import type { DimensionsMm } from '../types/model';

interface CameraFallbackARProps {
  modelGroup: THREE.Group;
  dimensionsMm: DimensionsMm;
  isSecureContext: boolean;
  canUseWebXR?: boolean;
  onSwitchToWebXR?: () => void;
  onClose: () => void;
}

export const CameraFallbackAR: React.FC<CameraFallbackARProps> = ({
  modelGroup,
  dimensionsMm,
  isSecureContext,
  canUseWebXR = false,
  onSwitchToWebXR,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const modelHolderRef = useRef<THREE.Group | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);

  // Auto-pick a comfortable initial distance based on model size so it's always clearly visible
  const maxDimMeters = Math.max(dimensionsMm.x, dimensionsMm.y, dimensionsMm.z) * 0.001;
  const initialDistance = Math.min(2.2, Math.max(0.45, maxDimMeters * 2.4));

  const [distanceM, setDistanceM] = useState(initialDistance);
  const [rotationDeg, setRotationDeg] = useState(25);
  const [tiltDeg, setTiltDeg] = useState(12);
  const [offset, setOffset] = useState({ x: 0, y: -maxDimMeters * 0.45 });

  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  // Start rear camera stream
  useEffect(() => {
    let stream: MediaStream | null = null;
    let active = true;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          isSecureContext
            ? 'Camera access is not supported in this browser.'
            : 'Camera access requires HTTPS. Open the HTTPS site to use the live camera.'
        );
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }
      } catch (err) {
        if (active) {
          setCameraError(
            err instanceof Error ? err.message : 'Camera permission denied or unavailable.'
          );
        }
      }
    }

    startCamera();

    return () => {
      active = false;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [isSecureContext]);

  // Transparent Three.js overlay
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      55,
      host.clientWidth / Math.max(1, host.clientHeight),
      0.005,
      30
    );

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    host.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x3a332c, 1.35);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.8);
    keyLight.position.set(1.2, 2.2, 1.6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xc7d9ff, 0.7);
    rimLight.position.set(-1.2, 0.8, -1.0);
    scene.add(rimLight);

    const holder = new THREE.Group();
    const scaled = buildMeterScaledScene(modelGroup, dimensionsMm);
    holder.add(scaled);
    scene.add(holder);
    modelHolderRef.current = holder;

    let animId = 0;
    const renderLoop = () => {
      animId = requestAnimationFrame(renderLoop);
      renderer.render(scene, camera);
    };
    renderLoop();

    const ro = new ResizeObserver(() => {
      if (!host) return;
      camera.aspect = host.clientWidth / Math.max(1, host.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
    });
    ro.observe(host);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [modelGroup, dimensionsMm]);

  // Sync position, distance, tilt, and rotation
  useEffect(() => {
    const holder = modelHolderRef.current;
    if (!holder) return;
    holder.position.set(offset.x, offset.y, -distanceM);
    holder.rotation.set((tiltDeg * Math.PI) / 180, (rotationDeg * Math.PI) / 180, 0);
  }, [distanceM, rotationDeg, tiltDeg, offset]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#141311] text-[#F5EFE6]">
      {/* Live Camera Feed */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="absolute inset-0 h-full w-full object-cover"
      />

      {/* Transparent 3D Overlay */}
      <div
        ref={canvasHostRef}
        className="absolute inset-0 touch-none"
        onPointerDown={(e) => {
          dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.lastX;
          const dy = e.clientY - dragRef.current.lastY;
          dragRef.current.lastX = e.clientX;
          dragRef.current.lastY = e.clientY;
          setOffset((prev) => ({
            x: prev.x + dx * 0.0014 * distanceM,
            y: prev.y - dy * 0.0014 * distanceM,
          }));
        }}
        onPointerUp={() => {
          dragRef.current.active = false;
        }}
        onPointerCancel={() => {
          dragRef.current.active = false;
        }}
      />

      {/* Top Bar */}
      <div className="relative z-10 flex items-center justify-between gap-2 p-4">
        <div className="rounded-xl border border-[#E6C79C]/30 bg-[#141311]/80 px-3 py-1.5 text-xs font-medium backdrop-blur-md">
          1:1 Camera View • {Math.round(dimensionsMm.x)} × {Math.round(dimensionsMm.z)} ×{' '}
          {Math.round(dimensionsMm.y)} mm
        </div>

        <div className="flex items-center gap-2">
          {canUseWebXR && onSwitchToWebXR && (
            <button
              type="button"
              onClick={onSwitchToWebXR}
              className="flex items-center gap-1 rounded-xl border border-[#E6C79C]/40 bg-[#141311]/85 px-3 py-2 text-xs font-semibold text-[#E6C79C] backdrop-blur-md"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Floor AR</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E6C79C]/30 bg-[#141311]/80 text-[#F5EFE6] backdrop-blur-md"
            aria-label="Close camera"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Camera Starting / Error Banner */}
      {cameraError ? (
        <div className="relative z-10 mx-4 rounded-xl border border-amber-500/40 bg-[#141311]/90 px-3.5 py-2.5 text-xs text-amber-200 backdrop-blur-md">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{cameraError}</span>
          </div>
        </div>
      ) : !cameraReady ? (
        <div className="relative z-10 mx-4 rounded-xl border border-[#E6C79C]/25 bg-[#141311]/80 px-3.5 py-2 text-center text-xs text-[#E6C79C] backdrop-blur-md">
          Starting camera... Allow camera permission if prompted.
        </div>
      ) : null}

      {/* Bottom Controls */}
      <div className="relative z-10 mt-auto space-y-2 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-4 pb-6">
        <p className="text-center text-[11px] text-[#D8CFC2]/80">
          Drag anywhere to position object in your room
        </p>
        <div className="grid grid-cols-3 gap-2.5 rounded-2xl border border-[#E6C79C]/20 bg-[#141311]/85 p-3 backdrop-blur-md">
          <label className="flex flex-col gap-1 text-[11px]">
            <span className="flex justify-between text-[#A69E91]">
              <span>Distance</span>
              <span className="font-mono text-[#E6C79C]">{Math.round(distanceM * 100)}cm</span>
            </span>
            <input
              type="range"
              min={0.15}
              max={2.5}
              step={0.05}
              value={distanceM}
              onChange={(e) => setDistanceM(parseFloat(e.target.value))}
              className="accent-[#E6C79C]"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px]">
            <span className="flex justify-between text-[#A69E91]">
              <span className="flex items-center gap-1">
                <RotateCw className="h-3 w-3" /> Spin
              </span>
              <span className="font-mono text-[#E6C79C]">{rotationDeg}°</span>
            </span>
            <input
              type="range"
              min={0}
              max={360}
              step={5}
              value={rotationDeg}
              onChange={(e) => setRotationDeg(parseInt(e.target.value, 10))}
              className="accent-[#E6C79C]"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px]">
            <span className="flex justify-between text-[#A69E91]">
              <span className="flex items-center gap-1">
                <MoveVertical className="h-3 w-3" /> Tilt
              </span>
              <span className="font-mono text-[#E6C79C]">{tiltDeg}°</span>
            </span>
            <input
              type="range"
              min={-45}
              max={60}
              step={2}
              value={tiltDeg}
              onChange={(e) => setTiltDeg(parseInt(e.target.value, 10))}
              className="accent-[#E6C79C]"
            />
          </label>
        </div>
      </div>
    </div>
  );
};
