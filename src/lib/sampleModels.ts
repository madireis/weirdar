import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

/**
 * Creates a 260mm x 260mm x 260mm (0.26m) Calibration Cube File (.glb)
 * or a 60mm x 31mm x 48mm Benchy-inspired Tugboat Calibration Print (.glb)
 */
export async function createSampleModelFile(kind: 'cube' | 'benchy'): Promise<File> {
  const group = new THREE.Group();

  if (kind === 'cube') {
    // 260mm = 0.26m cube with bevel-like inset faces
    const size = 0.26;
    const mat = new THREE.MeshStandardMaterial({
      color: 0xe6c79c,
      roughness: 0.42,
      metalness: 0.08,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), mat);
    box.position.y = size / 2;
    group.add(box);

    // Add a darker accent top ring/cap to show orientation
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xc97b4b,
      roughness: 0.35,
      metalness: 0.12,
    });
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.008, 0.16), accentMat);
    cap.position.y = size + 0.004;
    group.add(cap);

    const exporter = new GLTFExporter();
    const buffer = await exporter.parseAsync(group, { binary: true });
    return new File([buffer as ArrayBuffer], '26cm_Calibration_Cube.glb', {
      type: 'model/gltf-binary',
    });
  }

  // Benchy-style calibration boat (~60mm L x 31mm W x 48mm H -> 0.06m x 0.031m x 0.048m)
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    roughness: 0.4,
    metalness: 0.1,
  });
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0xf5efe6,
    roughness: 0.45,
    metalness: 0.05,
  });
  const chimneyMat = new THREE.MeshStandardMaterial({
    color: 0xe6c79c,
    roughness: 0.4,
    metalness: 0.1,
  });

  // Hull base
  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.016, 0.028), hullMat);
  hull.position.set(-0.005, 0.008, 0);
  group.add(hull);

  // Bow wedge
  const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.014, 0.022, 4), hullMat);
  bow.rotation.z = -Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.position.set(0.022, 0.009, 0);
  group.add(bow);

  // Cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02), cabinMat);
  cabin.position.set(-0.004, 0.026, 0);
  group.add(cabin);

  // Roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.004, 0.024), hullMat);
  roof.position.set(-0.004, 0.038, 0);
  group.add(roof);

  // Smokestack
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.012, 16), chimneyMat);
  stack.position.set(-0.008, 0.044, 0);
  group.add(stack);

  const exporter = new GLTFExporter();
  const buffer = await exporter.parseAsync(group, { binary: true });
  return new File([buffer as ArrayBuffer], 'Calibration_Benchy.glb', {
    type: 'model/gltf-binary',
  });
}
