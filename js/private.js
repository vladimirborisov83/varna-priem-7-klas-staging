/* Частни училища – проверка на данните. Без DOM. */

/**
 * Проверява `privateSchools` от schools.json и подрежда училищата по азбучен ред.
 * Нямат минимален бал и не участват в калкулатора. Годишни такси не се пазят (решение на собственика на сайта).
 */
export function preparePrivateSchools(data) {
    if (!data) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.checked ?? "")) throw new Error("privateSchools: липсва дата на проверката");
    const ids = new Set();
    const schools = data.schools.map(s => {
        const where = `privateSchools / ${s.id ?? s.name}`;
        if (!s.id || ids.has(s.id)) throw new Error(`${where}: липсващо или повторено id`);
        ids.add(s.id);
        for (const key of ["name", "kind", "admission", "address", "phone"]) {
            if (typeof s[key] !== "string" || !s[key].trim()) throw new Error(`${where}: липсва ${key}`);
        }
        if (!s.programs?.length) throw new Error(`${where}: липсват профили`);
        if (!/^\d{4}\/\d{4}$/.test(s.schoolYear ?? "")) throw new Error(`${where}: невалидна учебна година`);
        for (const key of ["website", "admissionUrl"]) {
            if (!/^https:\/\//.test(s[key] ?? "")) throw new Error(`${where}: невалиден адрес ${key}`);
        }
        if (s.image && (!s.imageCredit?.author || !/^https:\/\//.test(s.imageCredit.url ?? ""))) {
            throw new Error(`${where}: липсва източник на емблемата`);
        }
        if ("fee" in s || "fees" in s) throw new Error(`${where}: такси не се публикуват`);
        return { deadlines: "", ...s };
    });
    schools.sort((a, b) => a.name.localeCompare(b.name, "bg"));
    return { ...data, schools };
}

/* „052 656 740“ → „tel:+35952656740“ */
export function phoneHref(phone) {
    return "tel:+359" + phone.replace(/\D/g, "").replace(/^0/, "");
}
