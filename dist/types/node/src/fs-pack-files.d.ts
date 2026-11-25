import type { PackFiles } from '../../core/src/index.js';
/** Pack files in a folder (servers, CLIs, tests). Writes are atomic: temp file, then rename. */
export declare function fsPackFiles(dir: string): PackFiles;
