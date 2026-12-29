import { ObjectTools } from "@flashist/fcore";
import type { IDeepKeyHelperVO } from "../tools/INestedPathHelperVO";
import { AppStateChangeType } from "./AppStateChangeType";
import type { IAppStateChangeConfigVO } from "./IAppStateChangeConfigVO";

const absent = Symbol("missing state value");

function lookup(root: unknown, parts: string[]): unknown {
    let value: any = root;
    for (const key of parts) {
        if (!ObjectTools.isObject(value) || !Object.prototype.hasOwnProperty.call(value, key)) return absent;
        value = value[key];
    }
    return value;
}

export function readPath(root: object, path: string): unknown {
    const value = path ? lookup(root, path.split(".")) : root;
    return value === absent ? undefined : value;
}

/** Inspect registered descendants only. Never walk the old graph or mutate cached helpers. */
export function affectedPaths(helper: IDeepKeyHelperVO, config: IAppStateChangeConfigVO,
    parent: any, key: string, current: unknown, observed: Iterable<string>): () => string[] {
    const paths = helper.dispatchingChangePaths;
    const target = paths[helper.splitDeepKeyParts.length - 1]!;
    const prefix = target + ".";
    const parentLength = Array.isArray(parent) ? parent.length : undefined;
    if (parentLength === undefined && !ObjectTools.isObject(current) && !ObjectTools.isObject(config.value)) {
        return () => paths;
    }
    const structural = config.changeType === AppStateChangeType.PUSH || config.changeType === AppStateChangeType.SPLICE;
    const length = Array.isArray(current) ? current.length : 0;
    const start = config.changeType === AppStateChangeType.PUSH ? length : Math.trunc(config.start ?? 0) || 0;
    const first = start < 0 ? Math.max(0, length + start) : Math.min(start, length);
    const descendants = new Map<string, { parts: string[], before: unknown }>();
    if (ObjectTools.isObject(current) || ObjectTools.isObject(config.value)) {
        for (const path of observed) {
            if (!path.startsWith(prefix) || helper.dispatchingChangePathsMap[path] || descendants.has(path)) continue;
            const parts = path.slice(prefix.length).split(".");
            if (structural && parts[0] !== "length" && !(Number(parts[0]) >= first)) continue;
            descendants.set(path, { parts, before: lookup(current, parts) });
        }
    }
    return () => {
        const next = Object.prototype.hasOwnProperty.call(parent, key) ? parent[key] : undefined;
        const extra: string[] = [];
        if (parentLength !== undefined && parent.length !== parentLength) {
            extra.push(target.slice(0, target.length - key.length) + "length");
        }
        for (const [path, { parts, before }] of descendants) {
            const after = lookup(next, parts);
            // Even equal values occupy a new position after a splice. Writes and changes differ.
            const shifted = structural && Array.isArray(next) && next.length !== length &&
                Number(parts[0]) < Math.max(length, next.length) && (before !== absent || after !== absent);
            if (shifted || !Object.is(before, after)) extra.push(path);
        }
        return extra.length ? paths.concat(extra) : paths;
    };
}
