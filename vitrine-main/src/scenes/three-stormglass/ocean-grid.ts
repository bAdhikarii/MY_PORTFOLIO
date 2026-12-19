import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { wgslFn } from 'three/tsl';

const HALF = 96;
const LEVELS = 9;
const FINEST = 5 / 64;

// Every 2×2 block shares a morph weight. The fine edge collapses exactly
// onto its parent, including at negative coordinates and during a cell shift.
// The middle coordinate carries the sampling pitch, not an elevation.
export const restGrid = wgslFn(`
fn restGrid(cell:vec3f,eye:vec3f)->vec3f{
  let pitch=cell.y;
  let index=floor(eye.xz/pitch)+cell.xz;
  let parent=2.*floor(.5*index);
  let delta=abs(parent-eye.xz/pitch);
  let merge=smoothstep(.64,.94,max(delta.x,delta.y)/${HALF}.);
  let q=mix(index,parent,merge)*pitch;
  return vec3f(q.x,pitch*(1.+merge),q.y);
}`);

export function oceanGrid() {
  const side = 2 * HALF + 1;
  const position = new Float32Array(LEVELS * side * side * 3);
  const indices = new Uint32Array((3 * LEVELS + 1) * HALF * HALF * 6);
  let vertex = 0;
  let index = 0;
  for (let level = 0; level < LEVELS; level++) {
    const pitch = FINEST * 2 ** level;
    for (let z = -HALF; z <= HALF; z++) {
      for (let x = -HALF; x <= HALF; x++) {
        const a = vertex++;
        position[3 * a] = x;
        position[3 * a + 1] = pitch;
        position[3 * a + 2] = z;
        if (x === HALF || z === HALF) continue;
        if (level > 0 && Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5)) < HALF / 2) continue;
        indices[index++] = a;
        indices[index++] = a + side;
        indices[index++] = a + 1;
        indices[index++] = a + side;
        indices[index++] = a + side + 1;
        indices[index++] = a + 1;
      }
    }
  }
  const grid = new BufferGeometry();
  grid.setAttribute('position', new BufferAttribute(position, 3));
  grid.setIndex(new BufferAttribute(indices, 1));
  return grid;
}
