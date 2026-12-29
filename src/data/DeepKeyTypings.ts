import type { AtLimit, DefaultFlattenDepth, IsAny, IsTuple, IsUnion, PushElements, SpliceIndex, WritableKeys } from "./DeepTypeUtils";
import type { StateAtom } from "./StatePatch";

type Reserved = "" | "constructor" | "__proto__" | "prototype" | `${string}.${string}`;
type Slot<T extends readonly unknown[]> = IsTuple<T> extends true
    ? Exclude<keyof T, keyof any[]> & string : `${number}`;
type ObjectKey<T> = Exclude<keyof T & (string | number), Reserved>;
export type DataKey<T> = T extends readonly unknown[]
    ? (IsTuple<T> extends true ? Slot<T> | ToNumber<Slot<T>> : number) | "length"
    : T extends StateAtom ? never : ObjectKey<T>;
type ToNumber<K> = K extends `${infer N extends number}` ? N : never;
type Key<T, K> = K extends keyof T ? K : ToNumber<K> & keyof T;
type Value<T, K> = T[Key<T, K>];

export type WriteKey<T> =
    [T] extends [readonly unknown[]] ? [T] extends [unknown[]] ? Exclude<DataKey<T>, "length"> : never :
    true extends IsUnion<T> ? never : ObjectKey<T> & WritableKeys<T>;

export type ValidIndex<T, I extends number> =
    [T] extends [readonly unknown[]] ? number extends I ? I :
    `${I}` extends `-${string}` ? never : `${I}` extends Slot<T> & `${bigint}` ? I : never : never;

export type ValidProperty<T, K> = T extends readonly unknown[]
    ? K extends number ? ValidIndex<T, K> : K : K;

// Resolve the requested path independently of completion. Never enumerate siblings here.
export type PathValue<T, P extends PropertyKey> =
    IsAny<T> extends true ? any :
    P extends `${infer K}.${infer Rest}` ? PathValue<NonNullable<Value<NonNullable<T>, K>>, Rest>
    : Value<NonNullable<T>, P>;

type Keys<T, W extends boolean> =
    [T] extends [readonly unknown[]]
        ? W extends true ? [T] extends [unknown[]] ? Slot<T> : never : Slot<T> | "length"
        : W extends true ? WriteKey<T> : ObjectKey<T>;

type Join<P extends string | number, K extends string | number> = P extends "" ? K : `${P}.${K}`;

// Each step consumes a complete path segment. Accumulating the prefix avoids
// a stack of pending template literal expansions on deeply recursive records.
type Descend<T, W extends boolean, D extends number, L extends unknown[], Stop, P extends string | number = ""> =
    AtLimit<D, L> extends true ? never :
    IsAny<T> extends true ? Join<P, string> :
    [T] extends [StateAtom | Stop] ? never :
    [T] extends [object] ? {
        [K in Keys<T, W> & (string | number)]-?: Join<P, K> |
            Descend<NonNullable<Value<T, K>>, W, D, [...L, unknown], Stop, Join<P, K>>
    }[Keys<T, W> & (string | number)] : never;

type Bound<D extends number> = number extends D ? DefaultFlattenDepth : D;
export type ReadablePath<T, D extends number = DefaultFlattenDepth> = Descend<T, false, Bound<D>, [], never> & (string | number);
export type WritablePath<T, D extends number = DefaultFlattenDepth> = Descend<T, true, Bound<D>, [], never> & (string | number);
export type ArrayPath<T, D extends number = DefaultFlattenDepth> = {
    [K in WritablePath<T, D>]: [SpliceIndex<PathValue<T, K>>] extends [never] ? never : K
}[WritablePath<T, D>];
export type PushPath<T, D extends number = DefaultFlattenDepth> = {
    [K in ArrayPath<T, D>]: [PushElements<PathValue<T, K>>] extends [never] ? never : K
}[ArrayPath<T, D>];

/** Compatibility mapping for precomputed string keys. O marks extra leaf types.
 * New consumers can resolve a single path with PathValue instead. */
export type Flatten<T, O = never, D extends number = DefaultFlattenDepth> =
    T extends O ? T : T extends object ? {
        [K in Descend<T, true, Bound<D>, [], O> & (string | number)]: PathValue<T, K>
    } : T;
