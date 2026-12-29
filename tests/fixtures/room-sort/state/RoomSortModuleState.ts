// Room Sort state fixture. Preserve nested level data for compiler regression checks.
import { ICellVO, IRoomSortLevelConfigVO } from "../level/IRoomSortLevelConfigVO";

export enum RoomSortLevelPhase {
    PLAYING = "playing",
    WIN = "win",
    LOSE = "lose"
}

export const RoomSortModuleInitialState = {
    roomSort: {
        static: {
            level: null as IRoomSortLevelConfigVO | null,
            stageIndex: 0 as number
        },
        dynamic: {
            phase: RoomSortLevelPhase.PLAYING as RoomSortLevelPhase,
            placements: null as (ICellVO | null)[] | null,
            pinnedRotations: null as number[] | null,
            timeLeftMs: 0 as number,
            timerStarted: false as boolean,
            movesLeft: 0 as number,
            loseReason: "" as string
        }
    }
}
export type RoomSortModuleState = typeof RoomSortModuleInitialState;
