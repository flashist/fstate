/** Compatibility lookup for callers using Prev[D]. Internal recursion counts up
 * instead, so depths beyond the table never silently reset to zero. */
export type Prev = [
    never, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
    20, 21, 22, 23, 24, 25, 26, 27, 28, 29,
    30, 31, 32, 33, 34, 35, 36, 37, 38, 39,
    40, 41, 42, 43, 44, 45, 46, 47, 48, 49,
    50, 51, 52, 53, 54, 55, 56, 57, 58, 59,
    60, 61, 62, 63, 64, 65, 66, 67, 68, 69,
    70, 71, 72, 73, 74, 75, 76, 77, 78, 79,
    80, 81, 82, 83, 84, 85, 86, 87, 88, 89,
    90, 91, 92, 93, 94, 95, 96, 97, 98, 99, ...never[]
];

/** Count property segments, including array indices. Historically "3" exposed five. */
export type DefaultFlattenDepth = 5;
export type DefaultDeepTypeDepth = 10;
export type AtLimit<D extends number, Level extends unknown[]> =
    [D] extends [never] ? true : number extends D ? false :
    `${D}` extends `-${string}` | `${string}.${string}` ? true : Level["length"] extends D ? true : false;

// Keep one stable type for unbounded, lazily evaluated recursive reads.
export type Next<D extends number, Level extends unknown[]> =
    number extends D ? [] : [...Level, unknown];

export type IsAny<T> = 0 extends (1 & T) ? true : false;
export type IsUnion<T, All = T> = T extends unknown ? [All] extends [T] ? false : true : never;
export type Equal<X, Y> =
    (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false;
export type WritableKeys<T> = {
    [K in keyof T]-?: Equal<Pick<T, K>, Readonly<Pick<T, K>>> extends true ? never : K
}[keyof T];

export type Primitive = null | undefined | string | number | boolean | symbol | bigint;
export type BuiltIns = Primitive | Date | RegExp;
export type Atomic = BuiltIns | Function | ReadonlyMap<any, any> | ReadonlySet<any> | PromiseLike<unknown>;
export type IsTuple<T extends readonly unknown[]> = number extends T["length"] ? false : true;
export type ArrayItem<T> = T extends readonly (infer I)[] ? I : never;
export type PushElements<T> = [T] extends [unknown[]]
    ? ArrayItem<T>[] extends T ? ArrayItem<T>[] : never : never;
export type SpliceIndex<T> = [T] extends [unknown[]]
    ? [] extends T ? number extends T["length"] ? number : never : never : never;
