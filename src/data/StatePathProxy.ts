import { StatePath, pathSegment, type IStatePathStorage, type StateArrayElement, type ChildWrite, type WholeChild } from "./StatePath";
import type { DataKey, ValidIndex, ValidProperty } from "./DeepKeyTypings";

type PropertyProxy<Root, T, Write extends boolean, Whole extends boolean> =
    [T] extends [object] ? StatePathProxy<Root, T, Write, Whole> : StatePath<Root, T, Write, Whole>;

/** Resolve one branch at a time and carry readonly ancestors into child paths. */
export type StatePathProxy<Root, T, Write extends boolean = true, Whole extends boolean = false> =
    Omit<StatePath<Root, T, Write, Whole>, "at" | "prop"> & {
        at<I extends number>(index: I & ValidIndex<T, I>):
            PropertyProxy<Root, StateArrayElement<T, I>, ChildWrite<T, I, Write>, true>;
        prop<K extends keyof T & DataKey<T>>(key: K & ValidProperty<T, NoInfer<K>>):
            StatePathProxy<Root, T[K], ChildWrite<T, K, Write>, WholeChild<T>>;
    } & {
        readonly [K in Exclude<keyof T & DataKey<T>, keyof StatePath<Root, T>>]:
            PropertyProxy<Root, T[K], ChildWrite<T, K, Write>, WholeChild<T>>;
    };

/**
 * Creates a proxy-wrapped StatePath that enables property access syntax.
 *
 * @param storage - The storage implementation (AppStateStorage)
 * @param pathParts - Current path parts (empty for root)
 * @returns A proxy that intercepts property access to build paths
 *
 * @example
 * const proxy = createStatePathProxy<MyState>(storage);
 * proxy.user.profile.name.set("John"); // Builds path "user.profile.name"
 */
export function createStatePathProxy<Root, Current = Root>(
    storage: IStatePathStorage,
    pathParts: string[] = []
): StatePathProxy<Root, Current> {
    const statePath = new StatePath<Root, Current>(storage, pathParts);

    return new Proxy(statePath, {
        get(target: StatePath<Root, Current>, prop: string | symbol) {
            // Handle symbol properties
            if (typeof prop === "symbol") {
                return (target as any)[prop];
            }

            // Wrap at() and prop() methods to return proxies
            if (prop === "at") {
                return (index: number) => createStatePathProxy<Root, any>(
                    storage,
                    [...pathParts, pathSegment(index)]
                );
            }

            if (prop === "prop") {
                return (key: string | number) => createStatePathProxy<Root, any>(
                    storage,
                    [...pathParts, pathSegment(key)]
                );
            }

            // Only expose the path API. Data named "storage" or "pathParts"
            // must never read or mutate the builder's private fields.
            if (Object.prototype.hasOwnProperty.call(StatePath.prototype, prop) && prop !== "constructor") {
                const member = Reflect.get(target, prop);
                return typeof member === "function" ? member.bind(target) : member;
            }

            // Property access - create new proxy for nested path
            return createStatePathProxy<Root, any>(
                storage,
                [...pathParts, String(prop)]
            );
        }
    }) as unknown as StatePathProxy<Root, Current>;
}
