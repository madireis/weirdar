export type UnitType = 'mm' | 'cm' | 'in' | 'm';

export type ModelFormat = '3mf' | 'stl' | 'obj' | 'glb' | 'gltf';

export type ReferencePropType =
  | 'none'
  | 'soda-can'
  | 'credit-card'
  | 'coffee-mug'
  | 'smartphone'
  | 'print-bed';

export interface DimensionsMm {
  x: number;
  y: number;
  z: number;
}

export interface ParsedModelInfo {
  name: string;
  format: ModelFormat;
  defaultUnit: UnitType;
  triangleCount: number;
  originalDimensionsMm: DimensionsMm;
  hasVertexColors: boolean;
  hasMultiMaterial: boolean;
  detectedColors: string[];
  slicerPaintDetected: boolean;
}
