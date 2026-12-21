import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

/**
 * Inlines bundled JS and CSS into dist/index.html using a classic IIFE script
 * tag so the built game opens cleanly from disk (file://) without a web server
 * or module CORS restrictions.
 */
function standaloneSingleFilePlugin(): Plugin {
  return {
    name: 'standalone-single-file-html',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const htmlAsset = bundle['index.html'];
      if (!htmlAsset || htmlAsset.type !== 'asset') return;

      let html = typeof htmlAsset.source === 'string'
        ? htmlAsset.source
        : new TextDecoder().decode(htmlAsset.source);

      const cssChunks: string[] = [];
      const jsChunks: string[] = [];
      const toDelete: string[] = [];

      for (const [fileName, item] of Object.entries(bundle)) {
        if (fileName === 'index.html') continue;
        if (item.type === 'asset' && fileName.endsWith('.css')) {
          const css = typeof item.source === 'string'
            ? item.source
            : new TextDecoder().decode(item.source);
          cssChunks.push(css);
          toDelete.push(fileName);
        } else if (item.type === 'chunk' && fileName.endsWith('.js')) {
          jsChunks.push(item.code);
          toDelete.push(fileName);
        }
      }

      if (cssChunks.length > 0) {
        html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, '');
        const mergedCss = cssChunks.join('\n').replace(/<\/style>/gi, '<\\/style>');
        html = html.replace('</head>', () => `<style>${mergedCss}</style>\n</head>`);
      }

      if (jsChunks.length > 0) {
        html = html.replace(/<!--\s*FILE_REDIRECT_START\s*-->[\s\S]*?<!--\s*FILE_REDIRECT_END\s*-->/gi, '');
        html = html.replace(/<script\b[^>]*type=["']module["'][^>]*>[\s\S]*?<\/script>/gi, '');
        html = html.replace(/<link\b[^>]*rel=["']modulepreload["'][^>]*>/gi, '');
        const mergedJs = jsChunks.join('\n;\n').replace(/<\/script>/gi, '<\\/script>');
        html = html.replace('</body>', () => `<script>${mergedJs}</script>\n</body>`);
      }

      htmlAsset.source = html;
      for (const key of toDelete) {
        delete bundle[key];
      }
    },
    closeBundle(error?: Error): void {
      if (error) return;
      const builtHtml = path.resolve(__dirname, 'dist/index.html');
      const rootPlayHtml = path.resolve(__dirname, 'play.html');
      if (fs.existsSync(builtHtml)) {
        fs.copyFileSync(builtHtml, rootPlayHtml);
      }
    },
  };
}

export default defineConfig(() => {
  return {
    base: '/war-/',
    plugins: [
      react(),
      tailwindcss(),
      standaloneSingleFilePlugin(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      assetsInlineLimit: 100000000,
      cssCodeSplit: false,
      rollupOptions: {
        output: {
          format: 'iife' as const,
          inlineDynamicImports: true,
        },
      },
    },
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
