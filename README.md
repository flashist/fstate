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

- `.patch(partial)` and the existing `.set(partial)` recursively merge objects
  and arrays by index. A shorter patch keeps the tail of an array.
- `.replace(completeValue)` requires all mandatory fields at compile time and
  replaces the entire value. The legacy string-key `substitute` still accepts
  partial data. Validate untyped external input before writing.
- `.remove()` deletes a property. For lists use `.at(i)`, `.push(...items)`
  and `.splice(start, deleteCount?)`. Splicing shifts the remaining elements.
- Use `.prop("patch")` for keys that collide with method names. Dots separate
  path segments. Empty segments, constructor, prototype and __proto__ are reserved.
- Initialization and insertion copy plain objects and arrays, including nested
  plain data. FCore preserves shared references within a copied graph and the
  identity of functions and class instances such as Date and Map. Treat such
  instances as opaque. Replace them to notify observers. Use separate data for
  independently writable paths because notifications follow the written path.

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
npm run test:smoke
npm pack ./dist --dry-run
```

The release artifact is `dist`. Browser bundlers use ESM and share the app's
FCore dependency. The native Node entry bundles the required FCore code to
resolve its extensionless imports. The source package is private to prevent
accidental publication of the development tree.
