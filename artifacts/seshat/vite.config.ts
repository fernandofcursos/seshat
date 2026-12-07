import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { VitePWA } from "vite-plugin-pwa";

// Porta do frontend — usa VITE_PORT se definida, nunca herda PORT (que é da API)
const port = Number(process.env.VITE_PORT ?? 5000);
const basePath = process.env.BASE_PATH || "/";

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      includeAssets: ["favicon-32-v2.png", "favicon-48-v2.png", "icon-192-v2.png", "icon-512-v2.png", "icon-maskable-v2.png", "apple-touch-icon-v2.png"],
      manifest: {
        name: "Seshat",
        short_name: "Seshat",
        description: "Seshat — Plataforma de gestão educacional com registro fotográfico, equipes, turmas e ocorrências",
        theme_color: "#080E1A",
        background_color: "#080E1A",
        display: "standalone",
        orientation: "portrait-primary",
        id: "/",
        scope: "/",
        start_url: "/",
        lang: "pt-BR",
        categories: ["education", "productivity"],
        icons: [
          { src: "/icon-192-v2.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512-v2.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icon-maskable-v2.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2,webp,webmanifest}"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: /^\/api\/(cursos|turnos|turmas|disciplinas|tipos-ocorrencias|estudantes|usuarios|roles|ocorrencias)(\?.*)?$/,
            handler: "NetworkFirst",
            options: {
              cacheName: "api-listas",
              networkTimeoutSeconds: 8,
              expiration: { maxEntries: 60, maxAgeSeconds: 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: /^\/api\/auth\/me$/,
            handler: "NetworkFirst",
            options: {
              cacheName: "api-auth",
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 1, maxAgeSeconds: 8 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: /^\/api\/estudantes\/[^/]+\/foto/,
            handler: "CacheFirst",
            options: {
              cacheName: "fotos-estudantes",
              expiration: { maxEntries: 500, maxAgeSeconds: 7 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: /https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/,
            handler: "CacheFirst",
            options: {
              cacheName: "google-fonts",
              expiration: { maxEntries: 10, maxAgeSeconds: 365 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: {
        enabled: true,
        type: "module",
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
    },
    dedupe: ["react", "react-dom", "@tanstack/react-query"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
    fs: {
      strict: true,
    },
    proxy: {
      // Importação JSON de alunos/professores leva de 20 a 60 s (~2 mil alunos); com o limite
      // de 10 s abaixo o proxy derrubava a conexão (ERR_EMPTY_RESPONSE) enquanto a API seguia
      // importando. Mesmo limite do nginx (600 s) só para estas rotas. Precisa vir antes de "/api".
      "^/api/import/(alunos|professores)-seshat$": {
        target: `http://localhost:${process.env.API_PORT ?? 8080}`,
        changeOrigin: true,
        proxyTimeout: 600000,
        timeout: 600000,
      },
      "/api": {
        target: `http://localhost:${process.env.API_PORT ?? 8080}`,
        changeOrigin: true,
        proxyTimeout: 10000,
        timeout: 10000,
      },
    },
    hmr: {
      clientPort: port,
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
