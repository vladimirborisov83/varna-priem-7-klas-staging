/* Работа с данните за училищата: проверка, търсене, подредба. Без DOM. */

import { prepareExams } from "./exams.js?v=cc63d3c";
import { MAX_SCORE, findPreset, formatPoints, formatRange } from "./calc.js?v=cc63d3c";
import { prepareCalendar } from "./dates.js?v=cc63d3c";
import { preparePrivateSchools } from "./private.js?v=cc63d3c";

/**
 * Проверява и допълва данните от schools.json. Хвърля грешка при несъответствие,
 * за да се види веднага при годишното обновяване.
 */
export function prepareData(data) {
    const types = new Map(data.types.map(t => [t.id, t]));
    const ids = new Set();
    const historyYears = new Set((data.meta.history ?? []).map(h => h.year));
    if (historyYears.has(data.meta.minScores.year)) throw new Error("meta.history повтаря текущата година");

    const schools = data.schools.map((s, order) => {
        if (ids.has(s.id)) throw new Error(`Повторено id: ${s.id}`);
        ids.add(s.id);
        if (!types.has(s.type)) throw new Error(`${s.id}: непознат вид „${s.type}“`);
        const names = new Set();
        const classes = (s.classes ?? []).map(c => {
            const where = `${s.id} / ${c.name}`;
            if (names.has(c.name)) throw new Error(`${where}: повторено име на паралелка`);
            names.add(c.name);
            if (!Number.isFinite(c.minScore)) throw new Error(`${where}: липсва минимален бал`);
            if (c.maxScore != null && !(c.minScore <= c.maxScore)) throw new Error(`${where}: min > max`);
            if (c.places != null && !(Number.isInteger(c.places) && c.places > 0)) throw new Error(`${where}: невалиден брой места`);
            // Коефициентите не са в справката на РУО; ако са въведени, трябва да са допустими.
            if (c.weights && !findPreset(c.weights.bel, c.weights.math)) throw new Error(`${where}: невалидни коефициенти`);
            if (c.aptitudeExam && c.weights) throw new Error(`${where}: паралелка с изпит не може да има само коефициенти на НВО`);
            return { weights: null, certificateSubjects: [], maxScore: null, aptitudeExam: false, source: null, places: null, ...c };
        });

        // Диапазонът на училището се изчислява от паралелките – един източник на истина.
        let minScores = s.minScores ?? null;
        if (classes.length) {
            if (s.minScores) throw new Error(`${s.id}: minScores се изчислява от паралелките – премахни го`);
            const mins = classes.map(c => c.minScore);
            minScores = { min: Math.min(...mins), max: Math.max(...mins) };
        }
        if (minScores && !(minScores.min <= minScores.max)) throw new Error(`${s.id}: min > max`);

        // Предходни години: паралелките с имената им от онази година (кодовете и
        // специалностите се сменят), за всяка година – източник в meta.history.
        const history = (s.history ?? []).map(h => {
            if (!historyYears.has(h.year)) throw new Error(`${s.id}: година ${h.year} липсва в meta.history`);
            if (!h.classes?.length) throw new Error(`${s.id} / ${h.year}: няма паралелки`);
            for (const c of h.classes) {
                if (!c.name || !Number.isFinite(c.minScore) || !(c.maxScore == null || c.minScore <= c.maxScore)) {
                    throw new Error(`${s.id} / ${h.year} / ${c.name}: невалиден бал`);
                }
            }
            const mins = h.classes.map(c => c.minScore);
            return { ...h, minScores: { min: Math.min(...mins), max: Math.max(...mins) } };
        });
        if (new Set(history.map(h => h.year)).size !== history.length) throw new Error(`${s.id}: повторена година в history`);
        history.sort((a, b) => b.year - a.year);
        // Чужда снимка изисква автор и връзка към източника; лицензът (напр. от Wikimedia Commons)
        // е по избор, но тогава и с адрес.
        if (s.imageCredit) {
            const { author, license, licenseUrl, url } = s.imageCredit;
            const okLicense = license ? /^https:\/\//.test(licenseUrl ?? "") : !licenseUrl;
            if (!s.image || !author || !okLicense || !/^https?:\/\//.test(url ?? "")) {
                throw new Error(`${s.id}: imageCredit изисква image, author и url (и licenseUrl, ако има license)`);
            }
        }

        // Емблемата е images/logo-<id>.webp; тук се пази само страницата, от която е взета.
        if (s.logoSource != null && !/^https?:\/\//.test(s.logoSource)) throw new Error(`${s.id}: logoSource трябва да е адрес на страница`);

        // Адресът е по избор (не всички училища го публикуват), но винаги с източник.
        if ((s.address != null || s.addressSource != null) &&
            (typeof s.address !== "string" || !s.address.trim() || !/^https?:\/\//.test(s.addressSource ?? ""))) {
            throw new Error(`${s.id}: address изисква непразен текст и addressSource (адрес на страница)`);
        }

        // Мястото на картата; approximate – когато точната сграда не е потвърдена.
        if (s.location != null && !(Number.isFinite(s.location.lat) && Number.isFinite(s.location.lon))) {
            throw new Error(`${s.id}: location изисква числа lat и lon`);
        }

        // Специалностите се извеждат от паралелките; пишат се на ръка само за училища без паралелки.
        if (classes.length && s.specialties) throw new Error(`${s.id}: specialties се извежда от паралелките – премахни го`);
        const specialties = classes.length ? programNames(classes) : s.specialties ?? [];

        return {
            aliases: [],
            address: null,
            addressSource: null,
            location: null,
            image: null,
            imageCredit: null,
            logoSource: null,
            website: "",
            admission: "",
            aptitudeExam: false,
            ...s,
            order,   // място във файла – за подредба „По подразбиране“
            specialties,
            minScores,
            classes,
            places: classes.length && classes.every(c => c.places) ? classes.reduce((n, c) => n + c.places, 0) : null,
            history,
            typeName: s.typeName ?? types.get(s.type).name
        };
    });

    return { meta: data.meta, types: data.types, schools, calendar: prepareCalendar(data.calendar), exams: prepareExams(data.exams),
        privateSchools: preparePrivateSchools(data.privateSchools) };
}

/**
 * Един ред от план-приема (един код) може да е няколко класа или част от клас.
 * Класът е с 26 места (в Четвърта езикова – с 24); 13 места са половин клас, споделен с друга специалност.
 */
export function classGroups(places) {
    return places / (places % 24 === 0 ? 24 : 26);
}

/* Колко класа общо приема училището; null, ако местата не са известни. */
export function schoolGroups(school) {
    return school.places ? school.classes.reduce((n, c) => n + classGroups(c.places), 0) : null;
}

/* „52 места (2 класа)“, „13 места (половин клас)“ */
export function formatPlaces(places) {
    const groups = classGroups(places);
    const text = groups === 0.5 ? "половин клас" : groups === 1 ? "1 клас" : `${groups} класа`;
    return `${places} места (${text})`;
}

/* Профилите и специалностите без езика и дуалното обучение, без повторения:
   „Хотелиерство, разширен немски“ → „Хотелиерство“. */
export function programNames(classes) {
    return [...new Set(classes.map(c => c.name.replace(/, (интензивен |разширен |\p{L}+ език(?=,|$)).*$/u, "")))];
}

/* Малки букви, без кавички и препинателни знаци: „3. ПМГ“ → „3 пмг“. */
export function normalizeText(text) {
    return text
        .toLocaleLowerCase("bg")
        .replace(/[„“”"'.,:;()–—-]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

export function searchText(school) {
    return normalizeText([
        school.name, ...school.aliases, school.typeName, school.description,
        ...school.specialties, ...school.classes.map(c => c.name)
    ].join(" "));
}

/* Всички думи от заявката трябва да се срещат (в произволен ред).
   maxScore: поне една паралелка с минимален бал до толкова; училищата без балове (изпит за способности) отпадат. */
export function filterSchools(schools, { query = "", type = "all", maxScore = null } = {}) {
    const words = normalizeText(query).split(" ").filter(Boolean);
    return schools.filter(s => {
        if (type !== "all" && s.type !== type) return false;
        if (maxScore != null && !(s.minScores && s.minScores.min <= maxScore)) return false;
        const haystack = searchText(s);
        return words.every(w => haystack.includes(w));
    });
}

export const SORT_MODES = [
    { id: "default", label: "По подразбиране" },
    { id: "name", label: "По азбучен ред" },
    { id: "top-desc", label: "По най-висок минимален бал" },
    { id: "entry-asc", label: "По най-нисък минимален бал" }
];

export function sortSchools(list, mode) {
    const byName = (a, b) => a.name.localeCompare(b.name, "bg");
    const copy = [...list];
    if (mode === "name") return copy.sort(byName);
    if (mode === "default") return copy.sort((a, b) => a.order - b.order);
    if (mode !== "top-desc" && mode !== "entry-asc") return copy;

    const key = mode === "top-desc" ? s => -s.minScores.max : s => s.minScores.min;
    return copy.sort((a, b) => {
        if (!a.minScores || !b.minScores) {
            // Училищата без минимални балове винаги са накрая.
            return (!a.minScores - !b.minScores) || byName(a, b);
        }
        return key(a) - key(b) || byName(a, b);
    });
}

/* Текстът за бала се генерира от числата – един източник на истина. */
export function scoreSummary(school, meta) {
    if (school.aptitudeExam) {
        return "Балът включва изпит за проверка на способностите и се образува по специфични правила за всяка специалност. Провери условията на училището.";
    }
    if (!school.minScores) {
        return "Няма въведени минимални балове. Балът зависи от паралелката и формулата в официалния план-прием.";
    }
    const { year, round } = meta.minScores;
    const { min, max } = school.minScores;
    const what = min === max
        ? `минималният бал след ${round}. етап на класиране е ${formatPoints(min)} т.`
        : `минималните балове след ${round}. етап на класиране са между ${formatPoints(min)} и ${formatPoints(max)} т. според паралелката.`;
    return `През ${year} г. ${what} Стойностите са ориентир, а не гаранция за прием.`;
}

/* Диапазон на минималните балове по години, от най-новата: текущата и предходните. */
/** Връзка за търсене в Google Maps – по име и адрес (някои адреси са без номер). */
export function mapsUrl(school) {
    if (!school.address) return null;
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(`${school.name}, ${school.address}`);
}

export function yearRanges(school, meta) {
    const current = school.minScores && school.classes.length
        ? [{ year: meta.minScores.year, ...school.minScores }] : [];
    return [...current, ...school.history.map(h => ({ year: h.year, ...h.minScores }))];
}

/**
 * Скала за графиката „Минимален бал по години“: кръгли граници около всички стойности.
 * Обхваща поне 100 точки, за да не изглеждат малките разлики големи. ticks са във възходящ ред.
 */
export function chartScale(ranges) {
    const min = Math.min(...ranges.map(r => r.min));
    const max = Math.max(...ranges.map(r => r.max));
    const step = max - min <= 100 ? 25 : max - min <= 200 ? 50 : 100;
    let lo = Math.floor(min / step) * step;
    let hi = Math.min(Math.ceil(max / step) * step, MAX_SCORE);
    while (hi - lo < 100) {
        if (hi < MAX_SCORE) hi += step;
        else lo -= step;
    }
    const ticks = [];
    for (let t = lo; t <= hi; t += step) ticks.push(t);
    return { lo, hi, ticks };
}

export function scoreBadge(school) {
    return school.minScores ? `${formatRange(school.minScores)} т.` : null;
}

/**
 * Коефициенти и предмети от свидетелството, които калкулаторът задава сам.
 * С избрана паралелка – нейните. Без паралелка – общите за училището; ако са различни
 * по паралелки, най-честите, а `variants` изрежда всички (за подсказката).
 * Връща null, ако няма от какво да се вземат.
 */
export function formulaDefaults(school, cls = null) {
    if (cls) {
        if (cls.aptitudeExam) return { scope: "aptitude", weightsId: null, subjects: [], variants: [] };
        if (!cls.weights) return null;
        const id = findPreset(cls.weights.bel, cls.weights.math).id;
        return { scope: "class", weightsId: id, subjects: cls.certificateSubjects, variants: [{ id, count: 1 }] };
    }
    const withWeights = (school?.classes ?? []).filter(c => c.weights);
    if (withWeights.length === 0) return null;
    const counts = new Map();
    for (const c of withWeights) {
        const id = findPreset(c.weights.bel, c.weights.math).id;
        counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    // Стабилно сортиране: при равен брой печели срещнатото първо.
    const variants = [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count);
    const subjectSets = new Set(withWeights.map(c => c.certificateSubjects.join("|")));
    return {
        scope: variants.length === 1 ? "school" : "mixed",
        weightsId: variants[0].id,
        subjects: subjectSets.size === 1 ? withWeights[0].certificateSubjects : [],
        variants
    };
}

/* „#school-mg“ → „mg“. Невалиден URI (напр. „#school-%E0“) не хвърля грешка. */
export function parseSchoolHash(hash) {
    const m = /^#school-(.+)$/.exec(hash);
    if (!m) return null;
    try {
        return decodeURIComponent(m[1]);
    } catch {
        return null;
    }
}
