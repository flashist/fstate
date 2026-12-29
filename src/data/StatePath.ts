import type { DeepReadonly } from "./DeepReadableTypings";
import { dependency, waitForState, type ObservationHost, type StateListener, type StateSubscription, type WaitOptions } from "./Observation";
import { DeepPartial } from "./DeepPartialTypings";

/**
 * Interface for storage operations (implemented by AppStateStorage).
 * Enables the StatePath class to perform actual state operations.
 */
export interface IStatePathStorage extends Partial<ObservationHost> {
    getValueByPath(path: string): unknown;
    changeByPath(path: string, value: any): void;
    substituteByPath(path: string, value: any): void;
    deleteByPath(path: string): any;
    pushByPath(path: string, ...elements: any[]): void;
    spliceByPath(path: string, start: number, deleteCount?: number): any[];
}

export type StateArrayElement<T, Index extends number = number> =
    [T] extends [readonly unknown[]] ? T[Index] : never;

// A list of arbitrary elements must itself be assignable to the array.
// This rules out fixed tuples and mixing values across e.g. string[] | number[].
type PushElements<T> = [T] extends [unknown[]]
    ? StateArrayElement<T>[] extends T ? StateArrayElement<T>[] : never
    : never;

// Splicing must permit an empty result, even for variadic tuples.
type SpliceIndex<T> = [T] extends [unknown[]]
    ? [] extends T ? number extends T["length"] ? number : never : never
    : never;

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
export class StatePath<Root, Current> {
    constructor(
        private readonly storage: IStatePathStorage,
        private readonly pathParts: string[] = []
    ) {}

    /** Get the built path string (for debugging/events) */
    get path(): string {
        return this.pathParts.join(".");
    }

    /** Access a property - returns StatePath for the property type */
    prop<K extends keyof Current & (string | number)>(key: K): StatePath<Root, Current[K]> {
        return new StatePath<Root, Current[K]>(
            this.storage,
            [...this.pathParts, String(key)]
        );
    }

    /**
     * Access array element by index - no type explosion since index is runtime.
     * @param index - The array index to access
     */
    at<Index extends number>(
        index: [Current] extends [readonly unknown[]] ? Index : never
    ): StatePath<Root, StateArrayElement<Current, Index>> {
        return new StatePath<Root, StateArrayElement<Current, Index>>(
            this.storage,
            [...this.pathParts, String(index)]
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

    /** Compatibility spelling for patch. */
    set(value: DeepPartial<Current>): void {
        this.patch(value);
    }

    /** Merge objects recursively and arrays by index. */
    patch(value: DeepPartial<Current>): void {
        this.storage.changeByPath(this.path, value);
    }

    /** Substitute (replace) value at this path */
    replace(value: Current): void {
        this.storage.substituteByPath(this.path, value);
    }

    /** Delete value at this path */
    remove(): Current {
        return this.storage.deleteByPath(this.path);
    }

    // === Array Operations (when Current is an array) ===

    /** Push elements (only when Current is an array) */
    push(
        ...elements: PushElements<Current>
    ): void {
        this.storage.pushByPath(this.path, ...elements);
    }

    /** Splice array (only when Current is an array) */
    splice(
        start: SpliceIndex<Current>,
        deleteCount?: number
    ): StateArrayElement<Current>[] {
        return this.storage.spliceByPath(this.path, start, deleteCount);
    }
}
