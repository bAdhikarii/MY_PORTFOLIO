import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import { screenUV, texture } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../types';

export interface PortalRenderTargets {
  rtTokyo: THREE.RenderTarget;
  rtKyoto: THREE.RenderTarget;
  rtReturnTokyo: THREE.RenderTarget;
  rtReturnKyoto: THREE.RenderTarget;
  portalTokyoMat: THREE.MeshBasicNodeMaterial;
  portalKyotoMat: THREE.MeshBasicNodeMaterial;
  portalReturnTokyoMat: THREE.MeshBasicNodeMaterial;
  portalReturnKyotoMat: THREE.MeshBasicNodeMaterial;
  resize: (width: number, height: number, dpr: number) => void;
}

export function createPortalRenderTargets(
  ctx: ThreeWebGPUContext,
  track: TrackDisposable,
): PortalRenderTargets {
  const computePortalRtSize = (w: number, h: number, dpr: number): [number, number] => {
    const rawW = Math.max(256, Math.round(w * dpr * 0.72));
    const rawH = Math.max(256, Math.round(h * dpr * 0.72));
    const maxLongEdge = 1280;
    const longest = Math.max(rawW, rawH);
    if (longest <= maxLongEdge) return [rawW, rawH];
    const scale = maxLongEdge / longest;
    return [Math.max(256, Math.round(rawW * scale)), Math.max(256, Math.round(rawH * scale))];
  };
  const initSize = ctx.getSize();
  const [initRtW, initRtH] = computePortalRtSize(initSize.width, initSize.height, initSize.dpr);
  const rtOpts = {
    type: THREE.HalfFloatType,
    samples: 0,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  };

  const rtTokyo = track(new THREE.RenderTarget(initRtW, initRtH, rtOpts));
  const rtKyoto = track(new THREE.RenderTarget(initRtW, initRtH, rtOpts));
  const rtReturnTokyo = track(new THREE.RenderTarget(initRtW, initRtH, rtOpts));
  const rtReturnKyoto = track(new THREE.RenderTarget(initRtW, initRtH, rtOpts));

  const makePortalMaterial = (rt: THREE.RenderTarget): THREE.MeshBasicNodeMaterial => {
    const mat = track(
      new THREE.MeshBasicNodeMaterial({
        side: THREE.FrontSide,
      }),
    );
    // Sample linear HDR portal texture in screen space (matches WebGPU RenderTarget top-down UV!)
    mat.colorNode = texture(rt.texture, screenUV).rgb;
    return mat;
  };

  const portalTokyoMat = makePortalMaterial(rtTokyo);
  const portalKyotoMat = makePortalMaterial(rtKyoto);
  const portalReturnTokyoMat = makePortalMaterial(rtReturnTokyo);
  const portalReturnKyotoMat = makePortalMaterial(rtReturnKyoto);

  const resize = (width: number, height: number, dpr: number) => {
    const [rtW, rtH] = computePortalRtSize(width, height, dpr);
    rtTokyo.setSize(rtW, rtH);
    rtKyoto.setSize(rtW, rtH);
    rtReturnTokyo.setSize(rtW, rtH);
    rtReturnKyoto.setSize(rtW, rtH);
  };

  return {
    rtTokyo,
    rtKyoto,
    rtReturnTokyo,
    rtReturnKyoto,
    portalTokyoMat,
    portalKyotoMat,
    portalReturnTokyoMat,
    portalReturnKyotoMat,
    resize,
  };
}
