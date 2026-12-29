import type { AtLimit, BuiltIns, Equal, Next } from "./DeepTypeUtils";
export type { Primitive, BuiltIns } from "./DeepTypeUtils";

type Callable = (...args: any[]) => unknown;
export type HasMultipleCallSignatures<T extends Callable> =
    T extends { (...args: infer A): infer R; (...args: infer B): infer S }
        ? Equal<[A, R], [B, S]> extends true ? false : true
        : false;

/** Keep overloads and generics intact when the callable has no data properties. */
type ReadCallable<T extends Callable, D extends number, L extends unknown[]> =
    keyof T extends never ? T :
    T extends {
        (...args: infer A): infer R;
        (...args: infer B): infer S;
        (...args: infer C): infer U;
        (...args: infer E): infer V;
    } ? {
        (...args: A): R;
        (...args: B): S;
        (...args: C): U;
        (...args: E): V;
    } & ReadProperties<T, D, L> : never;

type ReadProperties<T, D extends number, L extends unknown[]> = {
    readonly [K in keyof T]: Read<T[K], D, Next<D, L>>
};

type Read<T, D extends number, L extends unknown[]> =
    AtLimit<D, L> extends true ? T :
    T extends BuiltIns ? T :
    T extends Callable ? ReadCallable<T, D, L> :
    T extends ReadonlyMap<infer K, infer V> ? ReadonlyMap<Read<K, D, Next<D, L>>, Read<V, D, Next<D, L>>> :
    T extends ReadonlySet<infer V> ? ReadonlySet<Read<V, D, Next<D, L>>> :
    T extends object ? ReadProperties<T, D, L> : unknown;

/** Reads recurse lazily by default. A literal D transforms exactly D levels. */
export type DeepReadonly<T, D extends number = number> = Read<T, D, []>;
