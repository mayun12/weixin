import { ArchiveStore } from "./ArchiveStore";
import { PlayerArchive } from "./types";

/** 服务端签到奖励（与客户端 SIGN_IN_REWARDS 对齐，服务端留存权威配置） */
const REWARDS = [
    { day: 1, gold: 100 },
    { day: 2, gold: 120, stamina: 5 },
    { day: 3, soul: 10 },
    { day: 4, gold: 160 },
    { day: 5, fragment: "hero_liu", stamina: 5 },
    { day: 6, soul: 20 },
    { day: 7, gold: 300, soul: 10 },
];

interface SignInState { lastDate: string; consecutive: number }

/**
 * 服务端签到：日期与领奖在服务端判定，防本地改日期重复领取。
 */
export class SignInService {

    static signToday(archive: PlayerArchive): boolean {
        const s = this.state(archive);
        return s.lastDate === this.today();
    }

    static claim(archive: PlayerArchive): { ok: boolean; message: string; reward?: unknown } {
        if (this.signToday(archive)) return { ok: false, message: "今日已签到" };

        const s = this.state(archive);
        s.consecutive = s.lastDate === this.yesterday() ? s.consecutive + 1 : 1;
        const reward = REWARDS[(s.consecutive - 1) % REWARDS.length];

        archive.user.gold += reward.gold ?? 0;
        if (reward.soul) archive.user.soul += reward.soul;
        if (reward.stamina) archive.user.stamina = Math.min(30, archive.user.stamina + reward.stamina);
        if (reward.fragment) {
            const hero = archive.heroes.find((h) => h.heroId === reward.fragment);
            if (hero) hero.frag += 10;
        }

        s.lastDate = this.today();
        (archive as any).signIn = s;
        ArchiveStore.save(archive);
        return { ok: true, message: "ok", reward };
    }

    private static state(archive: PlayerArchive): SignInState {
        return (archive as any).signIn ?? { lastDate: "", consecutive: 0 };
    }

    private static today(): string { return this.str(0); }
    private static yesterday(): string { return this.str(-1); }
    private static str(n: number): string {
        const d = new Date(Date.now() + n * 86400000);
        return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    }
}
