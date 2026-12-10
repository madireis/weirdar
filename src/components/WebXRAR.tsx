import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { X, RotateCw, CheckCircle2, Scan } from 'lucide-react';
import { buildMeterScaledScene } from '../lib/modelPipeline';
import type { DimensionsMm } from '../types/model';

interface WebXRARProps {
  modelGroup: THREE.Group;
  dimensionsMm: DimensionsMm;
  onUnsupported: (reason: string) => void;
  onClose: () => void;
}

export const WebXRAR: React.FC<WebXRARProps> = ({
  modelGroup,
  dimensionsMm,
  onUnsupported,
  onClose,
}) => {
  const overlayRef = useRef<HTMLDivElement>(null);
  const placedRef = useRef(false);
  const modelRef = useRef<THREE.Group | null>(null);
  const [placed, setPlaced] = useState(false);
  const [surfaceFound, setSurfaceFound] = useState(false);
  const [rotationY, setRotationY] = useState(0);

  useEffect(() => {
    const model = modelRef.current;
    if (model) {
      model.rotation.y = (rotationY * Math.PI) / 180;
    }
  }, [rotationY]);

  useEffect(() => {
    let renderer: THREE.WebGLRenderer | null = null;
    let session: XRSession | null = null;
    let hitTestSource: XRHitTestSource | null = null;
    let cancelled = false;

    async function startWebXR() {
      if (!('xr' in navigator) || !navigator.xr) {
        onUnsupported('WebXR is not supported in this browser.');
        return;
      }

      try {
        const supported = await navigator.xr.isSessionSupported('immersive-ar');
        if (!supported) {
          onUnsupported('ARCore / WebXR immersive-ar is not available on this device.');
          return;
        }

        const sessionInit: XRSessionInit = {
          requiredFeatures: ['hit-test'],
          optionalFeatures: ['dom-overlay'],
          ...(overlayRef.current ? { domOverlay: { root: overlayRef.current } } : {}),
        };

        session = await navigator.xr.requestSession('immersive-ar', sessionInit);
        if (cancelled) {
          await session.end();
          return;
        }

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(
          70,
          window.innerWidth / window.innerHeight,
          0.01,
          20
        );

        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.xr.enabled = true;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;

        // Lighting for realistic AR placement
        const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.3);
        scene.add(hemi);

        const dirLight = new THREE.DirectionalLight(0xfff5e6, 1.8);
        dirLight.position.set(1.5, 3, 1.5);
        dirLight.castShadow = true;
        dirLight.shadow.mapSize.set(1024, 1024);
        scene.add(dirLight);

        // Surface Reticle Ring
        const reticleGeo = new THREE.RingGeometry(0.055, 0.075, 32).rotateX(-Math.PI / 2);
        const reticleMat = new THREE.MeshBasicMaterial({
          color: 0xe6c79c,
          side: THREE.DoubleSide,
        });
        const reticle = new THREE.Mesh(reticleGeo, reticleMat);
        reticle.matrixAutoUpdate = false;
        reticle.visible = false;
        scene.add(reticle);

        // 1:1 Meter-Scaled Model + Soft Ground Shadow Catcher
        const placedGroup = new THREE.Group();
        const scaledModel = buildMeterScaledScene(modelGroup, dimensionsMm);
        placedGroup.add(scaledModel);

        const shadowPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2),
          new THREE.ShadowMaterial({ opacity: 0.35 })
        );
        shadowPlane.receiveShadow = true;
        placedGroup.add(shadowPlane);

        placedGroup.visible = false;
        scene.add(placedGroup);
        modelRef.current = placedGroup;

        await renderer.xr.setReferenceSpaceType('local');
        await renderer.xr.setSession(session);

        const viewerSpace = await session.requestReferenceSpace('viewer');
        if (session.requestHitTestSource) {
          hitTestSource = (await session.requestHitTestSource({ space: viewerSpace })) ?? null;
        }

        // Tap anywhere in AR to place or reposition model onto the detected surface
        const onSelect = () => {
          if (reticle.visible) {
            placedGroup.position.setFromMatrixPosition(reticle.matrix);
            placedGroup.visible = true;
            placedRef.current = true;
            setPlaced(true);
          }
        };
        session.addEventListener('select', onSelect);

        session.addEventListener('end', () => {
          if (!cancelled) {
            onClose();
          }
        });

        renderer.setAnimationLoop((_timestamp, frame) => {
          if (!frame || !renderer) return;
          const refSpace = renderer.xr.getReferenceSpace();
          if (hitTestSource && refSpace) {
            const hitTestResults = frame.getHitTestResults(hitTestSource);
            if (hitTestResults.length > 0) {
              const pose = hitTestResults[0].getPose(refSpace);
              if (pose) {
                reticle.visible = !placedRef.current;
                reticle.matrix.fromArray(pose.transform.matrix);
                setSurfaceFound(true);
              }
            } else {
              reticle.visible = false;
            }
          }
          renderer.render(scene, camera);
        });
      } catch (err) {
        if (!cancelled) {
          onUnsupported(
            err instanceof Error ? err.message : 'Could not start WebXR surface tracking.'
          );
        }
      }
    }

    startWebXR();

    return () => {
      cancelled = true;
      if (hitTestSource) {
        try {
          hitTestSource.cancel();
        } catch {
          // Ignore
        }
      }
      if (session) {
        session.end().catch(() => {});
      }
      if (renderer) {
        renderer.setAnimationLoop(null);
        renderer.dispose();
      }
    };
  }, [modelGroup, dimensionsMm, onClose, onUnsupported]);

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex flex-col justify-between p-4 text-[#F5EFE6]"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <div className="rounded-xl border border-[#E6C79C]/30 bg-[#141311]/80 px-3 py-1.5 text-xs font-medium backdrop-blur-md">
          1:1 Surface AR • {Math.round(dimensionsMm.x)} × {Math.round(dimensionsMm.z)} ×{' '}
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

      {/* Center Instruction */}
      {!placed && (
        <div className="mx-auto flex items-center gap-2 rounded-2xl border border-[#E6C79C]/30 bg-[#141311]/85 px-4 py-2.5 text-xs font-medium text-[#E6C79C] backdrop-blur-md">
          <Scan className="h-4 w-4 animate-pulse" />
          <span>
            {surfaceFound
              ? 'Tap the ring on your table/floor to place at 1:1 scale'
              : 'Slowly point your phone at a table or floor...'}
          </span>
        </div>
      )}

      {/* Bottom Controls once placed */}
      <div className="mt-auto">
        {placed && (
          <div className="mx-auto flex max-w-sm items-center justify-between gap-3 rounded-2xl border border-[#E6C79C]/25 bg-[#141311]/85 p-3 backdrop-blur-md">
            <button
              type="button"
              onClick={() => {
                placedRef.current = false;
                setPlaced(false);
                if (modelRef.current) modelRef.current.visible = false;
              }}
              className="flex items-center gap-1.5 rounded-xl bg-[#26231E] px-3 py-2 text-xs font-semibold text-[#E6C79C]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Reposition</span>
            </button>

            <label className="flex flex-1 items-center gap-2 text-xs">
              <RotateCw className="h-3.5 w-3.5 text-[#E6C79C]" />
              <input
                type="range"
                min={0}
                max={360}
                step={5}
                value={rotationY}
                onChange={(e) => setRotationY(parseInt(e.target.value, 10))}
                className="w-full accent-[#E6C79C]"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
};
