/**
 * 伤害公式（MVP 减法防御模型，对应数值文档 5.1）
 * 基础伤害 = 攻击 × 技能倍率 − 护甲（不低于保底）
 * 暴击最终伤害 = 基础伤害 ×（1 + 暴击伤害）
 * 溅射目标按溅射比例衰减
 */

export interface DamageInput {
    atk: number;
    skillMul: number;      // 技能倍率，1.0 为普通攻击
    armor: number;
    critRate: number;      // 0–1
    critDmg: number;       // 暴击伤害加成，1.5 表示 +150%
    splashRate?: number;   // 溅射衰减比例，主目标不传
}

export interface DamageResult {
    damage: number;
    isCrit: boolean;
}

export function calcDamage(input: DamageInput): DamageResult {
    const MIN_RATE = 0.1; // 保底造成 10% 基础攻击
    let base = input.atk * input.skillMul - input.armor;
    const floor = input.atk * MIN_RATE;
    if (base < floor) base = floor;

    const isCrit = Math.random() < input.critRate;
    let dmg = base;
    if (isCrit) dmg = base * (1 + input.critDmg);
    if (input.splashRate !== undefined) dmg *= input.splashRate;

    // 区间浮动 ±5%
    dmg *= 1 + (Math.random() * 0.1 - 0.05);
    return { damage: Math.max(1, Math.round(dmg)), isCrit };
}
