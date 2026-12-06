import { type InterpolationStyle } from '../../core/src/index.js';
export type InitOptions = {
    /** Language the app is written in (default `ko`). */
    source?: string;
    /** Register the rest of the 39 languages as planned. */
    all?: boolean;
    interpolation?: InterpolationStyle;
    /** First namespace file (default `ui`). */
    namespace?: string;
};
/** Writes the files under `root` and returns their paths relative to it, in the order written. */
export declare function initApp(root: string, opts?: InitOptions): string[];
