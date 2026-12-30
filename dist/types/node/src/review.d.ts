import type { LoadedApp } from './config.js';
/**
 * `reviewLock` file: what a person approved, per language, namespace and key (a plural group is one key).
 * `source` and `text` are sha256 digests of the key's forms when it was approved, so a later change to the
 * source text or to the approved translation is visible. Written only by `universal-i18n review approve`.
 */
export type ReviewLock = {
    schemaVersion: 1;
    keySource: string;
    locales: Record<string, Record<string, Record<string, ReviewRecord>>>;
};
export type ReviewRecord = {
    source: string;
    text: string;
    approvedAt: string;
    by?: string;
};
/** Why a key needs work, most urgent first. */
export type ReviewReason = 'missing' | 'source-changed' | 'edited' | 'never-reviewed';
export type ReviewTask = {
    ns: string;
    key: string;
    reason: ReviewReason;
    /** The source changed since this key was approved (also when reason is missing: the remaining forms are stale). */
    sourceChanged: boolean;
    critical: boolean;
    /** The source forms (a plural key has several). */
    source: Record<string, string>;
    /** The current translation forms, or null when there are none. */
    current: Record<string, string> | null;
    /** Placeholders every form must keep. */
    placeholders: string[];
};
export type ReviewState = {
    tasks: ReviewTask[];
    reviewed: number;
    obsolete: string[];
};
export declare class ReviewSetupError extends Error {
}
/** The review lock, an empty one when the file does not exist yet, or an error describing what is wrong. */
export declare function readReviewLock(app: LoadedApp): ReviewLock;
/** What a language needs before its text can be called reviewed. */
export declare function reviewState(app: LoadedApp, tag: string, lock?: ReviewLock): ReviewState;
/**
 * `check` with a review lock: a language the registry calls `reviewed` must have every present key
 * approved against the current source. Errors with `release`, one summary note otherwise. Missing keys
 * are `check`'s own errors and are not repeated here.
 */
export declare function checkReviewLock(app: LoadedApp, release: boolean): {
    errors: string[];
    notes: string[];
};
/**
 * A person approves the current translation of `tag` (all namespaces, or `namespaces`). Refuses the whole
 * approval when any text in scope is broken (placeholders, plural forms, empty, foreign script). Keys out of
 * scope and keys already approved with unchanged text keep their record; obsolete records of `tag` are dropped.
 */
export declare function approveReview(app: LoadedApp, tag: string, opts?: {
    namespaces?: string[];
    by?: string;
    today?: string;
}): {
    approved: number;
    errors: string[];
};
