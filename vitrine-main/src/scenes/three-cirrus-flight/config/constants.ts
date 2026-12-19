import type { CameraMode, CameraShotSpec, CirrusParams } from '../types';

export const FEET_TO_METERS = 0.3048;
export const METERS_TO_FEET = 1 / FEET_TO_METERS;

/** Fixed stratospheric high-altitude cruise level (12,000 m = 39,370 ft / FL394). */
export const CRUISE_ALTITUDE_METERS = 12000;
export const CRUISE_ALTITUDE_FT = Math.round(CRUISE_ALTITUDE_METERS * METERS_TO_FEET);
export const CRUISE_FLIGHT_LEVEL = 'FL394';
export const CRUISE_DEFAULT_TAS_KT = 213;
export const CRUISE_MIN_TAS_KT = 165;
export const CRUISE_MAX_TAS_KT = 240;
export const CRUISE_ISA_OAT_C = -56;

export const ASSET_BASE = '/assets/three-cirrus-flight';

export const DEFAULT_CIRRUS_PARAMS: CirrusParams = {
  weather: 'golden-cumulus',
  sunElevation: 16,
  sunAzimuth: 222,
  cloudCoverage: 0.58,
  cameraMode: 'chase',
  autopilot: true,
  flaps: 0,
  radioStation: 'off',
  radioVolume: 0.55,
};

export const AIRCRAFT_NODES = {
  Fuselage_Body: 'Fuselage_Body',
  Canopy_Glass: 'Canopy_Glass',
  Prop_Hub: 'Prop_Hub',
  Prop_BlurDisk: 'Prop_BlurDisk',
  Aileron_L: 'Aileron_L',
  Aileron_R: 'Aileron_R',
  Elevator: 'Elevator',
  Rudder: 'Rudder',
  Flap_L: 'Flap_L',
  Flap_R: 'Flap_R',
  Yoke_L: 'Yoke_L',
  Yoke_R: 'Yoke_R',
  Throttle_Lever: 'Throttle_Lever',
  MFD_PFD_Screen: 'MFD_PFD_Screen',
  MFD_Nav_Screen: 'MFD_Nav_Screen',
  NavLight_Port: 'NavLight_Port',
  NavLight_Stbd: 'NavLight_Stbd',
  NavLight_Tail: 'NavLight_Tail',
  LandingLight_L: 'LandingLight_L',
  LandingLight_R: 'LandingLight_R',
  Pilot_Eye_Anchor: 'Pilot_Eye_Anchor',
} as const;

export type AircraftNodeName = (typeof AIRCRAFT_NODES)[keyof typeof AIRCRAFT_NODES];

export const AIRCRAFT_MATERIALS = {
  Mat_FuselagePaint: 'Mat_FuselagePaint',
  Mat_FuselageCarbon: 'Mat_FuselageCarbon',
  Mat_ChromeMetal: 'Mat_ChromeMetal',
  Mat_CanopyGlass: 'Mat_CanopyGlass',
  Mat_PropBlade: 'Mat_PropBlade',
  Mat_PropTip: 'Mat_PropTip',
  Mat_PropBlur: 'Mat_PropBlur',
  Mat_CockpitPanel: 'Mat_CockpitPanel',
  Mat_CockpitLeather: 'Mat_CockpitLeather',
  Mat_CockpitMetal: 'Mat_CockpitMetal',
  Mat_CockpitScreenPFD: 'Mat_CockpitScreenPFD',
  Mat_CockpitScreenMFD: 'Mat_CockpitScreenMFD',
  Mat_CockpitBacklight: 'Mat_CockpitBacklight',
  Mat_RubberTire: 'Mat_RubberTire',
  Mat_ExhaustMetal: 'Mat_ExhaustMetal',
  Mat_NavRed: 'Mat_NavRed',
  Mat_NavGreen: 'Mat_NavGreen',
  Mat_NavWhite: 'Mat_NavWhite',
  Mat_LandingBeam: 'Mat_LandingBeam',
} as const;

export type AircraftMaterialName = (typeof AIRCRAFT_MATERIALS)[keyof typeof AIRCRAFT_MATERIALS];

export const CAMERA_SHOTS: readonly CameraShotSpec[] = [
  { id: 1, mode: 'chase', label: 'Hero Chase' },
  { id: 2, mode: 'cockpit', label: 'G1000 Cockpit' },
  { id: 3, mode: 'wing', label: 'Wingtip Vista' },
  { id: 4, mode: 'airToAir', label: 'Air-to-Air' },
  { id: 5, mode: 'valley', label: 'High Vista' },
] as const;

export const CAMERA_MODE_BY_SHOT: Record<number, CameraMode> = {
  1: 'chase',
  2: 'cockpit',
  3: 'wing',
  4: 'airToAir',
  5: 'valley',
};
