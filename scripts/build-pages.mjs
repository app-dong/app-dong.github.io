import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dong-pages-"));
const serverRoutes = ["src/app/api", "src/app/api.php"];
const moved = [];

try {
  for (const rel of serverRoutes) {
    const src = path.join(root, rel);
    if (fs.existsSync(src)) {
      const dest = path.join(tempDir, path.basename(rel));
      fs.renameSync(src, dest);
      moved.push({ src, dest });
    }
  }

  execSync("npx next build", {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, GITHUB_PAGES: "1" },
  });

  const outDir = path.join(root, "out");
  if (fs.existsSync(outDir)) {
    fs.writeFileSync(path.join(outDir, ".nojekyll"), "");
  }
} finally {
  for (const item of moved) {
    if (fs.existsSync(item.dest)) {
      fs.renameSync(item.dest, item.src);
    }
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
}
