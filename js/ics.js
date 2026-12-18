/* Файлове „Добави в календара“ (iCalendar, RFC 5545) от датите в schools.json. Без DOM.
   Създават се от tools/build.mjs при публикуване и от tools/calendar.mjs при `npm start`. */
import { EVENT_GROUPS, formatEventDate } from "./dates.js?v=cc63d3c";

const SITE = "https://varna.gimnazii.eu/";
const TIME_ZONE = "Europe/Sofia";

const escapeText = s => s.replace(/[\;,]/g, c => "\\" + c).replace(/\r?\n/g, "\\n");
const compact = iso => iso.replaceAll("-", "");

function nextDay(iso) {
    const d = new Date(iso + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
}

/* 2027-06-18 09:00 българско време → 20270618T060000Z */
export function sofiaToUtc(date, time) {
    const asUtc = new Date(`${date}T${time}:00Z`);
    const shown = new Intl.DateTimeFormat("en-GB", {
        timeZone: TIME_ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
    }).formatToParts(asUtc).reduce((o, p) => ({ ...o, [p.type]: p.value }), {});
    const offset = Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute) - asUtc;
    return new Date(asUtc - offset).toISOString().replace(/[-:]/g, "").replace(".000", "");
}

/* Редовете са до 75 байта (UTF-8); продължението започва с интервал. */
export function foldLine(line) {
    const encoder = new TextEncoder();
    let out = "", size = 0;
    for (const ch of line) {
        const bytes = encoder.encode(ch).length;
        if (size + bytes > 75) { out += "\r\n "; size = 1; }
        out += ch;
        size += bytes;
    }
    return out;
}

function eventLines(e, stamp) {
    const title = e.until ? `${e.title} (${formatEventDate(e)})` : e.title;
    const description = [e.note, `Източник: ${e.source}`, `Датите може да се променят – провери на ${SITE}#dates`].filter(Boolean).join("\n");
    return [
        "BEGIN:VEVENT",
        `UID:${e.id}@varna.gimnazii.eu`,
        `DTSTAMP:${stamp}`,
        ...(e.time
            ? [`DTSTART:${sofiaToUtc(e.start, e.time)}`]
            : [`DTSTART;VALUE=DATE:${compact(e.start)}`, `DTEND;VALUE=DATE:${compact(nextDay(e.end ?? e.start))}`]),
        `SUMMARY:${escapeText(title)}`,
        `DESCRIPTION:${escapeText(description)}`,
        "TRANSP:TRANSPARENT",
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeText(title)}`,
        `TRIGGER:${e.time ? "-P1D" : "-PT15H"}`,   // предния ден: в същия час или в 9:00
        "END:VALARM",
        "END:VEVENT"
    ];
}

/** updated е датата на данните (ГГГГ-ММ-ДД). */
export function toIcs(events, { name, updated }) {
    const stamp = compact(updated) + "T000000Z";
    return [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//varna.gimnazii.eu//Priem//BG",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        `X-WR-CALNAME:${escapeText(name)}`,
        ...events.flatMap(e => eventLines(e, stamp)),
        "END:VCALENDAR"
    ].map(foldLine).join("\r\n") + "\r\n";
}

/** Всички файлове: { "all.ics", "<група>.ics", "<id на събитие>.ics" } → съдържание. */
export function calendarFiles(calendar, updated) {
    const files = {};
    const add = (key, events, name) => { if (events.length) files[key + ".ics"] = toIcs(events, { name, updated }); };
    add("all", calendar.events, calendar.title);
    for (const [id, g] of Object.entries(EVENT_GROUPS)) add(id, calendar.events.filter(e => e.group === id), g.label);
    for (const e of calendar.events) add(e.id, [e], e.title);
    return files;
}
