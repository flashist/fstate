import { BaseObject, type IEventListener } from "@flashist/fcore";
import { AppStateEventChangeTools } from "../tools/AppStateEventChangeTools";

const prefix = AppStateEventChangeTools.getChangeEvent("");

export function reportListenerError(path: string, error: unknown): void {
    console.error("State listener failed at " + path, error);
}

/** A listener may return a promise even with a void callback signature. */
export function invokeListener(path: string, run: () => unknown): void {
    try {
        const result = run();
        if (result && typeof (result as PromiseLike<unknown>).then === "function") {
            Promise.resolve(result).catch(error => reportListenerError(path, error));
        }
    } catch (error) { reportListenerError(path, error); }
}

/** Track legacy state events while retaining FCore's dispatch ordering and listener context. */
export class StateDispatcher extends BaseObject {
    private declare handlers?: Map<string, Map<IEventListener, IEventListener>>;

    protected stateEventPath(type: string): string | undefined {
        return type.startsWith(prefix) ? type.slice(prefix.length) : undefined;
    }

    *observedStatePaths(): Iterable<string> {
        if (this.handlers) for (const type of this.handlers.keys()) yield this.stateEventPath(type)!;
    }

    override addEventListener(type: string, listener: IEventListener): void {
        const path = this.stateEventPath(type);
        if (path === undefined) return super.addEventListener(type, listener);
        const handlers = this.handlers ??= new Map();
        let entries = handlers.get(type);
        if (!entries) handlers.set(type, entries = new Map());
        let wrapped = entries.get(listener);
        if (!wrapped) {
            wrapped = function (this: unknown, ...args: unknown[]) {
                invokeListener(path, () => listener.apply(this, args));
            };
            entries.set(listener, wrapped);
        }
        super.addEventListener(type, wrapped);
    }

    override removeEventListener(type: string, listener: IEventListener): void {
        const entries = this.handlers?.get(type);
        super.removeEventListener(type, entries?.get(listener) ?? listener);
        entries?.delete(listener);
        if (entries?.size === 0) this.handlers?.delete(type);
    }

    override removeAllEventListeners(type?: string): void {
        if (type === undefined) this.handlers?.clear();
        else this.handlers?.delete(type);
        super.removeAllEventListeners(type);
    }
}
