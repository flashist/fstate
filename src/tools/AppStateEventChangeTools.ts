export class AppStateEventChangeTools {
    static getChangeEvent(path: string | number | symbol): string {
        return `appStateChange:${path.toString()}`;
    }
}
