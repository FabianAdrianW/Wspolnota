import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "Wspólnota Fiołkowa 3A–3F",
        short_name: "Fiołkowa",
        description: "Aplikacja wspólnoty mieszkaniowej Fiołkowa 3A–3F, Nadolice Wielkie",
        lang: "pl",
        theme_color: "#4b3f8f",
        background_color: "#f6f5fa",
        display: "standalone",
        start_url: "./",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: { navigateFallback: "index.html", runtimeCaching: [] },
    }),
  ],
  base: "./",
});
