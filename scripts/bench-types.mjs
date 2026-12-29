import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { execFileSync } from 'node:child_process';

// Measure consumer code against built declarations. Keep compiler versions separate.
const dir = mkdtempSync(resolve('tests', '.types-'));
const tsc = resolve(process.env.TSC ?? 'node_modules/.bin/tsc');
const lib = relative(dir, resolve(process.argv[2] ?? 'dist', 'index')).replaceAll('\\', '/');
const settings = ['--noEmit', '--strict', '--strictNullChecks', 'false', '--skipLibCheck',
    '--target', 'es2020', '--module', 'esnext', '--moduleResolution', 'bundler', '--extendedDiagnostics'];
const header = `
import type { StateStorage } from "${lib}";
import type { RoomSortModuleState } from "../fixtures/room-sort/state/RoomSortModuleState";
declare const store: StateStorage<RoomSortModuleState>;`;
const cases = {
    string: `const change = store.change();
        change("roomSort.dynamic.timeLeftMs", 5);
        change("roomSort.dynamic.movesLeft", 10);
        change("roomSort.static.stageIndex", 1);`,
    proxy: `const state = store.$();
        state.roomSort.dynamic.timeLeftMs.set(5);
        state.roomSort.dynamic.movesLeft.set(10);
        state.roomSort.static.stageIndex.set(1);`
};
try {
    const version = execFileSync(tsc, ['--version'], {encoding:'utf8'}).trim();
    console.log(version);
    if (parseInt(version.split(' ')[1]) >= 6) settings.push('--ignoreConfig');
    for (const [name, code] of Object.entries(cases)) {
        const file = resolve(dir, name + '.ts');
        writeFileSync(file, header + '\n' + code);
        const text = execFileSync(tsc, [...settings, file], {cwd: dir, encoding:'utf8'});
        const match = text.match(/^Instantiations:\s+(\d+)/m);
        if (!match) throw new Error(text);
        console.log(name, match[1], 'type instantiations');
    }
} finally {
    rmSync(dir, {recursive: true, force: true});
}
