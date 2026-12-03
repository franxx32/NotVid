#!/usr/bin/env node
// `npx notvid` runs this file. It finds the real program (a Rust binary) and runs it.
//
// The binary comes in a separate package per platform (notvid-darwin-arm64, notvid-linux-x64, …).
// They are all listed as optionalDependencies of this package, and each one says which
// os and cpu it is for, so npm only downloads the one that fits this computer.

"use strict";

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");

// e.g. "darwin-arm64". Windows on ARM uses the x64 binary (it runs x64 programs).
const platform = process.platform === "win32" ? "win32-x64" : `${process.platform}-${process.arch}`;
const exe = process.platform === "win32" ? "notvid.exe" : "notvid";

function findBinary() {
  // Handy for testing a local build: NOTVID_BINARY=target/release/notvid npx notvid
  if (process.env.NOTVID_BINARY) return process.env.NOTVID_BINARY;
  try {
    return require.resolve(`notvid-${platform}/bin/${exe}`);
  } catch {
    console.error(
      `notvid: no binary for ${platform}.\n` +
        `Supported: macOS (arm64, x64), Linux (x64, arm64), Windows (x64; arm64 runs the x64 binary).\n` +
        `If yours is one of these, reinstall without skipping optional dependencies ` +
        `(no --no-optional / --omit=optional).`,
    );
    process.exit(1);
  }
}

/** npm normally keeps the executable bit, but some installers drop it. */
function makeExecutable(binary) {
  if (process.platform === "win32") return;
  try {
    fs.accessSync(binary, fs.constants.X_OK);
  } catch {
    try {
      fs.chmodSync(binary, 0o755);
    } catch {
      // Not ours to change; running it will report the problem.
    }
  }
}

const binary = findBinary();
makeExecutable(binary);

// Run it in this terminal, and pass its exit code on (agents rely on it, e.g. 3 = timed out).
const result = spawnSync(binary, process.argv.slice(2), { stdio: "inherit" });
if (result.error) {
  console.error(`notvid: couldn't run ${binary}: ${result.error.message}`);
  process.exit(1);
}
if (result.signal) process.kill(process.pid, result.signal);
process.exit(result.status ?? 1);
