#!/usr/bin/env node
// Starts the Bearer MCP server over stdio. Node runs the TypeScript source directly, so there's no
// build step: this re-runs Node with the flags that needs, and the server inherits stdin and stdout.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const hooks = fileURLToPath(new URL("../../sdk/scripts/ts-hooks.mjs", import.meta.url));
const server = fileURLToPath(new URL("../src/server.ts", import.meta.url));
const child = spawn(process.execPath, ["--no-warnings", "--import", hooks, "--experimental-transform-types", server], { stdio: "inherit" });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
