/* Балообразуване след 7-ми клас (Наредба № 10 от 2016 г., чл. 57–59).
   Чисти функции без DOM, за да могат да се тестват с `node --test`. */

export const MAX_SCORE = 500;

/* Точки за оценка от свидетелството. Оценките там са цели числа. */
export const GRADES = [
    { value: 6, label: "Отличен (6)", points: 50 },
    { value: 5, label: "Много добър (5)", points: 39 },
    { value: 4, label: "Добър (4)", points: 26 },
    { value: 3, label: "Среден (3)", points: 15 }
];

/* Допустимите комбинации от коефициенти за двете НВО (сборът винаги е 4). */
export const WEIGHT_PRESETS = [
    { id: "2-2", bel: 2, math: 2, label: "2 × БЕЛ + 2 × математика" },
    { id: "3-1", bel: 3, math: 1, label: "3 × БЕЛ + 1 × математика" },
    { id: "1-3", bel: 1, math: 3, label: "1 × БЕЛ + 3 × математика" }
];

/* Разлика от минималния бал, под която балът е „близо до минимума“. */
export const EDGE_MARGIN = 10;

export function gradeToPoints(grade) {
    const g = GRADES.find(x => x.value === grade);
    if (!g) throw new RangeError(`Невалидна оценка: ${grade}`);
    return g.points;
}

export function findPreset(bel, math) {
    return WEIGHT_PRESETS.find(p => p.bel === bel && p.math === math) ?? null;
}

/**
 * @param {{bel:number, math:number, grade1:number, grade2:number}} input – НВО (0–100) и две оценки (3–6)
 * @param {{bel:number, math:number}} weights
 */
export function computeScore(input, weights) {
    for (const key of ["bel", "math"]) {
        const v = input[key];
        if (!Number.isFinite(v) || v < 0 || v > 100) throw new RangeError(`НВО ${key} извън 0–100: ${v}`);
    }
    if (!findPreset(weights.bel, weights.math)) {
        throw new RangeError(`Неподдържани коефициенти: ${weights.bel} и ${weights.math}`);
    }
    const nvo = round2(input.bel * weights.bel + input.math * weights.math);
    const certificate = gradeToPoints(input.grade1) + gradeToPoints(input.grade2);
    return { nvo, certificate, total: round2(nvo + certificate) };
}

/* Сравнение с минималния бал на една паралелка. */
export function assessAgainstMinimum(total, min, margin = EDGE_MARGIN) {
    const diff = round2(total - min);
    if (diff >= margin) return { level: "above", diff };
    if (diff < -margin) return { level: "below", diff };
    return { level: "edge", diff };
}

/* Сравнение с диапазона „най-нисък – най-висок минимален бал“ по паралелки на едно училище. */
export function assessAgainstRange(total, min, max, margin = EDGE_MARGIN) {
    if (total >= max + margin) return { level: "above", diff: round2(total - max) };
    if (total < min - margin) return { level: "below", diff: round2(total - min) };
    if (total < min + margin) return { level: "edge", diff: round2(total - min) };
    return { level: "within", diff: round2(total - min) };
}

const numberFormat = new Intl.NumberFormat("bg-BG", { maximumFractionDigits: 2, useGrouping: false });

/* 429.5 → „429,5“ (десетична запетая, както е прието на български). */
export function formatPoints(n) {
    return numberFormat.format(n);
}

export function formatRange({ min, max }) {
    return min === max ? formatPoints(min) : `${formatPoints(min)}–${formatPoints(max)}`;
}

function round2(n) {
    return Math.round(n * 100) / 100;
}
