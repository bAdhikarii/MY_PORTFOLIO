import { EYE_LEVEL, GALLERY_LEVEL, type Point } from './constants';

interface Framing {
  eye: Point;
  aim: Point;
  fov: number;
}

interface Shot extends Framing {
  label: string;
  motion: 'revolve' | 'look' | 'macro' | 'walk' | 'drone' | 'gallery' | 'swell' | 'shore';
  shortcut?: string;
  aperture: number;
  focusDistance?: number;
  focusOffset?: number;
  portrait?: Framing;
}

export const SHOTS: readonly Shot[] = [
  {
    label: 'First person',
    motion: 'walk',
    aperture: 2.35,
    focusDistance: 2.7,
    eye: [-0.394, EYE_LEVEL, 3.383],
    aim: [0.763, 1.624, 0.082],
    fov: 69.1,
    portrait: { eye: [-0.394, EYE_LEVEL, 3.383], aim: [0.025, 1.702, 0.105], fov: 68.6 },
  },
  {
    label: 'Bull’s-eye',
    motion: 'revolve',
    aperture: 6.75,
    focusOffset: -0.18,
    eye: [-0.243, 1.83, 2.155],
    aim: [0.02, 1.96, 0.75],
    fov: 40,
    portrait: { eye: [-0.391, 1.894, 2.535], aim: [-0.199, 1.952, 0.847], fov: 47 },
  },
  {
    label: 'Winding gear',
    motion: 'revolve',
    aperture: 4.75,
    focusOffset: -0.12,
    eye: [-1.286, 0.946, 1.622],
    aim: [-0.346, 0.539, 0.535],
    fov: 37,
    portrait: { eye: [-1.207, 0.915, 1.782], aim: [-0.601, 0.552, 0.511], fov: 48.6 },
  },
  {
    label: 'Chart desk',
    motion: 'look',
    aperture: 6.75,
    eye: [1.764, 1.623, 2.091],
    aim: [2.39, 1.046, 1.158],
    fov: 43,
    portrait: { eye: [0.937, 1.719, 1.25], aim: [2.31, 1.073, 1.11], fov: 57.6 },
  },
  {
    label: 'Headland',
    motion: 'revolve',
    aperture: 3.5,
    focusOffset: -0.693,
    eye: [-2.95, 1.989, -1.021],
    aim: [0.39, 1.617, 0.701],
    fov: 52,
    portrait: { eye: [-2.95, 1.989, -1.021], aim: [0.39, 1.617, 0.315], fov: 57 },
  },
  {
    label: 'Storm window',
    motion: 'look',
    aperture: 3.1,
    focusDistance: 4.2,
    eye: [2.6, 1.59, -1.938],
    aim: [3.89, 1.522, -3.635],
    fov: 61,
  },
  {
    label: 'Field glasses',
    motion: 'macro',
    aperture: 6.75,
    eye: [1.604, 1.177, 1.491],
    aim: [1.88, 0.919, 1.131],
    fov: 33,
    portrait: { eye: [1.611, 1.244, 1.548], aim: [1.88, 0.947, 1.139], fov: 38.5 },
  },
  {
    label: 'Keeper’s log',
    motion: 'macro',
    aperture: 5.35,
    eye: [2.14, 1.53, 1.677],
    aim: [2.443, 0.907, 1.185],
    fov: 40,
    portrait: { eye: [2.111, 1.668, 1.761], aim: [2.484, 0.929, 1.203], fov: 45.5 },
  },
  {
    label: 'Wet boards',
    motion: 'look',
    aperture: 3.9,
    eye: [2.173, 0.394, -2.739],
    aim: [1.283, 0.224, 0.411],
    fov: 43,
    portrait: { eye: [2.227, 0.348, -2.731], aim: [2.32, 0.306, 0.546], fov: 42.5 },
  },
  {
    label: 'Drone',
    motion: 'drone',
    shortcut: '0',
    aperture: 1.25,
    eye: [-26.2, 12.5, 45.1],
    aim: [49.2, -11.9, -28.3],
    fov: 46.5,
    portrait: { eye: [-22.033, 18.7, 38.086], aim: [32.13, -7.447, -33.791], fov: 58 },
  },
  {
    label: 'Breakers',
    motion: 'gallery',
    shortcut: 'G',
    aperture: 1.42,
    focusDistance: 73,
    eye: [3.46, EYE_LEVEL + GALLERY_LEVEL, -2.614],
    aim: [7.71, 1.276, -6.644],
    fov: 50.5,
    portrait: { eye: [3.64, EYE_LEVEL + GALLERY_LEVEL, -2.54], aim: [8.49, 0.855, -5.49], fov: 53 },
  },
  {
    label: 'Waterline',
    motion: 'swell',
    shortcut: 'O',
    aperture: 1.18,
    focusDistance: 14,
    eye: [-43, -12.9, 37],
    aim: [-14.38, -11.15, -8.79],
    fov: 56.5,
  },
  {
    label: 'Tower base',
    motion: 'shore',
    shortcut: 'T',
    aperture: 1.06,
    eye: [-23.2, -5.96, 19.65],
    aim: [-4.51, -11.36, 0.94],
    fov: 31.65,
    portrait: { eye: [-26.3, -6.5, 21.4], aim: [-1.16, -10.81, 0.63], fov: 38.5 },
  },
];

export const cameraMenu = SHOTS.map(({ label, motion, shortcut }, index) => ({
  label,
  motion,
  number: index + 1,
  title: motion === 'walk' ? 'Walk' : motion === 'gallery' ? 'Gallery' : label,
  shortcut: shortcut ?? String(index + 1),
  detail: !['walk', 'drone', 'gallery'].includes(motion),
})).toSorted((a, b) => Number(a.detail) - Number(b.detail));
