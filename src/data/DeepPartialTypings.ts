import type { AtLimit, BuiltIns, DefaultDeepTypeDepth, IsTuple, Next } from "./DeepTypeUtils";

export type DeepPartialOptions = { readonly recurseIntoArrays?: boolean };

/** General partial data for defaults and fixtures. State writes use StatePatch. */
export type DeepPartial<T, Options extends DeepPartialOptions = {}, D extends number = DefaultDeepTypeDepth> =
    PartialData<T, Options, D, []>;

type PartialData<T, O extends DeepPartialOptions, D extends number, L extends unknown[]> =
    AtLimit<D, L> extends true ? T :
    T extends BuiltIns ? T :
    T extends Map<infer K, infer V> ? Map<PartialData<K, O, D, Next<D, L>>, PartialData<V, O, D, Next<D, L>>> :
    T extends Set<infer V> ? Set<PartialData<V, O, D, Next<D, L>>> :
    T extends ReadonlyMap<infer K, infer V> ? ReadonlyMap<PartialData<K, O, D, Next<D, L>>, PartialData<V, O, D, Next<D, L>>> :
    T extends ReadonlySet<infer V> ? ReadonlySet<PartialData<V, O, D, Next<D, L>>> :
    T extends Function ? T | undefined :
    T extends readonly (infer Item)[] ? O["recurseIntoArrays"] extends true
        ? IsTuple<T> extends true ? PartialFields<T, O, D, L>
        : T extends unknown[] ? Array<PartialData<Item, O, D, Next<D, L>> | undefined>
        : ReadonlyArray<PartialData<Item, O, D, Next<D, L>> | undefined>
        : T :
    T extends object ? PartialFields<T, O, D, L> : unknown;

type PartialFields<T, O extends DeepPartialOptions, D extends number, L extends unknown[]> = {
    [K in keyof T]?: PartialData<T[K], O, D, Next<D, L>>
};
