/* Картата на училищата: от координати към точки и разместване на близките знаци. Без DOM. */

/* Рамката: от Владиславово до Морската градина и от Аспарухово до Възраждане. */
export const BOUNDS = { west: 27.830, east: 27.974, south: 43.172, north: 43.250 };
export const MAP_WIDTH = 1000;

// Проекция Меркатор, в градуси – както при обичайните карти; хоризонтално и вертикално скалата е една.
const mercator = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * 180 / Math.PI;
const SCALE = MAP_WIDTH / (BOUNDS.east - BOUNDS.west);
export const MAP_HEIGHT = Math.round((mercator(BOUNDS.north) - mercator(BOUNDS.south)) * SCALE);

/** Координатите като [x, y] в единиците на картата (0…MAP_WIDTH, 0…MAP_HEIGHT). */
export function project(lat, lon) {
    return [(lon - BOUNDS.west) * SCALE, (mercator(BOUNDS.north) - mercator(lat)) * SCALE];
}

/* Изгледи с еднакво съотношение; width е колко от картата се вижда. */
const view = (id, label, lat, lon, width) => {
    const [cx, cy] = project(lat, lon);
    const height = width * MAP_HEIGHT / MAP_WIDTH;
    const keep = (v, max) => Math.min(Math.max(v, 0), max);
    return { id, label, x: keep(cx - width / 2, MAP_WIDTH - width), y: keep(cy - height / 2, MAP_HEIGHT - height), width, height };
};
export const MAP_VIEWS = [
    { id: "all", label: "Цялата Варна", x: 0, y: 0, width: MAP_WIDTH, height: MAP_HEIGHT },
    view("center", "Център и Чайка", 43.2135, 27.9255, 480),
    view("west", "Западни квартали", 43.230, 27.876, 480),
    view("south", "Аспарухово", 43.1835, 27.892, 300)
];

export const inView = (v, [x, y]) => x >= v.x && x <= v.x + v.width && y >= v.y && y <= v.y + v.height;

/**
 * Раздалечава знаците, които биха се застъпили. points – [[x, y]] в пиксели; връща нови места
 * на поне `gap` едно от друго (доколкото има място) и не по-близо от `margin` до края.
 */
export function spread(points, gap, width, height, margin = gap / 2) {
    const out = points.map(p => [...p]);
    for (let pass = 0; pass < 200; pass++) {
        let moved = false;
        for (let i = 0; i < out.length; i++) {
            for (let j = i + 1; j < out.length; j++) {
                let dx = out[j][0] - out[i][0], dy = out[j][1] - out[i][1];
                let d = Math.hypot(dx, dy);
                if (d >= gap - 0.01) continue;
                if (d === 0) { dx = 1; dy = 0; d = 1; }   // една и съща точка: настрани
                const push = (gap - Math.hypot(out[j][0] - out[i][0], out[j][1] - out[i][1])) / 2;
                out[i][0] -= dx / d * push; out[i][1] -= dy / d * push;
                out[j][0] += dx / d * push; out[j][1] += dy / d * push;
                moved = true;
            }
        }
        for (const p of out) {
            p[0] = Math.min(Math.max(p[0], margin), width - margin);
            p[1] = Math.min(Math.max(p[1], margin), height - margin);
        }
        if (!moved) break;
    }
    return out;
}

/**
 * Място за надпис, което не е заето: на самата точка, малко над или под нея. taken – заетите правоъгълници
 * [ляво, горе, дясно, долу] в пиксели; новият надпис се добавя в тях. Връща [x, основна линия] или null,
 * ако няма свободно място – по-добре без надпис, отколкото закрит.
 */
export function placeLabel([x, y], textWidth, font, taken, width, height) {
    const left = x - textWidth / 2, right = x + textWidth / 2;
    if (left < 2 || right > width - 2) return null;
    for (const shift of [0, -1, 1, -2, 2]) {
        const top = y + shift * font * 1.4 - font, bottom = top + font * 1.3;
        if (top < 2 || bottom > height - 2) continue;
        if (taken.some(([l, t, r, b]) => r > left && l < right && b > top && t < bottom)) continue;
        taken.push([left, top, right, bottom]);
        return [x, top + font];
    }
    return null;
}
