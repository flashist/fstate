// Room Sort state fixture. Preserve nested level data for compiler regression checks.

export type RoomTypeId =
    "livingRoom" | "bedroom" | "kitchen" | "dining" | "bathroom" |
    "kidsRoom" | "office" | "hall" | "laundry";

export type DoorSide = "up" | "right" | "down" | "left";

export const DoorSides = {
    UP: "up" as DoorSide,
    RIGHT: "right" as DoorSide,
    DOWN: "down" as DoorSide,
    LEFT: "left" as DoorSide
};

export type DiagonalCorner = "tl" | "tr" | "bl" | "br";

export const DIAGONAL_COMPLEMENT: { [corner: string]: DiagonalCorner } = {
    tl: "br", br: "tl", tr: "bl", bl: "tr"
};

export const DIAGONAL_CW: { [corner: string]: DiagonalCorner } = {
    tl: "tr", tr: "br", br: "bl", bl: "tl"
};

export const DIAGONAL_CUT_SIDES: { [corner: string]: DoorSide[] } = {
    tl: ["up", "left"], tr: ["up", "right"], br: ["down", "right"], bl: ["down", "left"]
};

export interface ICellVO {
    x: number;
    y: number;
    diagonal?: string;
}

export interface IPieceDoorVO {
    x: number;
    y: number;
    side: DoorSide;
    arc?: boolean;
    locked?: boolean;
}

export interface IPinnedPieceConfigVO {
    pinX: number;
    pinY: number;
    initialRotation: number;
}

export interface IRailPieceConfigVO {
    axis: string;
    min: number;
    max: number;
    initialOffset: number;
}

export interface IRoomPieceConfigVO {
    room: RoomTypeId;
    cells: ICellVO[];
    doors: IPieceDoorVO[];
    solution: ICellVO;
    pinned?: IPinnedPieceConfigVO;
    rotatable?: number;
    suite?: boolean;
    fixed?: boolean;
    swapGroup?: string;
    rail?: IRailPieceConfigVO;
    decoy?: boolean;
    ghost?: boolean;
}

export interface IRoomSortLevelConfigVO {
    id: string;
    pieces: IRoomPieceConfigVO[];
    timeMs?: number;
    maxMoves?: number;
}
