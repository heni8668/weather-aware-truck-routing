import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // Keep the large map libraries in their own cacheable chunks.
        manualChunks(id: string) {
          if (id.includes("@deck.gl") || id.includes("@luma.gl") || id.includes("@loaders.gl")) return "deckgl";
          if (id.includes("@vis.gl/react-google-maps")) return "gmaps";
          return undefined;
        },
      },
    },
  },
  test: {
    environment: "node",
  },
});
