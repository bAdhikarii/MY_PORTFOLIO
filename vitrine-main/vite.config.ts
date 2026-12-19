import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import glsl from 'vite-plugin-glsl';
import { sceneCards } from './scripts/scene-cards.ts';

export default defineConfig(({ command }) => {
  const rawBase = process.env.VITE_BASE_PATH ?? (command === 'build' ? '/vitrine/' : '/');
  const base = rawBase === '/' ? '/' : `/${rawBase.replace(/^\/+|\/+$/g, '')}/`;

  return {
    base,
    plugins: [
      react(),
      sceneCards(base),
      tailwindcss(),
      glsl({
        include: ['**/*.glsl', '**/*.wgsl', '**/*.vert', '**/*.frag', '**/*.vs', '**/*.fs'],
        warnDuplicatedImports: true,
        defaultExtension: 'glsl',
        minify: false,
      }),
    ],
    resolve: {
      alias: {
        '@': resolve(import.meta.dirname, 'src'),
        '@app': resolve(import.meta.dirname, 'src/app'),
        '@engine': resolve(import.meta.dirname, 'src/engine'),
        '@scenes': resolve(import.meta.dirname, 'src/scenes'),
        '@components': resolve(import.meta.dirname, 'src/components'),
      },
    },
    assetsInclude: ['**/*.glb', '**/*.gltf', '**/*.hdr', '**/*.exr', '**/*.ktx2', '**/*.basis'],
    build: {
      target: 'es2022',
      sourcemap: false,
      chunkSizeWarningLimit: 1500,
      rolldownOptions: {
        output: {
          // Strict engine isolation via Rolldown codeSplitting groups:
          // - Index page loads ONLY react + router + shell
          // - Three.js scenes never pull PixiJS; PixiJS 2D scenes never pull @pixi/3d
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /preload-helper|[\\/]node_modules[\\/](react|react-dom|react-router|scheduler|@ui-sdk)[\\/]/,
                priority: 50,
              },
              {
                name: 'vendor-three',
                test: /[\\/]node_modules[\\/]three[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-r3f',
                test: /[\\/]node_modules[\\/](@react-three|three-stdlib|maath|troika-.*|suspend-react|its-fine|react-use-measure|zustand)[\\/]/,
                priority: 25,
              },
              {
                name: 'vendor-pixi-3d',
                test: /[\\/]node_modules[\\/]@pixi[\\/]3d[\\/]/,
                priority: 32,
              },
              {
                name: 'vendor-pixi',
                test: /[\\/]node_modules[\\/](pixi\.js|@pixi)[\\/]/,
                priority: 25,
              },
            ],
          },
        },
      },
    },
    server: {
      port: 5173,
      strictPort: false,
      open: false,
    },
  };
});
