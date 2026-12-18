/* НВО от предишни години (7-ми клас) – проверка на данните. Без DOM. */

export const EXAM_SUBJECTS = { bel: "Български език и литература", math: "Математика" };

/** Файлът на сайта на МОН ли е (иначе до връзката се пише, че е копие)? */
export const isMonUrl = url => /^(www\.)?mon\.bg$/.test(new URL(url).hostname);

/** Проверява `exams` от schools.json и подрежда годините от най-новата към най-старата. */
export function prepareExams(exams) {
    if (!exams) return null;
    if (!/^https:\/\//.test(exams.archiveUrl ?? "")) throw new Error("exams: липсва archiveUrl");
    if (!exams.years?.length) throw new Error("exams: липсват години");
    const seen = new Set();
    const years = exams.years.map(y => {
        if (!Number.isInteger(y.year)) throw new Error("exams: невалидна година");
        if (seen.has(y.year)) throw new Error(`exams ${y.year}: повтаряща се година`);
        seen.add(y.year);
        for (const key of Object.keys(EXAM_SUBJECTS)) {
            const url = y[key];
            if (url != null && !/^https:\/\//.test(url)) throw new Error(`exams ${y.year}: невалиден адрес за ${key}`);
        }
        // minutes: едно число за двата предмета или { bel, math }
        const minutes = typeof y.minutes === "number" ? { bel: y.minutes, math: y.minutes } : y.minutes ?? {};
        if (Object.entries(minutes).some(([key, value]) => !(key in EXAM_SUBJECTS) || !(value > 0))) throw new Error(`exams ${y.year}: невалидна продължителност`);
        return { bel: null, math: null, note: "", ...y, minutes };
    });
    years.sort((a, b) => b.year - a.year);
    return { ...exams, years };
}
