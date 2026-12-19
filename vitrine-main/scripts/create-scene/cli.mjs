export function printUsage() {
  console.log(`
Usage:
  pnpm new:scene <scene-id> --engine=three|pixi [--backend=webgpu|webgl2] [--mode=imperative|declarative] [--preset=world|studio] [--title="Scene Title"]

Examples:
  pnpm new:scene three-webgpu-horizon --engine=three                       # Three.js WebGPU full-bleed world (default)
  pnpm new:scene three-webgpu-study   --engine=three --preset=studio       # Three.js WebGPU studio showcase backdrop
  pnpm new:scene three-shader-study   --engine=three --backend=webgl2      # Three.js WebGL2 + GLSL
  pnpm new:scene three-glass-stage    --engine=three --mode=declarative    # R3F v9 + Drei
  pnpm new:scene pixi-3d-sculpture    --engine=pixi                        # PixiJS v8 + @pixi/3d WebGPU (default)
  pnpm new:scene pixi-2d-canvas       --engine=pixi --mode=declarative     # @pixi/react v8
`);
}

export function parseCreateSceneArgs(argv) {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    return { help: true };
  }

  const id = argv.find((arg) => !arg.startsWith('--'));
  const flags = Object.fromEntries(
    argv
      .filter((arg) => arg.startsWith('--'))
      .map((arg) => {
        const [key, ...rest] = arg.slice(2).split('=');
        return [key, rest.join('=') || 'true'];
      }),
  );

  if (!id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
    console.error('Error: <scene-id> must be kebab-case (e.g. "three-webgpu-boids").');
    printUsage();
    process.exit(1);
  }

  const engine = flags.engine === 'pixi' ? 'pixi' : flags.engine === 'three' ? 'three' : null;
  if (!engine) {
    console.error('Error: Please specify --engine=three or --engine=pixi.');
    printUsage();
    process.exit(1);
  }

  const mode = flags.mode === 'declarative' ? 'declarative' : 'imperative';
  const backend =
    flags.backend === 'webgl2'
      ? 'webgl2'
      : mode === 'declarative' && engine === 'three'
        ? 'webgl2'
        : 'webgpu';
  const preset = flags.preset ?? 'world';
  if (preset !== 'world' && preset !== 'studio') {
    console.error('Error: --preset must be "world" or "studio".');
    printUsage();
    process.exit(1);
  }

  const today = new Date().toISOString().slice(0, 10);
  const title =
    flags.title ||
    id
      .split('-')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');

  return { help: false, id, engine, mode, backend, preset, title, today };
}
