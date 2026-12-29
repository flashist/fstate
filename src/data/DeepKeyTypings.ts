import { DefaultFlattenDepth, Prev } from "./DeepTypeUtils";

type Writable<T, O> = T extends O ? T : {
    [P in keyof T as IfEquals<{ [Q in P]: T[P] }, { -readonly [Q in P]: T[P] }, P>]: T[P]
}

type IfEquals<X, Y, A = X, B = never> =
    (<T>() => T extends X ? 1 : 2) extends
    (<T>() => T extends Y ? 1 : 2) ? A : B;

type Cleanup<T> =
    0 extends (1 & T) ? unknown :
    T extends readonly any[] ?
    (Exclude<keyof T, keyof any[]> extends never ?
        { [k: number]: T[number] } : Omit<T, keyof any[]>) : T;

type PrefixKeys<V, K extends PropertyKey, O> =
    V extends O ? { [P in K]: V } : V extends object ?
    { [P in keyof V as
        `${Extract<K, string | number>}.${Extract<P, string | number>}`]: V[P] } :
    { [P in K]: V };

type ValueOf<T> = T[keyof T];

/**
 * Flattens a nested object type into a flat object with dot-notation keys.
 *
 * @typeParam T - The type to flatten
 * @typeParam O - Types to exclude from flattening (treated as leaf values)
 * @typeParam D - Maximum recursion depth (default: 3)
 *
 * @example
 * ```typescript
 * type Nested = { a: { b: { c: number } } };
 * type Flat = Flatten<Nested>;
 * // { a: { b: { c: number } }; "a.b": { c: number }; "a.b.c": number }
 * ```
 */
export type Flatten<T, O = never, D extends number = DefaultFlattenDepth> =
    [D] extends [never]
    ? T  // At max depth, return T as-is (no more flattening)
    : Writable<Cleanup<T>, O> extends infer U ?
    U extends O ? U : U extends object ?
    ValueOf<{ [K in keyof U]-?: (x: PrefixKeys<Flatten<U[K], O, Prev[D]>, K, O>) => void }>
    | ((x: U) => void) extends (x: infer I) => void ?
    { [K in keyof I]: I[K] } : never : U : never;
