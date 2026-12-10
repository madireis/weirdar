import * as THREE from 'three';
import { unzipSync, strFromU8 } from 'fflate';
import { parseThreeMfUnit } from './units';
import type { UnitType } from '../types/model';

export interface ThreeMfParseResult {
  group: THREE.Group;
  unit: UnitType;
  detectedColors: string[];
  slicerPaintDetected: boolean;
}

interface ResourceMap {
  materials: Map<string, string[]>; // resourceId -> array of hex colors
  objects: Map<string, Element>; // objectId -> <object> element
}

const DEFAULT_FILAMENT_PALETTE = [
  '#E6C79C', // Sandy Beige (default)
  '#D9534F', // Coral Red
  '#3B82F6', // Cobalt Blue
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#8B5CF6', // Violet
  '#EC4899', // Magenta
  '#64748B', // Slate
];

function normalizeHexColor(raw: string | null | undefined): string {
  if (!raw) return '#E6C79C';
  const cleaned = raw.trim();
  if (/^#[0-9a-fA-F]{8}$/.test(cleaned)) {
    return cleaned.slice(0, 7).toUpperCase();
  }
  if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return '#E6C79C';
}

function parseTransformMatrix(transformAttr: string | null): THREE.Matrix4 {
  const mat = new THREE.Matrix4();
  if (!transformAttr) return mat;
  const nums = transformAttr
    .trim()
    .split(/\s+/)
    .map(Number)
    .filter((n) => !Number.isNaN(n));
  if (nums.length !== 12) return mat;

  // 3MF 4x3 row-major affine matrix:
  // m00 m01 m02  m10 m11 m12  m20 m21 m22  m30 m31 m32
  const [m00, m01, m02, m10, m11, m12, m20, m21, m22, m30, m31, m32] = nums;
  mat.set(
    m00, m10, m20, m30,
    m01, m11, m21, m31,
    m02, m12, m22, m32,
    0, 0, 0, 1
  );
  return mat;
}

/**
 * Decode PrusaSlicer/OrcaSlicer/Bambu Studio `slic3rpe:mmu_segmentation` or `paint_color`
 * attribute on a triangle into a 0-based extruder index.
 */
function decodeSlicerPaintExtruder(paintAttr: string): number {
  const trimmed = paintAttr.trim();
  if (!trimmed) return 0;

  // In OrcaSlicer/Bambu/PrusaSlicer MMU segmentation, each hex nibble encodes
  // subdivision state + extruder ID. Single-token values like "4", "8", "C", "0C", "1C":
  // Commonly: "4" -> ext 0/1, "8" -> ext 2, "C" -> ext 3, "0C" -> ext 4, etc.
  // More generally, the last or first non-zero nibble encodes the extruder slot.
  const firstChar = trimmed[0].toUpperCase();
  const nibble = parseInt(firstChar, 16);
  if (!Number.isNaN(nibble) && nibble > 0) {
    // Low 2 bits = split count (0 = leaf), high 2 bits or shifted value = color
    const colorCode = nibble >> 2;
    if (colorCode > 0) return colorCode;
    return nibble;
  }

  // Fallback for multi-char tokens like "0C"
  const val = parseInt(trimmed.slice(0, 2), 16);
  if (!Number.isNaN(val) && val > 0) {
    return val % 8;
  }
  return 1;
}

function getElementsByLocalName(parent: Document | Element, localName: string): Element[] {
  const all = parent.getElementsByTagName('*');
  const result: Element[] = [];
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName === localName) {
      result.push(el);
    }
  }
  return result;
}

function extractFilamentPalette(files: Record<string, Uint8Array>): string[] {
  const palette: string[] = [];

  // 1. Check Bambu / OrcaSlicer Metadata/project_settings.config (JSON)
  for (const [path, data] of Object.entries(files)) {
    const lower = path.toLowerCase();
    if (lower.endsWith('project_settings.config')) {
      try {
        const text = strFromU8(data);
        const json = JSON.parse(text);
        if (Array.isArray(json.filament_colour)) {
          for (const c of json.filament_colour) {
            if (typeof c === 'string' && c.trim()) {
              palette.push(normalizeHexColor(c));
            }
          }
        }
      } catch {
        // Ignore malformed config
      }
    } else if (lower.endsWith('slic3r_pe.config') || lower.endsWith('slic3r_pe_model.config')) {
      try {
        const text = strFromU8(data);
        const match = text.match(/filament_colour\s*=\s*(.+)/i);
        if (match && match[1]) {
          const parts = match[1].split(/[;,]/).map((s) => s.trim()).filter(Boolean);
          for (const p of parts) {
            palette.push(normalizeHexColor(p));
          }
        }
      } catch {
        // Ignore
      }
    }
  }

  return palette.length > 0 ? palette : DEFAULT_FILAMENT_PALETTE;
}

function extractModelResources(doc: Document): ResourceMap {
  const materials = new Map<string, string[]>();
  const objects = new Map<string, Element>();

  for (const baseMat of getElementsByLocalName(doc, 'basematerials')) {
    const id = baseMat.getAttribute('id');
    if (!id) continue;
    const colors: string[] = [];
    for (const base of getElementsByLocalName(baseMat, 'base')) {
      colors.push(normalizeHexColor(base.getAttribute('displaycolor')));
    }
    materials.set(id, colors);
  }

  for (const colorGroup of getElementsByLocalName(doc, 'colorgroup')) {
    const id = colorGroup.getAttribute('id');
    if (!id) continue;
    const colors: string[] = [];
    for (const colorEl of getElementsByLocalName(colorGroup, 'color')) {
      colors.push(normalizeHexColor(colorEl.getAttribute('color')));
    }
    materials.set(id, colors);
  }

  for (const obj of getElementsByLocalName(doc, 'object')) {
    const id = obj.getAttribute('id');
    if (id) {
      objects.set(id, obj);
    }
  }

  return { materials, objects };
}

export function parseThreeMf(buffer: ArrayBuffer): ThreeMfParseResult {
  const files = unzipSync(new Uint8Array(buffer));
  const filamentPalette = extractFilamentPalette(files);
  const detectedColorsSet = new Set<string>();
  let slicerPaintDetected = false;

  // Map lowercase zip paths to parsed XML documents for sub-model resolution
  const xmlCache = new Map<string, { doc: Document; resources: ResourceMap }>();

  const getModelDoc = (zipPath: string): { doc: Document; resources: ResourceMap } | null => {
    const normalized = zipPath.replace(/^\/+/, '').toLowerCase();
    if (xmlCache.has(normalized)) return xmlCache.get(normalized)!;

    const entry = Object.entries(files).find(([k]) => k.replace(/^\/+/, '').toLowerCase() === normalized);
    if (!entry) return null;

    const xmlText = strFromU8(entry[1]);
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    const resources = extractModelResources(doc);
    const parsed = { doc, resources };
    xmlCache.set(normalized, parsed);
    return parsed;
  };

  // Find root 3dmodel.model
  const rootEntry = Object.keys(files).find((k) => k.toLowerCase().endsWith('3dmodel.model'));
  if (!rootEntry) {
    throw new Error('Invalid .3mf archive: missing 3dmodel.model');
  }

  const rootParsed = getModelDoc(rootEntry);
  if (!rootParsed) {
    throw new Error('Failed to parse 3dmodel.model XML');
  }

  const modelEl = getElementsByLocalName(rootParsed.doc, 'model')[0];
  const unit = parseThreeMfUnit(modelEl?.getAttribute('unit') ?? 'millimeter');

  const rootGroup = new THREE.Group();
  rootGroup.name = 'ThreeMfRoot';

  const buildMeshFromObject = (
    objEl: Element,
    resources: ResourceMap,
    currentPath: string
  ): THREE.Object3D => {
    const objGroup = new THREE.Group();
    const defaultPid = objEl.getAttribute('pid');
    const defaultPindex = objEl.getAttribute('pindex');

    let defaultColorHex = filamentPalette[0] ?? '#E6C79C';
    if (defaultPid && resources.materials.has(defaultPid)) {
      const matColors = resources.materials.get(defaultPid)!;
      const idx = Number(defaultPindex ?? 0);
      if (matColors[idx]) {
        defaultColorHex = matColors[idx];
      }
    }

    // 1. Check for <mesh>
    const meshEls = getElementsByLocalName(objEl, 'mesh');
    for (const meshEl of meshEls) {
      const verticesEl = getElementsByLocalName(meshEl, 'vertices')[0];
      const trianglesEl = getElementsByLocalName(meshEl, 'triangles')[0];
      if (!verticesEl || !trianglesEl) continue;

      const vertexEls = getElementsByLocalName(verticesEl, 'vertex');
      const verts = new Float32Array(vertexEls.length * 3);
      for (let i = 0; i < vertexEls.length; i++) {
        const v = vertexEls[i];
        verts[i * 3] = parseFloat(v.getAttribute('x') ?? '0');
        verts[i * 3 + 1] = parseFloat(v.getAttribute('y') ?? '0');
        verts[i * 3 + 2] = parseFloat(v.getAttribute('z') ?? '0');
      }

      const triEls = getElementsByLocalName(trianglesEl, 'triangle');
      const positions = new Float32Array(triEls.length * 9);
      const colors = new Float32Array(triEls.length * 9);

      const tmpColor = new THREE.Color();
      let hasPerTriColor = false;

      for (let i = 0; i < triEls.length; i++) {
        const tri = triEls[i];
        const v1 = parseInt(tri.getAttribute('v1') ?? '0', 10);
        const v2 = parseInt(tri.getAttribute('v2') ?? '0', 10);
        const v3 = parseInt(tri.getAttribute('v3') ?? '0', 10);

        const baseOffset = i * 9;
        positions[baseOffset] = verts[v1 * 3];
        positions[baseOffset + 1] = verts[v1 * 3 + 1];
        positions[baseOffset + 2] = verts[v1 * 3 + 2];

        positions[baseOffset + 3] = verts[v2 * 3];
        positions[baseOffset + 4] = verts[v2 * 3 + 1];
        positions[baseOffset + 5] = verts[v2 * 3 + 2];

        positions[baseOffset + 6] = verts[v3 * 3];
        positions[baseOffset + 7] = verts[v3 * 3 + 1];
        positions[baseOffset + 8] = verts[v3 * 3 + 2];

        // Resolve triangle colors (check OrcaSlicer/Bambu paint attributes first)
        const paintAttr =
          tri.getAttribute('paint_color') ??
          tri.getAttribute('slic3rpe:mmu_segmentation');

        let c1Hex = defaultColorHex;
        let c2Hex = defaultColorHex;
        let c3Hex = defaultColorHex;

        if (paintAttr) {
          slicerPaintDetected = true;
          hasPerTriColor = true;
          const extIdx = decodeSlicerPaintExtruder(paintAttr);
          const hex = filamentPalette[extIdx % filamentPalette.length] ?? defaultColorHex;
          c1Hex = hex;
          c2Hex = hex;
          c3Hex = hex;
        } else {
          const pid = tri.getAttribute('pid') ?? defaultPid;
          if (pid && resources.materials.has(pid)) {
            const matColors = resources.materials.get(pid)!;
            const p1 = tri.getAttribute('p1');
            const p2 = tri.getAttribute('p2');
            const p3 = tri.getAttribute('p3');
            if (p1 !== null) {
              hasPerTriColor = true;
              c1Hex = matColors[parseInt(p1, 10)] ?? defaultColorHex;
              c2Hex = p2 !== null ? (matColors[parseInt(p2, 10)] ?? c1Hex) : c1Hex;
              c3Hex = p3 !== null ? (matColors[parseInt(p3, 10)] ?? c1Hex) : c1Hex;
            }
          }
        }

        detectedColorsSet.add(c1Hex);
        if (c2Hex !== c1Hex) detectedColorsSet.add(c2Hex);
        if (c3Hex !== c1Hex) detectedColorsSet.add(c3Hex);

        tmpColor.set(c1Hex);
        colors[baseOffset] = tmpColor.r;
        colors[baseOffset + 1] = tmpColor.g;
        colors[baseOffset + 2] = tmpColor.b;

        tmpColor.set(c2Hex);
        colors[baseOffset + 3] = tmpColor.r;
        colors[baseOffset + 4] = tmpColor.g;
        colors[baseOffset + 5] = tmpColor.b;

        tmpColor.set(c3Hex);
        colors[baseOffset + 6] = tmpColor.r;
        colors[baseOffset + 7] = tmpColor.g;
        colors[baseOffset + 8] = tmpColor.b;
      }

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      if (hasPerTriColor) {
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      }
      geometry.computeVertexNormals();

      const material = new THREE.MeshStandardMaterial({
        color: hasPerTriColor ? 0xffffff : new THREE.Color(defaultColorHex),
        vertexColors: hasPerTriColor,
        roughness: 0.45,
        metalness: 0.08,
      });

      if (!hasPerTriColor) {
        detectedColorsSet.add(defaultColorHex);
      }

      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      objGroup.add(mesh);
    }

    // 2. Check for <components> (used by Bambu/OrcaSlicer & multi-part 3MF)
    const componentEls = getElementsByLocalName(objEl, 'component');
    for (const compEl of componentEls) {
      const compObjId = compEl.getAttribute('objectid');
      if (!compObjId) continue;

      const compPath =
        compEl.getAttribute('p:path') ??
        compEl.getAttribute('path') ??
        currentPath;

      const targetDoc = getModelDoc(compPath);
      if (!targetDoc) continue;

      const targetObj = targetDoc.resources.objects.get(compObjId);
      if (!targetObj) continue;

      const childMesh = buildMeshFromObject(targetObj, targetDoc.resources, compPath);
      const transform = parseTransformMatrix(compEl.getAttribute('transform'));
      childMesh.applyMatrix4(transform);
      objGroup.add(childMesh);
    }

    return objGroup;
  };

  // Traverse <build><item objectid="..." transform="..."/></build>
  const buildEls = getElementsByLocalName(rootParsed.doc, 'build');
  const itemEls = buildEls.length > 0 ? getElementsByLocalName(buildEls[0], 'item') : [];

  if (itemEls.length > 0) {
    for (const itemEl of itemEls) {
      const objId = itemEl.getAttribute('objectid');
      if (!objId) continue;
      const objEl = rootParsed.resources.objects.get(objId);
      if (!objEl) continue;

      const objNode = buildMeshFromObject(objEl, rootParsed.resources, rootEntry);
      const transform = parseTransformMatrix(itemEl.getAttribute('transform'));
      objNode.applyMatrix4(transform);
      rootGroup.add(objNode);
    }
  } else {
    // Fallback: build all objects if <build> has no items
    for (const objEl of rootParsed.resources.objects.values()) {
      rootGroup.add(buildMeshFromObject(objEl, rootParsed.resources, rootEntry));
    }
  }

  // 3MF is Z-up; rotate -90 deg on X to convert to Three.js / glTF Y-up
  const yUpWrapper = new THREE.Group();
  rootGroup.rotation.x = -Math.PI / 2;
  rootGroup.updateMatrixWorld(true);
  yUpWrapper.add(rootGroup);

  return {
    group: yUpWrapper,
    unit,
    detectedColors: Array.from(detectedColorsSet),
    slicerPaintDetected,
  };
}
