import { BattleResult } from "./BattleResult";

/**
 * 结算界面控制器：胜负标题、星级、剩余血量、奖励展示与按钮回调。
 * 预制体绑定：胜利/失败两套弹窗，按钮接“再来一局 / 返回主城”。
 */
export class SettleUIController {
    private result: BattleResult;

    constructor(result: BattleResult) { this.result = result; }

    public get victory() { return this.result.victory; }
    public get stars() { return this.result.stars; }

    public summary() {
        return {
            victory: this.result.victory,
            stars: this.result.stars,
            wallHpRate: Math.round(this.result.wallHpRate * 100),
            wave: `${this.result.wavesCleared}/${this.result.totalWaves}`,
            remainingHeroes: this.result.remainingHeroes,
            totalHeroes: this.result.totalHeroes,
        };
    }

    /** 星级展示数组（1–3 星点亮状态） */
    public starList(): boolean[] {
        return [1, 2, 3].map((s) => s <= this.result.stars);
    }
}
