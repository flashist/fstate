import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { rolldown } from "rolldown";

// FCore's published modules use bundler-style extensionless imports. Resolve
// them for native Node. Browser apps keep their shared, tree-shakeable FCore.
const bundle = await rolldown({ input: "dist/index.js", platform: "node" });
try {
    await bundle.write({ file: "dist/node.mjs", format: "esm" });
} finally {
    await bundle.close();
}

const { name, version, description, license, dependencies } = JSON.parse(readFileSync("package.json", "utf8"));
const manifest = {
    name, version, description, license, dependencies, main: "index.js", types: "index.d.ts", sideEffects: false,
    exports: { ".": { types: "./index.d.ts", browser: "./index.js", node: "./node.mjs", default: "./index.js" } }
};
writeFileSync("dist/package.json", JSON.stringify(manifest, null, 2) + "\n");
for (const file of ["LICENSE", "README.md"]) copyFileSync(file, "dist/" + file);
