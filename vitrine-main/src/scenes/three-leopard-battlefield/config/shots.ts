import type { CameraShotSpec } from '../types';

export const CAMERA_SHOTS: readonly CameraShotSpec[] = [
  {
    id: 1,
    label: 'Isometric Vignette',
    position: [22.2, 17.2, 24.2],
    target: [-0.25, 0.8, 0.15],
  },
  {
    id: 2,
    label: 'Arrowhead Macro',
    position: [6.45, 3.22, 6.25],
    target: [0.32, 1.32, 0.68],
  },
  {
    id: 3,
    label: 'Crater Reflection',
    position: [6.45, 2.08, 7.65],
    target: [0.35, 0.86, 0.72],
  },
  {
    id: 4,
    label: 'Tactical Cutaway',
    position: [11.4, 31.2, 16.6],
    target: [-0.7, 0.45, -0.8],
  },
];
