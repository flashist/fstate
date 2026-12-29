import { computed, createState } from "../src";

const store = createState({ player: { hp: 5, gold: 4 }, price: 6, items: [{ id: 1 }] });
const state = store.$();
state.player.patch({ gold: 2 });
state.player.set({ hp: 5 });
// @ts-expect-error strict replacements must include hp
state.player.replace({ gold: 2 });
// @ts-expect-error strict replacements include nested required properties
state.items.replace([{}]);
// @ts-expect-error read-only inferred store data
store.getState().items[0].id = 9;
state.player.onChange((player, previous) => {
    if (player && previous) {
        // @ts-expect-error notifications are read-only
        previous.hp = player.hp;
    }
});
// @ts-expect-error price is numeric
state.price.waitUntil("free");
const canBuy = computed([state.player.gold, state.price], (gold, price) => gold >= price);
const ok: boolean = canBuy.get();
// @ts-expect-error computed values have no write API
canBuy.set(ok);
// @ts-expect-error a computed result is a boolean
canBuy.onChange((value: string) => {});
