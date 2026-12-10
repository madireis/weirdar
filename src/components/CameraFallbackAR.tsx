import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { X, RotateCw, AlertTriangle } from 'lucide-react';
import { buildMeterScaledScene } from '../lib/modelPipeline';
import type { DimensionsMm } from '../types/model';

interface CameraFallbackARProps {
  modelGroup: THREE.Group;
  dimensionsMm: DimensionsMm;
  isSecureContext: boolean;
  onClose: () => void;
}

export const CameraFallbackAR: React.FC<CameraFallbackARProps> = ({
  modelGroup,
  dimensionsMm,
  isSecureContext,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const modelHolderRef = useRef<THREE.Group | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [distanceM, setDistanceM] = useState(0.6);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: -0.08 });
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
            : 'Camera access requires HTTPS (or localhost). Open this app over HTTPS to use the live camera.'
        );
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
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
      0.01,
      20
    );

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 1.3);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xfff4e0, 1.6);
    dir.position.set(1, 2, 1.5);
    scene.add(dir);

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

  // Sync position, distance, and rotation
  useEffect(() => {
    const holder = modelHolderRef.current;
    if (!holder) return;
    holder.position.set(offset.x, offset.y, -distanceM);
    holder.rotation.y = (rotationDeg * Math.PI) / 180;
  }, [distanceM, rotationDeg, offset]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-[#F5EFE6]">
      {/* Live Camera Feed */}
      <video
        ref={videoRef}
        playsInline
        muted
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
            x: prev.x + dx * 0.0015 * distanceM,
            y: prev.y - dy * 0.0015 * distanceM,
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
      <div className="relative z-10 flex items-center justify-between p-4">
        <div className="rounded-xl border border-[#E6C79C]/30 bg-[#141311]/80 px-3 py-1.5 text-xs font-medium backdrop-blur-md">
          Camera Overlay • {Math.round(dimensionsMm.x)} × {Math.round(dimensionsMm.z)} ×{' '}
          {Math.round(dimensionsMm.y)} mm
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E6C79C]/30 bg-[#141311]/80 text-[#F5EFE6] backdrop-blur-md"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Warning Banner if not HTTPS or Camera Error */}
      {(cameraError || !isSecureContext) && (
        <div className="relative z-10 mx-4 rounded-xl border border-amber-500/40 bg-[#141311]/90 px-3.5 py-2.5 text-xs text-amber-200 backdrop-blur-md">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              {cameraError ||
                'Floor-tracking WebXR requires HTTPS. Using live camera overlay — drag to position.'}
            </span>
          </div>
        </div>
      )}

      {/* Bottom Controls */}
      <div className="relative z-10 mt-auto space-y-3 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-4 pb-6">
        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[#E6C79C]/20 bg-[#141311]/85 p-3 backdrop-blur-md">
          <label className="flex flex-col gap-1 text-xs">
            <span className="flex justify-between text-[#A69E91]">
              <span>Distance</span>
              <span className="font-mono text-[#E6C79C]">{Math.round(distanceM * 100)} cm</span>
            </span>
            <input
              type="range"
              min={0.2}
              max={2.5}
              step={0.05}
              value={distanceM}
              onChange={(e) => setDistanceM(parseFloat(e.target.value))}
              className="accent-[#E6C79C]"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="flex justify-between text-[#A69E91]">
              <span className="flex items-center gap-1">
                <RotateCw className="h-3 w-3" /> Rotate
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
        </div>
      </div>
    </div>
  );
};
