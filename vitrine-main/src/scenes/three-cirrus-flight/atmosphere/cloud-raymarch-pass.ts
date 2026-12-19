import { context, passTexture, texture } from 'three/tsl';
import * as THREE from 'three/webgpu';
import {
  CLOUD_RT_SCALE,
  MAX_CLOUD_RT_LONG_EDGE,
  type AtmosphereUniforms,
  type SkyRadianceEvalFn,
} from './atmosphere-uniforms';
import { buildCloudRaymarchMaterial } from './cloud-raymarch-shader';
import { buildCloudResolveMaterial } from './cloud-resolve-shader';

const _cloudRtSize = new THREE.Vector2();

interface NodeWithUpstream {
  readonly isPassTextureNode?: boolean;
  readonly isTextureNode?: boolean;
  readonly passNode?: THREE.Node;
  readonly node?: NodeWithUpstream;
}

function findUpstreamPassNode(node: unknown): THREE.Node | null {
  let cur = node as NodeWithUpstream | undefined;
  for (let i = 0; i < 4 && cur; i += 1) {
    if (cur.isPassTextureNode && cur.passNode) {
      return cur.passNode;
    }
    cur = cur.node;
  }
  return null;
}

function computeCappedCloudRTSize(drawW: number, drawH: number): readonly [number, number] {
  const safeW = Math.max(64, drawW);
  const safeH = Math.max(64, drawH);
  let w = Math.max(64, Math.round(safeW * CLOUD_RT_SCALE));
  let h = Math.max(64, Math.round(safeH * CLOUD_RT_SCALE));
  const longEdge = Math.max(w, h);
  if (longEdge > MAX_CLOUD_RT_LONG_EDGE) {
    const scale = MAX_CLOUD_RT_LONG_EDGE / longEdge;
    w = Math.max(64, Math.round(w * scale));
    h = Math.max(64, Math.round(h * scale));
  }
  return [w, h] as const;
}

interface NodeBuilderWithSharedContext extends THREE.NodeBuilder {
  getSharedContext(): Record<string, unknown>;
}

type SavedRendererState = ReturnType<typeof THREE.RendererUtils.saveRendererState>;

export class VolumetricCloudTemporalNode extends THREE.Node<'vec4'> {
  private readonly _uniforms: AtmosphereUniforms;
  private readonly _sceneDepthNode: THREE.Node<'float'>;
  private readonly _upstreamPassNode: THREE.Node | null;
  private readonly _evalSkyRadiance: SkyRadianceEvalFn;

  private readonly _rawRT: THREE.RenderTarget;
  private _accumReadRT: THREE.RenderTarget;
  private _accumWriteRT: THREE.RenderTarget;

  private readonly _rawMaterial: THREE.NodeMaterial;
  private readonly _resolveMaterial: THREE.NodeMaterial;
  private readonly _quadMesh: THREE.QuadMesh;

  private readonly _rawCloudTexNode: THREE.TextureNode;
  private readonly _rawMetaTexNode: THREE.TextureNode;
  private readonly _prevAccumTexNode: THREE.TextureNode;
  private readonly _resolvedTexNode: THREE.TextureNode;

  private _rendererState: SavedRendererState | null = null;
  private _historyResetRequested = true;
  private _rtWidth = 0;
  private _rtHeight = 0;

  constructor(
    uniforms: AtmosphereUniforms,
    sceneDepthNode: THREE.Node<'float'>,
    evalSkyRadiance: SkyRadianceEvalFn,
  ) {
    super('vec4');

    this._uniforms = uniforms;
    this._sceneDepthNode = sceneDepthNode;
    this._upstreamPassNode = findUpstreamPassNode(sceneDepthNode);
    this._evalSkyRadiance = evalSkyRadiance;
    this.updateBeforeType = THREE.NodeUpdateType.FRAME;

    const rtOpts: THREE.RenderTargetOptions = {
      depthBuffer: false,
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
    };

    this._rawRT = new THREE.RenderTarget(1, 1, { ...rtOpts, count: 2 });
    this._rawRT.textures[0]!.name = 'VolumetricClouds.rawColor';
    this._rawRT.textures[1]!.name = 'VolumetricClouds.rawMeta';

    this._accumReadRT = new THREE.RenderTarget(1, 1, rtOpts);
    this._accumReadRT.texture.name = 'VolumetricClouds.accumA';

    this._accumWriteRT = new THREE.RenderTarget(1, 1, rtOpts);
    this._accumWriteRT.texture.name = 'VolumetricClouds.accumB';

    this._rawMaterial = new THREE.NodeMaterial();
    this._rawMaterial.name = 'VolumetricClouds.RaymarchPass';

    this._resolveMaterial = new THREE.NodeMaterial();
    this._resolveMaterial.name = 'VolumetricClouds.TemporalResolvePass';

    this._quadMesh = new THREE.QuadMesh(this._rawMaterial);

    this._rawCloudTexNode = texture(this._rawRT.textures[0]!);
    this._rawMetaTexNode = texture(this._rawRT.textures[1]!);
    this._prevAccumTexNode = texture(this._accumReadRT.texture);

    this._resolvedTexNode = passTexture(
      this as unknown as THREE.PassNode,
      this._accumWriteRT.texture,
    );
  }

  getResolvedTextureNode(): THREE.TextureNode {
    return this._resolvedTexNode;
  }

  getMetaTextureNode(): THREE.TextureNode {
    return this._rawMetaTexNode;
  }

  requestHistoryReset(): void {
    this._historyResetRequested = true;
  }

  override setup(builder: THREE.NodeBuilder): THREE.Node {
    this._sceneDepthNode.build(builder);

    const sharedContext = context((builder as NodeBuilderWithSharedContext).getSharedContext());

    buildCloudRaymarchMaterial(
      this._rawMaterial,
      sharedContext,
      this._uniforms,
      this._sceneDepthNode,
      this._evalSkyRadiance,
    );

    buildCloudResolveMaterial(
      this._resolveMaterial,
      sharedContext,
      this._uniforms,
      this._rawCloudTexNode,
      this._rawMetaTexNode,
      this._prevAccumTexNode,
    );

    return this._resolvedTexNode;
  }

  override updateBefore(frame: THREE.NodeFrame): undefined {
    const renderer = frame.renderer as unknown as THREE.WebGPURenderer;

    if (this._upstreamPassNode !== null) {
      frame.updateBeforeNode(this._upstreamPassNode);
    }

    renderer.getDrawingBufferSize(_cloudRtSize);
    const [w, h] = computeCappedCloudRTSize(_cloudRtSize.x, _cloudRtSize.y);
    if (w !== this._rtWidth || h !== this._rtHeight) {
      this._rtWidth = w;
      this._rtHeight = h;
      this._rawRT.setSize(w, h);
      this._accumReadRT.setSize(w, h);
      this._accumWriteRT.setSize(w, h);
      this._uniforms.uCloudResolution.value.set(w, h);
      this._uniforms.uCloudInvResolution.value.set(1 / w, 1 / h);
      this._historyResetRequested = true;
    }

    this._uniforms.uHistoryValid.value = this._historyResetRequested ? 0.0 : 1.0;

    const saved =
      this._rendererState === null
        ? THREE.RendererUtils.saveRendererState(renderer)
        : this._rendererState;
    this._rendererState = THREE.RendererUtils.resetRendererState(renderer, saved);

    this._quadMesh.material = this._rawMaterial;
    this._quadMesh.name = 'VolumetricClouds.Raymarch';
    renderer.setRenderTarget(this._rawRT);
    this._quadMesh.render(renderer);

    this._prevAccumTexNode.value = this._accumReadRT.texture;
    this._quadMesh.material = this._resolveMaterial;
    this._quadMesh.name = 'VolumetricClouds.TemporalResolve';
    renderer.setRenderTarget(this._accumWriteRT);
    this._quadMesh.render(renderer);

    renderer.setRenderTarget(null);

    this._resolvedTexNode.value = this._accumWriteRT.texture;
    const temp = this._accumReadRT;
    this._accumReadRT = this._accumWriteRT;
    this._accumWriteRT = temp;

    this._historyResetRequested = false;

    THREE.RendererUtils.restoreRendererState(renderer, this._rendererState);
  }

  override dispose(): void {
    super.dispose();
    this._rawRT.dispose();
    this._accumReadRT.dispose();
    this._accumWriteRT.dispose();
    this._rawMaterial.dispose();
    this._resolveMaterial.dispose();
  }
}
