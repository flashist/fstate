import type { DeepReadonly } from "./DeepReadableTypings";
import { dependency, waitForState, type ObservationHost, type StateListener, type StateSubscription, type WaitOptions } from "./Observation";
import type { DataKey, ValidIndex, ValidProperty } from "./DeepKeyTypings";
import type { Equal, IsUnion, PushElements, SpliceIndex } from "./DeepTypeUtils";
import type { StatePatch, WholePatch } from "./StatePatch";

/**
 * Interface for storage operations (implemented by AppStateStorage).
 * Enables the StatePath class to perform actual state operations.
 */
export interface IStatePathStorage extends Partial<ObservationHost> {
    getValueByPath(path: string): unknown;
    changeByPath(path: string, value: any, requireExistingRecord?: boolean): void;
    substituteByPath(path: string, value: any): void;
    deleteByPath(path: string): any;
    pushByPath(path: string, ...elements: any[]): void;
    spliceByPath(path: string, start: number, deleteCount?: number): any[];
}

// A fractional number would silently turn one property into two path segments.
export function pathSegment(key: string | number): string {
    if (typeof key === "number" && !Number.isSafeInteger(key)) throw new RangeError("Invalid numeric state key");
    return String(key);
}

export type StateArrayElement<T, Index extends number = number> =
    [T] extends [readonly unknown[]] ? T[Index] : never;

export type ChildWrite<T, K, Write extends boolean> =
    Write extends false ? false :
    [T] extends [readonly unknown[]] ? [T] extends [unknown[]] ? K extends "length" ? false : true : false :
    true extends IsUnion<T> ? false :
    K extends keyof T ? Equal<Pick<T, K>, Readonly<Pick<T, K>>> extends true ? false : true : false;
export type WholeChild<T> = T extends readonly unknown[] ? true : string extends keyof T ? true : number extends keyof T ? true : false;
type Input<T, Write extends boolean, Whole extends boolean> =
    Write extends true ? Whole extends true ? WholePatch<T> : StatePatch<T> : never;

/**
 * Type-safe path builder for state access.
 * Builds paths incrementally to avoid type explosion with arrays.
 *
 * @example
 * // Access nested properties:
 * storage.$<MyState>().user.profile.name.set("John");
 *
 * // Access array elements:
 * storage.$<MyState>().items.at(0).value.set(42);
 *
 * // Get values:
 * const name = storage.$<MyState>().user.name.get();
 *
 * @typeParam Root - The root state type (used for type tracking)
 * @typeParam Current - The type at the current path position
 */
export class StatePath<Root, Current, Write extends boolean = true, Whole extends boolean = false> {
    constructor(
        private readonly storage: IStatePathStorage,
        private readonly pathParts: string[] = []
    ) {}

    /** Get the built path string (for debugging/events) */
    get path(): string {
        return this.pathParts.join(".");
    }

    /** Access a property - returns StatePath for the property type */
    prop<K extends keyof Current & DataKey<Current>>(key: K & ValidProperty<Current, NoInfer<K>>):
        StatePath<Root, Current[K], ChildWrite<Current, K, Write>, WholeChild<Current>> {
        return new StatePath<Root, Current[K], ChildWrite<Current, K, Write>, WholeChild<Current>>(
            this.storage,
            [...this.pathParts, pathSegment(key)]
        );
    }

    /**
     * Access array element by index - no type explosion since index is runtime.
     * @param index - The array index to access
     */
    at<Index extends number>(
        index: Index & ValidIndex<Current, Index>
    ): StatePath<Root, StateArrayElement<Current, Index>, ChildWrite<Current, Index, Write>, true> {
        return new StatePath<Root, StateArrayElement<Current, Index>, ChildWrite<Current, Index, Write>, true>(
            this.storage,
            [...this.pathParts, pathSegment(index)]
        );
    }

    // === Terminal Operations ===

    /** Get the value at this path */
    get(): DeepReadonly<Current> {
        if (!this.pathParts.length && this.storage.readObserved) return this.storage.readObserved("") as DeepReadonly<Current>;
        return this.storage.getValueByPath(this.path) as DeepReadonly<Current>;
    }

    get [dependency]() {
        const host = this.storage;
        if (!host.observe || !host.readObserved) throw new Error("Storage does not support subscriptions");
        const path = this.path;
        return {
            host: host as ObservationHost,
            paths: [path],
            read: () => host.readObserved!(path) as DeepReadonly<Current>
        };
    }

    /** Missing or removed paths produce undefined, including after ancestor removal. */
    onChange(listener: StateListener<DeepReadonly<Current> | undefined>): StateSubscription {
        const { host, paths, read } = this[dependency];
        return host.observe(paths, read, listener);
    }

    onWrite(listener: StateListener<DeepReadonly<Current> | undefined>): StateSubscription {
        const { host, paths, read } = this[dependency];
        return host.observe(paths, read, listener, true);
    }

    waitUntil(condition: DeepReadonly<Current> | undefined | ((value: DeepReadonly<Current> | undefined) => boolean),
        options: WaitOptions = {}): Promise<DeepReadonly<Current> | undefined> {
        return waitForState<DeepReadonly<Current> | undefined>(this[dependency], condition, options);
    }

    /** Legacy merge, including initialization with a complete value. */
    set(value: Input<Current, Write, Whole>): void {
        this.storage.changeByPath(this.path, value);
    }

    /** Merge objects recursively and arrays by index. */
    patch(value: Input<Current, Write, Whole>): void {
        this.storage.changeByPath(this.path, value, true);
    }

    /** Substitute (replace) value at this path */
    replace(value: Write extends true ? Current : never): void {
        this.storage.substituteByPath(this.path, value);
    }

    /** Delete value at this path */
    remove(..._args: Write extends true ? [] : never): Current {
        return this.storage.deleteByPath(this.path);
    }

    // === Array Operations (when Current is an array) ===

    /** Push elements (only when Current is an array) */
    push(
        ...elements: Write extends true ? PushElements<Current> : never
    ): void {
        this.storage.pushByPath(this.path, ...elements);
    }

    /** Splice array (only when Current is an array) */
    splice(
        start: Write extends true ? SpliceIndex<Current> : never,
        deleteCount?: number
    ): StateArrayElement<Current>[] {
        return this.storage.spliceByPath(this.path, start, deleteCount);
    }
}
