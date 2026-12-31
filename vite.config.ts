import { defineConfig } from "vite";

// Relative paths, so the site works at https://<user>.github.io/cosmo/ and anywhere else.
export default defineConfig({
  base: "./",
  build: { rollupOptions: { input: ["index.html", "play.html"] } },
});
