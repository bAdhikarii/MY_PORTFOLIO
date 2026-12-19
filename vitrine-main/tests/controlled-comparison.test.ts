import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { connectCdp, pipeReader } from '../skills/vitrine-visual-qa/scripts/cdp.mjs';
import {
  beginTake,
  comparePixels,
  comparisonPlan,
  regionsAt,
  reviewPage,
  sampleTake,
  stageSurface,
  takePlan,
} from '../skills/vitrine-visual-qa/scripts/comparison.mjs';

describe('lossless stage capture', () => {
  it('distinguishes a full-size view with a capped backing store from an unready stage', () => {
    const canvas = {
      width: 2250,
      height: 1266,
      getBoundingClientRect: () => ({ width: 3840, height: 2160 }),
    };
    const stage = { getCanvas: () => canvas };
    expect(stageSurface(stage, 3456)).toMatchObject({
      canvasReady: true,
      hasStage: true,
      drawingBuffer: [2250, 1266],
      displaySize: [3840, 2160],
    });
    expect(stageSurface(null, 3456, canvas)).toMatchObject({ canvasReady: true, hasStage: false });
    expect(stageSurface({ getCanvas: () => null }, 3456, canvas).canvasReady).toBe(false);
    expect(stageSurface(null, 3456, { ...canvas, height: 0 }).canvasReady).toBe(false);
    expect(
      stageSurface(null, 3456, {
        ...canvas,
        getBoundingClientRect: () => ({ width: 120, height: 200 }),
      }).canvasReady,
    ).toBe(false);
  });

  it('retains UTF-8 and large image responses across split and coalesced pipe reads', () => {
    const got: string[] = [];
    const read = pipeReader((item: string) => got.push(item));
    const small = JSON.stringify({ text: '焦点 🟢' });
    const large = 'a'.repeat(5 * 1024 * 1024);
    for (const byte of Buffer.from(small)) read(Buffer.from([byte]));
    expect(got).toHaveLength(0);
    read(Buffer.from('\0' + large.slice(0, 300)));
    read(Buffer.from(large.slice(300) + '\0{}\0'));
    expect(got).toEqual([small, large, '{}']);
  });

  it('routes only the attached page and rejects outstanding commands on disconnect', async () => {
    const send = new PassThrough(),
      receive = new PassThrough();
    const child = Object.assign(new EventEmitter(), { stdio: [null, null, null, send, receive] });
    const event = vi.fn();
    const requests: { method: string; sessionId?: string }[] = [];
    const respond = (data: object) => receive.write(JSON.stringify(data) + '\0');
    send.on(
      'data',
      pipeReader((packet: string) => {
        const req = JSON.parse(packet);
        requests.push(req);
        switch (req.method) {
          case 'Target.getTargets':
            respond({
              id: req.id,
              result: { targetInfos: [{ type: 'worker' }, { type: 'page', targetId: 'scene' }] },
            });
            break;
          case 'Target.attachToTarget':
            expect(req.params).toEqual({ targetId: 'scene', flatten: true });
            respond({ id: req.id, result: { sessionId: 'live' } });
            break;
          case 'Runtime.evaluate':
            respond({ method: 'Page.loadEventFired', sessionId: 'hidden', params: {} });
            respond({ method: 'Page.loadEventFired', sessionId: 'live', params: { timestamp: 1 } });
            respond({ id: req.id, sessionId: 'live', result: { result: { value: 42 } } });
            break;
          case 'Runtime.invalid':
            respond({
              id: req.id,
              sessionId: 'live',
              error: { message: 'invalid call', code: -1 },
            });
            break;
        }
      }),
    );
    const client = await connectCdp(child, undefined, event);
    expect(await client.evalJs('6*7')).toBe(42);
    expect(requests.at(-1)).toEqual(
      expect.objectContaining({ method: 'Runtime.evaluate', sessionId: 'live' }),
    );
    expect(event).toHaveBeenCalledExactlyOnceWith('Page.loadEventFired', { timestamp: 1 });
    await expect(client.send('Runtime.invalid')).rejects.toThrow(/invalid call/);
    const pending = client.send('Page.captureScreenshot');
    receive.destroy();
    await expect(pending).rejects.toThrow(/closed/);
    await expect(client.send('Page.enable')).rejects.toThrow(/closed/);
    client.close();
  });
});

describe('controlled frame comparisons', () => {
  const pair = { a: [], b: [['tilt', 0.5]] };

  it('allows zero simulation time for a history-only test', () => {
    expect(comparisonPlan(pair)).toMatchObject({ frames: [0], stepSeconds: 1 / 60 });
    expect(comparisonPlan({ ...pair, stepSeconds: 0, frames: [0, 3] }).stepSeconds).toBe(0);
  });

  it('tracks a moving region by sample index without moving its control', () => {
    const path = [
      [0, 0, 0.2, 0.4],
      [0.2, 0.3, 0.2, 0.4],
    ];
    const fixed = [0.6, 0.2, 0.1, 0.1];
    const { regions } = comparisonPlan({ ...pair, frames: [2, 17], regions: { path, fixed } });
    expect(regionsAt(regions, 0)).toEqual({ path: path[0], fixed });
    expect(regionsAt(regions, 1)).toEqual({ path: path[1], fixed });
  });

  it.each([
    { events: null },
    { events: [null] },
    { events: [{ frame: 0, a: [['tilt']] }] },
    { frames: [4], events: [{ frame: 5, b: [['tilt']] }] },
    { frames: [4], events: [{ frame: 1.2, b: [['tilt']] }] },
    { frames: [4], events: [{ frame: 2, a: [] }] },
    { frames: [4], events: [{ frame: 2, a: ['tilt'] }] },
    { frames: [4], events: [{ frame: 2, b: [false] }] },
    { frames: [4], events: [{ frame: 2, c: [['tilt']] }] },
    { frames: [4], events: [2, 2].map((frame) => ({ frame, a: [['tilt']] })) },
    { frames: [4], events: [4, 2].map((frame) => ({ frame, a: [['tilt']] })) },
    { frames: [0, 5], regions: { path: [[0, 0, 0.2, 0.4]] } },
    {
      frames: [0, 5],
      regions: {
        path: [
          [0, 0, 0.2, 0.4],
          [0.9, 0.5, 0.3, 0.2],
        ],
      },
    },
    { b: undefined },
    { a: ['center'] },
    { setup: [[0]] },
    { observe: [['getPose']] },
    { frame: [1] },
    { frames: [] },
    { frames: [2, 2] },
    { frames: [-1] },
    { frames: [1.2] },
    { frames: [4, 3] },
    { stepSeconds: 0.15 },
    { stepSeconds: -0.2 },
    { regions: { full: [0, 0, 1, 1] } },
    { regions: { edge: [0.5, 0, 0.6, 1] } },
    { regions: { edge: [0, 0, 0, 1] } },
    { regions: { edge: [0, 0, 0.1] } },
  ])('rejects invalid input %j', (invalid) => {
    expect(() => comparisonPlan({ ...pair, ...invalid })).toThrow(/Invalid comparison plan/);
  });

  function testStage() {
    const log: string[] = [];
    const record = async (event: string) => {
      log.push(event);
      await Promise.resolve();
      log.push('done');
    };
    return {
      log,
      getCanvas: () => ({ width: 640, height: 480 }),
      getRenderer: () => ({ backend: { isWebGPUBackend: true }, toneMappingExposure: 0.9 }),
      actions: () => ['tilt', 'getPose'],
      setManualLoop: vi.fn(() => log.push('manual')),
      reset: () => record('reset'),
      call: async (name: string, ...args: unknown[]) => {
        await record([name, ...args].join(' '));
        return name === 'getPose' ? [1, 2, 3] : true;
      },
      stepFrame: (dt: number) => record(String(dt)),
    };
  }

  it('checks readiness and both arms before touching the scene', async () => {
    const stage = testStage();
    await expect(beginTake({ ...stage, getCanvas: () => null }, [], [], 0)).rejects.toThrow(
      /canvas/,
    );
    await expect(beginTake(stage, [], [], 0, [['spin']])).rejects.toThrow(/spin/);
    await expect(beginTake(stage, [], ['getAngle'], 0)).rejects.toThrow(/getAngle/);
    const plan = comparisonPlan({
      ...pair,
      frames: [12],
      events: [{ frame: 8, b: [['missing']] }],
    });
    const { calls, check } = takePlan(plan, 'a');
    await expect(beginTake(stage, calls, [], 0, check)).rejects.toThrow(/missing/);
    expect(stage.setManualLoop).not.toHaveBeenCalled();
  });

  it('applies intervening actions before their draws without extra frames or resets', async () => {
    const plan = comparisonPlan({
      a: [],
      b: [],
      events: [
        { frame: 1, b: [['tilt', 0.4]] },
        {
          frame: 3,
          b: [
            ['tilt', 0.8],
            ['tilt', 0.6],
          ],
        },
        { frame: 6, b: [['tilt', 0]] },
      ],
      frames: [0, 2, 6],
    });
    const stage = testStage();
    const states = [];
    for (const { start, steps, changes } of takePlan(plan, 'b').intervals) {
      states.push(await sampleTake(stage, steps, 0.02, ['getPose'], start, changes));
    }
    expect(states.map((s) => s.applied)).toEqual([
      undefined,
      [{ frame: 1, results: [true] }],
      [
        { frame: 3, results: [true, true] },
        { frame: 6, results: [true] },
      ],
    ]);
    const order = [
      'getPose',
      'tilt 0.4',
      '0.02',
      '0.02',
      'getPose',
      'tilt 0.8',
      'tilt 0.6',
      '0.02',
      '0.02',
      '0.02',
      'tilt 0',
      '0.02',
      'getPose',
    ];
    expect(stage.log).toEqual(order.flatMap((event) => [event, 'done']));
  });

  it('repeats the whole history of A and preserves unequal responses after identical inputs resume', async () => {
    const plan = comparisonPlan({
      setup: [['power', 0]],
      a: [],
      b: [],
      events: [
        { frame: 2, a: [['power', 1]] },
        { frame: 4, a: [['power', 0]], b: [['power', 0]] },
      ],
      frames: [1, 4, 5],
      observe: ['read'],
    });
    let power = 0,
      heat = 0;
    const stage = {
      ...testStage(),
      actions: () => ['power', 'read'],
      reset: () => {
        heat = 0;
      },
      call: (action: string, value: number) => {
        if (action === 'read') return { power, heat };
        power = value;
      },
      stepFrame: (dt: number) => {
        if (dt) heat = heat * 0.5 + power;
      },
    };
    const run = async (side: string) => {
      const { calls, check, intervals } = takePlan(plan, side);
      await beginTake(stage, calls, plan.observe, 1, check);
      const trace = [];
      for (const { start, steps, changes } of intervals) {
        const sample = await sampleTake(
          stage,
          steps,
          plan.stepSeconds,
          plan.observe,
          start,
          changes,
        );
        trace.push(sample.readings.read);
      }
      return trace;
    };
    const a = await run('a');
    expect(a).toEqual([0, 0.75, 0.375].map((value) => ({ power: 0, heat: value })));
    expect(await run('b')).toEqual([0, 0, 0].map((value) => ({ power: 0, heat: value })));
    expect(await run('repeat')).toEqual(a);
  });

  it('awaits reset, actions, frame zero, warm-up, incremental steps and observation in order', async () => {
    const stage = testStage();
    expect(await beginTake(stage, pair.b, ['getPose'], 1)).toEqual([true]);
    expect(await sampleTake(stage, 2, 0.02, ['getPose'])).toEqual({
      drawingBuffer: [640, 480],
      webgpu: true,
      exposure: 0.9,
      readings: { getPose: [1, 2, 3] },
    });
    expect(stage.log).toEqual([
      'manual',
      'reset',
      'done',
      'tilt 0.5',
      'done',
      '0',
      'done',
      '0',
      'done',
      '0.02',
      'done',
      '0.02',
      'done',
      'getPose',
      'done',
    ]);
  });

  it('separates absolute channel changes from signed averages and repeat drift', () => {
    const frame = (red: number, blue: number) => ({
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([red, 0, blue, 255, 128, 128, 128, 255]),
    });
    const a = frame(255, 0),
      b = frame(0, 255),
      repeat = frame(255, 3);
    const stats = comparePixels([a, b, repeat], { left: [0, 0, 0.5, 1], right: [0.5, 0, 0.5, 1] });
    expect(stats.left).toMatchObject({
      rect: [0, 0, 1, 1],
      aY: 0.2126,
      bY: 0.0722,
      changeRGB: 170,
      driftRGB: 1,
    });
    expect(stats.full).toMatchObject({ changeRGB: 85, driftRGB: 0.5 });
    expect(stats.right).toMatchObject({ changeRGB: 0, driftRGB: 0 });
    expect(stats.right.aY).toBeCloseTo(0.2158605, 6);
    expect(() => comparePixels([a, b, { ...a, width: 1, height: 2 }], {})).toThrow(/dimensions/);
  });

  it('does not add a neighboring row at a decimal pixel boundary', () => {
    const frame = { width: 10, height: 720, data: new Uint8ClampedArray(10 * 720 * 4) };
    const stats = comparePixels([frame, frame, frame], { edge: [0.1, 0.7, 0.2, 0.1] });
    expect(stats.edge.rect).toEqual([1, 504, 2, 72]);
  });

  it('uses a top-left origin and includes partially covered pixels', () => {
    const pixels = (white: number) => ({
      width: 3,
      height: 2,
      data: new Uint8ClampedArray(24).fill(white, 20),
    });
    const stats = comparePixels([pixels(0), pixels(255), pixels(0)], {
      corner: [0.92, 0.9, 0.08, 0.1],
    });
    expect(stats.corner).toMatchObject({
      rect: [2, 1, 1, 1],
      aY: 0,
      bY: 1,
      changeRGB: 255,
      driftRGB: 0,
    });
    expect(stats.full.changeRGB).toBe(42.5);
  });

  it('preserves arbitrary stage text as data inside the offline report', () => {
    const report = { sceneId: '</script><b>opaque</b>$&' };
    const html = reviewPage(report);
    const raw = html.match(/id="report">([\s\S]*?)<\/script>/)?.[1];
    expect(JSON.parse(raw!)).toEqual(report);
    expect(html).not.toContain('<b>opaque</b>');
  });
});
