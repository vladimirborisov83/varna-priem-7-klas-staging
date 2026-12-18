/* БЕЛМА: чисти функции за чата (без DOM). Ползват се и от страницата, и от сървъра (bot/src/core.js). */

export const MAX_QUESTION = 500;   // знаци в един въпрос
export const MAX_TURNS = 5;        // толкова въпроса от разговора помни ботът

const PERSONAL = [
    ["имейл", /[^\s@]+@[^\s@]+\.[^\s@]{2,}/],
    ["телефон", /(?:\+|\b00)\s?359[\s\d/-]{7,}|\b0[\s/-]?[2-9](?:[\s/-]?\d){7,8}\b/],
    ["ЕГН", /(?<!\d)\d{10}(?!\d)/]
];

/** Вид на личните данни в текста или null. Спира ги, преди да са изпратени. */
export function personalData(text) {
    return PERSONAL.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

/** Последните въпроси и отговори, които се изпращат с новия въпрос. */
export function conversation(history, question) {
    return [...history.slice(-(MAX_TURNS - 1) * 2), { role: "user", content: question }];
}

/** **удебелено** и [връзка](#адрес | https://…) → части; всичко друго остава текст. */
export function parseInline(text) {
    const parts = [];
    let last = 0;
    for (const m of text.matchAll(/\*\*(.+?)\*\*|\[([^\]]+)\]\((#[\w-]+|https:\/\/[^\s)]+)\)/g)) {
        if (m.index > last) parts.push({ text: text.slice(last, m.index) });
        parts.push(m[1] ? { bold: parseInline(m[1]) } : { text: m[2], href: m[3] });
        last = m.index + m[0].length;
    }
    if (last < text.length) parts.push({ text: text.slice(last) });
    return parts;
}

/** Отговорът на блокове: { type: "p", parts } и { type: "ul" | "ol", items: [parts] }. */
export function parseAnswer(text) {
    const blocks = [];
    for (const raw of text.split("\n")) {
        const line = raw.trim();
        if (!line) continue;
        const item = /^(?:([-*•])|\d{1,2}[.)])\s+(.+)$/.exec(line);
        if (!item) {
            blocks.push({ type: "p", parts: parseInline(line.replace(/^#+\s+/, "")) });
            continue;
        }
        const type = item[1] ? "ul" : "ol";
        if (blocks.at(-1)?.type !== type) blocks.push({ type, items: [] });
        blocks.at(-1).items.push(parseInline(item[2]));
    }
    return blocks;
}

const ERRORS = {
    too_long: `Въпросът е твърде дълъг – до ${MAX_QUESTION} знака.`,
    personal_data: "Изглежда, че има лични данни (ЕГН, телефон или имейл). Махни ги и опитай пак – не са нужни.",
    minute: "Много въпроси наведнъж. Изчакай минута и опитай пак.",
    hour: "Много въпроси за кратко време. Опитай пак след час.",
    day: "За днес въпросите към БЕЛМА свършиха. Утре пак ще е тук, а дотогава всичко е в разделите на сайта.",
    refused: "На този въпрос не мога да отговоря. Питай ме за приема след 7-ми клас във Варна."
};

export const errorText = code => ERRORS[code] ?? "В момента не мога да отговоря. Опитай пак след малко или виж разделите на сайта.";
