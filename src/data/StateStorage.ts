import { ObjectTools } from "@flashist/fcore";
import { Flatten } from "./DeepKeyTypings";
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
import { DeepPartial } from "./DeepPartialTypings";
import { DefaultFlattenDepth } from "./DeepTypeUtils";
import { IStatePathStorage } from "./StatePath";
import { createStatePathProxy, StatePathProxy } from "./StatePathProxy";

// String-based lookups historically expose a partial value. Keep that shape read-only.
type StateRead<T> = Partial<DeepReadonly<T>>;

export class StateStorage<Root extends object = object> extends StateDispatcher implements IStatePathStorage {

    /**
     * The purpose of the method is to "prepare" a "wrapper" of a part of a state,
     * to avoid constant writings of the full path. So instead of:
     * change<MyType>()("a.b.c.2.test1", value);
     * change<MyType>()("a.b.c.2.test2", value);
     * change<MyType>()("a.b.c.2.test3", value);
     * change<MyType>()("a.b.c.2.test4", value);
     * 
     * You can do
     * const changeWrapper = changePropertyWrapper<MyType>("a.b.c.2");
     * changeWrapper("test1", value)
     * changeWrapper("test2", value)
     * changeWrapper("test3", value)
     * changeWrapper("test4", value)
     * 
     * How to use:
     *  const testWrapper = this.changePropertyWrapper<TestState>()("b.complexObject");
        testWrapper("test1", "1")

     * @returns 
     */
    public changePropertyWrapper<StateType extends object = Root, D extends number = DefaultFlattenDepth>() {
        return <WrapperStateType extends Partial<Flatten<StateType, never, D>[DeepKeyType]>, DeepKeyType extends keyof Flatten<StateType, never, D>>(key: DeepKeyType) => {
            return <WrapperDeepKeyType extends keyof Flatten<WrapperStateType>>(wrapperKey: WrapperDeepKeyType, value: DeepPartial<Flatten<WrapperStateType>[WrapperDeepKeyType]>): void => {
                this.innerChange({} as StateType, (`${key as string}.${wrapperKey as string}`) as any, value);
            }
        }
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

    protected triggerPreChangeHooks<StateType, DeepKeyType extends keyof Flatten<StateType>>(stateForTypings: StateType, deepKey: DeepKeyType, config: IAppStateChangeConfigVO): void {
        if (this.preChangeHooks.length <= 0) {
            return;
        }

        this.preChangeHooks.forEach(
            (item: IPreChangeHook) => {
                item(stateForTypings, deepKey, config);
            }
        );
    }

    public getValue<StateType extends object = Root, D extends number = DefaultFlattenDepth>() {
        type Paths = Flatten<StateType, never, D>;
        return <K extends keyof Paths>(key: K): StateRead<Paths[K]> => {
            return this.innerGetValue<StateType, K, Paths[K], D>({} as StateType, key);
        }
    }

    /**
     * Use with pre-computed Flatten types to avoid repeated type instantiation.
     * @example
     * type MyPaths = Flatten<MyState, 6>;
     * appStateStorage().getValuePrecomputed<MyPaths>()("deep.path");
     */
    public getValuePrecomputed<FlatType extends object>() {
        return <K extends keyof FlatType>(key: K): StateRead<FlatType[K]> => {
            return this.getValue<FlatType>()(key as any) as StateRead<FlatType[K]>;
        }
    }

    protected innerGetValue<
        StateType, K extends keyof Flatten<StateType, never, D>,
        ValueType extends Flatten<StateType, never, D>[K], D extends number = DefaultFlattenDepth
    >(stateForTypings: StateType, deepKey: K): StateRead<ValueType> {
        return this.getValueByPath(String(deepKey)) as StateRead<ValueType>;
    }

    private parentFor(parts: string[]): any {
        let target: any = this.state;
        for (let i = 0; i < parts.length - 1; i++) {
            const key = parts[i];
            if (!Object.prototype.hasOwnProperty.call(target, key) || !ObjectTools.isObject(target[key])) {
                throw new TypeError(`Missing state parent at ${parts.slice(0, i + 1).join(".")}`);
            }
            target = target[key];
        }
        return target;
    }

    protected processStateAction<StateType, DeepKeyType extends keyof Flatten<StateType>, ValueType extends Flatten<StateType>[DeepKeyType]>(stateForTypings: StateType, deepKey: DeepKeyType, config: IAppStateChangeConfigVO<ValueType>) {
        this.triggerPreChangeHooks(stateForTypings, deepKey, config);
        const helper = this.getPathsHelperData(String(deepKey), config);
        const parts = helper.splitDeepKeyParts;
        const parent = this.parentFor(parts);
        const key = parts[parts.length - 1];
        const current = Object.prototype.hasOwnProperty.call(parent, key) ? parent[key] : undefined;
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

    /** Legacy partial replacement. Use a typed path and replace() for complete input checks. */
    public substitute<StateType extends object = Root, D extends number = DefaultFlattenDepth>() {
        return <DeepKeyType extends keyof Flatten<StateType, never, D>>(key: DeepKeyType, value: DeepPartial<Flatten<StateType, never, D>[DeepKeyType]>): void => {
            this.innerSubstitute({} as StateType, key as any, value);
        }
    }

    /**
     * Use with pre-computed Flatten types to avoid repeated type instantiation.
     * @example
     * type MyPaths = Flatten<MyState, 6>;
     * appStateStorage().substitutePrecomputed<MyPaths>()("deep.path", value);
     */
    public substitutePrecomputed<FlatType extends object>() {
        return <K extends keyof FlatType>(key: K, value: DeepPartial<FlatType[K]>): void => {
            this.substitute<FlatType>()(key as any, value as any);
        }
    }

    protected innerSubstitute<StateType, DeepKeyType extends keyof Flatten<StateType>, ValueType extends Flatten<StateType>[DeepKeyType]>(stateForTypings: StateType, deepKey: DeepKeyType, value: DeepPartial<ValueType>): void {
        const config: IAppStateChangeConfigVO = {
            changeType: AppStateChangeType.SUBSTITUTE,
            value: value
        };

        this.processStateAction(stateForTypings, deepKey, config);
    }


    // CHANGE: START

    public change<StateType extends object = Root, D extends number = DefaultFlattenDepth>() {
        return <DeepKeyType extends keyof Flatten<StateType, never, D>>(key: DeepKeyType, value: DeepPartial<Flatten<StateType, never, D>[DeepKeyType]>): void => {
            this.innerChange({} as StateType, key as any, value);
        }
    }

    /**
     * Use with pre-computed Flatten types to avoid repeated type instantiation.
     * @example
     * type MyPaths = Flatten<MyState, 6>;
     * appStateStorage().changePrecomputed<MyPaths>()("deep.path", value);
     */
    public changePrecomputed<FlatType extends object>() {
        return <K extends keyof FlatType>(key: K, value: DeepPartial<FlatType[K]>): void => {
            this.change<FlatType>()(key as any, value as any);
        }
    }

    protected innerChange<StateType, DeepKeyType extends keyof Flatten<StateType>, ValueType extends Flatten<StateType>[DeepKeyType]>(stateForTypings: StateType, deepKey: DeepKeyType, value: DeepPartial<ValueType>): void {
        const config: IAppStateChangeConfigVO = {
            changeType: AppStateChangeType.CHANGE,
            value: value
        };

        this.processStateAction(stateForTypings, deepKey, config);
    }

    // CHANGE: END

    // DELETE: START
    public delete<StateType extends object = Root, D extends number = DefaultFlattenDepth>() {
        return <
            DeepKeyType extends keyof Flatten<StateType, never, D>,
            ValueType extends Flatten<StateType, never, D>[DeepKeyType] & Array<any> = Flatten<StateType, never, D>[DeepKeyType] & Array<any>
        >(key: DeepKeyType) => {
            return this.innerDelete({} as StateType, key as any);
        }
    }

    /**
     * Use with pre-computed Flatten types to avoid repeated type instantiation.
     * @example
     * type MyPaths = Flatten<MyState, 6>;
     * appStateStorage().deletePrecomputed<MyPaths>()("deep.path");
     */
    public deletePrecomputed<FlatType extends object>() {
        return <K extends keyof FlatType>(key: K) => {
            return this.delete<FlatType>()(key as any);
        }
    }

    protected innerDelete
        <
            StateType,
            DeepKeyType extends keyof Flatten<StateType>,
            ValueType extends Flatten<StateType>[DeepKeyType]
        >(stateForTypings: StateType, deepKey: DeepKeyType): ValueType {

        const config: IAppStateChangeConfigVO = {
            changeType: AppStateChangeType.DELETE
        };

        return this.processStateAction(stateForTypings, deepKey, config);
    }
    // DELETE: END


    // PUSH: START
    public push<StateType extends object = Root, D extends number = DefaultFlattenDepth>() {
        return <
            DeepKeyType extends keyof Flatten<StateType, never, D>,
            ArrayType extends Flatten<StateType, never, D>[DeepKeyType] & Array<any> = Flatten<StateType, never, D>[DeepKeyType] & Array<any>
        >(key: DeepKeyType, ...elements: ArrayType) => {
            return this.innerPush({} as StateType, key as any, ...elements);
        }
    }

    /**
     * Use with pre-computed Flatten types to avoid repeated type instantiation.
     * @example
     * type MyPaths = Flatten<MyState, 6>;
     * appStateStorage().pushPrecomputed<MyPaths>()("deep.array.path", element1, element2);
     */
    public pushPrecomputed<FlatType extends object>() {
        return <K extends keyof FlatType, ArrayType extends FlatType[K] & Array<any>>(
            key: K,
            ...elements: ArrayType
        ) => {
            return this.push<FlatType>()(key as any, ...elements);
        }
    }

    protected innerPush
        <
            StateType,
            DeepKeyType extends keyof Flatten<StateType>,
            ArrayType extends Flatten<StateType>[DeepKeyType] & Array<any> = Flatten<StateType>[DeepKeyType] & Array<any>
        >(stateForTypings: StateType, deepKey: DeepKeyType, ...elements: ArrayType): void {

        const config: IAppStateChangeConfigVO = {
            changeType: AppStateChangeType.PUSH,
            elements: elements
        };

        this.processStateAction(stateForTypings, deepKey, config);
    }
    // PUSH: END


    // SPLICE: START
    public splice<StateType extends object = Root, D extends number = DefaultFlattenDepth>() {
        return <
            DeepKeyType extends keyof Flatten<StateType, never, D>,
            ArrayType extends Flatten<StateType, never, D>[DeepKeyType] & Array<any> = Flatten<StateType, never, D>[DeepKeyType] & Array<any>
        >(key: DeepKeyType, start: number, deleteCount?: number) => {
            return this.innerSplice({} as StateType, key as any, start, deleteCount);
        }
    }

    /**
     * Use with pre-computed Flatten types to avoid repeated type instantiation.
     * @example
     * type MyPaths = Flatten<MyState, 6>;
     * appStateStorage().splicePrecomputed<MyPaths>()("deep.array.path", 0, 1);
     */
    public splicePrecomputed<FlatType extends object>() {
        return <K extends keyof FlatType>(key: K, start: number, deleteCount?: number) => {
            return this.splice<FlatType>()(key as any, start, deleteCount);
        }
    }

    protected innerSplice
        <
            StateType,
            DeepKeyType extends keyof Flatten<StateType>,
            ArrayType extends Flatten<StateType>[DeepKeyType]
        >(stateForTypings: StateType, deepKey: DeepKeyType, start: number, deleteCount?: number): ArrayType[] {

        if (deleteCount === undefined) {
            deleteCount = Number.MAX_SAFE_INTEGER;
        }

        const config: IAppStateChangeConfigVO = {
            changeType: AppStateChangeType.SPLICE,
            start: start,
            deleteCount: deleteCount
        };

        return this.processStateAction(stateForTypings, deepKey, config);
    }
    // SPLICE: END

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
        const key = parts[parts.length - 1];
        return Object.prototype.hasOwnProperty.call(parent, key) ? parent[key] : undefined;
    }

    public changeByPath(path: string, value: any): void {
        const config: IAppStateChangeConfigVO = {
            changeType: AppStateChangeType.CHANGE,
            value: value
        };
        this.processStateActionByPath(path, config);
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

    protected processStateActionByPath(path: string, config: IAppStateChangeConfigVO): any {
        return this.processStateAction<Record<string, any>, string, any>({}, path, config);
    }
}

export function createState<Root extends object>(initial: Root): StateStorage<Root> {
    const store = new StateStorage<Root>();
    store.initializeWith(initial);
    store.initializeComplete();
    return store;
}
