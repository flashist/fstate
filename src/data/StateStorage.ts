import { ObjectTools } from "@flashist/fcore";
import type { ArrayPath, PathValue, PushPath, ReadablePath, WritablePath } from "./DeepKeyTypings";
import type { PatchAt, StatePatch } from "./StatePatch";
import type { ArrayItem, DefaultFlattenDepth, PushElements, SpliceIndex, WritableKeys } from "./DeepTypeUtils";
import { StateDispatcher } from "./StateDispatcher";
import { affectedPaths, readPath } from "./AffectedPaths";
import { Notifications, type StateListener, type StateSubscription } from "./Observation";
import { AppStateEventChangeTools } from "../tools/AppStateEventChangeTools";
import { AppStateDeepKeyTools } from "../tools/AppStateDeepKeyTools";
import { IDeepKeyHelperVO } from "../tools/INestedPathHelperVO";
import type { DeepReadonly } from "./DeepReadableTypings";
import { IPreChangeHook } from "./IPreChangeHook";
import { IAppStateChangeConfigVO } from "./IAppStateChangeConfigVO";
import { AppStateChangeType } from "./AppStateChangeType";
import { IStatePathStorage } from "./StatePath";
import { createStatePathProxy, StatePathProxy } from "./StatePathProxy";

// String-based lookups historically expose a partial value. Keep that shape read-only.
type StateRead<T> = Partial<DeepReadonly<T>>;

type Valid<P> = P extends `-${number}` | `${string}.-${number}` | `${string}.-${number}.${string}` ? never : unknown;
type FlatArrays<T> = { [K in WritableKeys<T>]-?: [SpliceIndex<T[K]>] extends [never] ? never : K }[WritableKeys<T>];

export class StateStorage<Root extends object = object> extends StateDispatcher implements IStatePathStorage {

    /** Bind a parent path once and validate relative writes against that branch. */
    public changePropertyWrapper<T extends object = Root, D extends number = DefaultFlattenDepth>() {
        return <const P extends WritablePath<T, D>>(key: P & Valid<NoInfer<P>>) => {
            type Branch = NonNullable<PathValue<T, P>>;
            return <const K extends WritablePath<Branch>>(child: K & Valid<NoInfer<K>>, value: PatchAt<Branch, NoInfer<K>>): void => {
                this.innerChange({} as T, String(key) + "." + String(child), value);
            };
        };
    }

    protected isInitialized: boolean = false;

    protected state: object = {};

    protected pathsHelperDataCache: Record<string, IDeepKeyHelperVO> = Object.create(null);
    private cacheSize = 0;
    private readonly notifications = new Notifications(path =>
        this.dispatchEvent(AppStateEventChangeTools.getChangeEvent(path)));

    protected preChangeHooks: IPreChangeHook[] = [];

    public initializeWith<StateType extends object>(initState: StateType): void {
        if (this.isInitialized) {
            return;
        }

        if (Array.isArray(initState) && !Array.isArray(this.state) && !Object.keys(this.state).length) {
            this.state = new Array(initState.length);
        }
        ObjectTools.copyProps(this.state, initState);
    }

    public initializeComplete(): void {
        this.isInitialized = true;
    }

    public getState<StateType extends object = Root>(): DeepReadonly<StateType> {
        return this.state as DeepReadonly<StateType>;
    }

    public getMutableState<StateType extends object = Root>(): StateType {
        return this.state as StateType;
    }

    /** Synchronous, nested notification batching. Changes themselves are immediate. */
    public batch<T>(action: () => T): T {
        return this.notifications.batch(action);
    }

    public readObserved(path: string): unknown {
        if (path) this.getPathsHelperData(path);
        return readPath(this.state, path);
    }

    public observe<T>(paths: readonly string[], read: (wave?: object) => T, listener: StateListener<T>,
        writes?: boolean, onDestroy?: () => void): StateSubscription {
        return this.notifications.observe(paths, read, listener, writes, onDestroy);
    }

    protected *watchedPaths(): Iterable<string> {
        yield* this.observedStatePaths();
        yield* this.notifications.paths();
    }

    public override destruction(): void {
        this.notifications.destroy();
        super.destruction();
    }

    protected dispatchChangeEvents(helper: IDeepKeyHelperVO): void {
        this.notifications.enqueue(helper.dispatchingChangePaths);
    }

    protected getPathsHelperData(deepKey: string, config: IAppStateChangeConfigVO | null = null): IDeepKeyHelperVO {
        // Dynamic IDs must not keep an unbounded set of paths alive.
        if (config && !ObjectTools.isSimpleType(config.value)) {
            return AppStateDeepKeyTools.prepareDeepKeyHelperData(deepKey, config);
        }
        const cached = this.pathsHelperDataCache[deepKey];
        if (cached) return cached;
        if (this.cacheSize >= 1024) {
            this.pathsHelperDataCache = Object.create(null);
            this.cacheSize = 0;
        }
        const helper = AppStateDeepKeyTools.prepareDeepKeyHelperData(deepKey);
        this.cacheSize++;
        return this.pathsHelperDataCache[deepKey] = helper;
    }

    protected triggerPreChangeHooks<StateType, DeepKeyType extends PropertyKey>(stateForTypings: StateType, deepKey: DeepKeyType, config: IAppStateChangeConfigVO): void {
        if (this.preChangeHooks.length <= 0) {
            return;
        }

        this.preChangeHooks.forEach(
            (item: IPreChangeHook) => {
                item(stateForTypings, deepKey, config);
            }
        );
    }

    public getValue<T extends object = Root, D extends number = DefaultFlattenDepth>() {
        return <const K extends ReadablePath<T, D>>(key: K & Valid<NoInfer<K>>): StateRead<PathValue<T, K>> =>
            this.innerGetValue({} as T, key);
    }

    public getValuePrecomputed<Flat extends object>() {
        return <const K extends keyof Flat>(key: K & Valid<NoInfer<K>>): StateRead<Flat[K]> => this.innerGetValue({} as Flat, key);
    }

    protected innerGetValue<T, K extends PropertyKey, V>(stateForTypings: T, key: K): StateRead<V> {
        return this.getValueByPath(String(key)) as StateRead<V>;
    }

    private parentFor(parts: string[]): any {
        let target: any = this.state;
        for (let i = 0; i < parts.length - 1; i++) {
            const key = parts[i]!;
            if (!Object.prototype.hasOwnProperty.call(target, key) || !ObjectTools.isObject(target[key])) {
                throw new TypeError(`Missing state parent at ${parts.slice(0, i + 1).join(".")}`);
            }
            target = target[key];
        }
        return target;
    }

    protected processStateAction<StateType, DeepKeyType extends PropertyKey, ValueType>(stateForTypings: StateType, deepKey: DeepKeyType, config: IAppStateChangeConfigVO<ValueType>, requireExistingRecord = false) {
        this.triggerPreChangeHooks(stateForTypings, deepKey, config);
        const path = String(deepKey);
        const base = this.getPathsHelperData(path);
        const parts = base.splitDeepKeyParts;
        const parent = this.parentFor(parts);
        const key = parts[parts.length - 1]!;
        const current = Object.prototype.hasOwnProperty.call(parent, key) ? parent[key] : undefined;
        if (Array.isArray(parent)) {
            const index = Number(key);
            if (!Number.isInteger(index) || index < 0 || String(index) !== key || index > parent.length) {
                throw new RangeError("Invalid array position at " + path);
            }
        }
        if (requireExistingRecord && current == null && ObjectTools.isObject(config.value)
            && (Object.getPrototypeOf(config.value) === Object.prototype || Object.getPrototypeOf(config.value) === null)) {
            throw new TypeError("Initialize a missing record with replace or substitute at " + path);
        }
        const helper = ObjectTools.isSimpleType(config.value) ? base :
            AppStateDeepKeyTools.prepareDeepKeyHelperData(path, config, current);
        const changes = affectedPaths(helper, config, parent, key, current, this.watchedPaths());
        let result: any;
        switch (config.changeType) {
            case AppStateChangeType.SUBSTITUTE:
                ObjectTools.copySinglePropFromValue(parent, key, config.value, { overrideExistedProperties: true });
                break;
            case AppStateChangeType.CHANGE:
                ObjectTools.copySinglePropFromValue(parent, key, config.value);
                break;
            case AppStateChangeType.DELETE:
                result = current;
                delete parent[key];
                break;
            case AppStateChangeType.PUSH:
            case AppStateChangeType.SPLICE:
                if (!Array.isArray(current)) throw new TypeError(`Expected array at ${String(deepKey)}`);
                if (config.changeType === AppStateChangeType.PUSH) current.push(...ObjectTools.clone(config.elements!));
                else result = current.splice(config.start!, config.deleteCount);
                break;
        }
        const paths = changes();
        this.dispatchChangeEvents(paths === helper.dispatchingChangePaths ? helper : {
            ...helper,
            dispatchingChangePaths: paths,
            dispatchingChangePathsMap: Object.fromEntries(paths.map(path => [path, true]))
        });
        return result;
    }

    /** Replacements must supply complete records. Use change() to merge. */
    public substitute<T extends object = Root, D extends number = DefaultFlattenDepth>() {
        return <const K extends WritablePath<T, D>>(key: K & Valid<NoInfer<K>>, value: PathValue<T, NoInfer<K>>): void =>
            this.innerSubstitute({} as T, key, value);
    }

    public substitutePrecomputed<Flat extends object>() {
        return <const K extends WritableKeys<Flat>>(key: K & Valid<NoInfer<K>>, value: Flat[NoInfer<K>]): void =>
            this.innerSubstitute({} as Flat, key, value);
    }

    protected innerSubstitute<T, K extends PropertyKey, V>(type: T, key: K, value: V): void {
        this.processStateAction(type, key, { changeType: AppStateChangeType.SUBSTITUTE, value });
    }

    public change<T extends object = Root, D extends number = DefaultFlattenDepth>() {
        return <const K extends WritablePath<T, D>>(key: K & Valid<NoInfer<K>>, value: PatchAt<T, NoInfer<K>>): void =>
            this.innerChange({} as T, key, value);
    }

    public changePrecomputed<Flat extends object>() {
        return <const K extends WritableKeys<Flat>>(key: K & Valid<NoInfer<K>>, value: StatePatch<Flat[NoInfer<K>]>): void =>
            this.innerChange({} as Flat, key, value);
    }

    protected innerChange<T, K extends PropertyKey, V>(type: T, key: K, value: V): void {
        this.processStateAction(type, key, { changeType: AppStateChangeType.CHANGE, value }, true);
    }

    public delete<T extends object = Root, D extends number = DefaultFlattenDepth>() {
        return <const K extends WritablePath<T, D>>(key: K & Valid<NoInfer<K>>): PathValue<T, K> =>
            this.innerDelete({} as T, key);
    }

    public deletePrecomputed<Flat extends object>() {
        return <const K extends WritableKeys<Flat>>(key: K & Valid<NoInfer<K>>): Flat[K] => this.innerDelete({} as Flat, key);
    }

    protected innerDelete<T, K extends PropertyKey, V>(type: T, key: K): V {
        return this.processStateAction(type, key, { changeType: AppStateChangeType.DELETE });
    }

    public push<T extends object = Root, D extends number = DefaultFlattenDepth>() {
        return <const K extends PushPath<T, D>>(key: K & Valid<NoInfer<K>>, ...elements: PushElements<PathValue<T, NoInfer<K>>>): void =>
            this.innerPush({} as T, key, ...elements);
    }

    public pushPrecomputed<Flat extends object>() {
        return <const K extends FlatArrays<Flat>>(key: K & Valid<NoInfer<K>>, ...elements: PushElements<Flat[NoInfer<K>]>): void =>
            this.innerPush({} as Flat, key, ...elements);
    }

    protected innerPush<T, K extends PropertyKey>(type: T, key: K, ...elements: unknown[]): void {
        this.processStateAction(type, key, { changeType: AppStateChangeType.PUSH, elements });
    }

    public splice<T extends object = Root, D extends number = DefaultFlattenDepth>() {
        return <const K extends ArrayPath<T, D>>(key: K & Valid<NoInfer<K>>, start: number, count?: number): ArrayItem<PathValue<T, K>>[] =>
            this.innerSplice({} as T, key, start, count);
    }

    public splicePrecomputed<Flat extends object>() {
        return <const K extends FlatArrays<Flat>>(key: K & Valid<NoInfer<K>>, start: number, count?: number): ArrayItem<Flat[K]>[] =>
            this.innerSplice({} as Flat, key, start, count);
    }

    protected innerSplice<T, K extends PropertyKey, V>(type: T, key: K, start: number, deleteCount = Number.MAX_SAFE_INTEGER): V[] {
        return this.processStateAction(type, key, { changeType: AppStateChangeType.SPLICE, start, deleteCount });
    }

    // =========================================================================
    // PATH BUILDER API
    // =========================================================================

    /**
     * Type-safe path builder for state access.
     * Builds paths incrementally to avoid type explosion with arrays.
     *
     * @example
     * // Access nested properties:
     * storage.$<MyState>().user.profile.name.set("John");
     *
     * // Access array elements (no type explosion!):
     * storage.$<MyState>().items.at(0).value.set(42);
     *
     * // Get values:
     * const name = storage.$<MyState>().user.name.get();
     *
     * // Chain deeply:
     * storage.$<MyState>().game.levels.at(currentLevel).enemies.at(enemyIndex).health.set(100);
     *
     * // Get the path string (for debugging or events):
     * const path = storage.$<MyState>().user.profile.name.path; // "user.profile.name"
     */
    public $<StateType extends object = Root>(): StatePathProxy<StateType, StateType> {
        return createStatePathProxy<StateType>(this);
    }

    // === Path-based Internal Methods (for IStatePathStorage interface) ===

    public getValueByPath(path: string): unknown {
        const parts = this.getPathsHelperData(path).splitDeepKeyParts;
        const parent = this.parentFor(parts);
        const key = parts[parts.length - 1]!;
        return Object.prototype.hasOwnProperty.call(parent, key) ? parent[key] : undefined;
    }

    public changeByPath(path: string, value: any, requireExistingRecord = false): void {
        const config: IAppStateChangeConfigVO = {
            changeType: AppStateChangeType.CHANGE,
            value: value
        };
        this.processStateActionByPath(path, config, requireExistingRecord);
    }

    public substituteByPath(path: string, value: any): void {
        const config: IAppStateChangeConfigVO = {
            changeType: AppStateChangeType.SUBSTITUTE,
            value: value
        };
        this.processStateActionByPath(path, config);
    }

    public deleteByPath(path: string): any {
        const config: IAppStateChangeConfigVO = {
            changeType: AppStateChangeType.DELETE
        };
        return this.processStateActionByPath(path, config);
    }

    public pushByPath(path: string, ...elements: any[]): void {
        const config: IAppStateChangeConfigVO = {
            changeType: AppStateChangeType.PUSH,
            elements: elements
        };
        this.processStateActionByPath(path, config);
    }

    public spliceByPath(path: string, start: number, deleteCount?: number): any[] {
        if (deleteCount === undefined) {
            deleteCount = Number.MAX_SAFE_INTEGER;
        }

        const config: IAppStateChangeConfigVO = {
            changeType: AppStateChangeType.SPLICE,
            start: start,
            deleteCount: deleteCount
        };
        return this.processStateActionByPath(path, config);
    }

    protected processStateActionByPath(path: string, config: IAppStateChangeConfigVO, requireExistingRecord = false): any {
        return this.processStateAction<Record<string, any>, string, any>({}, path, config, requireExistingRecord);
    }
}

export function createState<Root extends object>(initial: Root): StateStorage<Root> {
    const store = new StateStorage<Root>();
    store.initializeWith(initial);
    store.initializeComplete();
    return store;
}
