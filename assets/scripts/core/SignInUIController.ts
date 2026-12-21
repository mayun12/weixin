import { SaveData } from "../save/SaveData";
import { SignInService, SIGN_IN_REWARDS } from "./SignInService";
import { getSession } from "../platform/Session";
import { getRemote } from "../platform/RemoteService";
import { sound } from "./SoundManager";

/**
 * 签到界面控制器：7 天奖励格子、今日状态、领取按钮与下一奖励高亮。
 */
export class SignInUIController {
    private save: SaveData;
    constructor() { this.save = getSession().current(); }

    /** 签到格子状态（含奖励与是否已领/今日） */
    public grid() {
        const signedToday = SignInService.signedToday(this.save);
        return SIGN_IN_REWARDS.map((r, i) => ({
            day: r.day,
            reward: r,
            index: i,
            claimed: i < this.consecutiveDays() - (signedToday ? 1 : 0),
            isToday: i === (this.consecutiveDays() - 1 + (signedToday ? 1 : 0)) % SIGN_IN_REWARDS.length,
        }));
    }

    /** 在线走服务端签到，离线回退本地 */
    public async claim() {
        const res = await getRemote().signIn();
        if (res.ok) { sound.play("reward"); this.save = getSession().current(); return { ok: true, reward: res.reward }; }
        if (res.reason === "离线模式") {
            const local = SignInService.claim(this.save);
            if (local.ok) sound.play("reward");
            return local;
        }
        return { ok: false, reason: res.reason };
    }
    public get alreadySigned() { return SignInService.signedToday(this.save); }

    private consecutiveDays(): number {
        return (this.save as any).signIn?.consecutive ?? 0;
    }
}
