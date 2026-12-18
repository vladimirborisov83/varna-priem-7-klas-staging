/* Празнична украса (DOM): гирлянд горе и шапка върху логото. Кога се показват – в season.js.
   Не пречат на кликове (pointer-events: none) и са скрити за екранни четци. */

import { isFestive } from "./season.js?v=cc63d3c";

function addSantaHat() {
    const brand = document.querySelector(".site-brand");
    if (!brand || brand.querySelector(".santa-hat")) return;
    const hat = document.createElement("span");
    hat.className = "santa-hat";
    hat.setAttribute("aria-hidden", "true");
    brand.append(hat);
}

export function startFestive() {
    if (!isFestive()) return;
    const garland = document.querySelector(".top-garland");
    if (garland) garland.hidden = false;
    addSantaHat();
}
