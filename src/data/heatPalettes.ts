/**
 * Contribution heatmap color palettes.
 *
 * Each palette has four intensity steps (level 1 → level 4). Level 0 (empty days)
 * stays on the site's neutral background so the grid always reads clearly.
 *  - `dark`  is used on dark backgrounds: lowest step is the darkest colour.
 *  - `light` is used on light backgrounds: lowest step is the lightest colour.
 */

export interface HeatPalette {
  id: string;
  name: string;
  dark: [string, string, string, string];
  light: [string, string, string, string];
}

export const HEAT_PALETTES: HeatPalette[] = [
  {
    id: "github",
    name: "GitHub",
    dark: ["#0e4429", "#006d32", "#26a641", "#39d353"],
    light: ["#9be9a8", "#40c463", "#30a14e", "#216e39"],
  },
  {
    id: "halloween",
    name: "Halloween",
    dark: ["#8a4b1e", "#c96f2b", "#f5a23a", "#ffd84d"],
    light: ["#ffe08a", "#f7b24a", "#d9731c", "#7a3509"],
  },
  {
    id: "celadon",
    name: "Celadon",
    dark: ["#1f4a3e", "#2f7a64", "#5fa58c", "#a8dcc0"],
    light: ["#cdeee0", "#8fcdb2", "#4f9c7e", "#1f5a47"],
  },
  {
    id: "wisteria",
    name: "Wisteria",
    dark: ["#2f2a4a", "#4d4686", "#8b7fd0", "#c9bdf7"],
    light: ["#e2dcf9", "#b4a6ee", "#7a66d6", "#45339c"],
  },
  {
    id: "ember",
    name: "Ember",
    dark: ["#4a1c16", "#8f3326", "#d0612d", "#ffb27a"],
    light: ["#ffd4b3", "#ff9e66", "#d2541f", "#7a2712"],
  },
  {
    id: "glacier",
    name: "Glacier",
    dark: ["#1f4f80", "#2c74b8", "#58a3e6", "#b0d8fb"],
    light: ["#7fb8e6", "#3f8fd4", "#1a66b0", "#0b3f78"],
  },
  {
    id: "sakura",
    name: "Sakura",
    dark: ["#4a1f2e", "#8a3a5c", "#d0609a", "#f6c1dc"],
    light: ["#fbd3e4", "#f09cc2", "#c4578a", "#7b2d52"],
  },
  {
    id: "matcha",
    name: "Matcha",
    dark: ["#2c3318", "#4f5e27", "#86a03f", "#d3e38a"],
    light: ["#e6efbf", "#b8cf6e", "#7c9a2e", "#3e4f14"],
  },
  {
    id: "saffron",
    name: "Saffron",
    dark: ["#3b2a0c", "#7a5510", "#c48e18", "#ffd75a"],
    light: ["#ffe9a3", "#f5c04a", "#c28a12", "#6e4c08"],
  },
  {
    id: "nocturne",
    name: "Nocturne",
    dark: ["#2a2c40", "#3e4360", "#6f7694", "#c9cee8"],
    light: ["#e4e6f2", "#aab0cc", "#6b7297", "#2e3350"],
  },
  {
    id: "coral",
    name: "Coral Reef",
    dark: ["#4a1c1e", "#9c3f3f", "#e46d64", "#ffc0a6"],
    light: ["#ffd9cc", "#f7a08f", "#dd5a50", "#8c2f2c"],
  },
  {
    id: "aurora",
    name: "Aurora",
    dark: ["#0f3d3a", "#17806f", "#4fd19b", "#d4f794"],
    light: ["#d2f7e3", "#8fe3c0", "#2fb58a", "#0e6b62"],
  },
];

export const DEFAULT_HEAT_PALETTE = "glacier";

/** "#1f4f80" → "31 79 128" (the space-separated form used by rgb(var(--heat-N))). */
export function toTriplet(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}
