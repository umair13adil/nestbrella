import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

/** The dev server needs inline scripts and a websocket. The built page keeps the strict policy. */
const relaxPolicyInDev: Plugin = {
  name: "relax-policy-in-dev",
  apply: "serve",
  transformIndexHtml: (html) => html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, ""),
};

export default defineConfig({
  base: "/nestbrella/",
  build: { target: "es2022" },
  plugins: [
    react(),
    relaxPolicyInDev,
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      workbox: { globPatterns: ["**/*.{js,css,html,svg,png,woff2,wasm}"], maximumFileSizeToCacheInBytes: 3_000_000 },
      manifest: {
        name: "Nestbrella",
        short_name: "Nestbrella",
        description: "Ready at home. Ready together.",
        start_url: "/nestbrella/",
        scope: "/nestbrella/",
        display: "standalone",
        background_color: "#EDF2F4",
        theme_color: "#14233A",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
});
