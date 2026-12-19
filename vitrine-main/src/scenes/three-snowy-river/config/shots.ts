import type { InspectorPresetSpec, InspectorSectionSpec } from '@engine/core/inspector';
import type { CameraShotSpec, SnowyRiverParams } from '../types';

export const CAMERA_SHOTS: readonly CameraShotSpec[] = [
  {
    id: 1,
    label: 'Isometric Vignette',
    position: [20.8, 17.2, 25.2],
    target: [0.12, 0.12, 1.54],
    drift: false,
  },
  {
    id: 2,
    label: 'Skiff & Crystal Cove',
    position: [7.35, 3.62, 9.15],
    target: [1.88, -0.05, 2.22],
    drift: false,
  },
  {
    id: 3,
    label: 'Cottage & Pines',
    position: [4.6, 7.1, 14.4],
    target: [-1.25, 1.0, -0.35],
    drift: false,
  },
  {
    id: 4,
    label: 'Overhead Miniature',
    position: [15.4, 33.2, 21.2],
    target: [-0.06, 0.0, 1.48],
    drift: false,
  },
];

export const SNOWY_RIVER_PRESETS: InspectorPresetSpec<SnowyRiverParams>[] = [
  {
    id: 'moonlit-night',
    label: 'Moonlit Night',
    values: {
      mood: 'moonlit-night',
      mistDensity: 0.85,
      lanternGlow: 1.35,
      snowCoverage: 1.0,
    },
  },
  {
    id: 'indigo-twilight',
    label: 'Indigo Twilight',
    values: {
      mood: 'indigo-twilight',
      mistDensity: 0.9,
      lanternGlow: 1.25,
      snowCoverage: 1.0,
    },
  },
  {
    id: 'xuan-mist',
    label: 'Xuan-Paper Dawn',
    values: {
      mood: 'xuan-mist',
      mistDensity: 1.05,
      lanternGlow: 1.15,
      snowCoverage: 1.1,
    },
  },
  {
    id: 'winter-dawn',
    label: 'Winter Dawn',
    values: {
      mood: 'winter-dawn',
      mistDensity: 0.88,
      lanternGlow: 1.2,
      snowCoverage: 0.95,
    },
  },
];

export const SNOWY_RIVER_SECTIONS: InspectorSectionSpec<keyof SnowyRiverParams & string>[] = [
  {
    id: 'atmosphere',
    title: 'Atmosphere & Lighting',
    controls: [
      {
        type: 'slider',
        key: 'lanternGlow',
        label: 'Lantern firelight',
        min: 0.2,
        max: 2.4,
        step: 0.05,
        unit: '×',
      },
      {
        type: 'slider',
        key: 'mistDensity',
        label: 'Kettle steam wisps',
        min: 0.0,
        max: 1.4,
        step: 0.05,
      },
      {
        type: 'slider',
        key: 'snowCoverage',
        label: 'Snow dusting',
        min: 0.3,
        max: 1.5,
        step: 0.05,
      },
    ],
  },
  {
    id: 'snowfall',
    title: 'Compute Snowfall',
    controls: [
      {
        type: 'slider',
        key: 'snowSpeed',
        label: 'Fall velocity',
        min: 0.2,
        max: 2.2,
        step: 0.05,
        unit: '×',
      },
      {
        type: 'vec2',
        key: 'windBias',
        label: 'Winter breeze',
        minX: -1,
        maxX: 1,
        minY: -1,
        maxY: 1,
        xLabel: 'E/W',
        yLabel: 'N/S',
      },
      {
        type: 'toggle',
        key: 'autoDrift',
        label: 'Isometric turntable',
      },
    ],
  },
];
