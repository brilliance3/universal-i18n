#!/usr/bin/env node
// Runs the TypeScript CLI through tsx (the packages ship TypeScript source, no build step).
import { register } from 'tsx/esm/api';

register();
const { main } = await import('../src/cli.ts');
process.exit(main(process.argv.slice(2)));
