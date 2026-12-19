import { ALPINE_ROUTE, ALPS, WORLD_ATLAS_BOUNDS } from '../config/regions.catalog';
import type { FlightTelemetry, SatelliteMapSource } from '../types';
import {
  clamp,
  DEG_TO_RAD,
  drawArcGauge,
  drawHorizontalBar,
  drawSoftkeyBar,
  hasDrawableDimensions,
  NM_TO_METERS,
  pad3,
  SCREEN_H,
  SCREEN_W,
  type ActiveNavSolution,
} from './canvas-primitives';

export function renderMfd(
  ctx: CanvasRenderingContext2D,
  elapsed: number,
  t: FlightTelemetry,
  nav: ActiveNavSolution,
  satelliteMapSource: SatelliteMapSource | null,
  getFallbackTopoCanvas: () => HTMLCanvasElement,
): void {
  const hasSatMap = Boolean(satelliteMapSource && hasDrawableDimensions(satelliteMapSource.image));

  ctx.save();
  ctx.fillStyle = '#060a11';
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

  ctx.fillStyle = '#070c14';
  ctx.fillRect(0, 0, SCREEN_W, 52);
  ctx.strokeStyle = 'rgba(165, 198, 238, 0.42)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, 52);
  ctx.lineTo(SCREEN_W, 52);
  ctx.stroke();

  ctx.font = '700 17px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e879f9';
  ctx.fillText(`DTK ${pad3(nav.bearingDeg)}°`, 18, 26);
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText(`DIS ${nav.distanceNm.toFixed(1)} NM`, 150, 26);
  ctx.fillStyle = '#28c76f';
  ctx.fillText(`GS ${Math.round(t.tasKt)} KT`, 312, 26);
  ctx.fillStyle = '#eef5ff';
  ctx.textAlign = 'center';
  ctx.font = '800 17px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(hasSatMap ? 'SAT MAP — REAL EARTH & NEXRAD' : 'TOPO MAP — ALPINE LOOP', 636, 26);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 16px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText('TSIO-550-K 315HP', SCREEN_W - 14, 26);

  const eisW = 248;
  ctx.fillStyle = '#090f1a';
  ctx.fillRect(0, 52, eisW, 556);
  ctx.strokeStyle = 'rgba(165, 198, 238, 0.42)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(eisW, 52);
  ctx.lineTo(eisW, 608);
  ctx.stroke();

  const rpmFrac = clamp((t.rpm - 800) / 1900, 0, 1);
  drawArcGauge(ctx, 124, 128, 56, rpmFrac, 'RPM', `${Math.round(t.rpm)}`, '#28c76f', 0.88);

  const turboBoost = t.altFt >= 20000 ? 2.1 : 0.6;
  const manIn = clamp(16.5 + t.throttle * 19.2 + turboBoost, 16.0, 36.5);
  const manFrac = clamp((manIn - 12) / 26, 0, 1);
  drawArcGauge(ctx, 124, 248, 56, manFrac, 'MAN IN', manIn.toFixed(1), '#38bdf8', 0.92);

  const pctPower = Math.round(clamp(t.throttle * 96, 28, 100));
  ctx.fillStyle = '#0d1626';
  ctx.fillRect(18, 306, eisW - 36, 36);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.strokeRect(18, 306, eisW - 36, 36);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 16px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('% PWR', 28, 325);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${pctPower}%`, eisW - 28, 325);

  const fflowGph = 10.4 + t.throttle * 9.8;
  const titF = 1320 + t.throttle * 310 + (t.altFt >= 20000 ? 55 : 0);
  const oilPsi = 54 + t.throttle * 13;
  const oilTempF = 180 + t.throttle * 22;

  drawHorizontalBar(
    ctx,
    18,
    356,
    eisW - 36,
    'FFLOW GPH',
    fflowGph.toFixed(1),
    (fflowGph - 6) / 16,
    '#28c76f',
  );
  drawHorizontalBar(
    ctx,
    18,
    404,
    eisW - 36,
    'TIT °F',
    `${Math.round(titF)}`,
    (titF - 1100) / 650,
    '#f59e0b',
  );
  drawHorizontalBar(
    ctx,
    18,
    452,
    eisW - 36,
    'OIL PSI',
    `${Math.round(oilPsi)}`,
    (oilPsi - 20) / 70,
    '#28c76f',
  );
  drawHorizontalBar(
    ctx,
    18,
    500,
    eisW - 36,
    'OIL °F',
    `${Math.round(oilTempF)}`,
    (oilTempF - 120) / 120,
    '#28c76f',
  );
  drawHorizontalBar(ctx, 18, 548, eisW - 36, 'FUEL L/R GAL', '42 / 42', 0.88, '#38bdf8');

  const mapX = eisW + 2;
  const mapY = 54;
  const mapW = SCREEN_W - mapX - 2;
  const mapH = 552;
  const mapCx = mapX + mapW * 0.5;
  const mapCy = mapY + mapH * 0.54;

  const rangeRingR = 205;
  const rangeNm = 25;
  const pxPerMeter = rangeRingR / (rangeNm * NM_TO_METERS);

  ctx.save();
  ctx.beginPath();
  ctx.rect(mapX, mapY, mapW, mapH);
  ctx.clip();

  ctx.fillStyle = '#09233c';
  ctx.fillRect(mapX, mapY, mapW, mapH);

  ctx.save();
  ctx.translate(mapCx, mapCy);
  ctx.rotate(-t.headingDeg * DEG_TO_RAD);

  ctx.imageSmoothingEnabled = true;

  if (satelliteMapSource && hasDrawableDimensions(satelliteMapSource.image)) {
    const spanW = (satelliteMapSource.maxX - satelliteMapSource.minX) * pxPerMeter;
    const spanH = (satelliteMapSource.maxZ - satelliteMapSource.minZ) * pxPerMeter;
    const imgLeft = (satelliteMapSource.minX - t.posX) * pxPerMeter;
    const imgTop = (satelliteMapSource.minZ - t.posZ) * pxPerMeter;
    ctx.drawImage(satelliteMapSource.image, imgLeft, imgTop, spanW, spanH);
  } else {
    const spanW = (WORLD_ATLAS_BOUNDS.maxX - WORLD_ATLAS_BOUNDS.minX) * pxPerMeter;
    const spanH = (WORLD_ATLAS_BOUNDS.maxZ - WORLD_ATLAS_BOUNDS.minZ) * pxPerMeter;
    const imgLeft = (WORLD_ATLAS_BOUNDS.minX - t.posX) * pxPerMeter;
    const imgTop = (WORLD_ATLAS_BOUNDS.minZ - t.posZ) * pxPerMeter;
    ctx.drawImage(getFallbackTopoCanvas(), imgLeft, imgTop, spanW, spanH);
  }

  ctx.fillStyle = 'rgba(5, 12, 24, 0.16)';
  ctx.fillRect(-mapW, -mapH, mapW * 2, mapH * 2);

  const toMapX = (wx: number) => (wx - t.posX) * pxPerMeter;
  const toMapY = (wz: number) => (wz - t.posZ) * pxPerMeter;

  if (t.weather === 'imc-storm') {
    const supercells = [
      { ox: 0, oy: -4200, r: 22500, coreR: 9800, magR: 5200 },
      { ox: -11500, oy: -8200, r: 17500, coreR: 7800, magR: 4100 },
      { ox: 10800, oy: -6500, r: 18500, coreR: 8400, magR: 4600 },
      { ox: -6800, oy: 9400, r: 16500, coreR: 7200, magR: 3600 },
      { ox: 8200, oy: 11200, r: 17200, coreR: 7600, magR: 3800 },
    ];
    for (let i = 0; i < supercells.length; i += 1) {
      const sc = supercells[i];
      if (!sc) continue;
      const wobX = Math.sin(elapsed * 0.14 + i * 1.9) * 1400;
      const wobY = Math.cos(elapsed * 0.11 + i * 2.3) * 1200;
      const cxm = (sc.ox + wobX) * pxPerMeter;
      const cym = (sc.oy + wobY) * pxPerMeter;

      ctx.fillStyle = 'rgba(34, 197, 94, 0.34)';
      ctx.beginPath();
      ctx.arc(cxm, cym, sc.r * pxPerMeter, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(234, 179, 8, 0.44)';
      ctx.beginPath();
      ctx.arc(cxm + 4, cym - 3, sc.r * 0.68 * pxPerMeter, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(239, 68, 68, 0.58)';
      ctx.beginPath();
      ctx.arc(cxm + 6, cym - 5, sc.coreR * pxPerMeter, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(232, 121, 249, 0.64)';
      ctx.beginPath();
      ctx.arc(cxm + 8, cym - 6, sc.magR * pxPerMeter, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (
    t.weather === 'overcast-rain' ||
    t.weather === 'thunderstorm' ||
    t.weather === 'golden-cumulus'
  ) {
    const intensity =
      t.weather === 'thunderstorm' ? 1.0 : t.weather === 'overcast-rain' ? 0.72 : 0.28;
    const driftX = (elapsed * 32) % 12000;
    const driftZ = (elapsed * 18) % 12000;
    const cells = [
      { wx: -4500, wz: -14500, r: 7800, sev: 0.96 },
      { wx: -34000, wz: -10500, r: 8400, sev: 0.88 },
      { wx: 9500, wz: 34000, r: 7400, sev: 0.82 },
      { wx: -16000, wz: 14000, r: 9200, sev: 0.92 },
      { wx: -41000, wz: 34000, r: 8600, sev: 0.76 },
    ];
    for (let i = 0; i < cells.length; i += 1) {
      const c = cells[i];
      if (!c) continue;
      const cxm = toMapX(c.wx + Math.sin(elapsed * 0.04 + i) * 1400 + driftX - 6000);
      const cym = toMapY(c.wz + Math.cos(elapsed * 0.035 + i * 1.4) * 1200 + driftZ - 6000);
      const radPx = c.r * pxPerMeter;

      ctx.fillStyle = `rgba(34, 197, 94, ${0.26 * intensity})`;
      ctx.beginPath();
      ctx.arc(cxm, cym, radPx, 0, Math.PI * 2);
      ctx.fill();

      if (intensity > 0.45) {
        ctx.fillStyle = `rgba(234, 179, 8, ${0.38 * intensity * c.sev})`;
        ctx.beginPath();
        ctx.arc(cxm + radPx * 0.12, cym - radPx * 0.08, radPx * 0.56, 0, Math.PI * 2);
        ctx.fill();
      }
      if (t.weather === 'thunderstorm' && c.sev > 0.78) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.58)';
        ctx.beginPath();
        ctx.arc(cxm + radPx * 0.16, cym - radPx * 0.1, radPx * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.strokeStyle = '#e879f9';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  for (let i = 0; i < ALPINE_ROUTE.length; i += 1) {
    const wp = ALPINE_ROUTE[i];
    if (!wp) continue;
    const mx = toMapX(wp.x);
    const my = toMapY(wp.z);
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.lineTo(mx, my);
  }
  ctx.closePath();
  ctx.stroke();

  const icaoAnchors = [
    {
      icao: ALPS.icao,
      x: ALPS.worldCenter.x + 2800,
      z: ALPS.worldCenter.z + 3200,
    },
  ];

  for (let i = 0; i < icaoAnchors.length; i += 1) {
    const ap = icaoAnchors[i];
    if (!ap) continue;
    const ax = toMapX(ap.x);
    const ay = toMapY(ap.z);
    ctx.save();
    ctx.translate(ax, ay);
    ctx.fillStyle = '#0284c7';
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.rotate(t.headingDeg * DEG_TO_RAD);
    ctx.fillStyle = 'rgba(7, 12, 22, 0.78)';
    ctx.fillRect(11, -9, 46, 18);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '800 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(ap.icao, 15, 0);
    ctx.restore();
  }

  for (let i = 0; i < ALPINE_ROUTE.length; i += 1) {
    const wp = ALPINE_ROUTE[i];
    if (!wp) continue;
    const mx = toMapX(wp.x);
    const my = toMapY(wp.z);
    const isActive = wp.name === nav.waypointName;

    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(t.headingDeg * DEG_TO_RAD);

    ctx.fillStyle = isActive ? '#f0abfc' : '#e879f9';
    ctx.strokeStyle = '#070c14';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 7);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const labelW = wp.name.length * 8.4 + 10;
    ctx.fillStyle = 'rgba(7, 12, 22, 0.78)';
    ctx.fillRect(10, -10, labelW, 20);
    ctx.fillStyle = isActive ? '#f5d0fe' : '#f8fafc';
    ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(wp.name, 14, 0);
    ctx.restore();
  }

  ctx.restore();

  ctx.strokeStyle = 'rgba(226, 238, 255, 0.68)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(mapCx, mapCy, rangeRingR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = 'rgba(226, 238, 255, 0.34)';
  ctx.beginPath();
  ctx.arc(mapCx, mapCy, rangeRingR * 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#070c14';
  ctx.fillRect(mapCx - rangeRingR - 22, mapCy - 12, 60, 24);
  ctx.strokeStyle = 'rgba(200, 224, 255, 0.55)';
  ctx.strokeRect(mapCx - rangeRingR - 22, mapCy - 12, 60, 24);
  ctx.fillStyle = '#f0f6ff';
  ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('25 NM', mapCx - rangeRingR + 8, mapCy);

  ctx.save();
  ctx.translate(mapCx, mapCy);
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#070c14';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(4, -6);
  ctx.lineTo(22, 3);
  ctx.lineTo(22, 8);
  ctx.lineTo(4, 5);
  ctx.lineTo(4, 15);
  ctx.lineTo(11, 20);
  ctx.lineTo(-11, 20);
  ctx.lineTo(-4, 15);
  ctx.lineTo(-4, 5);
  ctx.lineTo(-22, 8);
  ctx.lineTo(-22, 3);
  ctx.lineTo(-4, -6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = 'rgba(7, 12, 20, 0.84)';
  ctx.fillRect(mapX + 12, mapY + 10, 154, 28);
  ctx.strokeStyle = 'rgba(200, 224, 255, 0.45)';
  ctx.strokeRect(mapX + 12, mapY + 10, 154, 28);
  ctx.fillStyle = '#f0f6ff';
  ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(hasSatMap ? 'TRK UP · SAT' : 'TRK UP · TOPO', mapX + 89, mapY + 24);

  if (t.weather === 'overcast-rain' || t.weather === 'thunderstorm' || t.weather === 'imc-storm') {
    const hasMagenta = t.weather === 'imc-storm';
    const boxW = hasMagenta ? 168 : 144;
    ctx.fillStyle = 'rgba(7, 12, 20, 0.86)';
    ctx.fillRect(mapX + mapW - boxW - 12, mapY + 10, boxW, 30);
    ctx.strokeStyle = hasMagenta ? 'rgba(232, 121, 249, 0.65)' : 'rgba(56, 189, 248, 0.55)';
    ctx.strokeRect(mapX + mapW - boxW - 12, mapY + 10, boxW, 30);
    ctx.fillStyle = hasMagenta ? '#f0abfc' : '#38bdf8';
    ctx.textAlign = 'left';
    ctx.fillText('NEXRAD', mapX + mapW - boxW - 2, mapY + 25);
    const swatchStart = mapX + mapW - (hasMagenta ? 96 : 76);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(swatchStart, mapY + 18, 16, 14);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(swatchStart + 20, mapY + 18, 16, 14);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(swatchStart + 40, mapY + 18, 16, 14);
    if (hasMagenta) {
      ctx.fillStyle = '#e879f9';
      ctx.fillRect(swatchStart + 60, mapY + 18, 16, 14);
    }
  }

  ctx.restore();

  drawSoftkeyBar(ctx, [
    'ENGINE',
    'SAT MAP',
    'NEXRAD',
    'TOPO',
    'TRFC',
    'CHKLIST',
    'WPT',
    'PROC',
    'MENU',
    'BACK',
  ]);

  ctx.restore();
}
