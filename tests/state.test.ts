import { afterEach, describe, expect, it, vi } from "vitest";
import { computed, createState } from "../src";

const setup = () => createState({
    player: { gold: 5, hp: 10 }, price: 10, items: [{ id: 1 }, { id: 2 }]
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("affected paths", () => {
    it("invalidates omitted descendants on replacement and removal, then follows re-creation", () => {
        const store = setup();
        const state = store.$();
        const changes = vi.fn();
        const events = vi.fn();
        state.player.hp.onChange(changes);
        store.addEventListener("appStateChange:player.hp", events);
        state.player.patch({ gold: 2 });
        expect(events).not.toHaveBeenCalled();
        store.substituteByPath("player", { gold: 4 });
        state.player.replace({ hp: 20, gold: 2 });
        state.player.remove();
        state.player.set({ hp: 1, gold: 0 });
        expect(changes.mock.calls).toEqual([[undefined, 10], [20, undefined], [undefined, 20], [1, undefined]]);
        expect(events).toHaveBeenCalledTimes(4);
    });

    it("reports only affected array positions and length, including nested properties", () => {
        const store = setup();
        const { items } = store.$();
        const paths = ["items.0.id", "items.1", "items.1.id", "items.2.id", "items.10", "items.length"];
        const events: string[] = [];
        for (const path of paths) store.addEventListener("appStateChange:" + path, () => events.push(path));
        const changes = vi.fn();
        items.at(1).id.onChange(changes);
        items.push({ id: 3 });
        expect(events.splice(0)).toEqual(["items.2.id", "items.length"]);
        expect(items.splice(-2, 1)).toEqual([{ id: 2 }]);
        expect(events.splice(0)).toEqual(["items.1", "items.1.id", "items.2.id", "items.length"]);
        expect(changes.mock.calls).toEqual([[3, 2]]);
        items.splice(0, 0);
        expect(events).toEqual([]);
        items.at(2).set({ id: 4 });
        expect(events).toContain("items.length");
        items.replace([]);
        expect(changes).toHaveBeenLastCalledWith(undefined, 3);
    });

    it("distinguishes structural writes with equal values from actual changes", () => {
        const items = createState({ items: [{ id: 2 }, { id: 2 }] }).$().items;
        const writes = vi.fn(), changes = vi.fn();
        items.at(0).id.onWrite(writes);
        items.at(0).id.onChange(changes);
        items.splice(0, 1);
        expect(writes).toHaveBeenCalledWith(2, 2);
        expect(changes).not.toHaveBeenCalled();
    });

    it("owns plain inputs through initialization, push, patch and replace, retaining class identity", () => {
        class Token {}
        const token = new Token();
        const data = { id: 3, nested: { level: 2 }, token };
        const state = createState({ items: [data], a: data, b: data }).$();
        state.items.push(data);
        state.a.patch(data);
        state.b.replace(data);
        data.nested.level = 10;
        for (const entry of [...state.items.get(), state.a.get(), state.b.get()]) {
            expect(entry.nested.level).toBe(2);
            expect(entry.token).toBe(token);
        }
    });

    it("preserves patch-by-index, explicit replacement and snapshots for in-place writes", () => {
        const state = setup().$();
        const calls = vi.fn();
        state.items.onChange(calls);
        state.items.patch([{ id: 4 }]);
        state.items.replace([{ id: 4 }]);
        state.items.at(0).id.set(9);
        expect(calls.mock.calls[0]).toEqual([[{ id: 4 }, { id: 2 }], [{ id: 1 }, { id: 2 }]]);
        expect(calls.mock.calls[1]).toEqual([[{ id: 4 }], [{ id: 4 }, { id: 2 }]]);
    });
});

describe("synchronous delivery", () => {
    it("keeps legacy and typed listeners running after individual failures", () => {
        const store = setup();
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const gold = store.$().player.gold;
        const fail = () => { throw new Error("listener"); };
        const ok = vi.fn();
        store.addEventListener("appStateChange:player", fail);
        store.addEventListener("appStateChange:player", ok);
        gold.onChange(fail);
        const sub = gold.onChange(ok);
        gold.set(7);
        expect(error).toHaveBeenCalledTimes(2);
        expect(ok).toHaveBeenCalledTimes(2);
        store.removeEventListener("appStateChange:player", fail);
        store.removeEventListener("appStateChange:player", ok);
        sub.dispose();
        sub.dispose();
        gold.set(8);
        expect(error).toHaveBeenCalledTimes(3);
        expect(ok).toHaveBeenCalledTimes(2);
    });

    it("reports rejected listener promises without interrupting other subscribers", async () => {
        const gold = setup().$().player.gold;
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        const next = vi.fn();
        gold.onChange(async () => { throw Error("async"); });
        gold.onChange(next);
        gold.set(8);
        await Promise.resolve();
        expect(next).toHaveBeenCalledWith(8, 5);
        expect(error).toHaveBeenCalledTimes(1);
    });

    it("deduplicates writes and drops net zero changes even on exceptional batch exit", () => {
        const store = setup();
        const { player } = store.$();
        const write = vi.fn(), change = vi.fn();
        player.gold.onWrite(write);
        player.gold.onChange(change);
        expect(() => store.batch(() => {
            player.gold.set(2);
            store.batch(() => player.gold.set(5));
            expect(write).not.toHaveBeenCalled();
            throw Error("stop");
        })).toThrow("stop");
        expect(write.mock.calls).toEqual([[5, 5]]);
        expect(change).not.toHaveBeenCalled();
        player.gold.set(6);
        expect(change.mock.calls).toEqual([[6, 5]]);
    });

    it("captures final values before callbacks and queues reentrant writes", () => {
        const gold = setup().$().player.gold;
        const changes = vi.fn();
        gold.onChange(value => { if (value === 6) { gold.set(7); gold.set(8); } });
        gold.onChange(changes);
        gold.set(6);
        expect(changes.mock.calls).toEqual([[6, 5], [7, 6], [8, 7]]);
    });

    it("computes once per wave for a shared dependency graph and detaches on disposal", () => {
        const store = setup();
        const { player, price } = store.$();
        const calculate = vi.fn((gold: number, price: number) => gold >= price);
        const canBuy = computed([player.gold, price], calculate);
        const label = computed([canBuy], ok => ok ? "buy" : "wait");
        expect(calculate).not.toHaveBeenCalled();
        const a = vi.fn(), b = vi.fn();
        const sub = canBuy.onChange(a);
        const nested = label.onChange(b);
        calculate.mockClear();
        store.batch(() => { player.gold.set(8); price.set(6); player.hp.set(8); });
        expect(calculate).toHaveBeenCalledTimes(1);
        expect(a.mock.calls).toEqual([[true, false]]);
        expect(b.mock.calls).toEqual([["buy", "wait"]]);
        player.gold.set(12);
        expect(a).toHaveBeenCalledTimes(1);
        expect(calculate).toHaveBeenCalledTimes(2);
        sub.dispose();
        nested.dispose();
        price.set(20);
        expect(calculate).toHaveBeenCalledTimes(2);
        expect(label.get()).toBe("wait");
        expect(() => computed([price, setup().$().price], a => a)).toThrow(/share a store/);
    });
});

describe("waiting", () => {
    it("checks now, resolves on a match and unregisters", async () => {
        const gold = setup().$().player.gold;
        await expect(gold.waitUntil(5)).resolves.toBe(5);
        const check = vi.fn((value?: number) => (value ?? 0) >= 10);
        const wait = gold.waitUntil(check);
        gold.set(11);
        gold.set(12);
        await expect(wait).resolves.toBe(11);
        expect(check).toHaveBeenCalledTimes(2);
    });

    it("cleans up on abort, timeout, predicate failure and store destruction", async () => {
        vi.useFakeTimers();
        const store = setup();
        const gold = store.$().player.gold;
        const controller = new AbortController();
        const aborted = gold.waitUntil(6, { signal: controller.signal, timeoutMs: 100 });
        controller.abort();
        await expect(aborted).rejects.toMatchObject({ name: "AbortError" });
        await expect(gold.waitUntil(5, { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
        const timed = gold.waitUntil(6, { timeoutMs: 100 });
        vi.advanceTimersByTime(100);
        await expect(timed).rejects.toMatchObject({ name: "TimeoutError" });
        const failed = gold.waitUntil(value => { if (value === 8) throw Error("predicate"); return false; });
        gold.set(8);
        await expect(failed).rejects.toThrow("predicate");
        const waiting = gold.waitUntil(9, { timeoutMs: 100 });
        store.destruction();
        await expect(waiting).rejects.toThrow("disposed");
        expect(vi.getTimerCount()).toBe(0);
        expect(() => gold.onChange(() => {})).toThrow("disposed");
    });
});

describe("safe patch boundaries", () => {
    it("rejects partial re-creation after removal and allows explicit initialization", () => {
        const store = setup();
        const { player } = store.$();
        player.remove();
        const calls = vi.fn();
        player.onWrite(calls);
        expect(() => player.patch({ hp: 1 })).toThrow(/missing record/);
        expect(() => store.change()("player", { gold: 2 })).toThrow(/missing record/);
        expect(player.get()).toBeUndefined();
        expect(calls).not.toHaveBeenCalled();
        player.replace({ gold: 5, hp: 1 });
        player.patch({ hp: 2 });
        expect(player.get()).toEqual({ gold: 5, hp: 2 });
        expect(calls).toHaveBeenCalledTimes(2);
    });

    it("merges existing list entries and rejects holes or invalid dynamic indices before dispatch", () => {
        const store = createState({ actors: [{ hp: 3, gold: 1 }] });
        const { actors } = store.$();
        const writes = vi.fn();
        actors.onWrite(writes);
        for (const index of [-1, 0.5, NaN, 4]) {
            expect(() => actors.at(index).replace({ hp: 2, gold: 1 })).toThrow(RangeError);
        }
        expect(() => store.change()("actors.1", { hp: 1 })).toThrow(/missing record/);
        expect(actors.get()).toEqual([{ hp: 3, gold: 1 }]);
        expect(writes).not.toHaveBeenCalled();
        store.change()("actors.0", { hp: 4 });
        actors.at(1).replace({ hp: 5, gold: 3 });
        expect(store.splice()("actors", 0, 1)).toEqual([{ hp: 4, gold: 1 }]);
        expect(actors.get()).toEqual([{ hp: 5, gold: 3 }]);
    });

    it("rejects a plain patch over an instance before changing any sibling", () => {
        class Wallet {
            constructor(public gold: number) {}
            spend() { this.gold--; }
        }
        const wallet = new Wallet(5);
        const store = createState({ player: { hp: 2, wallet, scores: new Map(), tags: new Set() } });
        const { player } = store.$();
        const writes = vi.fn();
        player.onWrite(writes);
        for (const key of ["wallet", "scores", "tags"]) {
            expect(() => store.changeByPath("player", { hp: 0, [key]: {} })).toThrow(/complete instance/);
        }
        expect(player.hp.get()).toBe(2);
        expect(player.wallet.get()).toBe(wallet);
        expect(writes).not.toHaveBeenCalled();
        const next = new Wallet(10);
        player.wallet.patch(next);
        expect(player.wallet.get()).toBe(next);
        expect(writes).toHaveBeenCalledTimes(1);
    });

    it("replaces a union as one value, discarding the previous variant's fields", () => {
        type Status = { kind: "play"; score: number } | { kind: "won"; reward: number };
        const store = createState<{ status: Status }>({ status: { kind: "play", score: 2 } });
        store.substitute()("status", { kind: "won", reward: 1 });
        expect(store.$().status.get()).toEqual({ kind: "won", reward: 1 });
    });
});
