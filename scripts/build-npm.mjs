#!/usr/bin/env node
// Builds the npm packages that make `npx notvid` work. Used by .github/workflows/release.yml.
//
//   node scripts/build-npm.mjs platform darwin-arm64 target/release/notvid   → npm-dist/notvid-darwin-arm64/
//   node scripts/build-npm.mjs main                                         → npm-dist/notvid/
//
// The version always comes from Cargo.toml, so the binary, the platform packages
// and the main package can't disagree.

import { chmodSync, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "npm-dist");

/**
 * Every platform we ship. The key is `${process.platform}-${process.arch}` in Node; `cpu` lists
 * the computers npm installs the package on.
 * There is no win32-arm64 package: npm's spam filter blocks that name. Windows on ARM runs
 * x64 programs, so the win32-x64 package installs there too.
 */
const PLATFORMS = {
  "darwin-arm64": { os: "darwin", cpu: ["arm64"], target: "aarch64-apple-darwin" },
  "darwin-x64": { os: "darwin", cpu: ["x64"], target: "x86_64-apple-darwin" },
  "linux-x64": { os: "linux", cpu: ["x64"], target: "x86_64-unknown-linux-musl" },
  "linux-arm64": { os: "linux", cpu: ["arm64"], target: "aarch64-unknown-linux-musl" },
  "win32-x64": { os: "win32", cpu: ["x64", "arm64"], target: "x86_64-pc-windows-msvc" },
};

const main = JSON.parse(readFileSync(join(ROOT, "npm/notvid/package.json"), "utf8"));
const version = cargoVersion();

const [command, ...args] = process.argv.slice(2);
if (command === "platform") buildPlatformPackage(args[0], args[1]);
else if (command === "main") buildMainPackage();
else if (command === "version") console.log(version);
else {
  console.error("usage: build-npm.mjs platform <name> <binary> | main | version");
  process.exit(1);
}

/** `notvid-darwin-arm64`: just the binary, installed only on matching computers. */
function buildPlatformPackage(name, binary) {
  const platform = PLATFORMS[name];
  if (!platform || !binary) throw new Error(`unknown platform "${name}" or no binary given`);

  const dir = freshDir(`notvid-${name}`);
  const exe = platform.os === "win32" ? "notvid.exe" : "notvid";
  mkdirSync(join(dir, "bin"));
  copyFileSync(binary, join(dir, "bin", exe));
  chmodSync(join(dir, "bin", exe), 0o755); // npm keeps this bit in the tarball

  writeJson(join(dir, "package.json"), {
    name: `notvid-${name}`,
    version,
    description: `The notvid binary for ${name}. Install "notvid" instead.`,
    license: main.license,
    repository: main.repository,
    os: [platform.os],
    cpu: platform.cpu,
    files: ["bin"],
    preferUnplugged: true, // Yarn PnP: keep it as a real file so it can be run
  });
  writeFileSync(join(dir, "README.md"), `The \`notvid\` binary for ${name}. Use the [notvid](https://www.npmjs.com/package/notvid) package.\n`);
  console.log(`built ${dir}`);
}

/** `notvid`: the small launcher, which depends on every platform package. */
function buildMainPackage() {
  const dir = freshDir("notvid");
  const optionalDependencies = Object.fromEntries(Object.keys(PLATFORMS).map((name) => [`notvid-${name}`, version]));
  writeJson(join(dir, "package.json"), { ...main, version, optionalDependencies });

  mkdirSync(join(dir, "bin"));
  copyFileSync(join(ROOT, "npm/notvid/bin/notvid.js"), join(dir, "bin/notvid.js"));
  chmodSync(join(dir, "bin/notvid.js"), 0o755);
  copyFileSync(join(ROOT, "README.md"), join(dir, "README.md"));
  copyFileSync(join(ROOT, "LICENSE"), join(dir, "LICENSE"));
  console.log(`built ${dir} (version ${version})`);
}

function cargoVersion() {
  const cargo = readFileSync(join(ROOT, "Cargo.toml"), "utf8");
  const found = cargo.match(/\[workspace\.package\][^[]*?\bversion\s*=\s*"([^"]+)"/);
  if (!found) throw new Error("no version in [workspace.package] of Cargo.toml");
  return found[1];
}

function freshDir(name) {
  const dir = join(OUT, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}

function writeJson(path, value) {
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}
