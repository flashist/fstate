import type {
    StateStorage, StatePath, StatePatch, DeepPartial, DeepReadonly, Flatten, Prev,
    PathValue, ReadablePath, WritablePath, ArrayPath, HasMultipleCallSignatures
} from "../src";
import type { RoomSortModuleState } from "./fixtures/room-sort/state/RoomSortModuleState";

type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false;
type Check<T extends true> = T;
type Player = { gold: number; hp: number };
type Status = { kind: "play"; score: number } | { kind: "won"; reward: number };
declare class Wallet { balance: number; spend(n: number): void }
type Model = {
    readonly id: string;
    readonly user: { lives: number; items: Player[] };
    config: { readonly locked: boolean; scale: number };
    player: Player;
    guest?: Player;
    actors: Player[];
    fixed: readonly Player[];
    pair: [number, string];
    date: Date;
    scores: Map<string, Player>;
    badges: Set<Player>;
    wallet: Wallet;
    status: Status;
    table: Record<string, Player>;
    onWin: (n: number) => void;
    "bad.key": number;
    constructor: string;
};

type Depth = { a: { b: { c: { d: { e: { f: number } } } } } };
type LongTree = { child: LongTree; gold: number };
declare const bounded: DeepReadonly<LongTree, 22>;
bounded.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.gold = 0;
// @ts-expect-error The 22nd level is still protected.
bounded.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.gold = 0;
type Segment22 = "child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.child.gold";
type DepthChecks = [
    Check<Equal<PathValue<DeepPartial<LongTree, {}, 22>, Segment22>, number | undefined>>,
    Check<Equal<PathValue<DeepPartial<LongTree, {}, 21>, Segment22>, number>>,
    Check<Equal<Flatten<LongTree, never, 22>[Segment22], number>>,
    Check<Equal<Extract<Segment22, ReadablePath<LongTree, 21>>, never>>,
    Check<Equal<Prev[22], 21>>, Check<Equal<Prev[100], 99>>,
    Check<Equal<DeepPartial<Player, {}, 0>, Player>>,
    Check<Equal<DeepReadonly<Player, 0>, Player>>,
    Check<Equal<DeepPartial<{ p: Player }, {}, 1>, { p?: Player }>>,
    Check<Equal<DeepReadonly<{ p: Player }, 1>, { readonly p: Player }>>,
    Check<Equal<keyof Flatten<Depth, never, 0>, never>>,
    Check<Equal<keyof Flatten<Depth, never, 3>, "a" | "a.b" | "a.b.c">>,
    Check<Equal<Flatten<Depth, never, 22>["a.b.c.d.e.f"], number>>,
    Check<Equal<Flatten<{ p: Player }, Player>, { p: Player }>>,
    Check<Equal<PathValue<RoomSortModuleState, "roomSort.static.level.pieces.0.cells.1.x">, number>>,
    Check<Equal<PathValue<Model,"actors.123.hp">, number>>,
    Check<Equal<PathValue<Model,"pair.1">, string>>,
    Check<Equal<PathValue<Model,"void">, never>>,
    Check<Equal<Extract<"id" | "user.lives" | "fixed.0" | "date.setTime", WritablePath<Model>>,never>>,
    Check<Equal<Extract<"id" | "user.lives" | "fixed.0", ReadablePath<Model>>, "id" | "user.lives" | "fixed.0">>,
    Check<Equal<ArrayPath<Model>, "actors">>
];

type Handler = { (n: number): string; count: number; meta: Player };
type Overloaded = { (b: boolean): Date; (s: string): number; (n: number): string; count: number };
type FnChecks = [Check<Equal<HasMultipleCallSignatures<Handler>,false>>,
    Check<Equal<HasMultipleCallSignatures<Overloaded>,true>>];
declare const fn: DeepReadonly<Handler>;
declare const overload: DeepReadonly<Overloaded>;
declare const generic: DeepReadonly<<T>(v: T) => T>;
const txt: string = fn(1);
const third: Date = overload(true);
const converted: number = overload("1");
const back: string = overload(1);
const preserved: 5 = generic(5);
// @ts-expect-error Callable properties cannot be assigned.
fn.count++;
// @ts-expect-error Nested fields of a callable are readonly.
fn.meta.hp++;
// @ts-expect-error Overloaded callable properties are readonly too.
overload.count++;

declare const store: StateStorage<Model>;
const state = store.$();
const readId: string = state.id.get();
store.getValue()("user.lives");
state.user.items.at(0).hp.onChange(() => {});
state.fixed.at(0).gold.get();
store.change()("player", { hp: 2 });
store.changePropertyWrapper()("player")("gold", 4);
store.change()("actors.0", {hp: 1});
store.change()("actors.0.gold", 2);
declare const index: number;
store.change()(`actors.${index}.hp`, 1);
store.push()("actors", {hp: 1, gold: 5});
const removed: Player[] = store.splice()("actors",0,1);
const flatRemoved: Player[] = store.splicePrecomputed<Flatten<Model>>()("actors", 0);
state.status.replace({ kind: "won", reward: 2 });
state.guest.replace({ gold: 1, hp: 1 });
state.player.patch({ hp: 3 });
state.scores.patch(new Map([["a", { hp: 1, gold: 3 }]]));
state.badges.set(new Set([{ hp: 1, gold: 3 }]));
state.config.scale.set(10);
const partial: DeepPartial<Model, {recurseIntoArrays: true}>["actors"] = [{ gold: 1 }];
// @ts-expect-error Map values are complete.
state.scores.patch(new Map([["a", {hp: 1}]]));
// @ts-expect-error Set values are complete.
state.badges.patch(new Set([{ hp: 1 }]));
// @ts-expect-error Class methods would be lost.
state.wallet.patch({ balance: 1 });
// @ts-expect-error Use replace to transition between variants.
state.status.patch({ kind: "won" });
// @ts-expect-error The discriminant cannot be changed on its own.
state.status.kind.set("won");
// @ts-expect-error The same constraint applies to a string path.
store.change()("status.kind", "won");
// @ts-expect-error Object initialization requires both properties.
state.guest.patch({ gold: 1 });
// @ts-expect-error Dictionary entries may not exist.
state.table.prop("absent").set({gold: 1});
// @ts-expect-error The array slot might be missing.
state.actors.at(2).patch({ hp: 1 });
// @ts-expect-error Array elements are complete.
state.actors.patch([{ hp: 1 }]);
// @ts-expect-error An explicit undefined cannot erase a required property in exact mode.
state.player.patch({ hp: undefined });
// @ts-expect-error Functions cannot be erased.
state.onWin.set(undefined);
// @ts-expect-error Replacements require the entire value.
store.substitute()("player", { hp: 1 });
// @ts-expect-error Wrong scalar type.
store.change()("player.hp", "wrong");
// @ts-expect-error Wrong value through a computed numeric path.
store.change()(`actors.${index}.hp`, "wrong");
// @ts-expect-error The literal path is invalid.
store.change()("actors.-1.gold", 1);
// @ts-expect-error Negative literal indices are invalid.
state.actors.at(-1);
// @ts-expect-error The tuple has only two entries.
state.pair.at(2);
// @ts-expect-error Array methods are not data.
store.change()("actors.push", () => 0);
// @ts-expect-error Only arrays are splice targets.
store.splice()("player.gold", 1);
// @ts-expect-error Tuples cannot be resized.
store.push()("pair", 1);
// @ts-expect-error Only mutable arrays are splice targets.
store.splice()("fixed", 1);
// @ts-expect-error Precomputed types use the same restrictions.
store.splicePrecomputed<Flatten<Model>>()("player", 0);
// @ts-expect-error Wrong element type in a precomputed write.
store.pushPrecomputed<Flatten<Model>>()("actors", { hp: 1 });
// @ts-expect-error String-key writes respect readonly parents.
store.change()("user.lives", 1);
// @ts-expect-error Proxy writes respect readonly parents.
state.user.lives.set(1);
// @ts-expect-error Cannot remove a readonly branch.
state.user.remove();
// @ts-expect-error Cannot mutate an array under a readonly parent.
state.user.items.splice(0);
// @ts-expect-error Readonly array items are protected.
state.fixed.at(0).gold.set(1);
// @ts-expect-error prop() follows the same rules.
state.prop("id").replace("another");
// @ts-expect-error Cannot patch a readonly field through a parent.
state.config.patch({locked: true});
// @ts-expect-error Nested state patches cannot bypass readonly protection.
const patch: StatePatch<Model> = {config:{locked:true}};
// @ts-expect-error Prevent built-in methods in paths.
store.change()("date.setTime", () => 1);
// @ts-expect-error Dots are separators.
store.getValue()("bad.key");
// @ts-expect-error Reserved property.
store.getValue()("constructor");
declare const manual: StatePath<Model, Model>;
// @ts-expect-error Plain builders also respect readonly branches.
manual.prop("user").prop("lives").set(0);

declare class Token { private brand: string; serial: number }
declare module "../src" {
    interface StateAtomicTypes { token: Token }
}
declare const tokens: StateStorage<{ token: Token; many: Status[]; choice?: Status; guest: Player | null }>;
declare const token: Token;
tokens.$().token.set(token);
// @ts-expect-error Registered classes require whole instances.
tokens.$().token.patch({ serial: 1 });
// @ts-expect-error Registered classes are opaque.
tokens.$().token.serial;
// @ts-expect-error Avoid stale fields on a variant change within an array.
tokens.$().many.at(0).set({ kind: "won", reward: 1 });
// @ts-expect-error Array patches merge entries in place.
tokens.$().many.patch([{ kind: "won", reward: 1 }]);
// @ts-expect-error Nullable data must be initialized with a complete record.
tokens.change()("guest", { gold: 1 });

// @ts-expect-error prop() follows the same index rules as at().
state.actors.prop(-1);
// @ts-expect-error Fractional positions are not list indices.
state.actors.at(1.5);

// @ts-expect-error Legacy precomputed keys also reject negative indices.
store.changePrecomputed<Flatten<Model>>()("actors.-1.gold", 1);
