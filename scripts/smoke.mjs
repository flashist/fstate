import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

// Resolve the built package by its public name through Node's package self-reference.
const require = createRequire(new URL('../dist/package.json', import.meta.url));
const { computed, createState } = await import(pathToFileURL(require.resolve('@flashist/fstate')));
const store = createState({ player: { gold: 5 }, price: 10 });
const { player, price } = store.$();
const canBuy = computed([player.gold, price], (gold, cost) => gold >= cost);
const changes = [];
const sub = canBuy.onChange((next, previous) => changes.push([previous, next]));
store.batch(() => {
    player.gold.set(10);
    price.set(9);
});
assert.deepEqual(changes, [[false, true]]);
sub.dispose();
store.destruction();
console.log('PASS standalone FState package in Node');
