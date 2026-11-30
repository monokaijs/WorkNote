import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  build: {
    sourcemap: true,
    rolldownOptions: { output: { sourcemapIgnoreList: /node_modules[\\/](?!workos-sdk[\\/])/ } },
    license: { fileName: "THIRD_PARTY_NOTICES.md" } },
});
