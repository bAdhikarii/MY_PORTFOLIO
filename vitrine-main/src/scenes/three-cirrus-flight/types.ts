import type { ParamRecord } from '@engine/core/inspector';
import type { ThreeWebGPUController } from '@engine/three/ThreeWebGPUViewport';
import type * as THREE from 'three/webgpu';

export type WeatherPreset =
  | 'golden-cumulus'
  | 'clear-alpine'
  | 'overcast-rain'
  | 'thunderstorm'
  | 'imc-storm';

export interface WeatherOptionSpec {
  readonly id: WeatherPreset;
  readonly label: string;
  readonly tag: string;
}

export interface WeatherStyle {
  cloudBase: number;
  cloudTop: number;
  coverageBias: number;
  coverageScale: number;
  densityMultiplier: number;
  extinctionSigma: number;
  overcastMix: number;
  stormDarkening: number;
  sunVisibility: number;
  cirrusStrength: number;
  aerialExtinction: number;
  rainIntensity: number;
  rainWetness: number;
  windSpeedX: number;
  windSpeedZ: number;
  heroClearance: number;
  sunIntensityScale: number;
  hemiIntensityScale: number;
  imcCoreStrength: number;
}

export type TimeOfDayPresetId = 'dawn' | 'midday' | 'sunset' | 'dusk';

export interface TimeOfDayPresetSpec {
  readonly id: TimeOfDayPresetId;
  readonly label: string;
  readonly sunElevation: number;
  readonly sunAzimuth: number;
}

export type CameraMode = 'chase' | 'cockpit' | 'wing' | 'airToAir' | 'valley';

export type FlightArea = 'swiss-alps' | 'open-ocean';

export type RadioStationId =
  | 'off'
  | 'mission-control'
  | 'swiss-jazz'
  | 'groove-salad'
  | 'drone-zone'
  | 'deep-space'
  | 'radio-paradise';

export type RadioPlaybackState = 'off' | 'connecting' | 'playing' | 'error';

export interface RadioStationSpec {
  readonly id: RadioStationId;
  readonly label: string;
  readonly callsign: string;
  readonly freqMhz: string;
  readonly genre: string;
  readonly streamUrl: string | null;
}

export interface RadioStatus {
  readonly stationId: RadioStationId;
  readonly volume: number;
  readonly state: RadioPlaybackState;
}

export interface CirrusParams extends ParamRecord {
  weather: WeatherPreset;
  sunElevation: number;
  sunAzimuth: number;
  cloudCoverage: number;
  cameraMode: CameraMode;
  autopilot: boolean;
  flaps: number;
  radioStation: RadioStationId;
  radioVolume: number;
}

export interface FlightTelemetry {
  region: FlightArea;
  iasKt: number;
  tasKt: number;
  altFt: number;
  aglFt: number;
  vsiFpm: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  throttle: number;
  rpm: number;
  aoaDeg: number;
  gLoad: number;
  flaps: number;
  stall: boolean;
  onGround: boolean;
  weather: WeatherPreset;
  inCloud: number;
  posX: number;
  posY: number;
  posZ: number;
  oatC: number;
  baroInHg: number;
  activeWaypoint: string;
  radioStation?: RadioStationId;
  radioState?: RadioPlaybackState;
}

export interface CameraShotSpec {
  readonly id: 1 | 2 | 3 | 4 | 5;
  readonly mode: CameraMode;
  readonly label: string;
}

export type AerialPerspectiveApplyFn = (
  surfaceColor: THREE.Node<'vec3'>,
  worldPos: THREE.Node<'vec3'>,
) => THREE.Node<'vec3'>;

export type CloudShadowSampleFn = (worldPosXZ: THREE.Node<'vec2'>) => THREE.Node<'float'>;

export interface AtmosphereUpdateInput {
  dt: number;
  elapsed: number;
  camera: THREE.PerspectiveCamera;
  aircraftPos: THREE.Vector3;
  aircraftVel: THREE.Vector3;
  cameraMode: CameraMode;
  weather: WeatherPreset;
  sunElevation: number;
  sunAzimuth: number;
  cloudCoverage: number;
  cloudsVisible: boolean;
  weatherFxVisible: boolean;
}

export interface AtmosphereCloudsHandle {
  readonly group: THREE.Group;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly lightningLight: THREE.PointLight;
  readonly sunDirection: THREE.Vector3;
  readonly applyAerialPerspective: AerialPerspectiveApplyFn;
  readonly sampleCloudShadow: CloudShadowSampleFn;
  createVolumetricCloudCompositeNode(
    sceneColorNode: THREE.Node<'vec4'>,
    sceneDepthNode: THREE.Node<'float'>,
    camera: THREE.PerspectiveCamera,
  ): THREE.Node<'vec4'>;
  updateCloudPass?(
    renderer: THREE.WebGPURenderer,
    camera: THREE.PerspectiveCamera,
    sceneDepthTexture?: THREE.Texture | null,
  ): void;
  resetTemporalHistory?(): void;
  sampleCloudDensityCPU(x: number, y: number, z: number, elapsed: number): number;
  getLightningFlashIntensity(): number;
  getRainIntensity(): number;
  getRainWetness(): number;
  getSunColor(): THREE.Color;
  getSkyColor(): THREE.Color;
  getWindStrength(): number;
  update(input: AtmosphereUpdateInput): void;
  dispose(): void;
}

export interface TerrainTileStats {
  readonly baseTilesLoaded: number;
  readonly baseTilesTotal: number;
  readonly detailTilesLoaded: number;
  readonly detailTilesPending: number;
  readonly failedTiles: number;
  readonly fallbackActive: boolean;
  readonly activeRegion: FlightArea;
}

export interface SatelliteMapSource {
  readonly image: HTMLCanvasElement | OffscreenCanvas | HTMLImageElement | ImageBitmap;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface TerrainWorldUpdateInput {
  dt: number;
  elapsed: number;
  cameraPos: THREE.Vector3;
  aircraftPos: THREE.Vector3;
  sunDirection: THREE.Vector3;
  sunColor: THREE.Color;
  skyColor: THREE.Color;
  rainWetness: number;
  windStrength: number;
  lightningFlash: number;
}

export interface TerrainWorldHandle {
  readonly terrainGroup: THREE.Group;
  /** Resolves once the initial Z9/Z10 real-Earth satellite & DEM base mosaic is loaded. */
  readonly readyPromise: Promise<void>;
  setTerrainVisible(visible: boolean): void;
  setOceanVisible?(visible: boolean): void;
  sampleElevation(x: number, z: number): number;
  getTileStats(): TerrainTileStats;
  getSatelliteMapSource(): SatelliteMapSource | null;
  update(input: TerrainWorldUpdateInput): void;
  dispose(): void;
}

export interface FlightDynamicsUpdateInput {
  dt: number;
  elapsed: number;
  camera: THREE.PerspectiveCamera;
  weather: WeatherPreset;
  inCloud: number;
  autopilot: boolean;
  cameraMode: CameraMode;
  flaps: number;
}

export interface FlightDynamicsHandle {
  readonly aircraftPosition: THREE.Vector3;
  readonly aircraftVelocity: THREE.Vector3;
  readonly aircraftQuaternion: THREE.Quaternion;
  attachAircraft(root: THREE.Object3D): void;
  setCameraMode(mode: CameraMode): void;
  setAutopilot(enabled: boolean): void;
  setFlaps(flaps: number): void;
  setCockpitLook(yawDeg: number, pitchDeg: number): void;
  getTelemetry(): FlightTelemetry;
  update(input: FlightDynamicsUpdateInput): FlightTelemetry;
  reset(): void;
  dispose(): void;
}

export interface G1000AvionicsHandle {
  readonly pfdTexture: THREE.CanvasTexture;
  readonly mfdTexture: THREE.CanvasTexture;
  setSatelliteMapSource?(source: SatelliteMapSource): void;
  update(dt: number, elapsed: number, telemetry: FlightTelemetry, isCockpitView?: boolean): void;
  dispose(): void;
}

export interface FlightAudioHandle {
  readonly ready: boolean;
  readonly muted: boolean;
  setMuted(muted: boolean): void;
  unlock(): Promise<boolean>;
  triggerThunder(distanceMeters?: number): void;
  setRadioStation?(id: RadioStationId): void;
  setRadioVolume?(volume: number): void;
  getRadioState?(): RadioStatus;
  update(
    dt: number,
    telemetry: FlightTelemetry,
    cameraMode: CameraMode,
    rainIntensity: number,
  ): void;
  dispose(): void;
}

export interface CirrusStageMetrics {
  readonly fps: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly isWebGPU: boolean;
  readonly readyMs: number;
  readonly weather: WeatherPreset;
  readonly cameraMode: CameraMode;
  readonly region: FlightArea;
  readonly cruiseAltitudeMeters: number;
  readonly autopilot: boolean;
  readonly telemetry: FlightTelemetry;
  readonly tileStats: TerrainTileStats;
}

export interface CirrusSceneHandle {
  applyParams(params: CirrusParams): void;
  setShot(shotId: number): void;
  setWeather(weather: WeatherPreset): void;
  setTimeOfDay(sunElevation: number, sunAzimuth?: number): void;
  setCloudCoverage(coverage: number): void;
  setAutopilot(enabled: boolean): void;
  setFlaps(flaps: number): void;
  setCockpitLook(yawDeg: number, pitchDeg: number): void;
  setRadio(stationId: RadioStationId): void;
  setRadioVolume(volume: number): void;
  getTelemetry(): FlightTelemetry;
  getMetrics(): CirrusStageMetrics;
  reset(): void;
}

export interface CirrusSceneInternalHandle extends CirrusSceneHandle {
  readonly controller: ThreeWebGPUController;
  cycleWeather(): void;
  cycleTimeOfDay(): void;
  cycleRadio(): void;
}

export interface CockpitToastEvent {
  readonly tag: string;
  readonly label: string;
  readonly detail?: string;
}

export interface CreateCirrusSceneCallbacks {
  onParamsSync?: (patch: Partial<CirrusParams>) => void;
  onTelemetry?: (telemetry: FlightTelemetry) => void;
  onCockpitToast?: (toast: CockpitToastEvent) => void;
}
