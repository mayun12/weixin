import { SaveData } from "../save/SaveData";
import { CodexService } from "./CodexService";
import { getSession } from "../platform/Session";

/**
 * 图鉴界面控制器：收集进度条 + 已解锁/未解锁字将条目。
 */
export class CodexUIController {
    private save: SaveData;
    constructor() { this.save = getSession().current(); }

    public summary() { return CodexService.progress(this.save); }
    public entries() { return CodexService.entries(this.save); }
}
