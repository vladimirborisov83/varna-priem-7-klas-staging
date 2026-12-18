import {
    MAX_SCORE, GRADES, WEIGHT_PRESETS, EDGE_MARGIN,
    computeScore, assessAgainstMinimum, assessAgainstRange, formatPoints, formatRange
} from "./calc.js?v=cc63d3c";
import {
    prepareData, filterSchools, sortSchools, SORT_MODES, scoreSummary, scoreBadge, parseSchoolHash, formulaDefaults,
    yearRanges, chartScale, mapsUrl, schoolGroups, formatPlaces
} from "./schools.js?v=cc63d3c";
import { DIPLOMA_SUBJECTS, assessAll, countLevels, classKey, compareWithHistory } from "./chances.js?v=cc63d3c";
import { EXAM_SUBJECTS, isMonUrl } from "./exams.js?v=cc63d3c";
import { phoneHref } from "./private.js?v=cc63d3c";
import { startFestive } from "./festive.js?v=cc63d3c";
import { MAP_VIEWS, project, inView, spread, placeLabel } from "./map.js?v=cc63d3c";
import { EVENT_GROUPS, formatEventDate, eventStatus, nextEvent, countdown, daysBetween, formatDaysLeft, groupByMonth, todayIso } from "./dates.js?v=cc63d3c";

const DATA_URL = "data/schools.json";
const STORE_KEY = "varna-calc-v2";

const $ = id => document.getElementById(id);

/* Анонимно събитие в GoatCounter (скриптът е в index.html). Изпраща само име на действие –
   никога въведените оценки или балове. Ако скриптът е блокиран или не е зареден, нищо не става. */
function track(path, title = path) {
    try { window.goatcounter?.count?.({ path, title, event: true }); } catch { /* статистиката не е важна за работата */ }
}

/** Създава елемент; текстът винаги е textContent (никога innerHTML). */
function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = text;
    return e;
}

/** Икона от спрайта в index.html; само за украса – текстът до нея носи смисъла. */
function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "#i-" + name);
    svg.append(use);
    return svg;
}

function typeTag(school) {
    const tag = el("span", `school-type type-${school.type}`);
    tag.append(icon(school.type), el("span", null, school.typeName));
    return tag;
}

function externalLink(href, text, className) {
    const a = el("a", className, text);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
}

let data;          // { meta, types, schools }
let schoolsById;   // Map id → училище

/* ---------- Снимки ---------- */

function imagePlaceholder(school) {
    const ph = el("div", "image-placeholder", school.name);
    ph.setAttribute("role", "img");
    ph.setAttribute("aria-label", "Няма снимка на " + school.name);
    return ph;
}

function schoolImage(school, sizes, alt = "Сградата на " + school.name) {
    if (!school.image) return imagePlaceholder(school);
    const img = el("img", "school-image");
    img.src = `images/${school.image}-600.jpg`;
    img.srcset = `images/${school.image}-600.jpg 600w, images/${school.image}-1200.jpg 1200w`;
    img.sizes = sizes;
    img.alt = alt;
    img.loading = "lazy";
    img.decoding = "async";
    img.width = 600;
    img.height = 338;
    img.addEventListener("error", () => img.replaceWith(imagePlaceholder(school)), { once: true });
    return img;
}

/* Кръглата емблема. Без alt: името на училището винаги е до нея. */
function schoolLogo(school) {
    const img = el("img", "school-logo");
    img.src = `images/logo-${school.id}.webp`;
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.width = img.height = 56;
    img.addEventListener("error", () => img.remove(), { once: true });
    return img;
}

/* ---------- Списък с училища ---------- */

const grid = $("school-grid");
const searchInput = $("search");
const maxScoreInput = $("max-score");
const sortSelect = $("sort");
const resultsCount = $("results-count");
let typeFilter = "all";
let schoolView = "list";   // list | map

/* Накратко за картата: места, брой класове и коефициентите на НВО. */
function schoolFacts(school) {
    const facts = [];
    const groups = schoolGroups(school);
    if (groups) facts.push(["classes", `${school.places} места (${groups === 1 ? "1 клас" : `${groups} класа`})`]);
    const formula = formulaDefaults(school);
    if (formula?.scope === "school" && school.classes.every(c => c.weights)) {
        facts.push(["calculator", WEIGHT_PRESETS.find(p => p.id === formula.weightsId).label.replace("математика", "мат.")]);
    } else if (formula?.scope === "mixed") {
        facts.push(["calculator", "различни коефициенти"]);
    }
    return facts;
}

function schoolCard(school) {
    const card = el("article", `school-card type-${school.type}`);
    const content = el("div", "school-content");

    const meta = el("div", "school-meta");
    meta.append(typeTag(school));
    const badge = scoreBadge(school);
    if (badge) {
        const b = el("span", "badge", badge);
        b.title = `Минимални балове ${data.meta.minScores.year} г., ${data.meta.minScores.round}. етап на класиране`;
        meta.append(b);
    } else if (school.aptitudeExam) {
        meta.append(el("span", "badge", "изпит за способности"));
    }

    const actions = el("div", "card-actions");
    const more = el("button", "button button-primary", "Повече информация");
    more.type = "button";
    more.setAttribute("aria-label", "Повече информация за " + school.name);
    more.addEventListener("click", () => openSchool(school.id));
    actions.append(more);
    if (school.website) actions.append(externalLink(school.website, "Официален сайт", "button button-secondary"));

    content.append(meta, el("h3", null, school.name));
    if (school.address) {
        const address = el("p", "school-address");
        address.append(icon("map-pin"), el("span", null, school.address));
        content.append(address);
    }
    content.append(el("p", "school-summary", school.description));
    const facts = schoolFacts(school);
    if (facts.length) {
        const list = el("ul", "school-facts");
        list.append(...facts.map(([name, text]) => {
            const li = el("li");
            li.append(icon(name), el("span", null, text));
            return li;
        }));
        content.append(list);
    }
    content.append(actions);
    card.append(schoolImage(school, "(max-width: 600px) 120px, 300px"), content);
    if (school.logoSource) card.append(schoolLogo(school));
    return card;
}

/* Най-дясното положение на плъзгача значи „без ограничение“. */
function maxScore() {
    return Number(maxScoreInput.value) >= Number(maxScoreInput.max) ? null : Number(maxScoreInput.value);
}

function renderSchools() {
    const limit = maxScore();
    const criteria = { query: searchInput.value, type: typeFilter };
    const list = sortSchools(filterSchools(data.schools, { ...criteria, maxScore: limit }), sortSelect.value);

    const limitText = limit == null ? "без ограничение" : `${limit} т.`;
    $("max-score-value").textContent = limitText;
    maxScoreInput.setAttribute("aria-valuetext", limitText);
    for (const chip of $("type-filter").children) chip.setAttribute("aria-pressed", String(chip.dataset.type === typeFilter));
    $("clear-filters").hidden = !searchInput.value && typeFilter === "all" && limit == null;

    if (list.length) {
        grid.replaceChildren(...list.map(schoolCard));
    } else {
        const empty = el("p", "empty-state", "Няма намерени училища. Опитай с друга дума или изчисти филтрите.");
        if (data.privateSchools) {
            const link = el("a", null, "отделен раздел");
            link.href = "#private";
            empty.append(" Частните училища са в ", link, ".");
        }
        grid.replaceChildren(empty);
    }
    renderMap(list);
    const noScores = limit == null ? 0 : filterSchools(data.schools, criteria).filter(s => !s.minScores).length;
    resultsCount.textContent = `Показани: ${list.length} от ${data.schools.length} училища.`
        + (limit == null ? "" : ` Поне една паралелка с минимален бал до ${limit} т. през ${data.meta.minScores.year} г.`)
        + (noScores ? " Училищата с изпит за способности нямат минимален бал и не са включени." : "");
}

/* ---------- Карта ---------- */

const mapBox = $("map-box");
const mapSelected = $("map-selected");
let mapData = null;          // основата, зарежда се при първото отваряне
let mapView = MAP_VIEWS[0];
let mapSchools = [];
let mapSchoolId = null;

function svgEl(tag, attributes = {}, text) {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    return e;
}

async function showView(view) {
    schoolView = view;
    for (const b of $("view-switch").children) b.setAttribute("aria-pressed", String(b.dataset.view === view));
    grid.hidden = view === "map";
    $("map").hidden = view !== "map";
    sortSelect.closest(".field").hidden = view === "map";   // на картата няма подредба
    if (view !== "map") return;
    if (!mapData) {
        try {
            const response = await fetch("data/map.json", { cache: "no-cache" });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            mapData = await response.json();
        } catch (err) {
            console.error("Грешка при зареждане на картата:", err);
            mapBox.replaceChildren(el("p", "notice notice-error", "Картата не можа да се зареди. Опитай пак или виж училищата в списъка."));
            return;
        }
    }
    renderMap();
}

/* Рисува основата и знаците за избраните от филтрите училища. Размерите са в пиксели при всяко приближаване. */
function renderMap(list = mapSchools) {
    mapSchools = list;
    if (schoolView !== "map" || !mapData || !mapBox.clientWidth) return;
    const { x, y, width, height } = mapView;
    const scale = mapBox.clientWidth / width;            // px за единица от картата
    const w = mapBox.clientWidth, h = height * scale;
    const toPx = ([px, py]) => [(px - x) * scale, (py - y) * scale];
    const small = w < 560;
    const pinSize = small ? 25 : 30;

    const svg = svgEl("svg", { viewBox: `${x} ${y} ${width} ${height}`, "aria-hidden": "true", class: "map-base" });
    svg.append(
        svgEl("path", { class: "map-park", d: mapData.parks }),
        svgEl("path", { class: "map-water", d: mapData.water }),
        svgEl("path", { class: "map-land", d: mapData.islands }),
        svgEl("path", { class: "map-road", d: mapData.roads, "stroke-width": (small ? 1 : 1.5) / scale }),
        svgEl("path", { class: "map-road map-road-main", d: mapData.mainRoads, "stroke-width": (small ? 2 : 3) / scale })
    );

    const shown = mapSchools.filter(s => s.location && inView(mapView, project(s.location.lat, s.location.lon)));
    const places = shown.map(s => toPx(project(s.location.lat, s.location.lon)));
    const pins = spread(places, pinSize + 1, w, h, pinSize / 2 + 2);
    const font = small ? 11 : 14;
    const taken = pins.map(([px, py]) => [px - pinSize / 2, py - pinSize / 2, px + pinSize / 2, py + pinSize / 2]);
    for (const l of mapData.labels) {
        const at = placeLabel(toPx([l.x, l.y]), l.text.length * font * 0.58, font, taken, w, h);
        if (at) svg.append(svgEl("text", { class: `map-label map-label-${l.kind}`, x: x + at[0] / scale, y: y + at[1] / scale, "font-size": font / scale, "stroke-width": 3 / scale }, l.text));
    }
    const lines = svgEl("svg", { viewBox: `0 0 ${w} ${h}`, "aria-hidden": "true", class: "map-lines" });
    const buttons = shown.map((s, i) => {
        const [px, py] = pins[i], [tx, ty] = places[i];
        if (Math.hypot(px - tx, py - ty) > pinSize / 2) {
            lines.append(svgEl("line", { x1: px, y1: py, x2: tx, y2: ty }), svgEl("circle", { cx: tx, cy: ty, r: 2.5 }));
        }
        const pin = el("button", `map-pin type-${s.type}`);
        pin.type = "button";
        pin.title = s.name;
        pin.setAttribute("aria-label", s.name);
        pin.setAttribute("aria-pressed", String(s.id === mapSchoolId));
        pin.dataset.school = s.id;
        pin.style.width = pin.style.height = pinSize + "px";
        pin.style.left = px + "px";
        pin.style.top = py + "px";
        pin.append(icon(s.type));
        pin.addEventListener("click", () => selectOnMap(s.id));
        return pin;
    });
    const focused = mapBox.contains(document.activeElement) ? document.activeElement.dataset.school : null;
    mapBox.style.height = h + "px";
    mapBox.replaceChildren(svg, lines, ...buttons);
    if (focused) buttons.find(b => b.dataset.school === focused)?.focus();

    for (const b of $("map-views").children) b.setAttribute("aria-pressed", String(b.dataset.view === mapView.id));
    if (!shown.some(s => s.id === mapSchoolId)) mapSchoolId = null;
    renderMapSelected(shown.length);
}

function selectOnMap(id) {
    mapSchoolId = id;
    for (const pin of mapBox.querySelectorAll(".map-pin")) pin.setAttribute("aria-pressed", String(pin.dataset.school === id));
    renderMapSelected();
}

function renderMapSelected(count = 1) {
    const school = schoolsById?.get(mapSchoolId);
    if (!school) {
        mapSelected.replaceChildren(el("p", "muted", count ? "Избери знак, за да видиш кое е училището." : "В тази част от града няма училища, които отговарят на филтрите."));
        return;
    }
    const tags = el("div", "school-meta");
    tags.append(typeTag(school));
    const badge = scoreBadge(school);
    if (badge) tags.append(el("span", "badge", badge));
    else if (school.aptitudeExam) tags.append(el("span", "badge", "изпит за способности"));
    const more = el("button", "button button-primary", "Повече информация");
    more.type = "button";
    more.setAttribute("aria-label", "Повече информация за " + school.name);
    more.addEventListener("click", () => openSchool(school.id));
    const text = el("div", "map-selected-text");
    text.append(el("h3", null, school.name), tags, el("p", "school-address", school.address));
    if (school.location.approximate) text.append(el("p", "hint", "Мястото на картата е приблизително."));
    mapSelected.replaceChildren(text, more);
}

$("map-views").append(...MAP_VIEWS.map(v => {
    const chip = el("button", "chip", v.label);
    chip.type = "button";
    chip.dataset.view = v.id;
    chip.addEventListener("click", () => { mapView = v; renderMap(); });
    return chip;
}));
$("view-switch").addEventListener("click", e => {
    const button = e.target.closest("button");
    if (button) showView(button.dataset.view);
});
let mapWidth = 0;
new ResizeObserver(() => {
    if (mapBox.clientWidth === mapWidth) return;
    mapWidth = mapBox.clientWidth;
    renderMap();
}).observe(mapBox);

/* ---------- Прозорец с детайли ---------- */

const dialog = $("school-dialog");
const dialogTitle = $("dialog-title");
const dialogBody = $("dialog-body");

function detail(heading, content) {
    const section = el("section", "detail");
    section.append(el("h3", null, heading), typeof content === "string" ? el("p", null, content) : content);
    return section;
}

/* Таблица с паралелките: бал на последния и на първия приет. */
function classTable(school) {
    const { year, round } = data.meta.minScores;
    const section = el("section", "detail");
    section.append(el("h3", null, `Паралелки и балове на приетите – ${round}. етап на класиране ${year} г.`));
    section.append(scoresTable(school.classes, { formulas: true }),
        el("p", "hint", `Мин. е балът на последния приет, макс. – на първия след ${round}. етап. Не са гаранция за следващата година.`));

    const { places } = data.meta;
    if (places && school.places) {
        const p = el("p", "hint", `Места по план-приема за ${places.schoolYear} г.: общо ${school.places}. `);
        if (school.classes.some(c => c.places === 13)) p.append("13 места са половин клас – другата половина обикновено е с друга специалност. ");
        p.append("Източник: ", externalLink(places.url, "справочник на ЦКО – Варна"), ".");
        section.append(p);
    }

    const sources = [...new Set(school.classes.map(c => c.source).filter(Boolean))];
    if (sources.length) {
        const p = el("p", "hint", "Формулите за бала са от: ");
        sources.forEach((url, i) => {
            if (i) p.append(", ");
            p.append(externalLink(url, new URL(url).hostname.replace(/^www\./, "")));
        });
        section.append(p);
    }
    return section;
}

/* Таблица паралелка / мин. / макс.; с formulas – и формулата за бала под името. */
function scoresTable(classes, { formulas = false } = {}) {
    const wrap = el("div", "table-wrap");
    const table = el("table", "class-table");
    const head = el("tr");
    for (const [text, cls] of [["Паралелка", null], ["Мин.", "num"], ["Макс.", "num"]]) {
        const th = el("th", cls, text);
        th.scope = "col";
        head.append(th);
    }
    const tbody = el("tbody");
    for (const c of classes) {
        const tr = el("tr");
        const name = el("th", null, c.name);
        name.scope = "row";
        name.title = `Официално: ${c.officialName ?? c.name}${c.code ? ` (код ${c.code})` : ""}`;
        if (c.places) name.append(el("span", "class-places", formatPlaces(c.places)));
        const formula = formulas ? classFormula(c) : "";
        if (formula) name.append(el("span", "class-formula", formula));
        tr.append(name, el("td", "num", formatPoints(c.minScore)), el("td", "num", c.maxScore != null ? formatPoints(c.maxScore) : "–"));
        tbody.append(tr);
    }
    const thead = el("thead");
    thead.append(head);
    table.append(thead, tbody);
    wrap.append(table);
    return wrap;
}

/* Лента за всяка година – от най-ниския до най-високия минимален бал по паралелки. Числата са на самата графика. */
function yearChart(ranges) {
    const { lo, hi, ticks } = chartScale(ranges);
    const pct = v => `${(v - lo) / (hi - lo) * 100}%`;
    const figure = el("figure", "year-chart");

    const plot = el("div", "year-plot");
    const axis = el("div", "year-axis");
    axis.setAttribute("aria-hidden", "true");
    for (const t of ticks) {
        const line = el("div", "year-tick");
        line.style.bottom = pct(t);
        line.append(el("span", null, formatPoints(t)));
        axis.append(line);
    }

    const list = el("ol", "year-columns");
    for (const r of [...ranges].reverse()) {
        const li = el("li", r.year === data.meta.minScores.year ? "is-current" : "");
        li.append(el("span", "visually-hidden", `${r.year} г.: ${formatRange(r)} т.`));
        const column = el("div", "year-column");
        column.setAttribute("aria-hidden", "true");
        const bar = el("div", r.min === r.max ? "year-bar is-single" : "year-bar");
        bar.style.bottom = pct(r.min);
        bar.style.height = `${(r.max - r.min) / (hi - lo) * 100}%`;
        bar.append(el("span", "year-max", formatPoints(r.max)));
        if (r.min !== r.max) bar.append(el("span", "year-min", formatPoints(r.min)));
        column.append(bar);
        const year = el("span", "year", String(r.year));
        year.setAttribute("aria-hidden", "true");
        li.append(column, year);
        list.append(li);
    }
    plot.append(axis, list);
    const legend = [];
    if (ranges.some(r => r.min !== r.max)) legend.push("Лентата е от най-ниския до най-високия минимален бал по паралелки за годината.");
    if (ranges.some(r => r.min === r.max)) legend.push("Точката е единственият минимален бал за годината.");
    figure.append(plot, el("figcaption", "hint", legend.join(" ")));
    return figure;
}

/* Минималните балове по години + разгъваеми таблици с паралелките от предходните години. */
function historySection(school) {
    const section = el("section", "detail year-history");
    section.append(el("h3", null, "Минимален бал по години"));
    section.append(yearChart(yearRanges(school, data.meta)));

    const sources = new Map((data.meta.history ?? []).map(h => [h.year, h]));
    for (const h of school.history) {
        const box = el("details", "year-classes");
        box.append(el("summary", null, `Профили и специалности през ${h.year} г. (${h.classes.length})`), scoresTable(h.classes));
        const src = sources.get(h.year);
        if (src?.url) {
            const p = el("p", "hint", `${src.round}. етап на класиране, справка на РУО – Варна: `);
            p.append(externalLink(src.url, "архивно копие"));
            box.append(p);
        }
        section.append(box);
    }
    section.append(el("p", "hint", "Паралелките и специалностите се променят от година на година, затова сравнявай по профил или специалност, а не по точното име."));
    return section;
}

/* „НВО: 1 × БЕЛ + 3 × мат.; свидетелство: математика + информационни технологии“ – само за въведените данни. */
function classFormula(c) {
    if (c.aptitudeExam) return "Балът включва изпит за проверка на способностите.";
    const parts = [];
    if (c.weights) parts.push(`НВО: ${c.weights.bel} × БЕЛ + ${c.weights.math} × мат.`);
    if (c.certificateSubjects.length === 2) parts.push(`свидетелство: ${c.certificateSubjects.join(" + ").toLocaleLowerCase("bg")}`);
    return parts.join("; ");
}

function addressLine(school) {
    const p = el("p", "dialog-address");
    if (!school.address) {
        p.append("Адрес: училището не го публикува на сайта си – провери при него или в РУО – Варна.");
        return p;
    }
    p.append(el("strong", null, "Адрес: "), school.address, " (",
        externalLink(mapsUrl(school), "на картата"), ", ", externalLink(school.addressSource, "източник"), ")");
    return p;
}

function openSchool(id, { updateHash = true } = {}) {
    const school = schoolsById.get(id);
    if (!school) return;

    dialogTitle.textContent = school.name;
    dialogTitle.parentElement.querySelector(".school-logo")?.remove();
    if (school.logoSource) dialogTitle.before(schoolLogo(school));

    const scoreCard = el("div", "score-card");
    scoreCard.append(
        el("div", "label", `Минимален бал ${data.meta.minScores.year} г.`),
        el("div", "value", school.minScores ? formatRange(school.minScores) : school.aptitudeExam ? "изпит за способности" : "няма данни"),
        el("div", "caption", school.minScores ? (school.classes.length > 1 ? "точки – от най-ниския до най-високия според паралелката" : "точки") : "виж условията на училището")
    );
    const specialtyCard = el("div", "specialty-card");
    const ul = el("ul");
    ul.append(...school.specialties.map(s => el("li", null, s)));
    specialtyCard.append(el("h3", null, "Специалности и профили"), ul);
    const highlights = el("div", "highlights");
    highlights.append(scoreCard, specialtyCard);

    const actions = el("div", "dialog-actions");
    const calcBtn = el("button", "button button-primary", "Изчисли бала си за това училище");
    calcBtn.type = "button";
    calcBtn.addEventListener("click", () => {
        dialog.close();
        selectCalcSchool(school.id);
        $("calculator").scrollIntoView();
        $("calc-bel").focus({ preventScroll: true });
    });
    actions.append(calcBtn);
    if (school.website) actions.append(externalLink(school.website, "Официален сайт", "button button-secondary"));

    const credit = [];
    if (school.imageCredit) {
        const { author, license, licenseUrl, url } = school.imageCredit;
        const p = el("p", "image-credit", `Снимка: ${author}, `);
        if (license) p.append(externalLink(licenseUrl, license), document.createTextNode(", "));
        p.append(externalLink(url, "източник"));
        credit.push(p);
    }
    if (school.logoSource) {
        const p = credit[0] ?? el("p", "image-credit");
        const where = new URL(school.logoSource).hostname.endsWith("facebook.com") ? "Facebook страницата" : "сайтът";
        p.append(document.createTextNode(`${credit.length ? ". " : ""}Емблема: ${where} на училището, `), externalLink(school.logoSource, "източник"));
        if (!credit.length) credit.push(p);
    }

    dialogBody.replaceChildren(
        schoolImage(school, "(max-width: 780px) 100vw, 760px"),
        ...credit,
        typeTag(school),
        addressLine(school),
        detail("За училището", school.description),
        highlights,
        ...(school.classes.length ? [classTable(school)] : []),
        ...(school.history.length ? [historySection(school)] : []),
        ...(school.admission ? [detail("Особености на приема", school.admission)] : []),
        detail("За бала", scoreSummary(school, data.meta)),
        actions
    );

    if (!dialog.open) { dialog.showModal(); track("school/" + school.id, school.name); }
    dialog.scrollTop = 0;
    if (updateHash) history.replaceState(null, "", "#school-" + encodeURIComponent(school.id));
}

function syncDialogWithHash() {
    const id = parseSchoolHash(location.hash);
    if (id && schoolsById.has(id)) openSchool(id, { updateHash: false });
    else if (dialog.open) dialog.close();
}

dialog.addEventListener("close", () => {
    if (location.hash.startsWith("#school-")) history.replaceState(null, "", location.pathname + location.search);
});
// Клик върху затъмнения фон затваря прозореца.
dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
$("dialog-close").addEventListener("click", () => dialog.close());

/* ---------- Калкулатор ---------- */

const form = $("calc-form");
const f = {
    school: $("calc-school"), cls: $("calc-class"), classField: $("calc-class-field"),
    weights: $("calc-weights"), bel: $("calc-bel"), math: $("calc-math"),
    grade1: $("calc-grade1"), grade2: $("calc-grade2"),
    grade1Label: $("calc-grade1-label"), grade2Label: $("calc-grade2-label"),
    weightsHint: $("calc-weights-hint")
};
const DEFAULT_WEIGHTS_HINT = f.weightsHint.textContent;
const result = $("calc-result");

const option = (value, text) => { const o = el("option", null, text); o.value = value; return o; };

function fillStaticOptions() {
    f.weights.append(...WEIGHT_PRESETS.map(p => option(p.id, p.label)));
    for (const sel of [f.grade1, f.grade2]) sel.append(...GRADES.map(g => option(String(g.value), g.label)));
    f.school.append(...data.schools.map(s => option(s.id, s.name)));
}

function currentSchool() { return schoolsById.get(f.school.value) ?? null; }
function currentClass() {
    const s = currentSchool();
    return s && f.cls.value !== "" ? s.classes[Number(f.cls.value)] ?? null : null;
}

/* Попълва паралелките на избраното училище (ако има въведени). */
function updateClassField() {
    const school = currentSchool();
    const classes = school?.classes ?? [];
    f.cls.replaceChildren(option("", "Не съм избрал(а) – сравни с всички паралелки"),
        ...classes.map((c, i) => option(String(i), `${c.name} – мин. ${formatPoints(c.minScore)} т.`)));
    f.classField.hidden = classes.length === 0;
    applyClassDefaults();
}

const weightsText = id => {
    const p = WEIGHT_PRESETS.find(x => x.id === id);
    return `${p.bel} × БЕЛ + ${p.math} × мат.`;
};

/* Задава коефициентите и имената на предметите според училището или паралелката. */
function applyClassDefaults() {
    const d = formulaDefaults(currentSchool(), currentClass());
    const [s1, s2] = d?.subjects ?? [];
    f.grade1Label.textContent = `Оценка от свидетелството – ${s1 ?? "1-ви предмет"}`;
    f.grade2Label.textContent = `Оценка от свидетелството – ${s2 ?? "2-ри предмет"}`;
    if (d?.weightsId) f.weights.value = d.weightsId;
    f.weightsHint.textContent = !d ? DEFAULT_WEIGHTS_HINT
        : d.scope === "aptitude" ? "Балът за тази паралелка включва изпит за проверка на способностите."
        : d.scope === "class" ? `Зададени според план-приема на паралелката: ${weightsText(d.weightsId)}`
        : d.scope === "school" ? `Зададени според план-приема – за всички паралелки на училището: ${weightsText(d.weightsId)}`
        : "Различни по паралелки: " + d.variants.map(v => `${weightsText(v.id)} (${v.count} пар.)`).join("; ") +
          ". Зададени са най-честите – избери паралелка за точния бал.";
}

function selectCalcSchool(id) {
    f.school.value = id;
    updateClassField();
    clearResult();
    saveForm();
}

function clearResult() {
    result.replaceChildren();
    for (const e of form.elements) e.removeAttribute?.("aria-invalid");
}

function showError(field, message) {
    field.setAttribute("aria-invalid", "true");
    field.focus();
    result.replaceChildren(el("p", "notice notice-error", message));
}

/* Приема „88,5“ и „88.5“ (до две цифри след запетаята); всичко друго е NaN. */
function readNumber(input) {
    const v = input.value.trim();
    return /^\d{1,3}([.,]\d{1,2})?$/.test(v) ? Number(v.replace(",", ".")) : NaN;
}

function calculate() {
    clearResult();
    const school = currentSchool();
    if (!school) return showError(f.school, "Избери училище.");
    if (school.aptitudeExam) {
        result.replaceChildren(el("p", "notice notice-info",
            `Балът в ${school.name} включва изпит за проверка на способностите, затова не може да се изчисли тук. ` +
            "Провери формулата и датите на изпита в обявата на училището."));
        return;
    }

    const selected = currentClass();
    if (selected?.aptitudeExam) {
        result.replaceChildren(el("p", "notice notice-info",
            "Балът за тази паралелка включва изпит за проверка на способностите, затова не може да се изчисли тук. " +
            `Минималният бал през ${data.meta.minScores.year} г. е ${formatPoints(selected.minScore)} т. Провери формулата и датите на изпита в обявата на училището.`));
        return;
    }

    const bel = readNumber(f.bel), math = readNumber(f.math);
    if (!(bel >= 0 && bel <= 100)) return showError(f.bel, "Резултатът от НВО по БЕЛ трябва да е число от 0 до 100.");
    if (!(math >= 0 && math <= 100)) return showError(f.math, "Резултатът от НВО по математика трябва да е число от 0 до 100.");
    if (!f.grade1.value) return showError(f.grade1, "Избери първата оценка от свидетелството.");
    if (!f.grade2.value) return showError(f.grade2, "Избери втората оценка от свидетелството.");

    const preset = WEIGHT_PRESETS.find(p => p.id === f.weights.value);
    const grade1 = Number(f.grade1.value), grade2 = Number(f.grade2.value);
    const score = computeScore({ bel, math, grade1, grade2 }, preset);
    const points = g => GRADES.find(x => x.value === g).points;

    const out = [
        el("p", "result-total", `${formatPoints(score.total)} от ${MAX_SCORE} т.`),
        el("p", "result-breakdown",
            `НВО: ${formatPoints(bel)} × ${preset.bel} + ${formatPoints(math)} × ${preset.math} = ${formatPoints(score.nvo)} т.; ` +
            `свидетелство: ${points(grade1)} + ${points(grade2)} = ${score.certificate} т.`)
    ];

    const cls = currentClass();
    const year = data.meta.minScores.year;
    if (cls) {
        out.push(verdictForClass(score.total, cls));
        if (cls.maxScore != null) {
            out.push(rangeViz(score.total, { min: cls.minScore, max: cls.maxScore },
                `Оцветено: баловете на приетите в паралелката през ${year} г. (${formatRange({ min: cls.minScore, max: cls.maxScore })} т.); чертичката е твоят бал (${formatPoints(score.total)} т.).`));
        }
        if (!cls.weights) {
            out.push(el("p", "hint", "Коефициентите на НВО за тази паралелка не са в данните. Провери ги в план-приема и ги избери по-горе – могат да променят бала с десетки точки."));
        }
    } else if (school.minScores) {
        out.push(verdictForRange(score.total, school), rangeViz(score.total, school.minScores,
            `Оцветено: минималните балове на паралелките през ${year} г. (${formatRange(school.minScores)} т.); чертичката е твоят бал (${formatPoints(score.total)} т.).`));
        if (formulaDefaults(school)?.scope === "mixed") {
            out.push(el("p", "hint", "Коефициентите в това училище са различни по паралелки – избери паралелка по-горе, за да се изчисли точният бал."));
        } else if (school.classes.length) {
            out.push(el("p", "hint", "За по-точно сравнение избери паралелка по-горе."));
        }
    } else {
        out.push(el("p", "verdict verdict-within", "За това училище няма въведени минимални балове за сравнение."));
    }
    out.push(historyComparison(score.total, school, cls));
    result.replaceChildren(...out);
    track("calc/" + (cls ? `${school.id}/${cls.code ?? cls.name}` : school.id), `Калкулатор: ${school.name}`);
}

const HISTORY_LEVELS = {
    above: "Над минимума", edge: `Близо (±${EDGE_MARGIN} т.)`, below: "Под минимума", within: "В диапазона"
};

/* Таблица: твоят бал спрямо минималните балове от предходните години (по паралелка, ако е избрана). */
function historyComparison(total, school, cls) {
    const rows = compareWithHistory(school, cls, total);
    const box = el("div", "history-compare");
    box.append(el("h3", null, "Спрямо предходните години"));
    if (!rows.length) {
        box.append(el("p", "hint", cls
            ? "За тази паралелка няма минимален бал от предходни години със същия код – специалностите често се преименуват и преномерират."
            : "За това училище няма данни за предходни години."));
        return box;
    }

    const table = el("table", "class-table");
    const head = el("tr");
    head.append(el("th", null, "Година"), el("th", "num", cls ? "Минимален бал" : "Минимални балове"),
        el("th", "num", "Разлика"), el("th", null, "Спрямо твоя бал"));
    const thead = el("thead");
    thead.append(head);
    const body = el("tbody");
    for (const r of rows) {
        const tr = el("tr");
        const th = el("th", null, String(r.year));
        th.scope = "row";
        const sign = r.diff > 0 ? "+" : r.diff < 0 ? "−" : "";
        tr.append(th, el("td", "num", formatRange(r)),
            el("td", "num", `${sign}${formatPoints(Math.abs(r.diff))} т.`),
            el("td", `history-${r.level}`, HISTORY_LEVELS[r.level]));
        body.append(tr);
    }
    table.append(thead, body);
    const wrap = el("div", "table-wrap");
    wrap.append(table);
    box.append(wrap, el("p", "hint",
        `Разликата е между твоя бал (${formatPoints(total)} т.) и ${cls ? "минимума" : "най-ниския минимум"} за годината. ` +
        "Сравнението е ориентир: формулата, местата и кандидатите се променят всяка година."));
    return box;
}

function verdict(level, label, text) {
    const p = el("p", `verdict verdict-${level}`);
    p.append(el("span", "verdict-label", label), document.createTextNode(text));
    return p;
}

function verdictForClass(total, cls) {
    const year = data.meta.minScores.year;
    const { level, diff } = assessAgainstMinimum(total, cls.minScore);
    const min = formatPoints(cls.minScore);
    const d = formatPoints(Math.abs(diff));
    const of = `минималния бал на паралелката през ${year} г. (${min} т.)`;
    if (level === "above") return verdict(level, `Над минимума за ${year} г.`, `С ${d} т. над ${of}.`);
    if (level === "below") return verdict(level, `Под минимума за ${year} г.`, `С ${d} т. под ${of}.`);
    return verdict(level, `Близо до минимума (±${EDGE_MARGIN} т.)`, `${diff >= 0 ? "Над" : "Под"} ${of} с ${d} т. Минимумът се променя всяка година, затова е възможно и да влезеш, и да не влезеш.`);
}

function verdictForRange(total, school) {
    const year = data.meta.minScores.year;
    const { min, max } = school.minScores;
    const { level } = assessAgainstRange(total, min, max);
    const fmt = n => formatPoints(Math.abs(n));
    switch (level) {
        case "above":
            return verdict(level, "Над минимума на всички паралелки",
                `С ${fmt(total - max)} т. над най-високия минимален бал в училището през ${year} г. (${formatPoints(max)} т.).`);
        case "below":
            return verdict(level, "Под минимума на всички паралелки",
                `До най-ниския минимален бал в училището през ${year} г. (${formatPoints(min)} т.) не достигат ${fmt(min - total)} т.`);
        case "edge":
            return verdict(level, `Близо до минимума (±${EDGE_MARGIN} т.)`,
                `${total >= min ? "Над" : "Под"} най-ниския минимален бал в училището през ${year} г. (${formatPoints(min)} т.) с ${fmt(total - min)} т.`);
        default:
            return verdict(level, "Зависи от паралелката", total >= max
                ? `Над минимума на всички паралелки, но над най-високия (${formatPoints(max)} т.) разликата е само ${fmt(total - max)} т.`
                : `Над най-ниския минимален бал в училището (${formatPoints(min)} т.) с ${fmt(total - min)} т., но под най-високия (${formatPoints(max)} т.) с ${fmt(max - total)} т. Провери минимума на паралелката, която те интересува.`);
    }
}

/* Лента: оцветеният участък е диапазонът (min–max), чертичката е твоят бал. */
function rangeViz(total, { min, max }, caption) {
    const axisMin = Math.max(0, Math.floor((Math.min(min, total) - 20) / 10) * 10);
    const axisMax = Math.min(MAX_SCORE, Math.ceil((Math.max(max, total) + 20) / 10) * 10);
    const pos = v => ((v - axisMin) / (axisMax - axisMin)) * 100;

    const wrap = el("div", "range-viz");
    const track = el("div", "range-track");
    track.setAttribute("aria-hidden", "true");
    const band = el("div", "range-band");
    band.style.left = pos(min) + "%";
    band.style.width = Math.max(pos(max) - pos(min), 1) + "%";
    const marker = el("div", "range-marker");
    marker.style.left = pos(total) + "%";
    track.append(band, marker);

    const labels = el("div", "range-labels");
    labels.setAttribute("aria-hidden", "true");
    labels.append(el("span", null, String(axisMin)), el("span", null, String(axisMax)));

    wrap.append(track, labels, el("p", "range-caption", caption));
    return wrap;
}

/* ---------- Запазване на формата в браузъра ---------- */

const STORED_FIELDS = ["school", "cls", "weights", "bel", "math", "grade1", "grade2"];

function saveForm() {
    try {
        localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(STORED_FIELDS.map(k => [k, f[k].value]))));
    } catch { /* localStorage може да е забранен – формата работи и без него */ }
}

function loadForm() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null"); } catch { return; }
    if (!saved || typeof saved !== "object") return;
    if (schoolsById.has(saved.school)) f.school.value = saved.school;
    updateClassField();
    for (const k of ["cls", "weights", "bel", "math", "grade1", "grade2"]) {
        if (typeof saved[k] !== "string") continue;
        f[k].value = saved[k];
        // Стойност, която вече я няма в падащото меню, става празна; връщаме на подразбиране.
        if (f[k].tagName === "SELECT" && f[k].value !== saved[k]) f[k].selectedIndex = 0;
    }
    applyClassDefaults();
}

form.addEventListener("submit", e => { e.preventDefault(); calculate(); });
form.addEventListener("reset", () => {
    // Изчакваме браузъра да изчисти полетата, после обновяваме зависимите.
    setTimeout(() => { updateClassField(); clearResult(); saveForm(); });
});
form.addEventListener("change", e => {
    if (e.target === f.school) updateClassField();
    if (e.target === f.cls) applyClassDefaults();
    clearResult();   // старият резултат вече не отговаря на въведеното
    saveForm();
});
form.addEventListener("input", saveForm);

/* ---------- Къде да кандидатствам? ---------- */

const CHANCES_KEY = "varna-chances-v1";
const chancesForm = $("chances-form");
const chancesResult = $("chances-result");
const ch = { bel: $("chances-bel"), math: $("chances-math"), grades: new Map() };
const LEVELS = {
    above: { label: "Над минимума", filter: "Над" },
    edge: { label: "Близо до минимума", filter: "Близо" },
    below: { label: "Под минимума", filter: "Под" },
    missing: { label: "Липсва оценка" },
    unknown: { label: "Няма формула" },
    aptitude: { label: "Изпит за способности" }
};
let chancesState = { wishes: [], filter: "all", school: "all", shown: false };

function fillChancesForm() {
    const box = $("chances-grades");
    for (const s of DIPLOMA_SUBJECTS) {
        const field = el("div", "field");
        const id = "chances-grade-" + s.id;
        const label = el("label", null, s.name);
        label.htmlFor = id;
        const sel = el("select");
        sel.id = id;
        sel.name = "grade-" + s.id;
        sel.append(option("", "Не е въведена"), ...GRADES.map(g => option(String(g.value), g.label)));
        field.append(label, sel);
        box.append(field);
        ch.grades.set(s.id, sel);
    }
}

function chancesInput() {
    const grades = {};
    for (const [id, sel] of ch.grades) if (sel.value) grades[id] = Number(sel.value);
    return { bel: readNumber(ch.bel), math: readNumber(ch.math), grades };
}

function saveChances() {
    try {
        const grades = Object.fromEntries([...ch.grades].map(([id, sel]) => [id, sel.value]));
        localStorage.setItem(CHANCES_KEY, JSON.stringify({
            bel: ch.bel.value, math: ch.math.value, grades,
            wishes: chancesState.wishes, filter: chancesState.filter, school: chancesState.school, shown: chancesState.shown
        }));
    } catch { /* без localStorage работи, но не помни */ }
}

function loadChances() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(CHANCES_KEY) ?? "null"); } catch { return; }
    if (!saved || typeof saved !== "object") return;
    if (typeof saved.bel === "string") ch.bel.value = saved.bel;
    if (typeof saved.math === "string") ch.math.value = saved.math;
    for (const [id, sel] of ch.grades) {
        const v = saved.grades?.[id];
        if (typeof v === "string") { sel.value = v; if (sel.value !== v) sel.selectedIndex = 0; }
    }
    const keys = new Set(data.schools.flatMap(s => s.classes.map(c => classKey(s, c))));
    chancesState.wishes = Array.isArray(saved.wishes) ? saved.wishes.filter(k => keys.has(k)) : [];
    if (typeof saved.filter === "string" && (saved.filter === "all" || saved.filter === "wishes" || LEVELS[saved.filter])) chancesState.filter = saved.filter;
    if (typeof saved.school === "string" && (saved.school === "all" || schoolsById.has(saved.school))) chancesState.school = saved.school;
    if (saved.shown) showChances({ quiet: true });
}

function chancesError(field, message) {
    field.setAttribute("aria-invalid", "true");
    field.focus();
    chancesResult.replaceChildren(el("p", "notice notice-error", message));
}

/* quiet: при автоматично обновяване (зареждане, промяна) не местим фокуса и не показваме грешки. */
function showChances({ quiet = false } = {}) {
    for (const e of chancesForm.elements) e.removeAttribute?.("aria-invalid");
    const input = chancesInput();
    const bad = !(input.bel >= 0 && input.bel <= 100) ? [ch.bel, "Резултатът от НВО по БЕЛ трябва да е число от 0 до 100."]
        : !(input.math >= 0 && input.math <= 100) ? [ch.math, "Резултатът от НВО по математика трябва да е число от 0 до 100."]
        : !Object.keys(input.grades).length ? [ch.grades.get("bel"), "Избери поне една оценка от свидетелството."]
        : null;
    if (bad) {
        // Докато се пише („88,“) списъкът остава включен и се обновява щом данните станат валидни.
        if (quiet) chancesResult.replaceChildren(el("p", "notice notice-info", bad[1]));
        else chancesError(...bad);
        return;
    }
    chancesState.shown = true;
    renderChances(assessAll(data.schools, input));
    saveChances();
    if (!quiet) track("chances/show", "Къде да кандидатствам?");
}

function renderChances(rows) {
    const byKey = new Map(rows.map(r => [classKey(r.school, r.cls), r]));
    const wishes = chancesState.wishes.map(k => byKey.get(k)).filter(Boolean);
    const counts = countLevels(rows);
    const year = data.meta.minScores.year;

    const summary = el("p", "chances-summary",
        `Сравнено с минималните балове от ${year} г. (${data.meta.minScores.round}. етап на класиране): ` +
        `над минимума – ${counts.above}, близо (±${EDGE_MARGIN} т.) – ${counts.edge}, под минимума – ${counts.below} паралелки.`);
    if (counts.missing) summary.append(` За ${counts.missing} липсва оценка от свидетелството.`);

    // Филтри: ниво и училище
    const bar = el("div", "chances-filters");
    const chips = el("div", "chip-group");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "Покажи");
    const chipDefs = [["all", `Всички (${rows.length})`], ["above", `Над (${counts.above})`], ["edge", `Близо (${counts.edge})`],
        ["below", `Под (${counts.below})`], ["wishes", `Моите желания (${wishes.length})`]];
    for (const [id, text] of chipDefs) {
        const b = el("button", "chip", text);
        b.type = "button";
        b.setAttribute("aria-pressed", String(chancesState.filter === id));
        b.addEventListener("click", () => { chancesState.filter = id; saveChances(); renderChances(rows); });
        chips.append(b);
    }
    const schoolSel = el("select");
    schoolSel.setAttribute("aria-label", "Училище");
    schoolSel.append(option("all", "Всички училища"),
        ...data.schools.filter(s => s.classes.length).map(s => option(s.id, s.name)));
    schoolSel.value = chancesState.school;
    schoolSel.addEventListener("change", () => { chancesState.school = schoolSel.value; saveChances(); renderChances(rows); });
    bar.append(chips, schoolSel);

    const out = [summary, bar];
    if (wishes.length && chancesState.filter !== "wishes") out.push(wishesBox(wishes, rows));

    let list = chancesState.filter === "wishes" ? wishes
        : rows.filter(r => chancesState.filter === "all" || r.level === chancesState.filter);
    if (chancesState.school !== "all") list = list.filter(r => r.school.id === chancesState.school);

    if (chancesState.filter === "wishes") {
        out.push(wishes.length ? wishesBox(wishes, rows) : el("p", "notice notice-info", "Още нямаш избрани паралелки. Отметни квадратчето пред паралелка, за да я добавиш."));
    } else if (!list.length) {
        out.push(el("p", "notice notice-info", "Няма паралелки с този филтър."));
    } else {
        const ul = el("ul", "chance-list");
        ul.append(...list.map(r => chanceRow(r, rows)));
        out.push(ul);
    }
    const otherAptitude = data.schools.filter(s => s.aptitudeExam && !s.classes.length);
    if (otherAptitude.length) {
        out.push(el("p", "hint", `Не са в списъка (прием с изпит за способности): ${otherAptitude.map(s => s.name).join(", ")}.`));
    }
    chancesResult.replaceChildren(...out);
}

function toggleWish(key, on, rows) {
    const w = chancesState.wishes.filter(k => k !== key);
    if (on) { w.push(key); track("wish/" + key, "Желание: " + key); }
    chancesState.wishes = w;
    saveChances();
    const focusedTick = document.activeElement?.matches?.(".chance input[type=checkbox]");
    renderChances(rows);
    // Списъкът се изрисува наново – връщаме фокуса на същото квадратче (клавиатура, екранен четец).
    if (focusedTick) chancesResult.querySelector(`.chance[data-key="${CSS.escape(key)}"] input[type=checkbox]`)?.focus({ preventScroll: true });
}

function moveWish(key, delta, rows) {
    const w = [...chancesState.wishes];
    const i = w.indexOf(key), j = i + delta;
    if (i < 0 || j < 0 || j >= w.length) return;
    [w[i], w[j]] = [w[j], w[i]];
    chancesState.wishes = w;
    saveChances();
    renderChances(rows);
    // Фокусът остава на същия бутон в новата позиция.
    chancesResult.querySelector(`.wish-list [data-key="${CSS.escape(key)}"] .wish-${delta < 0 ? "up" : "down"}:not(:disabled)`)?.focus();
}

function wishesBox(wishes, rows) {
    const box = el("div", "wishes");
    box.append(el("h3", null, "Моите желания"),
        el("p", "hint", "В заявлението желанията се подреждат по приоритет – първото е най-желаното. Тук можеш да пробваш подредбата."));
    const ol = el("ol", "wish-list");
    wishes.forEach((r, i) => {
        const key = classKey(r.school, r.cls);
        const li = el("li", "wish");
        li.dataset.key = key;
        const text = el("div", "wish-text");
        text.append(el("span", "wish-class", r.cls.name), el("span", "wish-school", r.school.name));
        li.append(el("span", "wish-num", `${i + 1}.`));
        const tools = el("div", "wish-tools");
        const btn = (cls, label, title, fn, disabled) => {
            const b = el("button", "icon-button " + cls, label);
            b.type = "button";
            b.title = title;
            b.setAttribute("aria-label", `${title}: ${r.cls.name}, ${r.school.name}`);
            b.disabled = disabled;
            b.addEventListener("click", fn);
            return b;
        };
        tools.append(levelBadge(r),
            btn("wish-up", "↑", "По-напред", () => moveWish(key, -1, rows), i === 0),
            btn("wish-down", "↓", "По-назад", () => moveWish(key, 1, rows), i === wishes.length - 1),
            btn("wish-remove", "×", "Махни от желанията", () => toggleWish(key, false, rows), false));
        li.append(text, tools);
        ol.append(li);
    });
    box.append(ol);
    return box;
}

function levelBadge(r) {
    const text = r.level === "above" || r.level === "edge" || r.level === "below"
        ? `${LEVELS[r.level].label} ${r.diff >= 0 ? "+" : "−"}${formatPoints(Math.abs(r.diff))}`
        : LEVELS[r.level].label;
    return el("span", `level-badge level-${r.level}`, text);
}

function chanceRow(r, rows) {
    const key = classKey(r.school, r.cls);
    const li = el("li", `chance level-row-${r.level}`);
    li.dataset.key = key;

    const tick = el("input");
    tick.type = "checkbox";
    tick.checked = chancesState.wishes.includes(key);
    tick.setAttribute("aria-label", `Добави в „Моите желания“: ${r.cls.name}, ${r.school.name}`);
    tick.addEventListener("change", () => toggleWish(key, tick.checked, rows));

    const main = el("div", "chance-main");
    const schoolLink = el("button", "link-button", r.school.name);
    schoolLink.type = "button";
    schoolLink.addEventListener("click", () => openSchool(r.school.id));
    main.append(el("span", "chance-class", r.cls.name), schoolLink, el("p", "chance-detail", chanceDetail(r)));
    if (r.cls.places) main.append(el("p", "chance-detail", `${formatPlaces(r.cls.places)} през ${data.meta.minScores.year} г.`));
    const hist = historyText(r);
    if (hist) main.append(el("p", "chance-history", hist));

    li.append(tick, main, levelBadge(r));
    return li;
}

function chanceDetail(r) {
    const year = data.meta.minScores.year;
    const min = `мин. ${year} г.: ${formatPoints(r.cls.minScore)} т.`;
    if (r.level === "aptitude") return `Балът включва изпит за проверка на способностите – не може да се изчисли тук; ${min}`;
    if (r.level === "unknown") return `Формулата за бала не е в данните; ${min}`;
    if (r.level === "missing") return `Нужна е оценка по: ${r.missing.join(", ").toLocaleLowerCase("bg")}; ${min}`;
    const [s1, s2] = r.cls.certificateSubjects.map(s => s.toLocaleLowerCase("bg"));
    return `Твоят бал: ${formatPoints(r.score.total)} т. (НВО ${r.cls.weights.bel} × БЕЛ + ${r.cls.weights.math} × мат. = ${formatPoints(r.score.nvo)}; ` +
        `${s1} + ${s2} = ${r.score.certificate}) · ${min}`;
}

function historyText(r) {
    if (!r.history.length) return "";
    const list = r.history.map(h => `${h.year} – ${formatPoints(h.minScore)}`).join(", ");
    const harder = r.harderYears?.length && r.diff >= EDGE_MARGIN
        ? ` Внимание: през ${r.harderYears.join(", ")} г. минимумът е бил по-висок или на по-малко от ${EDGE_MARGIN} т. от бала ти.` : "";
    return `Същата паралелка в предходни години: ${list} т.${harder}`;
}

chancesForm.addEventListener("submit", e => { e.preventDefault(); showChances(); });
chancesForm.addEventListener("reset", () => setTimeout(() => {
    chancesState.shown = false;
    chancesResult.replaceChildren();
    saveChances();
}));
// След първото показване списъкът се обновява при всяка промяна.
chancesForm.addEventListener("change", () => { saveChances(); if (chancesState.shown) showChances({ quiet: true }); });
chancesForm.addEventListener("input", e => {
    saveChances();
    if (chancesState.shown && e.target.tagName === "INPUT") showChances({ quiet: true });
});

/* ---------- Филтри и източници ---------- */

function fillFilters() {
    const used = new Set(data.schools.map(s => s.type));
    const types = [{ id: "all", plural: "Всички" }, ...data.types.filter(t => used.has(t.id))];
    $("type-filter").replaceChildren(...types.map(t => {
        const count = filterSchools(data.schools, { type: t.id }).length;
        const chip = el("button", `chip type-${t.id}`);
        if (t.id !== "all") chip.append(icon(t.id));
        chip.append(`${t.plural} (${count})`);
        chip.type = "button";
        chip.dataset.type = t.id;
        chip.addEventListener("click", () => { typeFilter = t.id; renderSchools(); });
        return chip;
    }));
    // Последното деление е над най-високия „вход“, за да няма празен ход на плъзгача
    const highest = Math.max(...data.schools.filter(s => s.minScores).map(s => s.minScores.min));
    maxScoreInput.max = String(Math.ceil(highest / 10) * 10 + 10);
    maxScoreInput.value = maxScoreInput.max;
    sortSelect.append(...SORT_MODES.map(m => option(m.id, m.label)));
}

function fillSources() {
    const { updated, minScores, sources } = data.meta;
    const date = new Date(updated + "T00:00:00").toLocaleDateString("bg-BG", { day: "numeric", month: "long", year: "numeric" });
    $("data-info").textContent =
        `Данните са обновени на ${date.replace(/\.$/, "")}. Баловете са минималните след ${minScores.round}. етап на класиране през ${minScores.year} г. ${minScores.note}`;
    // Паралелките са от последния прием; за следващия план-приемът още може да се промени.
    const nextYear = data.calendar && data.calendar.year > minScores.year ? data.calendar.year : null;
    const next = nextYear ? `За приема през ${nextYear} г.` : "За следващия прием";
    $("schools-year").textContent = `Показаните паралелки, балове и формули са от кандидатстването през ${minScores.year} г. ${nextYear ? `През ${nextYear} г.` : "При следващия прием"} те може да са различни, затова провери актуалния план-прием на РУО – Варна.`;
    $("chances-year").textContent = `Паралелките, баловете и формулите са от приема през ${minScores.year} г. ${next} може да са други – провери новия план-прием на РУО – Варна.`;
    $("source-list").replaceChildren(...sources.map(s => {
        const li = el("li");
        li.append(externalLink(s.url, s.title));
        return li;
    }));
}

searchInput.addEventListener("input", renderSchools);
maxScoreInput.addEventListener("input", renderSchools);
sortSelect.addEventListener("change", renderSchools);
searchInput.closest("form").addEventListener("submit", e => e.preventDefault());
$("clear-filters").addEventListener("click", () => {
    searchInput.value = "";
    typeFilter = "all";
    maxScoreInput.value = maxScoreInput.max;
    sortSelect.value = "default";
    renderSchools();
    searchInput.focus();
});

/* ---------- Частни училища ---------- */

function privateCard(school) {
    const card = el("article", "private-card");
    if (school.image) {
        const credit = el("p", "image-credit", `Емблема: ${school.imageCredit.author}, `);
        credit.append(externalLink(school.imageCredit.url, "източник"));
        card.append(schoolImage(school, "(max-width: 600px) 100vw, 400px", "Емблемата на " + school.name), credit);
    }
    card.append(el("p", "private-kind", school.kind), el("h3", null, school.name));

    const programs = el("ul", "private-programs");
    programs.append(...school.programs.map(p => el("li", null, p)));
    card.append(programs);

    const details = el("ul", "private-details");
    const row = (name, ...content) => {
        const li = el("li");
        const text = el("span");
        text.append(...content);
        li.append(icon(name), text);
        details.append(li);
    };
    row("admission", el("strong", null, "Прием: "), school.admission);
    if (school.deadlines) row("calendar-plus", el("strong", null, "Срокове: "), school.deadlines);
    row("map-pin", school.address, " (", externalLink(mapsUrl(school), "на картата"), ")");
    const phone = el("a", null, school.phone);
    phone.href = phoneHref(school.phone);
    row("phone", phone);
    card.append(details);

    const actions = el("div", "card-actions");
    const admission = externalLink(school.admissionUrl, "Условия за прием", "button button-primary");
    admission.setAttribute("aria-label", "Условия за прием – " + school.name);
    const site = externalLink(school.website, "Официален сайт", "button button-secondary");
    site.setAttribute("aria-label", "Официален сайт – " + school.name);
    actions.append(admission, site);
    card.append(el("p", "hint", `По данни на училището за ${school.schoolYear} г.`), actions);
    return card;
}

function renderPrivate() {
    const list = data.privateSchools;
    if (!list) {
        $("private").hidden = true;
        document.querySelector('.site-nav a[href="#private"]').hidden = true;
        return;
    }
    $("private-grid").replaceChildren(...list.schools.map(privateCard));
    const date = new Date(list.checked + "T00:00:00").toLocaleDateString("bg-BG", { day: "numeric", month: "long", year: "numeric" });
    $("private-info").textContent = `Данните са от сайтовете на училищата, проверени на ${date.replace(/\.$/, "")}. Списъкът може да не е пълен. Подредбата е по азбучен ред и не е класация.`;
}

/* ---------- Брояч в началото ---------- */

function renderCountdown() {
    const box = $("countdown");
    const next = data.calendar && countdown(data.calendar.events, todayIso());
    if (!next) { box.hidden = true; return; }
    const { event, days } = next;
    $("countdown-number").textContent = days === 0 ? "Днес" : String(days);
    $("countdown-label").textContent = days === 0 ? event.title : `${days === 1 ? "ден" : "дни"} до${event.title.startsWith("НВО") ? "" : ":"} ${event.title}`;
    $("countdown-date").textContent = formatEventDate(event);
    box.classList.remove("is-loading");
}

/* ---------- Важни дати ---------- */

let datesFilter = "all";

function eventItem(e, today, next) {
    const status = eventStatus(e, today);
    const li = el("li", `event event-${e.group} event-${status}`);
    if (e === next) li.classList.add("event-next");
    const when = el("div", "event-date", formatEventDate(e));
    const body = el("div", "event-body");
    body.append(el("p", "event-title", e.title));
    if (status === "upcoming" && e === next) when.append(el("span", "event-left", formatDaysLeft(daysBetween(today, e.start))));
    const meta = el("p", "event-meta");
    meta.append(el("span", `event-tag tag-${e.group}`, EVENT_GROUPS[e.group].label));
    if (status === "now") meta.append(el("span", "event-status", "сега"));
    else if (status === "past") meta.append(el("span", "event-status", "минало"));
    body.append(meta);
    if (e.note) body.append(el("p", "event-note", e.note));
    li.append(when, body);
    if (status !== "past") {
        const add = el("a", "event-add");
        add.href = `calendar/${e.id}.ics`;
        add.title = "Добави в календара";
        add.setAttribute("aria-label", "Добави в календара: " + e.title);
        add.append(icon("calendar-plus"));
        li.append(add);
    }
    return li;
}

function renderDates() {
    const section = $("dates");
    const cal = data.calendar;
    if (!cal) { section.hidden = true; return; }
    $("dates-heading").textContent = cal.title;
    const today = todayIso();
    const next = nextEvent(cal.events, today);

    if (next) {
        const box = el("div", "notice notice-info dates-next");
        box.append(el("strong", null, eventStatus(next, today) === "now" ? "Сега: " : "Предстои: "),
            `${next.title} – ${formatEventDate(next)}`);
        $("dates-next").replaceChildren(box);
    } else {
        $("dates-next").replaceChildren(el("p", "notice notice-info", `Кампанията за ${cal.year} г. приключи.`));
    }

    const counts = { all: cal.events.length };
    for (const e of cal.events) counts[e.group] = (counts[e.group] ?? 0) + 1;
    const chips = [["all", "Всички"], ...Object.entries(EVENT_GROUPS).filter(([id]) => counts[id]).map(([id, g]) => [id, g.label])]
        .map(([id, label]) => {
            const b = el("button", "chip", `${label} (${counts[id]})`);
            b.type = "button";
            b.setAttribute("aria-pressed", String(datesFilter === id));
            b.addEventListener("click", () => { datesFilter = id; renderDates(); });
            return b;
        });
    $("dates-filters").replaceChildren(...chips);

    const events = cal.events.filter(e => datesFilter === "all" || e.group === datesFilter);
    const add = $("calendar-add");
    add.href = `calendar/${datesFilter}.ics`;
    add.replaceChildren(icon("calendar-plus"), datesFilter === "all"
        ? `Добави всички дати в календара (${events.length})`
        : `Добави в календара: ${EVENT_GROUPS[datesFilter].label} (${events.length})`);

    const months = groupByMonth(events).map(m => {
        const box = el("div", "dates-month");
        box.append(el("h3", null, m.label));
        const ul = el("ul", "event-list");
        ul.append(...m.events.map(e => eventItem(e, today, next)));
        box.append(ul);
        return box;
    });
    $("dates-list").replaceChildren(...months);

    const src = $("dates-sources");
    src.replaceChildren("Източници: ");
    cal.sources.forEach((s, i) => {
        if (i) src.append("; ");
        src.append(externalLink(s.url, s.title));
    });
    src.append(". Датите може да бъдат променени – проверявай в сайта на МОН и РУО – Варна.");
}

/* ---------- НВО: тестове от предишни години ---------- */

/* Таблица с тестовете в частта за всеки предмет (#exams-bel и #exams-math). */
function renderExams() {
    const exams = data.exams;
    for (const key of Object.keys(EXAM_SUBJECTS)) {
        const list = $(`exams-${key}`);
        if (!exams) { list.closest("details").hidden = true; continue; }
        const table = el("table", "exams-table");
        const head = el("tr");
        head.append(...["Година", "Тест с отговори"].map(label => {
            const th = el("th", "", label);
            th.scope = "col";
            return th;
        }));
        const thead = el("thead");
        thead.append(head);
        const body = el("tbody");
        for (const y of exams.years) {
            const row = el("tr");
            const yearCell = el("th", "", String(y.year));
            yearCell.scope = "row";
            const cell = el("td");
            const url = y[key];
            cell.append(url ? externalLink(url, `Тест от ${y.year} г. (PDF)`) : externalLink(exams.archiveUrl, "В архива на МОН"));
            const hints = [y.minutes[key] && `първа част: ${y.minutes[key]} мин.`, y.note, url && !isMonUrl(url) && `копие в ${new URL(url).hostname}`].filter(Boolean);
            if (hints.length) cell.append(el("div", "hint", hints.join(" · ")));
            row.append(yearCell, cell);
            body.append(row);
        }
        table.append(thead, body);
        list.replaceChildren(table);

        const note = $(`exams-${key}-note`);
        note.replaceChildren("Всички изпитни материали и ключове: ");
        note.append(externalLink(exams.archiveUrl, "архив на МОН"));
        note.append(". Файловете не се съхраняват в този сайт.");
    }
    // Връзка към нещо в затворен подраздел го отваря (не всички браузъри го правят сами).
    $("nvo").addEventListener("click", ev => {
        const link = ev.target.closest('a[href^="#"]');
        const details = link && $(link.hash.slice(1))?.closest("details");
        if (details) details.open = true;
    });
}

/* ---------- Меню ---------- */

/* Отбелязва в закаченото меню раздела, който се чете в момента. */
function trackSection() {
    const items = [...$("site-nav").querySelectorAll("a")].map(link => ({ link, section: $(link.hash.slice(1)) })).filter(i => i.section);
    let current = null, queued = false;
    const update = () => {
        queued = false;
        const line = $("site-nav").offsetHeight + 40;
        const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
        const visible = items.filter(i => !i.section.hidden);
        const next = atEnd ? visible.at(-1) : visible.findLast(i => i.section.getBoundingClientRect().top <= line) ?? null;
        if (next === current) return;
        current?.link.removeAttribute("aria-current");
        next?.link.setAttribute("aria-current", "location");
        current = next;
    };
    const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    addEventListener("scroll", queue, { passive: true });
    addEventListener("resize", queue);
    update();
}

/* ---------- Светла и тъмна тема ---------- */

const THEME_KEY = "varna-theme";

/* Началната тема е зададена в <head>. Избор, който съвпада с устройството, не се пази – сайтът пак го следва. */
function setupTheme() {
    const root = document.documentElement;
    const system = matchMedia("(prefers-color-scheme: dark)");
    const systemTheme = () => system.matches ? "dark" : "light";
    const button = $("theme-toggle");
    const apply = theme => {
        root.dataset.theme = theme;
        $("theme-label").textContent = theme === "dark" ? "Светла тема" : "Тъмна тема";
    };
    const saved = () => { try { return localStorage.getItem(THEME_KEY); } catch { return null; } };
    button.addEventListener("click", () => {
        const theme = root.dataset.theme === "dark" ? "light" : "dark";
        apply(theme);
        try {
            if (theme === systemTheme()) localStorage.removeItem(THEME_KEY);
            else localStorage.setItem(THEME_KEY, theme);
        } catch { /* без localStorage изборът важи до затваряне на страницата */ }
    });
    system.addEventListener("change", () => { if (!saved()) apply(systemTheme()); });
    apply(root.dataset.theme);
    button.hidden = false;
}

setupTheme();
startFestive();

/* ---------- Старт ---------- */

async function init() {
    try {
        // „no-cache“: браузърът винаги пита сървъра дали данните са нови (GitHub Pages ги кешира 10 мин.);
        // ако не са, файлът не се тегли отново.
        const response = await fetch(DATA_URL, { cache: "no-cache" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        data = prepareData(await response.json());
    } catch (err) {
        console.error("Грешка при зареждане на данните:", err);
        resultsCount.textContent = "";
        grid.replaceChildren(el("p", "notice notice-error",
            location.protocol === "file:"
                ? "Данните не могат да се заредят, когато страницата е отворена директно като файл. Отвори я през локален сървър (например Live Server във VS Code)."
                : "Данните за училищата не можаха да се заредят. Опитай да презаредиш страницата."));
        return;
    }
    data.schools = sortSchools(data.schools, "name");   // картите и падащите менюта са по азбучен ред
    schoolsById = new Map(data.schools.map(s => [s.id, s]));

    fillFilters();
    fillStaticOptions();
    fillSources();
    loadForm();
    fillChancesForm();
    loadChances();
    renderCountdown();
    renderDates();
    renderExams();
    renderPrivate();
    renderSchools();
    syncDialogWithHash();
    window.addEventListener("hashchange", syncDialogWithHash);
    if (location.hash === "#map") await showView("map");   // връзка направо към картата
    // Браузърът е скочил към #раздела, преди картите да се заредят и да го избутат надолу – отиваме пак.
    if (location.hash.length > 1) $(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
    trackSection();
}

init();
