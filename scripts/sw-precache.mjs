// فهرست همهٔ فایل‌های JS/CSS/فونتِ build را داخل out/sw.js می‌گذارد
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const files = fs
  .readdirSync("out/_next/static", { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => "./" + path.relative("out", path.join(entry.parentPath, entry.name)).split(path.sep).join("/"))
  .sort();

const id = createHash("sha256")
  .update(files.join() + fs.readFileSync("out/index.html", "utf8"))
  .digest("hex")
  .slice(0, 10);

const sw = fs
  .readFileSync("out/sw.js", "utf8")
  .replace('const BUILD_ID = "dev";', `const BUILD_ID = "${id}";`)
  .replace("const BUILD_FILES = [];", `const BUILD_FILES = ${JSON.stringify(files)};`);

fs.writeFileSync("out/sw.js", sw);
console.log(`sw.js: ${files.length} files precached (${id})`);
