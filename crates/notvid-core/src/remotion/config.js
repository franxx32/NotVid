// Written by NotVid for `notvid review`. Safe to delete: NotVid writes it again.
//
// Your own remotion.config first, then two additions to the build:
// - In a normal browser the build shows NotVid's player instead of the Studio UI
//   (Remotion's render page, used by `remotion still`, is unchanged).
// - It lists the files the build read, so NotVid knows which edits are a new version.
__USER_CONFIG__
import { Config } from "@remotion/cli/config";

const fs = require("node:fs");
const path = require("node:path");

const PLAYER = __PLAYER__;

Config.overrideBundlerConfig((config, { bundler }) => {
  const bundlerDir = path.dirname(require.resolve("@remotion/bundler/package.json"));
  const core = require(
    require.resolve(bundler === "rspack" ? "@rspack/core" : "webpack", { paths: [bundlerDir] }),
  );
  const player = new core.NormalModuleReplacementPlugin(/^\.\/internals\.mjs$/, (resource) => {
    if (resource.context && /[\\/]@remotion[\\/]studio[\\/]/.test(resource.context)) {
      resource.request = PLAYER;
    }
  });
  const filesRead = {
    apply(compiler) {
      compiler.hooks.done.tap("notvid", (stats) => {
        const out = process.env.NOTVID_FILES_READ;
        if (out) fs.writeFileSync(out, JSON.stringify(Array.from(stats.compilation.fileDependencies)));
      });
    },
  };
  return { ...config, plugins: [...(config.plugins ?? []), player, filesRead] };
});
