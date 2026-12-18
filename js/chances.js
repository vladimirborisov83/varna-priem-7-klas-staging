/* „Къде да кандидатствам?“: балът на ученика за всяка паралелка по нейната формула
   и сравнение с минималния бал. Чисти функции без DOM, за да се тестват с `node --test`. */

import { computeScore, EDGE_MARGIN, assessAgainstMinimum, assessAgainstRange } from "./calc.js?v=cc63d3c";

/* Предметите от свидетелството, които паралелките ползват. `aliases` – други имена
   в данните за същия предмет (в 7-ми клас ИТ се изучава като КМИТ). */
export const DIPLOMA_SUBJECTS = [
    { id: "bel", name: "Български език и литература" },
    { id: "math", name: "Математика" },
    { id: "fl", name: "Чужд език" },
    { id: "it", name: "Компютърно моделиране и информационни технологии", aliases: ["Информационни технологии"] },
    { id: "hist", name: "История и цивилизации" },
    { id: "geo", name: "География и икономика" },
    { id: "bio", name: "Биология и здравно образование" },
    { id: "chem", name: "Химия и опазване на околната среда" },
    { id: "phys", name: "Физика и астрономия" },
    { id: "art", name: "Изобразително изкуство" },
    { id: "music", name: "Музика" },
    { id: "tech", name: "Технологии и предприемачество" },
    { id: "pe", name: "Физическо възпитание и спорт" }
];

const SUBJECT_BY_NAME = new Map(DIPLOMA_SUBJECTS.flatMap(s => [s.name, ...(s.aliases ?? [])].map(n => [n, s])));

export function subjectFor(name) {
    return SUBJECT_BY_NAME.get(name) ?? null;
}

/* Код на паралелка без водещите нули: справките до 2025 г. пишат „2114“, а 2026 г. – „02114“. */
const plainCode = code => String(code ?? "").replace(/^0+/, "");

/**
 * Минималните балове на същата паралелка (по код) в предходните години.
 * Повечето професионални паралелки са с нови кодове от 2026 г. и нямат съвпадение.
 */
export function classHistory(school, cls) {
    const code = plainCode(cls.code);
    if (!code) return [];
    return school.history.flatMap(h => {
        const old = h.classes.find(c => plainCode(c.code) === code);
        return old ? [{ year: h.year, minScore: old.minScore }] : [];
    });
}

/**
 * Оценка на шанса за една паралелка.
 * @param {{bel:number, math:number, grades: Record<string, number>}} input – НВО (0–100) и оценки по id на предмета
 * level: above | edge | below | aptitude (изпит) | missing (няма оценка по нужен предмет) | unknown (няма формула)
 */
export function assessClass(school, cls, input, margin = EDGE_MARGIN) {
    const history = classHistory(school, cls);
    const base = { school, cls, history };
    if (cls.aptitudeExam) return { ...base, level: "aptitude" };
    if (!cls.weights || cls.certificateSubjects.length !== 2) return { ...base, level: "unknown" };

    const subjects = cls.certificateSubjects.map(subjectFor);
    const missing = cls.certificateSubjects.filter((name, i) => !subjects[i] || !input.grades[subjects[i].id]);
    if (missing.length) return { ...base, level: "missing", missing };

    const [g1, g2] = subjects.map(s => input.grades[s.id]);
    const score = computeScore({ bel: input.bel, math: input.math, grade1: g1, grade2: g2 }, cls.weights);
    const diff = round2(score.total - cls.minScore);
    let level = diff >= margin ? "above" : diff < -margin ? "below" : "edge";

    // Над минимума за последната година, но в някоя от предходните е бил по-висок от бала (с отстъпа) – по-скоро „близо“.
    const harderYears = history.filter(h => score.total < h.minScore + margin).map(h => h.year);
    if (level === "above" && harderYears.length) level = "edge";
    return { ...base, level, score, diff, harderYears };
}

/**
 * Сравнение на един бал с минималните балове от предходните години (най-новата година първа).
 * С паралелка: същата паралелка по код; без: диапазонът „най-нисък – най-висок минимум“ на училището.
 * Редовете: { year, min, max, level, diff }, level – above | edge | below | within.
 */
export function compareWithHistory(school, cls, total, margin = EDGE_MARGIN) {
    if (cls) {
        return classHistory(school, cls).map(({ year, minScore }) =>
            ({ year, min: minScore, max: minScore, ...assessAgainstMinimum(total, minScore, margin) }));
    }
    return school.history.filter(h => h.minScores).map(h =>
        ({ year: h.year, min: h.minScores.min, max: h.minScores.max, ...assessAgainstRange(total, h.minScores.min, h.minScores.max, margin) }));
}

const ORDER = { above: 0, edge: 1, below: 2, missing: 3, unknown: 4, aptitude: 5 };

/**
 * Всички паралелки по ниво. „Над“ – от най-високия минимален бал надолу (най-силните паралелки,
 * в които балът стига, са отгоре); „близо“ и „под“ – от най-малката липса; после останалите.
 */
export function assessAll(schools, input, margin = EDGE_MARGIN) {
    const rows = schools.flatMap(s => s.classes.map(c => assessClass(s, c, input, margin)));
    const within = (a, b) => a.level === "above" ? b.cls.minScore - a.cls.minScore
        : (b.diff ?? -Infinity) - (a.diff ?? -Infinity);
    return rows.sort((a, b) =>
        (ORDER[a.level] - ORDER[b.level]) || within(a, b) ||
        a.school.name.localeCompare(b.school.name, "bg") || a.cls.name.localeCompare(b.cls.name, "bg"));
}

/* Брой паралелки по ниво – за обобщението над списъка. */
export function countLevels(rows) {
    const counts = { above: 0, edge: 0, below: 0, missing: 0, unknown: 0, aptitude: 0 };
    for (const r of rows) counts[r.level]++;
    return counts;
}

/* Ключ на паралелка за списъка „Моите желания“ (устойчив между зарежданията). */
export function classKey(school, cls) {
    return `${school.id}/${cls.code ?? cls.name}`;
}

function round2(n) {
    return Math.round(n * 100) / 100;
}
