const path = require("node:path");
const esbuild = require("../../../../engine/node_modules/esbuild");
process.stdout.write(esbuild.buildSync({
  entryPoints: [path.join(__dirname, "lab.tsx")],
  bundle: true,
  write: false,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
}).outputFiles[0].contents);
