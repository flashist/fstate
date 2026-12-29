import { ObjectTools } from "@flashist/fcore";
import { AppStateChangeType } from "../data/AppStateChangeType";
import type { IAppStateChangeConfigVO } from "../data/IAppStateChangeConfigVO";
import type { IDeepKeyHelperVO } from "./INestedPathHelperVO";

function plain(value: object): boolean {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null || Array.isArray(value);
}

export class AppStateDeepKeyTools {
    static prepareDeepKeyHelperData(deepKey: string, config: IAppStateChangeConfigVO | null = null, current?: unknown): IDeepKeyHelperVO {
        const result = this.splitDeepKeyIntoEvents(deepKey);
        if (!config || ObjectTools.isSimpleType(config.value)) return result;

        // Walk a patch once, preserving parent-first order and shared subtrees.
        const ancestors = new Set<unknown>();
        const visit = (value: any, path: string, previous: any): void => {
            if (ObjectTools.isSimpleType(value) || ancestors.has(value)) return;
            // A plain record would replace an instance and silently discard its
            // prototype. Reject the entire patch before merging even the first key.
            if (config.changeType === AppStateChangeType.CHANGE && ObjectTools.isObject(previous)
                && !plain(previous) && plain(value)) {
                throw new TypeError("Expected a complete instance at " + path);
            }
            ancestors.add(value);
            for (const key of Object.keys(value)) {
                let child = path;
                for (const part of key.split(".")) {
                    child += "." + part;
                    if (!result.dispatchingChangePathsMap[child]) {
                        result.dispatchingChangePathsMap[child] = true;
                        result.dispatchingChangePaths.push(child);
                    }
                }
                visit(value[key], child, previous != null && Object.prototype.hasOwnProperty.call(previous, key)
                    ? previous[key] : undefined);
            }
            ancestors.delete(value);
        };
        visit(config.value, deepKey, config.changeType === AppStateChangeType.CHANGE ? current : undefined);
        return result;
    }

    static splitDeepKeyIntoEvents(deepKey: string): IDeepKeyHelperVO {
        const parts = deepKey.split(".");
        const paths: string[] = [];
        const seen: Record<string, boolean> = Object.create(null);
        let path = "";
        for (const part of parts) {
            if (!part || part === "__proto__" || part === "prototype" || part === "constructor") {
                throw new TypeError(`Invalid state path: ${deepKey}`);
            }
            path = path ? path + "." + part : part;
            paths.push(path);
            seen[path] = true;
        }
        return { splitDeepKeyParts: parts, dispatchingChangePaths: paths, dispatchingChangePathsMap: seen };
    }
}
