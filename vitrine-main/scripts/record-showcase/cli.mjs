import { resolve } from 'node:path';

export function printHelp() {
  console.log(`Usage:
  pnpm record:showcase <scene-slug> [options]

Options:
  --duration <sec>             Video duration in seconds (default: preset or 15)
  --fps <num>                  Locked output frame rate (default: 60)
  --size <WxH>                 Output resolution (default: 1920x1080)
  --shots <list>               Comma-separated camera shots, e.g. 1,2,1 or 1,3,2,1
  --orbit <dx,dy>              Smoothstep OrbitControls drag arc in pixels, e.g. 165,-12
  --orbit-window <start,end>   Start/end seconds for --orbit (default: middle third)
  --zoom <deltaY>              Smooth mouse-wheel zoom applied over --orbit-window
  --plan <file.json>           Custom JSON director timeline (cues with at/shot/call/orbit/zoom)
  --handle <@name>             Optional X watermark handle (e.g. @gofelixpy)
  --watermark-pos <pos>        Watermark corner: tr | br | tl | bl (default: tr)
  --fast                       Use JPEG q=98 pipe instead of lossless PNG (~4x faster draft)
  --out <path>                 Output MP4 path (default: exports/<slug>-1080p.mp4)
  --base-url <url>             Running dev/preview server URL (default: http://localhost:5173)
  -h, --help                   Show this help

Examples:
  pnpm record:showcase three-snowy-river --handle @gofelixpy
  pnpm record:showcase three-leopard-battlefield --shots 1,2,3,1 --orbit 180,-12 --duration 14
  pnpm record:showcase three-impossible-portals --plan ./my-plan.json --handle @gofelixpy

Custom JSON plan schema:
  {
    "initialShot": 1,
    "duration": 15,
    "cues": [
      { "at": 0.2, "call": "launchHeron" },
      { "at": 4.5, "shot": 2 },
      { "at": 6.3, "duration": 3.5, "orbit": [165, -12] },
      { "at": 10.6, "shot": 1 }
    ]
  }`);
}

function parsePair(raw, flagName) {
  const parts = String(raw).split(',').map(Number);
  if (parts.length !== 2 || parts.some((n) => !Number.isFinite(n))) {
    throw new Error(`Invalid ${flagName} value "${raw}". Expected two numbers like "165,-12".`);
  }
  return [parts[0], parts[1]];
}

export function parseArgs(argv) {
  const opts = {
    slug: '',
    duration: null,
    fps: 60,
    width: 1920,
    height: 1080,
    shots: null,
    orbit: null,
    orbitWindow: null,
    zoom: null,
    planPath: null,
    handle: '',
    watermarkPos: 'tr',
    fast: false,
    outPath: '',
    baseUrl: process.env.PREVIEW_BASE_URL || 'http://localhost:5173',
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
      return opts;
    }
    if (arg === '--fast') {
      opts.fast = true;
      continue;
    }
    if (!arg.startsWith('--') && !opts.slug) {
      opts.slug = arg;
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined) {
      throw new Error(`Missing value for flag ${arg}`);
    }
    i += 1;
    switch (arg) {
      case '--duration':
        opts.duration = Number(next);
        break;
      case '--fps':
        opts.fps = Number(next);
        break;
      case '--size': {
        const match = /^(\d+)x(\d+)$/i.exec(next);
        if (!match) throw new Error(`Invalid --size "${next}". Expected WxH (e.g. 1920x1080).`);
        opts.width = Number(match[1]);
        opts.height = Number(match[2]);
        break;
      }
      case '--shots':
        opts.shots = next
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isFinite(n) && n >= 1);
        break;
      case '--orbit':
        opts.orbit = parsePair(next, '--orbit');
        break;
      case '--orbit-window':
        opts.orbitWindow = parsePair(next, '--orbit-window');
        break;
      case '--zoom':
        opts.zoom = Number(next);
        break;
      case '--plan':
        opts.planPath = resolve(process.cwd(), next);
        break;
      case '--handle':
        opts.handle = next.trim();
        break;
      case '--watermark-pos':
        if (!['tr', 'br', 'tl', 'bl'].includes(next)) {
          throw new Error(`Invalid --watermark-pos "${next}". Expected tr, br, tl, or bl.`);
        }
        opts.watermarkPos = next;
        break;
      case '--out':
        opts.outPath = resolve(process.cwd(), next);
        break;
      case '--base-url':
        opts.baseUrl = next.replace(/\/$/, '');
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  return opts;
}
