import type { PortalShotSpec } from '../types';

export const PORTAL_SHOTS: readonly PortalShotSpec[] = [
  {
    id: 1,
    label: 'Tokyo Platform',
    position: [-19.0, 11.2, 21.2],
    target: [-0.15, 0.92, -0.15],
  },
  {
    id: 2,
    label: 'Edge Paradox',
    position: [3.35, 2.35, 11.4],
    target: [1.35, 1.95, 0.95],
  },
  {
    id: 3,
    label: 'Kyoto Rear',
    position: [15.4, 8.6, -11.2],
    target: [0.35, 1.15, 0.25],
  },
  {
    id: 4,
    label: '360° Showcase',
    position: [-20.0, 12.0, 21.0],
    target: [-0.1, 1.1, -0.1],
    turntable: true,
  },
];
