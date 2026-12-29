import { ObjectTools } from "@flashist/fcore";
import { invokeListener, reportListenerError } from "./StateDispatcher";

export interface StateSubscription { dispose(): void }
export type StateListener<T> = (value: T, previous: T) => void;
export interface StateObservable<T> {
    onChange(listener: StateListener<T>): StateSubscription;
}

export interface WaitOptions {
    signal?: AbortSignal;
    timeoutMs?: number;
}

export interface ObservationHost {
    readObserved(path: string): unknown;
    observe<T>(paths: readonly string[], read: (wave?: object) => T, listener: StateListener<T>,
        writes?: boolean, onDestroy?: () => void): StateSubscription;
}

export const dependency = Symbol("state dependency");
interface Dependency<T> {
    host: ObservationHost;
    paths: readonly string[];
    read(wave?: object): T;
}
interface Source<T> { readonly [dependency]: Dependency<T> }
export interface ComputedState<T> extends StateObservable<T>, Source<T> {
    get(): T;
}

type Inputs<S> = { -readonly [K in keyof S]: S[K] extends Source<infer T> ? T : never };

/** A dependency graph belongs to one store so a batch has one consistent boundary. */
export function computed<const S extends readonly [Source<unknown>, ...Source<unknown>[]], T>(
    sources: S, project: (...values: Inputs<S>) => T
): ComputedState<T> {
    const inputs = sources.map(source => source[dependency]);
    if (!inputs.length) throw new TypeError("Expected a computed dependency");
    const host = inputs[0]!.host;
    if (inputs.some(input => input.host !== host)) throw new TypeError("Computed inputs must share a store");
    const paths = [...new Set(inputs.flatMap(input => input.paths))];
    // Share a projection across listeners and downstream computations during delivery only.
    const results = new WeakMap<object, T>();
    const read = (wave?: object): T => {
        if (wave && results.has(wave)) return results.get(wave)!;
        const result = project(...inputs.map(input => input.read(wave)) as Inputs<S>);
        if (wave) results.set(wave, result);
        return result;
    };
    return {
        [dependency]: { host, paths, read },
        get: () => read(),
        onChange: listener => host.observe(paths, read, listener)
    };
}

interface Observer {
    prepare(wave: object): (() => void) | undefined;
    destroy(): void;
}

/** Collect subscribers at write time. Capture every final value before invoking user callbacks. */
export class Notifications {
    private readonly observers = new Map<string, Set<Observer>>();
    private events = new Set<string>();
    private pending = new Set<Observer>();
    private depth = 0;
    private readonly deliveries: Array<() => void> = [];
    private flushing = false;
    private disposed = false;

    constructor(private readonly dispatch: (path: string) => void) {}

    paths(): Iterable<string> { return this.observers.keys(); }

    observe<T>(paths: readonly string[], read: (wave?: object) => T, listener: StateListener<T>,
        writes = false, onDestroy?: () => void): StateSubscription {
        if (this.disposed) throw new Error("State store disposed");
        let last = ObjectTools.clone(read());
        let active = true;
        const dispose = () => {
            if (!active) return;
            active = false;
            this.pending.delete(observer);
            for (const path of paths) {
                const entries = this.observers.get(path);
                entries?.delete(observer);
                if (!entries?.size) this.observers.delete(path);
            }
        };
        const observer: Observer = {
            prepare: wave => {
                if (!active) return;
                const previous = last;
                try {
                    const current = read(wave);
                    if (!writes && ObjectTools.checkIfEqual(previous, current)) return;
                    last = ObjectTools.clone(current);
                    const value = ObjectTools.clone(last);
                    return () => {
                        if (!active) return;
                        invokeListener(paths.join(", "), () => listener(value, previous));
                    };
                } catch (error) { reportListenerError(paths.join(", "), error); }
            },
            destroy: () => { dispose(); onDestroy?.(); }
        };
        for (const path of paths) {
            let entries = this.observers.get(path);
            if (!entries) this.observers.set(path, entries = new Set());
            entries.add(observer);
        }
        return { dispose };
    }

    batch<T>(action: () => T): T {
        this.depth++;
        try { return action(); }
        finally {
            this.depth--;
            this.flush();
        }
    }

    enqueue(paths: Iterable<string>): void {
        if (this.disposed) return;
        const collect = (path: string) => this.observers.get(path)?.forEach(entry => this.pending.add(entry));
        collect("");
        for (const path of paths) {
            this.events.add(path);
            collect(path);
        }
        this.flush();
    }

    private flush(): void {
        if (this.depth || !this.events.size) return;
        const events = this.events;
        const pending = this.pending;
        this.events = new Set();
        this.pending = new Set();
        const wave = {};
        const callbacks = Array.from(pending, entry => entry.prepare(wave));
        // Each reentrant write gets its own snapshot unless explicitly batched.
        this.deliveries.push(() => {
            for (const path of events) {
                if (this.disposed) return;
                this.dispatch(path);
            }
            for (const callback of callbacks) callback?.();
        });
        if (this.flushing) return;
        this.flushing = true;
        try {
            for (const deliver of this.deliveries) deliver();
        } finally {
            this.deliveries.length = 0;
            this.flushing = false;
        }
    }

    destroy(): void {
        this.disposed = true;
        this.events.clear();
        this.pending.clear();
        for (const entries of this.observers.values()) for (const observer of entries) observer.destroy();
    }
}

export function waitForState<T>(source: Dependency<T>, condition: T | ((value: T) => boolean),
    options: WaitOptions): Promise<T> {
    return new Promise((resolve, reject) => {
        const { signal, timeoutMs } = options;
        let subscription: StateSubscription | undefined;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const cleanup = () => {
            subscription?.dispose();
            if (timer !== undefined) clearTimeout(timer);
            signal?.removeEventListener("abort", abort);
        };
        const fail = (reason: unknown) => { cleanup(); reject(reason); };
        const abort = () => fail(signal?.reason ?? Object.assign(new Error("Aborted"), { name: "AbortError" }));
        if (signal?.aborted) return abort();
        if (timeoutMs !== undefined && (!Number.isFinite(timeoutMs) || timeoutMs < 0 || timeoutMs > 2147483647)) {
            return fail(new RangeError("Invalid timeoutMs"));
        }
        const check = (value: T) => {
            try {
                if (typeof condition === "function" ? (condition as (v: T) => boolean)(value)
                    : ObjectTools.checkIfEqual(value, condition)) {
                    cleanup();
                    resolve(value);
                }
            } catch (error) { fail(error); }
        };
        subscription = source.host.observe(source.paths, source.read, check, false,
            () => fail(new Error("State store disposed")));
        signal?.addEventListener("abort", abort, { once: true });
        if (timeoutMs !== undefined) timer = setTimeout(() =>
            fail(Object.assign(new Error("State wait timed out"), { name: "TimeoutError" })), timeoutMs);
        check(source.read());
    });
}
