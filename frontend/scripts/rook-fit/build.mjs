import { build } from "vite";
const r = await build({
  configFile: false,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  mode: "staging",
  logLevel: "error",
  build: {
    write: false,
    minify: true,
    lib: { entry: "scripts/rook-fit/audit.mjs", formats: ["es"], fileName: "audit" },
    rolldownOptions: { output: { inlineDynamicImports: true } },
  },
});
const out = [r]
  .flat()
  .flatMap((v) => v.output)
  .filter((f) => f.type === "chunk");
if (out.length !== 1) throw Error("Expected one offline bundle");
process.stdout.write(out[0].code);
