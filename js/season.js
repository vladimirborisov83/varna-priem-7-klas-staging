/* Празнична украса: кога. Без DOM, за да се тества с `node --test`. */

/** Украсата се показва от 1 декември до 6 януари включително (месеците в Date са 0–11). */
export function isFestive(date = new Date()) {
    const month = date.getMonth();
    return month === 11 || (month === 0 && date.getDate() <= 6);
}
