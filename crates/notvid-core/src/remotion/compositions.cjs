// Written by NotVid: prints the compositions of a Remotion build as JSON.
// node compositions.cjs <build folder>   (run in the project folder)
const path = require("node:path");
const { createRequire } = require("node:module");

const projectRequire = createRequire(path.join(process.cwd(), "package.json"));
const { getCompositions } = projectRequire("@remotion/renderer");

getCompositions(process.argv[2], { logLevel: "error" })
  .then((compositions) => {
    const facts = compositions.map(({ id, durationInFrames, fps, width, height }) => ({
      id,
      durationInFrames,
      fps,
      width,
      height,
    }));
    process.stdout.write(JSON.stringify(facts));
  })
  .catch((error) => {
    process.stderr.write(String(error && error.message ? error.message : error));
    process.exit(1);
  });
