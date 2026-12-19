export interface GraphicsCapabilities {
  readonly webgpu: boolean;
  readonly webgl2: boolean;
  readonly renderer: string;
  readonly maxTextureSize: number;
  readonly maxSamples: number;
  readonly dpr: number;
  readonly cores: number;
}

let cachedPromise: Promise<GraphicsCapabilities> | null = null;

/**
 * Probes browser graphics hardware capabilities once per session
 * and releases the temporary probe WebGL context immediately.
 */
export function probeGraphicsCapabilities(): Promise<GraphicsCapabilities> {
  if (cachedPromise) return cachedPromise;

  cachedPromise = (async () => {
    let webgpu = false;
    try {
      const gpu = (navigator as { gpu?: { requestAdapter?: () => Promise<unknown | null> } }).gpu;
      if (gpu?.requestAdapter) {
        const adapter = await gpu.requestAdapter();
        webgpu = adapter !== null;
      }
    } catch {
      webgpu = false;
    }

    let webgl2 = false;
    let renderer = 'Unavailable';
    let maxTextureSize = 0;
    let maxSamples = 0;

    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2', {
        failIfMajorPerformanceCaveat: false,
        powerPreference: 'high-performance',
      });
      if (gl) {
        webgl2 = true;
        maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;
        maxSamples = Number(gl.getParameter(gl.MAX_SAMPLES)) || 0;

        const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
        if (debugInfo) {
          const raw = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
          if (typeof raw === 'string' && raw.length > 0) {
            renderer = cleanRendererName(raw);
          }
        } else {
          const fallback = gl.getParameter(gl.RENDERER);
          if (typeof fallback === 'string') renderer = fallback;
        }

        // Release probe context immediately to conserve browser WebGL context slots.
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch {
      webgl2 = false;
    }

    return {
      webgpu,
      webgl2,
      renderer,
      maxTextureSize,
      maxSamples,
      dpr: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 3) : 1,
      cores: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 0 : 0,
    };
  })();

  return cachedPromise;
}

function cleanRendererName(raw: string): string {
  // Normalize verbose Chromium ANGLE strings like:
  // "ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)"
  const metalMatch = /ANGLE Metal Renderer:\s*([^,)]+)/i.exec(raw);
  if (metalMatch?.[1]) return metalMatch[1].trim();

  const angleMatch = /ANGLE \(([^,]+),\s*([^,)]+)/i.exec(raw);
  if (angleMatch?.[2]) return angleMatch[2].trim();

  return raw.length > 44 ? `${raw.slice(0, 41)}...` : raw;
}
