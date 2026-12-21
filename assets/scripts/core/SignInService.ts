import { SaveData } from "../save/SaveData";
import { getSession } from "../platform/Session";

/** 签到奖励配置：按周内第几天发放（7 天循环） */
export interface SignInReward { day: number; gold: number; soul?: number; stamina?: number; fragment?: string }

export const SIGN_IN_REWARDS: SignInReward[] = [
    { day: 1, gold: 100 },
    { day: 2, gold: 120, stamina: 5 },
    { day: 3, soul: 10 },
    { day: 4, gold: 160 },
    { day: 5, fragment: "hero_liu", stamina: 5 },
    { day: 6, soul: 20 },
    { day: 7, gold: 300, soul: 10 },
];

interface SignInState { lastDate: string; consecutive: number; claimedDays: number[] }

/**
 * 签到服务：按自然日判定，每日可领一次；连续天数与本周已领天数记录在存档。
 * 正式环境签到领奖由服务端发奖，防止本地改日期。
 */
export class SignInService {

    private static state(save: SaveData): SignInState {
        return (save as any).signIn ?? { lastDate: "", consecutive: 0, claimedDays: [] };
    }

    /** 今日是否已签到 */
    static signedToday(save: SaveData): boolean {
        const s = this.state(save);
        return s.lastDate === this.today();
    }

    /** 领取今日签到奖励 */
    static claim(save: SaveData): { ok: boolean; reason?: string; reward?: SignInReward } {
        if (this.signedToday(save)) return { ok: false, reason: "今日已签到" };

        const s = this.state(save);
        const yesterday = this.offsetDay(-1);
        s.consecutive = s.lastDate === yesterday ? s.consecutive + 1 : 1;

        // 本周第几天（循环到 7 天奖励）
        const rewardIdx = (s.consecutive - 1) % SIGN_IN_REWARDS.length;
        const reward = SIGN_IN_REWARDS[rewardIdx];

        save.user.gold += reward.gold;
        if (reward.soul) save.user.soul += reward.soul;
        if (reward.stamina) save.user.stamina += reward.stamina;
        if (reward.fragment) {
            const hero = save.heroes.find((h) => h.heroId === reward.fragment);
            if (hero) hero.frag += 10;
        }

        s.lastDate = this.today();
        s.claimedDays.push(reward.day);
        (save as any).signIn = s;
        getSession().markDirty();
        return { ok: true, reward };
    }

    /** 下一奖励预览 */
    static nextReward(save: SaveData): SignInReward {
        const s = this.state(save);
        const idx = (s.consecutive) % SIGN_IN_REWARDS.length;
        return SIGN_IN_REWARDS[idx];
    }

    private static today(): string { return this.dateStr(0); }
    private static offsetDay(n: number): string { return this.dateStr(n); }
    private static dateStr(n: number): string {
        const d = new Date(Date.now() + n * 86400000);
        return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    }
}
