import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildMeterScaledScene } from '../lib/modelPipeline';
import { createReferenceProp } from '../lib/referenceProps';
import type { DimensionsMm, ReferencePropType } from '../types/model';

interface Viewport3DProps {
  modelGroup: THREE.Group;
  dimensionsMm: DimensionsMm;
  referenceProp: ReferencePropType;
  modelColorTrigger?: string;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  modelGroup,
  dimensionsMm,
  referenceProp,
  modelColorTrigger,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const contentGroupRef = useRef<THREE.Group | null>(null);
  const lastFramedRef = useRef<THREE.Group | null>(null);

  // Initialize Three.js renderer, scene, camera, lights, and grid once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x181613);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.005,
      50
    );
    camera.position.set(0.35, 0.28, 0.35);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 0.04;
    controls.maxDistance = 8;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controlsRef.current = controls;

    // Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0xfff5e6, 0x2a2520, 1.15);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.8);
    keyLight.position.set(0.8, 1.4, 0.9);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.1;
    keyLight.shadow.camera.far = 5;
    keyLight.shadow.camera.left = -0.6;
    keyLight.shadow.camera.right = 0.6;
    keyLight.shadow.camera.top = 0.6;
    keyLight.shadow.camera.bottom = -0.6;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xc7d9ff, 0.65);
    fillLight.position.set(-0.9, 0.7, -0.6);
    scene.add(fillLight);

    // Subtle metric grid (1m x 1m with 10cm divisions, plus 1cm subgrid)
    const gridHelper = new THREE.GridHelper(1.0, 20, 0x574e42, 0x2b2722);
    gridHelper.position.y = 0.0001;
    scene.add(gridHelper);

    // Shadow-receiving floor plane
    const floorGeo = new THREE.PlaneGeometry(4, 4);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.35 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const contentGroup = new THREE.Group();
    scene.add(contentGroup);
    contentGroupRef.current = contentGroup;

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Update model + reference prop whenever dimensions, model, or prop change
  useEffect(() => {
    const contentGroup = contentGroupRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!contentGroup || !camera || !controls) return;

    contentGroup.clear();

    const scaledModel = buildMeterScaledScene(modelGroup, dimensionsMm);
    contentGroup.add(scaledModel);

    // Add optional 1:1 reference prop
    const propGroup = createReferenceProp(referenceProp);
    if (propGroup) {
      if (referenceProp === 'print-bed') {
        // Place print bed directly underneath the model
        propGroup.position.set(0, 0, 0);
      } else {
        // Place reference object neatly to the right of the model
        const modelBox = new THREE.Box3().setFromObject(scaledModel);
        const propBox = new THREE.Box3().setFromObject(propGroup);
        const propSize = new THREE.Vector3();
        propBox.getSize(propSize);
        const gap = Math.max(0.025, (modelBox.max.x - modelBox.min.x) * 0.18);
        propGroup.position.set(modelBox.max.x + gap + propSize.x / 2, 0, 0);
      }
      contentGroup.add(propGroup);
    }

    // Frame camera when a new model is loaded
    if (lastFramedRef.current !== modelGroup) {
      lastFramedRef.current = modelGroup;
      const box = new THREE.Box3().setFromObject(contentGroup);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y, size.z, 0.05);
      const dist = maxDim * 2.1;
      camera.position.set(center.x + dist * 0.75, center.y + dist * 0.6, center.z + dist * 0.85);
      controls.target.copy(center);
      controls.update();
    }
  }, [modelGroup, dimensionsMm, referenceProp, modelColorTrigger]);

  return <div ref={containerRef} className="h-full w-full touch-none" />;
};
