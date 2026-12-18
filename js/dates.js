/* Важни дати (НВО, изпити за способности, прием) – проверка, форматиране, групиране. Без DOM. */

export const EVENT_GROUPS = {
    nvo: { label: "НВО" },
    aptitude: { label: "Изпит за способности" },
    admission: { label: "Прием в VIII клас" },
    special: { label: "Насочване по документи" }
};

const MONTHS = ["януари", "февруари", "март", "април", "май", "юни", "юли", "август", "септември", "октомври", "ноември", "декември"];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function parts(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return { y, m, d };
}

function validDate(iso) {
    if (!ISO.test(iso ?? "")) return false;
    const { y, m, d } = parts(iso);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/* Постоянно id от групата и заглавието: при променена дата записът в календара се обновява, а не се дублира. */
function eventId(e) {
    let h = 0x811c9dc5;
    for (const ch of `${e.group}|${e.title}`) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0;
    return `${e.group}-${h.toString(16).padStart(8, "0")}`;
}

/** Проверява календара от schools.json и връща събитията подредени по дата. Хвърля грешка при несъответствие. */
export function prepareCalendar(calendar) {
    if (!calendar) return null;
    if (!Number.isInteger(calendar.year)) throw new Error("calendar: липсва година");
    if (!calendar.sources?.length) throw new Error("calendar: липсват източници");
    const sourceUrls = new Set(calendar.sources.map(s => s.url));
    const events = calendar.events.map((e, i) => {
        const where = `calendar[${i}] ${e.title ?? ""}`;
        if (!e.title) throw new Error(`${where}: липсва заглавие`);
        if (!EVENT_GROUPS[e.group]) throw new Error(`${where}: непозната група „${e.group}“`);
        if (!validDate(e.start)) throw new Error(`${where}: невалидна дата ${e.start}`);
        if (e.end != null && (!validDate(e.end) || !(e.end > e.start))) throw new Error(`${where}: невалиден край ${e.end}`);
        if (e.end && e.until) throw new Error(`${where}: „до“ не може да е период`);
        if (e.time != null && !/^\d{2}:\d{2}$/.test(e.time)) throw new Error(`${where}: невалиден час ${e.time}`);
        if (!sourceUrls.has(e.source)) throw new Error(`${where}: източникът не е в calendar.sources`);
        return { end: null, until: false, time: null, note: "", ...e, id: eventId(e) };
    });
    if (new Set(events.map(e => e.id)).size !== events.length) throw new Error("calendar: повтарящо се събитие");
    events.sort((a, b) => a.start.localeCompare(b.start));
    return { ...calendar, events };
}

const dayMonth = ({ d, m }) => `${d} ${MONTHS[m - 1]}`;

/* „18 юни 2027, 09:00“, „9–12 юли 2027“, „15 април – 2 май 2027“, „до 2 юли 2027“ */
export function formatEventDate(e) {
    const s = parts(e.start);
    if (e.until) return `до ${dayMonth(s)} ${s.y}`;
    if (!e.end) return `${dayMonth(s)} ${s.y}${e.time ? `, ${e.time}` : ""}`;
    const t = parts(e.end);
    if (s.y !== t.y) return `${dayMonth(s)} ${s.y} – ${dayMonth(t)} ${t.y}`;
    if (s.m === t.m) return `${s.d}–${t.d} ${MONTHS[t.m - 1]} ${t.y}`;
    return `${dayMonth(s)} – ${dayMonth(t)} ${t.y}`;
}

/* past – минало; now – днес е денят или е в периода; upcoming – предстои. today е „ГГГГ-ММ-ДД“. */
export function eventStatus(e, today) {
    const last = e.end ?? e.start;
    if (last < today) return "past";
    // „до …“ е краен срок: предстои до самата дата, а в деня ѝ е „днес“
    return e.start <= today ? "now" : "upcoming";
}

/* Първото събитие, което не е минало – за отбелязване „Следва“. */
export function nextEvent(events, today) {
    return events.find(e => eventStatus(e, today) !== "past") ?? null;
}

/* Цели дни от today до iso (отрицателно за минала дата). */
export function daysBetween(today, iso) {
    const utc = s => { const { y, m, d } = parts(s); return Date.UTC(y, m - 1, d); };
    return Math.round((utc(iso) - utc(today)) / 86400000);
}

/* „утре“, „след 12 дни“ – само за предстоящи дати. */
export function formatDaysLeft(days) {
    return days === 1 ? "утре" : `след ${days} дни`;
}

/**
 * За брояча в началото: следващият задължителен изпит от НВО, а след изпитите – следващата дата от приема.
 * Връща { event, days } (0 = днес) или null, когато кампанията е приключила.
 */
export function countdown(events, today) {
    const ahead = events.filter(e => e.start >= today);
    const event = ahead.find(e => e.group === "nvo" && e.time && !e.title.includes("по желание"))
        ?? ahead.find(e => e.group === "admission");
    if (!event) return null;
    return { event, days: daysBetween(today, event.start) };
}

/* По месеци: [{ key: "2027-06", label: "юни 2027", events }] */
export function groupByMonth(events) {
    const out = [];
    for (const e of events) {
        const key = e.start.slice(0, 7);
        let g = out.at(-1);
        if (g?.key !== key) {
            const { y, m } = parts(e.start);
            g = { key, label: `${MONTHS[m - 1]} ${y}`, events: [] };
            out.push(g);
        }
        g.events.push(e);
    }
    return out;
}

/* Днешната дата като „ГГГГ-ММ-ДД“ в местното време на браузъра. */
export function todayIso(now = new Date()) {
    const p = n => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}
