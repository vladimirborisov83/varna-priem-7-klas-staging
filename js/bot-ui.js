/* Прозорецът на БЕЛМА. Добавя се само от tools/build.mjs (засега само в тестовата версия). */

import { MAX_QUESTION, conversation, errorText, parseAnswer, personalData } from "./bot.js?v=cc63d3c";

const endpoint = document.querySelector('meta[name="bot-url"]')?.content;
const EXAMPLES = ["Къде мога да вляза с 380 точки?", "Кога е НВО по математика?", "Как да подредя желанията си?"];

let history = [];
let busy = false;

/** Създава елемент; текстът винаги е textContent (никога innerHTML). */
function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = text;
    return e;
}

function button(className, text, onClick) {
    const b = el("button", className, text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
}

function link({ text, href }) {
    const id = href.startsWith("#") ? href.slice(1) : null;
    const isSchool = id?.startsWith("school-");
    if (id && !isSchool && !document.getElementById(id)) return document.createTextNode(text);   // измислен адрес
    const a = el("a", null, text);
    a.href = href;
    if (id) {
        a.addEventListener("click", () => { if (isSchool || matchMedia("(max-width: 600px)").matches) close(); });
    } else {
        a.target = "_blank";
        a.rel = "noopener noreferrer";
    }
    return a;
}

function inline(parts) {
    return parts.map(p => {
        if (p.href) return link(p);
        if (!p.bold) return document.createTextNode(p.text);
        const strong = el("strong");
        strong.append(...inline(p.bold));
        return strong;
    });
}

function answerNodes(text) {
    return parseAnswer(text).map(block => {
        const e = el(block.type);
        if (block.type === "p") e.append(...inline(block.parts));
        else e.append(...block.items.map(parts => { const li = el("li"); li.append(...inline(parts)); return li; }));
        return e;
    });
}

/* ---------- Прозорец ---------- */

const panel = el("section", "bot-panel");
panel.id = "bot";
panel.hidden = true;
panel.setAttribute("role", "dialog");
panel.setAttribute("aria-labelledby", "bot-title");

const header = el("div", "bot-header");
const title = el("h2", null, "БЕЛМА");
title.id = "bot-title";
const closeButton = button("bot-close", "×", () => close());
closeButton.setAttribute("aria-label", "Затвори");
header.append(title, button("bot-reset", "Нов разговор", () => reset()), closeButton);

const log = el("div", "bot-log");
log.setAttribute("role", "log");
log.setAttribute("aria-label", "Разговор с БЕЛМА");
log.tabIndex = 0;

const form = el("form", "bot-form");
const input = el("textarea");
input.setAttribute("aria-label", "Твоят въпрос");
input.rows = 2;
input.maxLength = MAX_QUESTION;
input.placeholder = "Напиши въпрос…";
const send = el("button", "button button-primary", "Питай");
send.type = "submit";
form.append(input, send);
panel.append(header, log, form,
    el("p", "bot-note", "Изкуствен интелект – може да греши. Важното провери в РУО – Варна. Не пиши имена, ЕГН и телефони."));

const opener = button("bot-open", "Питай БЕЛМА", () => open());
opener.setAttribute("aria-expanded", "false");

function open() {
    panel.hidden = false;
    opener.hidden = true;
    input.focus();
}

function close() {
    panel.hidden = true;
    opener.hidden = false;
    opener.focus({ preventScroll: true });
}

panel.addEventListener("keydown", e => { if (e.key === "Escape") close(); });

/* ---------- Разговор ---------- */

function add(className, ...nodes) {
    const message = el("div", "bot-message " + className);
    message.append(...nodes);
    log.append(message);
    log.scrollTop = className === "bot-answer" ? message.offsetTop - log.offsetTop - 8 : log.scrollHeight;
    return message;
}

function reset() {
    if (busy) return;
    history = [];
    log.replaceChildren();
    const examples = el("div", "bot-examples");
    examples.append(...EXAMPLES.map(q => button("bot-example", q, () => ask(q))));
    add("bot-intro",
        el("p", null, "Здравей! Аз съм БЕЛМА – програма с изкуствен интелект, а не човек. Отговарям на въпроси за приема след 7-ми клас във Варна по данните на сайта."),
        el("p", "hint", "Въпросите ти минават през сървър на Cloudflare и се изпращат на Anthropic (САЩ), чийто модел отговаря. Ние не ги записваме; Anthropic ги пази до 30 дни, а при нарушение на правилата му – по-дълго."),
        examples);
    log.scrollTop = 0;
}

async function request(messages) {
    try {
        const response = await fetch(endpoint, {
            method: "POST", credentials: "omit", signal: AbortSignal.timeout(60_000),
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages })
        });
        return await response.json();
    } catch {
        return { error: "unavailable" };   // няма връзка или сървърът не отговаря навреме
    }
}

async function ask(text) {
    const question = text.trim();
    if (busy || !question) return;
    if (personalData(question)) {
        add("bot-error", el("p", null, errorText("personal_data")));
        return;
    }
    busy = true;
    send.disabled = true;
    input.value = "";
    add("bot-question", el("p", null, question));
    const waiting = add("bot-waiting", el("p", null, "БЕЛМА мисли…"));
    const body = await request(conversation(history, question));
    waiting.remove();
    if (body.text) {
        add("bot-answer", ...answerNodes(body.text));
        history.push({ role: "user", content: question }, { role: "assistant", content: body.text });
    } else {
        add("bot-error", el("p", null, errorText(body.error)));
        if (!input.value) input.value = question;
    }
    busy = false;
    send.disabled = false;
    if (!panel.hidden) input.focus();
}

form.addEventListener("submit", e => { e.preventDefault(); ask(input.value); });
input.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(input.value); }
});

if (endpoint) {
    reset();
    document.body.append(opener, panel);
    document.querySelector(".site-rights").before(el("p", null,
        "Изключение е БЕЛМА: каквото ѝ напишеш, се изпраща на Anthropic през Cloudflare, за да получиш отговор. Не ѝ пиши лични данни."));
}
