#!/usr/bin/env node
import { main } from './cli';

// exitCode, not process.exit(): exit() drops stdout still queued for a pipe (output cut at 64 KB).
process.exitCode = main(process.argv.slice(2));
