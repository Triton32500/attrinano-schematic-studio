import fs from "node:fs";
import path from "node:path";

const distDir = path.resolve("dist");
if (!fs.existsSync(distDir)) {
  console.error("dist not found at", distDir);
  process.exit(1);
}
const indexHtml = path.join(distDir, "index.html");
const fallback = path.join(distDir, "404.html");
fs.copyFileSync(indexHtml, fallback);
fs.writeFileSync(path.join(distDir, ".nojekyll"), "");
console.log("Postbuild: 404.html + .nojekyll ready.");
