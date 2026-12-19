import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import {
  Fn,
  If,
  instancedArray,
  invocationLocalIndex as lane,
  storage,
  uint,
  workgroupArray,
  workgroupBarrier,
  workgroupId,
  instanceIndex,
  select,
} from 'three/tsl';
import * as THREE from 'three/webgpu';

const LANES = 256;
const STRIDE = 4;
const BLOCK = LANES * STRIDE;

// A stable prefix sum keeps overlapping translucent droplets in the same order
// between frames. An atomic append here flickers at the foot of a dense plume.
function prefix(value: THREE.Node<'uint'>) {
  const memory = () => {
    const a = workgroupArray('uint', LANES);
    return a as typeof a & { element: (i: THREE.Node) => THREE.Node<'uint'> };
  };
  let src = memory(),
    dst = memory();
  src.element(lane).assign(value);
  for (let step = 1; step < LANES; step *= 2) {
    workgroupBarrier();
    const offset = uint(step);
    const previous = src.element(lane.sub(offset).bitAnd(uint(LANES - 1)));
    dst
      .element(lane)
      .assign(src.element(lane).add(select(lane.greaterThanEqual(offset), previous, uint(0))));
    [src, dst] = [dst, src];
  }
  workgroupBarrier();
  return src.element(lane).toVar();
}

export function particleStream(ctx: ThreeWebGPUContext, total: number) {
  const { renderer, disposables } = ctx;
  const groups = Math.ceil(total / BLOCK);
  if (groups > LANES) throw new RangeError('Too many spray particles');
  const slots = groups * BLOCK;
  const centres = instancedArray(slots, 'vec4');
  const live = instancedArray(slots, 'uint');
  const start = instancedArray(slots / STRIDE, 'uint');
  const blocks = instancedArray(LANES, 'uint');
  const indirect = new THREE.IndirectStorageBufferAttribute(new Uint32Array([6, 0, 0, 0, 0]), 1);
  const args = storage(indirect, 'uint', 5);
  const item = (i: number) => instanceIndex.mul(uint(STRIDE)).add(uint(i));
  const active = (i: number) => centres.element(item(i)).w.greaterThan(0);
  const local = disposables.track(
    Fn(() => {
      const count = uint(0).toVar();
      for (let i = 0; i < STRIDE; i++) count.addAssign(select(active(i), uint(1), uint(0)));
      const sum = prefix(count);
      start.element(instanceIndex).assign(sum.sub(count));
      If(lane.equal(uint(LANES - 1)), () => {
        blocks.element(workgroupId.x).assign(sum);
      });
    })().computeKernel([LANES]),
  );
  const global = disposables.track(
    Fn(() => {
      const count = blocks.element(lane).toVar();
      const sum = prefix(count);
      If(lane.equal(uint(groups - 1)), () => {
        args.element(1).assign(sum);
      });
      blocks.element(lane).assign(sum.sub(count));
    })().computeKernel([LANES]),
  );
  const scatter = disposables.track(
    Fn(() => {
      const rank = start.element(instanceIndex).add(blocks.element(workgroupId.x)).toVar();
      for (let i = 0; i < STRIDE; i++) {
        If(active(i), () => {
          live.element(rank).assign(item(i));
          rank.addAssign(uint(1));
        });
      }
    })().computeKernel([LANES]),
  );
  disposables.add(() => {
    centres.value.dispose();
    live.value.dispose();
    start.value.dispose();
    blocks.value.dispose();
    indirect.dispose();
  });
  return {
    centres,
    indices: live.toAttribute(),
    indirect,
    compact() {
      renderer.compute(local, [groups, 1, 1]);
      renderer.compute(global, [1, 1, 1]);
      renderer.compute(scatter, [groups, 1, 1]);
    },
  };
}
