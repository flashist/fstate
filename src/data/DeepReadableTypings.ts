import type { Prev } from "./DeepTypeUtils";

// The default stays recursive. Only count down when a caller supplies a literal depth.
type NextDepth<D extends number> = number extends D ? number : Prev[D];

export type HasMultipleCallSignatures<T extends (...arguments_: any[]) => unknown> =
    T extends { (...arguments_: infer A): unknown; (...arguments_: any[]): unknown }
    ? unknown[] extends A
    ? false
    : true
    : false;

export type Primitive =
    | null
    | undefined
    | string
    | number
    | boolean
    | symbol
    | bigint;

export type BuiltIns = Primitive | Date | RegExp;

/**
 * Read-only view of state data. Mapped properties are resolved lazily, so
 * recursive types stay read-only as far as the caller traverses them.
 * An explicit numeric depth retains the previous bounded traversal option.
 */
export type DeepReadonly<T, D extends number = number> =
    [D] extends [never]
    ? Readonly<T>  // At max depth, apply shallow readonly
    : T extends BuiltIns
    ? T
    : T extends (...arguments_: any[]) => unknown
    ? {} extends DeepReadonlyObject<T, D>
    ? T
    : HasMultipleCallSignatures<T> extends true
    ? T
    : ((...arguments_: Parameters<T>) => ReturnType<T>) & DeepReadonlyObject<T, D>
    : T extends Readonly<ReadonlyMap<infer KeyType, infer ValueType>>
    ? ReadonlyMap<DeepReadonly<KeyType, NextDepth<D>>, DeepReadonly<ValueType, NextDepth<D>>>
    : T extends Readonly<ReadonlySet<infer ItemType>>
    ? ReadonlySet<DeepReadonly<ItemType, NextDepth<D>>>
    : T extends object
    ? DeepReadonlyObject<T, D>
    : unknown;

// A homomorphic mapped type preserves arrays, tuple labels and optional elements.
type DeepReadonlyObject<T extends object, D extends number> = {
    readonly [K in keyof T]: DeepReadonly<T[K], NextDepth<D>>
};
