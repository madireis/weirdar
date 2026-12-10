import * as THREE from 'three';
import type { ReferencePropType } from '../types/model';

export const REFERENCE_PROP_OPTIONS: { id: ReferencePropType; label: string; dimensions: string }[] = [
  { id: 'none', label: 'None', dimensions: '' },
  { id: 'soda-can', label: 'Soda Can', dimensions: '66 × 122 mm' },
  { id: 'credit-card', label: 'Credit Card', dimensions: '85.6 × 54 mm' },
  { id: 'coffee-mug', label: 'Coffee Mug', dimensions: '82 × 95 mm' },
  { id: 'smartphone', label: 'Smartphone', dimensions: '72 × 147 mm' },
  { id: 'print-bed', label: '256² Print Bed', dimensions: '256 × 256 mm' },
];

export function createReferenceProp(type: ReferencePropType): THREE.Group | null {
  if (type === 'none') return null;

  const group = new THREE.Group();
  group.name = `RefProp_${type}`;

  const ghostMat = new THREE.MeshStandardMaterial({
    color: 0xe6c79c,
    transparent: true,
    opacity: 0.22,
    roughness: 0.4,
    metalness: 0.1,
    depthWrite: false,
  });

  const wireMat = new THREE.LineBasicMaterial({
    color: 0xe6c79c,
    transparent: true,
    opacity: 0.65,
  });

  const addPart = (geo: THREE.BufferGeometry, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, ghostMat);
    mesh.position.set(x, y, z);
    const edges = new THREE.EdgesGeometry(geo, 25);
    const line = new THREE.LineSegments(edges, wireMat);
    line.position.set(x, y, z);
    group.add(mesh, line);
  };

  switch (type) {
    case 'soda-can': {
      // 66mm diameter x 122mm height
      const h = 0.122;
      const r = 0.033;
      addPart(new THREE.CylinderGeometry(r, r, h, 32), 0, h / 2, 0);
      break;
    }
    case 'credit-card': {
      // 85.6mm x 53.98mm x 1mm
      const w = 0.0856;
      const h = 0.0012;
      const d = 0.05398;
      addPart(new THREE.BoxGeometry(w, h, d), 0, h / 2, 0);
      break;
    }
    case 'coffee-mug': {
      // 82mm diameter x 95mm height + handle
      const h = 0.095;
      const r = 0.041;
      addPart(new THREE.CylinderGeometry(r, r, h, 32), 0, h / 2, 0);
      addPart(new THREE.TorusGeometry(0.024, 0.005, 10, 24, Math.PI), r, h / 2, 0);
      break;
    }
    case 'smartphone': {
      // 71.5mm x 147mm x 7.8mm standing upright
      const w = 0.0715;
      const h = 0.147;
      const d = 0.0078;
      addPart(new THREE.BoxGeometry(w, h, d), 0, h / 2, 0);
      break;
    }
    case 'print-bed': {
      // 256mm x 256mm x 2mm build plate centered under model
      const size = 0.256;
      const thickness = 0.002;
      addPart(new THREE.BoxGeometry(size, thickness, size), 0, -thickness / 2, 0);
      const grid = new THREE.GridHelper(size, 16, 0xe6c79c, 0x574e42);
      grid.position.y = 0.0005;
      group.add(grid);
      break;
    }
  }

  return group;
}
