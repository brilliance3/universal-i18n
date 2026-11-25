import { type NormalizeOptions, type PackFiles } from '../../core/src/index.js';
import { type PreferenceStore } from '../../react/src/index.js';
import { type FileSystemModule } from './modules.js';
/**
 * The language choice in a file in the app's document directory, read synchronously at start so the
 * first frame is already in the right language; the browser's local storage on Expo web. Any
 * failure means "follow the device".
 */
export declare function expoPreferenceStore(fileName: string, options?: NormalizeOptions & {
    fs?: FileSystemModule | null;
    os?: string; /** Web only: storage format (see localStorageStore). */
    format?: 'json' | 'plain';
}): PreferenceStore | null;
/** Pack files under the document directory; writes are atomic (temp file, then move). Null on web. */
export declare function expoPackFiles(dirName?: string, options?: {
    fs?: FileSystemModule | null;
    os?: string;
}): PackFiles | null;
