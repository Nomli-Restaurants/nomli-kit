#!/usr/bin/env node
import { runCli } from "./cli";
import { nodeIo } from "./io";

process.exitCode = await runCli(process.argv.slice(2), nodeIo());
