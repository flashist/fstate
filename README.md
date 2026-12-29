# @flashist/fstate

FState stores application data and lets callers read, write and observe specific paths.
It depends on FCore and works without a renderer, service locator or browser.

```ts
import { createState, computed } from "@flashist/fstate";

const store = createState({ player: { hp: 10, gold: 5 }, price: 10 });
const { player, price } = store.$();
const canBuy = computed([player.gold, price], (gold, cost) => gold >= cost);
const subscription = canBuy.onChange((enabled, previous) => {
    console.log({ enabled, previous });
});

store.batch(() => {
    player.patch({ gold: 9 });
    price.set(8);
});
console.log(canBuy.get()); // true
subscription.dispose();
store.destruction();
```

## Reads and writes

Start with a plain object. Keep a path for future reads. A value returned by
`.get()` or `store.getState()` is deeply read-only in TypeScript and can be
live until its parent is replaced. Reads do not freeze the stored data.
`getMutableState()` deliberately bypasses notification tracking.

- Use `.patch(partial)` or `store.change()("player", partial)` on an existing
  record. They merge nested records and arrays by index. A shorter array
  keeps the remaining elements. A missing record at the target path throws.
- Use `.replace(value)` or `store.substitute()("player", value)` to initialize
  a record, switch a discriminated union variant or replace a list. Both
  require complete values. Legacy `.set()` retains merge and initialization
  behavior. After deleting a required field, restore it with `.replace()`.
- `.remove()` deletes a property. Use `.splice(start, count?)` to remove list
  entries without leaving holes. Typed push and splice calls require a mutable,
  resizable list. Use `.push(item)` to append. Direct index writes beyond the
  end throw. A string-key change can patch a record at an existing index.
- Use `.prop("patch")` for keys that collide with method names. Dots separate
  path segments. Empty segments, constructor, prototype and __proto__ are reserved.
- Initialization and insertion copy plain objects and arrays, including nested
  plain data. FCore preserves shared references within a copied graph and the
  identity of functions and class instances such as Date and Map. Treat such
  instances as opaque. Replace them to notify observers. Use separate data for
  independently writable paths because notifications follow the written path.

## Type contracts and migration

Prefer `store.$()` for incremental access. An explicit `store.$<PlayerState>()`
describes the caller's view of the store. The store trusts this type argument.
`ReadablePath<T>` includes readonly branches. `WritablePath<T>` excludes them,
including their descendants. `ArrayPath<T>` and `PushPath<T>` narrow list
operations. `PathValue<T, "player.gold">` resolves one path without building
a map of sibling values. `Flatten<T, O, D>` remains available for precomputed
writable keys, with `O` marking additional leaf types.

Depth counts property segments, including array indices. Zero leaves the input
unchanged for `DeepReadonly` and `DeepPartial` and produces no paths. The defaults
are unbounded lazy reads, ten levels of partial data and five path segments.
Earlier versions exposed five segments at the default setting of three.
An explicit depth of three now gives exactly three segments. For very deep
or branching data, prefer the proxy to generating all possible strings.

Use `DeepPartial` for fixtures or defaults. Use `StatePatch` for state merges.
Supply complete array elements, optional records, dictionary entries and
collection values. Replace a union as a whole so the previous variant's
fields disappear. Use strict null checks and enable `exactOptionalPropertyTypes`
to reject explicit `undefined` for required fields in partial writes. The
contract suite also runs with `noUncheckedIndexedAccess`. Validate external
input separately. Dynamic *ByPath methods have no schema at runtime.

Classes with methods require complete instances. To treat a custom class as
a leaf in both the path and patch APIs, augment the public module. A private
field can distinguish an instance from a structurally identical record.

```ts
import "@flashist/fstate";
class Token {
    private readonly brand = "token";
    constructor(public serial: number) {}
}
declare module "@flashist/fstate" {
    interface StateAtomicTypes { token: Token }
}
```

A plain patch over a live class instance throws before any sibling fields
change. Methods on live instances such as `Date.setTime()` can still mutate
state silently. Prefer timestamps and plain records. Functions without data
properties retain their original signatures. For functions with properties,
readonly reads reconstruct up to four overloads. Keep complex generic handlers
separate from mutable metadata to preserve generic inference.

## Subscriptions and lifetime

`.onWrite(fn)` observes writes, including equal values. `.onChange(fn)` compares
plain data structurally and uses identity for opaque objects. Both return a
subscription with an idempotent `.dispose()`. Callbacks receive the new and old
values, with snapshots for plain data and `undefined` for missing paths.
A direct read through a missing intermediate parent still throws.
Legacy `appStateChange:` events retain write semantics.

Replacing or deleting a branch invalidates subscribed descendants that disappear.
List operations check subscribed positions, nested fields and length. A shift can
count as a write even when the next value equals the old one. Prefer subscribing
to the smallest relevant path to limit snapshot and comparison work.

`computed([a, b], project)` takes paths or other computed values from one store.
Use a synchronous, pure projection. Direct reads evaluate on demand. Subscribers
share the projection during delivery. The last disposal releases the dependencies.

`batch(fn)` is synchronous and nestable. Changes are immediately readable. On
exit, each affected path fires once and change listeners compare the first and
final values. Throwing flushes pending notifications without undoing writes.
Writes inside a listener queue another delivery. Keep feedback loops bounded.
Listener exceptions and rejected callback promises go to `console.error`
without interrupting other listeners. Pre-change hooks can still reject a write.

```ts
const controller = new AbortController();
const ready = player.gold.waitUntil(gold => (gold ?? 0) >= 10, {
    timeoutMs: 5000,
    signal: controller.signal
});
player.gold.set(10);
await ready;
```

Waits check the current value first and then observe changes. A literal value
uses the same equality check. Abort, timeout, predicate errors and store
destruction reject the promise and release the subscription and timer.
Call `store.destruction()` when the store's lifetime ends.

## Build and verify

Use Node 22.12+ or 24 and npm. Run these commands from the FState directory.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run bench:types
npm run test:smoke
npm pack ./dist --dry-run
```

The release artifact is `dist`. Browser bundlers use ESM and share the app's
FCore dependency. The native Node entry bundles the required FCore code to
resolve its extensionless imports. The source package is private to prevent
accidental publication of the development tree.

The benchmark checks the same three Room Sort writes via strings and proxies
against the built declarations. It reports compiler instantiations with the
game's null checking setting. Compare results within a compiler version.
To check another installed TypeScript version, run the following from FState.

```sh
../../room-sort/node_modules/.bin/tsc -p tests/tsconfig.json
TSC=../../room-sort/node_modules/.bin/tsc npm run bench:types
```
