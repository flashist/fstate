# Deep type migration measurements

These measurements compare local builds immediately before and after the
deep type changes. Both sets of declarations use the same game sources.
The results describe this workload. Compiler instantiations count work
inside the type checker and do not measure application speed.

## TypeScript

| Workload | TypeScript | Before | After |
| --- | --- | ---: | ---: |
| Three string writes | 5.9.2 | 38,475 | 11,698 |
| Three string writes | 7.1.2 | 28,017 | 11,679 |
| Three proxy writes | 5.9.2 | 394 | 1,436 |
| Three proxy writes | 7.1.2 | 394 | 1,443 |
| Room Sort project | 5.9.2 | 434,732 | 154,530 |
| Pixel Dungeon project | 5.9.2 | 75,057 | 54,045 |

Run `npm run build` and `npm run bench:types` in FState. To compare another
build using the same inputs, pass the path to its extracted package directory
with `npm run bench:types -- /path/to/previous/dist`. Set `TSC` to the compiler
executable to compare versions. The isolated fixture keeps the nested Room Sort
level type and the original scalar field types from the audit. Its three writes
cover time remaining, moves remaining and stage index. Proxy checks now include
readonly ancestors and merge restrictions. They still cost less than generating
all string completions.

A temporary variant of string path enumeration using a corrected bounded
`Prev` lookup took 14,881 instantiations on 5.9.2 and 14,862 on 7.1.2.
The selected tuple accumulator removes the table limit from internal recursion.
TypeScript still has its own limits on large unions and nested types.

For the whole projects, run `tsc --noEmit --extendedDiagnostics -p tsconfig.json`
in isolated copies with the matching FState and AppFramework builds installed.
The Room Sort source in both copies includes the restored level and literal types.

## Production JavaScript in bytes

| Entry | Before | After | Gzip before | Gzip after |
| --- | ---: | ---: | ---: | ---: |
| FState fixture | 22,725 | 23,670 | 7,401 | 7,644 |
| AppFramework startup | 579,620 | 580,509 | 176,534 | 176,783 |
| Room Sort | 2,605,559 | 2,606,456 | 549,589 | 549,829 |
| Pixel Dungeon | 7,143,222 | 7,144,232 | 1,353,619 | 1,353,863 |

The first two entries use `npm run size` in FExamples with sibling builds.
The games use their production Webpack configurations for Yandex Games
with Russian locale. Each emitted one JavaScript bundle in memory. The
measurement skipped asset copying and disk output and ran type checking
separately. Gzip used level 9. The additional JavaScript includes runtime
checks for missing records, instance replacements and list positions.
