import type { WritablePath } from "./DeepKeyTypings";
import type { DefaultFlattenDepth } from "./DeepTypeUtils";
import type { PatchAt } from "./StatePatch";

export interface IChangeWrapper<T, D extends number = DefaultFlattenDepth, P extends WritablePath<T, D> = WritablePath<T, D>> {
    <K extends P>(wrapperKey: K, value: PatchAt<T, NoInfer<K>>): void;
}
