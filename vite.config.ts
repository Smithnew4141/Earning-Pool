import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const rootDir = import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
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
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          // Prune unreferenced conversation attachment screenshots from dist/assets/aistudio/
          // so Web builds and Android APKs stay lightweight (~22 MB saved) without touching public/.
          const distAiDir = path.resolve(distDir, 'assets', 'aistudio');
          if (fs.existsSync(distAiDir)) {
            const referenced = new Set<string>();
            const scanRegex = /assets\/aistudio\/([A-Za-z0-9._-]+)/g;
            const scanFile = (filePath: string) => {
              try {
                const txt = fs.readFileSync(filePath, 'utf8');
                let m: RegExpExecArray | null;
                while ((m = scanRegex.exec(txt)) !== null) {
                  referenced.add(m[1]);
                }
              } catch {
                // ignore unreadable files
              }
            };
            const walkSrc = (dir: string) => {
              if (!fs.existsSync(dir)) return;
              for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                  if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'aistudio') continue;
                  walkSrc(full);
                } else if (/\.(ts|tsx|js|jsx|html|css|json)$/.test(entry.name)) {
                  scanFile(full);
                }
              }
            };
            walkSrc(path.resolve(rootDir, 'src'));
            scanFile(path.resolve(rootDir, 'index.html'));
            scanFile(path.resolve(rootDir, 'server.ts'));
            scanFile(path.resolve(rootDir, 'public', 'manifest.json'));

            for (const entry of fs.readdirSync(distAiDir, {withFileTypes: true})) {
              if (entry.isFile() && !referenced.has(entry.name)) {
                try {
                  fs.unlinkSync(path.join(distAiDir, entry.name));
                } catch {
                  // ignore unlink failures
                }
              }
            }
          }
        },
      },
    ],
    build: {
      target: 'es2020',
      cssCodeSplit: true,
      chunkSizeWarningLimit: 700,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'firebase-vendor',
                test: /node_modules[\\/]firebase[\\/]/,
                priority: 20,
              },
              {
                name: 'charts-vendor',
                test: /node_modules[\\/](recharts|d3-|victory-vendor)[\\/]/,
                priority: 5,
                includeDependenciesRecursively: false,
              },
            ],
          },
        },
      },
    },
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'lucide-react',
        'recharts',
        'qrcode.react',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
      ],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
