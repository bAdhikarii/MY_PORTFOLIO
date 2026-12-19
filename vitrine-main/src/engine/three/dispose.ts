import * as THREE from 'three';

function isTexture(value: unknown): value is THREE.Texture {
  return value instanceof THREE.Texture;
}

/**
 * Disposes a Three.js material and every Texture bound to its properties
 * or custom ShaderMaterial uniforms.
 */
export function disposeMaterial(material: THREE.Material): void {
  const record = material as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const value = record[key];
    if (isTexture(value)) {
      value.dispose();
    }
  }

  if (material instanceof THREE.ShaderMaterial && material.uniforms) {
    for (const uniform of Object.values(material.uniforms)) {
      if (isTexture(uniform.value)) {
        uniform.value.dispose();
      } else if (Array.isArray(uniform.value)) {
        for (const item of uniform.value) {
          if (isTexture(item)) item.dispose();
        }
      }
    }
  }

  material.dispose();
}

/**
 * Recursively disposes geometries, materials, and textures under any Object3D / Scene.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if ('geometry' in obj && obj.geometry instanceof THREE.BufferGeometry) {
      obj.geometry.dispose();
    }

    if ('material' in obj && obj.material) {
      const mat = obj.material as THREE.Material | THREE.Material[];
      if (Array.isArray(mat)) {
        for (const item of mat) {
          disposeMaterial(item);
        }
      } else {
        disposeMaterial(mat);
      }
    }
  });
}

/**
 * Completely tears down a Three.js Scene + WebGLRenderer pair and releases
 * render lists so switching routes never leaks GPU memory or WebGL contexts.
 */
export function disposeThreeRuntime(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
  disposeObject3D(scene);

  if (isTexture(scene.environment)) {
    scene.environment.dispose();
  }
  if (isTexture(scene.background)) {
    scene.background.dispose();
  }

  scene.clear();
  renderer.renderLists.dispose();
  renderer.dispose();
}
