import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';
import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js';
import { parseThreeMf } from './threemfParser';
import { MM_TO_METERS, UNIT_TO_MM } from './units';
import type { DimensionsMm, ModelFormat, ParsedModelInfo, UnitType } from '../types/model';

const DEFAULT_MATTE_COLOR = '#E6C79C';

export function countTriangles(object: THREE.Object3D): number {
  let count = 0;
  object.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry) {
      const geo = child.geometry as THREE.BufferGeometry;
      if (geo.index) {
        count += geo.index.count / 3;
      } else {
        const pos = geo.getAttribute('position');
        if (pos) count += pos.count / 3;
      }
    }
  });
  return Math.round(count);
}

/**
 * Normalizes an object so that its bounding box is centered at X=0, Z=0,
 * and its bottom rests at Y=0. Returns the resulting bounding box size.
 */
export function normalizeOrigin(root: THREE.Group): THREE.Vector3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);

  if (box.isEmpty()) {
    return new THREE.Vector3(1, 1, 1);
  }

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  // Shift children so min.Y = 0 and center.X = 0, center.Z = 0
  const offset = new THREE.Vector3(-center.x, -box.min.y, -center.z);
  for (const child of root.children) {
    child.position.add(offset);
  }
  root.updateMatrixWorld(true);

  return size;
}

export async function parseModelFile(file: File): Promise<{
  root: THREE.Group;
  info: ParsedModelInfo;
}> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const buffer = await file.arrayBuffer();

  let root = new THREE.Group();
  let format: ModelFormat = 'stl';
  let defaultUnit: UnitType = 'mm';
  let hasVertexColors = false;
  let hasMultiMaterial = false;
  let detectedColors: string[] = [];
  let slicerPaintDetected = false;

  if (ext === '3mf') {
    format = '3mf';
    const res = parseThreeMf(buffer);
    root = res.group;
    defaultUnit = res.unit;
    detectedColors = res.detectedColors;
    slicerPaintDetected = res.slicerPaintDetected;
    hasVertexColors = res.slicerPaintDetected || detectedColors.length > 1;
    hasMultiMaterial = detectedColors.length > 1;
  } else if (ext === 'stl') {
    format = 'stl';
    defaultUnit = 'mm';
    const loader = new STLLoader();
    const geometry = loader.parse(buffer);
    geometry.computeVertexNormals();
    // STL from CAD/slicers is Z-up -> rotate to Y-up
    geometry.rotateX(-Math.PI / 2);

    const hasColorsAttr = geometry.hasAttribute('color');
    hasVertexColors = hasColorsAttr;

    const material = new THREE.MeshStandardMaterial({
      color: hasColorsAttr ? 0xffffff : new THREE.Color(DEFAULT_MATTE_COLOR),
      vertexColors: hasColorsAttr,
      roughness: 0.45,
      metalness: 0.08,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    detectedColors = [DEFAULT_MATTE_COLOR];
  } else if (ext === 'obj') {
    format = 'obj';
    defaultUnit = 'mm';
    const text = new TextDecoder().decode(buffer);
    const loader = new OBJLoader();
    const objGroup = loader.parse(text);
    objGroup.rotation.x = -Math.PI / 2;
    objGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (!child.material) {
          child.material = new THREE.MeshStandardMaterial({
            color: DEFAULT_MATTE_COLOR,
            roughness: 0.45,
            metalness: 0.08,
          });
        }
      }
    });
    root.add(objGroup);
    detectedColors = [DEFAULT_MATTE_COLOR];
  } else if (ext === 'glb' || ext === 'gltf') {
    format = ext;
    defaultUnit = 'm';
    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(buffer, '');
    gltf.scene.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.geometry?.hasAttribute('color')) {
          hasVertexColors = true;
        }
        const mat = child.material as THREE.MeshStandardMaterial;
        if (mat?.color) {
          detectedColors.push(`#${mat.color.getHexString().toUpperCase()}`);
        }
      }
    });
    root.add(gltf.scene);
    detectedColors = Array.from(new Set(detectedColors));
    hasMultiMaterial = detectedColors.length > 1;
  } else {
    throw new Error(`Unsupported file format: .${ext}. Please use .3mf, .stl, .obj, .glb, or .gltf.`);
  }

  const rawSize = normalizeOrigin(root);
  const unitFactor = UNIT_TO_MM[defaultUnit];
  const originalDimensionsMm: DimensionsMm = {
    x: Math.max(0.01, rawSize.x * unitFactor),
    y: Math.max(0.01, rawSize.y * unitFactor),
    z: Math.max(0.01, rawSize.z * unitFactor),
  };

  const triangleCount = countTriangles(root);

  return {
    root,
    info: {
      name: file.name,
      format,
      defaultUnit,
      triangleCount,
      originalDimensionsMm,
      hasVertexColors,
      hasMultiMaterial,
      detectedColors,
      slicerPaintDetected,
    },
  };
}

export function applySingleColorToGroup(group: THREE.Group, hexColor: string): void {
  const color = new THREE.Color(hexColor);
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const mat = child.material;
      if (mat instanceof THREE.MeshStandardMaterial) {
        if (!mat.vertexColors) {
          mat.color.copy(color);
          mat.needsUpdate = true;
        }
      }
    }
  });
}

export function decimateGroup(source: THREE.Group, keepRatio: number): THREE.Group {
  if (keepRatio >= 0.99) {
    return source.clone(true);
  }
  const modifier = new SimplifyModifier();
  const cloned = source.clone(true);

  cloned.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry) {
      const geo = child.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute('position');
      if (!pos) return;
      const currentVerts = geo.index ? geo.index.count : pos.count;
      const targetRemove = Math.floor((currentVerts / 3) * (1 - keepRatio));
      if (targetRemove > 10 && currentVerts > 120) {
        try {
          child.geometry = modifier.modify(geo, Math.min(targetRemove, Math.floor(pos.count * 0.85)));
          child.geometry.computeVertexNormals();
        } catch {
          // Keep original geometry if simplification fails on non-manifold mesh
        }
      }
    }
  });

  return cloned;
}

/**
 * Builds a clean, meter-scaled Three.js Group whose bounding box matches
 * `targetDimensionsMm * 0.001` in meters, with origin at bottom-center (Y = 0).
 */
export function buildMeterScaledScene(
  sourceGroup: THREE.Group,
  targetDimensionsMm: DimensionsMm
): THREE.Group {
  const exportGroup = sourceGroup.clone(true);
  exportGroup.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(exportGroup);
  const currentSize = new THREE.Vector3();
  box.getSize(currentSize);

  const targetMeters = new THREE.Vector3(
    Math.max(0.0001, targetDimensionsMm.x * MM_TO_METERS),
    Math.max(0.0001, targetDimensionsMm.y * MM_TO_METERS),
    Math.max(0.0001, targetDimensionsMm.z * MM_TO_METERS)
  );

  const scaleVec = new THREE.Vector3(
    currentSize.x > 0 ? targetMeters.x / currentSize.x : 1,
    currentSize.y > 0 ? targetMeters.y / currentSize.y : 1,
    currentSize.z > 0 ? targetMeters.z / currentSize.z : 1
  );

  exportGroup.scale.copy(scaleVec);
  exportGroup.updateMatrixWorld(true);

  // Re-normalize origin in meter space so min.Y = 0 and X/Z centered at 0
  const scaledBox = new THREE.Box3().setFromObject(exportGroup);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);

  exportGroup.position.set(-center.x, -scaledBox.min.y, -center.z);
  exportGroup.updateMatrixWorld(true);

  const wrapper = new THREE.Group();
  wrapper.name = 'ScaleAR_Export';
  wrapper.add(exportGroup);
  return wrapper;
}

export async function exportToMeterScaledGlb(
  sourceGroup: THREE.Group,
  targetDimensionsMm: DimensionsMm
): Promise<Blob> {
  const scene = buildMeterScaledScene(sourceGroup, targetDimensionsMm);
  const exporter = new GLTFExporter();
  const buffer = await exporter.parseAsync(scene, { binary: true });
  return new Blob([buffer as ArrayBuffer], { type: 'model/gltf-binary' });
}

export async function exportToUsdz(
  sourceGroup: THREE.Group,
  targetDimensionsMm: DimensionsMm
): Promise<Blob | null> {
  try {
    const scene = buildMeterScaledScene(sourceGroup, targetDimensionsMm);
    const exporter = new USDZExporter();
    const arrayBuffer = await exporter.parseAsync(scene);
    return new Blob([arrayBuffer], { type: 'model/vnd.usdz+zip' });
  } catch {
    return null;
  }
}
