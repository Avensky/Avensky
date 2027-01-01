import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const output = process.argv[2];
if (!output) throw Error("Supply the destination HTML path");
const root = dirname(fileURLToPath(import.meta.url));
const entry = join(root, "coronado-review-entry.jsx");
const result = await build({
  root, configFile:false, publicDir:false, logLevel:"warn",
  define:{"process.env.NODE_ENV":JSON.stringify("production")},
  plugins:[{name:"coronado-review-entry",resolveId(id){if(id===entry)return entry;},load(id) {
    if(id === entry) return 'import React from "react"; import {createRoot} from "react-dom/client"; import Review from "./src/game/qa/CoronadoStreetsCheck.tsx"; createRoot(document.getElementById("root")).render(React.createElement(Review));';
  }}],
  build:{write:false,lib:{entry,formats:["iife"],name:"CoronadoReview"},cssCodeSplit:false,minify:true},
});
const files=(Array.isArray(result) ? result : [result]).flatMap(bundle=>bundle.output);
const js=files.filter(f=>f.type==="chunk").map(c=>c.code).join("\n").replace(/<\/script/gi,"<\\/script");
const css=files.filter(f=>f.type==="asset" && f.fileName.endsWith(".css")).map(f=>f.source).join("\n");
writeFileSync(output,'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Coronado street review</title><style>body{margin:0}'+css+'</style></head><body><div id="root"></div><script>'+js+'</script></body></html>');
