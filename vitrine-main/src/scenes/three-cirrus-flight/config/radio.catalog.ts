import type { RadioStationId, RadioStationSpec } from '../types';

export const RADIO_STATIONS: readonly [RadioStationSpec, ...RadioStationSpec[]] = [
  {
    id: 'off',
    label: 'Radio Off',
    callsign: 'STBY',
    freqMhz: '121.50',
    genre: 'Standby',
    streamUrl: null,
  },
  {
    id: 'mission-control',
    label: 'Mission Control',
    callsign: 'NASA',
    freqMhz: '121.85',
    genre: 'NASA + Ambient',
    streamUrl: 'https://ice1.somafm.com/missioncontrol-128-mp3',
  },
  {
    id: 'swiss-jazz',
    label: 'Radio Swiss Jazz',
    callsign: 'JAZZ',
    freqMhz: '118.75',
    genre: 'Alps Jazz',
    streamUrl: 'https://stream.srg-ssr.ch/m/rsj/mp3_128',
  },
  {
    id: 'groove-salad',
    label: 'Groove Salad',
    callsign: 'GROV',
    freqMhz: '124.40',
    genre: 'Chill Ambient',
    streamUrl: 'https://ice1.somafm.com/groovesalad-128-mp3',
  },
  {
    id: 'drone-zone',
    label: 'Drone Zone',
    callsign: 'DRNE',
    freqMhz: '127.15',
    genre: 'Stratosphere',
    streamUrl: 'https://ice1.somafm.com/dronezone-128-mp3',
  },
  {
    id: 'deep-space',
    label: 'Deep Space One',
    callsign: 'SPCE',
    freqMhz: '131.60',
    genre: 'Cosmic',
    streamUrl: 'https://ice1.somafm.com/deepspaceone-128-mp3',
  },
  {
    id: 'radio-paradise',
    label: 'Radio Paradise',
    callsign: 'PRDS',
    freqMhz: '133.90',
    genre: 'Eclectic',
    streamUrl: 'https://stream.radioparadise.com/aac-128',
  },
] as const;

export function getRadioStation(id: RadioStationId): RadioStationSpec {
  for (const station of RADIO_STATIONS) {
    if (station.id === id) return station;
  }
  return RADIO_STATIONS[0];
}
