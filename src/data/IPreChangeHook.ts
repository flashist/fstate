import type { IAppStateChangeConfigVO } from "./IAppStateChangeConfigVO";

// Includes dynamic writes, so a hook cannot assume a particular state schema.
export interface IPreChangeHook {
    <T, K extends PropertyKey>(stateForTypings: T, deepKey: K, changeConfig: IAppStateChangeConfigVO): void;
}
