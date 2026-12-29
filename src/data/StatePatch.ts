import type { PathValue } from "./DeepKeyTypings";
import type { Atomic, IsAny, IsUnion, WritableKeys } from "./DeepTypeUtils";

// Classes and plain objects are structurally typed. Require intact methods,
// and let applications register data-only instance types via declaration merging.
export interface StateAtomicTypes {}
export type StateAtom = Atomic | StateAtomicTypes[keyof StateAtomicTypes];
type MethodKeys<T> = {
    [K in keyof T]-?: IsAny<T[K]> extends true ? never : T[K] extends Function ? K : never
}[keyof T];

// A merge keeps old fields, so even a complete variant cannot safely change
// the tag of an existing record. Arrays merge by position too.
export type WholePatch<T> =
    [T] extends [StateAtom] ? T : true extends IsUnion<NonNullable<T>> ? never : T;

type PatchFields<T> = {
    [K in keyof T]?: K extends WritableKeys<T>
        ? {} extends Pick<T, K> ? WholePatch<T[K]> : StatePatch<T[K]>
        : never
};

/** Patches merge existing records. Replacing an opaque value or initializing
 * an optional field needs the complete value. Switch variants via replace(). */
export type StatePatch<T> =
    IsAny<T> extends true ? T :
    [T] extends [StateAtom] ? T :
    [T] extends [readonly unknown[]] ? { [I in keyof T]: WholePatch<T[I]> } :
    true extends IsUnion<NonNullable<T>> ? never :
    [Extract<T, null | undefined>] extends [never]
        ? T extends object ? [MethodKeys<T>] extends [never] ? PatchFields<T> : T : T
        : T;

// A string-key change may patch an existing list item. The store checks
// presence before merging. Open dictionaries require complete entries.
export type PatchAt<T, P extends PropertyKey> =
    P extends `${infer K}.${infer Rest}`
        ? PatchAt<NonNullable<PathValue<T, K>>, Rest>
        : T extends readonly unknown[] ? StatePatch<PathValue<T, P>>
        : string extends keyof T ? WholePatch<PathValue<T, P>>
        : number extends keyof T ? WholePatch<PathValue<T, P>>
        : StatePatch<PathValue<T, P>>;
