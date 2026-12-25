// Circuit photos for the hero. Only CC-licensed shots without cars, credited in the footer.
// Circuits without one get a top-down render of an empty grid made for this site.
export type Photo = { src: string; /** the sharper copies made by render/images.py */ srcSet?: string; place: string; title: string; author: string; license: string; url: string };

const at = (file: string) => `${import.meta.env.BASE_URL}img/circuits/${file}`;
const sharp = (name: string, widths = [1600, 2560, 3840]) => ({ src: at(`${name}.jpg`), srcSet: widths.map((w) => `${at(`${name}-${w}.webp`)} ${w}w`).join(", ") });

export const PHOTOS: [RegExp, Photo][] = [
  [/spa/i, { ...sharp("spa", [1600, 2560, 2980]), place: "Spa-Francorchamps", title: "Kurve Eau Rouge-Raidillon", author: "Cutkiller2018", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:Kurve_Eau_Rouge-Raidillon.jpg" }],
  [/pace|interlagos/i, { ...sharp("interlagos"), place: "Interlagos", title: "Vista aérea del Autódromo José Carlos Pace 03", author: "ProtoplasmaKid", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:Vista_a%C3%A9rea_del_Aut%C3%B3dromo_Jos%C3%A9_Carlos_Pace_03.jpg" }],
  [/zandvoort/i, { ...sharp("zandvoort"), place: "Zandvoort", title: "F1 Circuit Zandvoort (47980288626)", author: "dronepicr", license: "CC BY 2.0", url: "https://commons.wikimedia.org/wiki/File:F1_Circuit_Zandvoort_motorsport_race_track_in_the_Netherlands_(47980288626).jpg" }],
  [/silverstone/i, { ...sharp("silverstone", [1600, 2048]), place: "Silverstone", title: "Silverstone Circuit, July 2, 2018 SkySat (cropped)", author: "Planet Labs, Inc.", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:Silverstone_Circuit,_July_2,_2018_SkySat_(cropped).jpg" }],
  [/marina bay/i, { ...sharp("marina-bay", [1600, 2048]), place: "Marina Bay", title: "Singapore F1 night race 2012 city skyline", author: "chensiyuan", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:1_singapore_f1_night_race_2012_city_skyline.jpg" }],
  [/monaco/i, { ...sharp("monaco"), place: "Monaco", title: "Monaco F1 2023", author: "Gabriel Hutchinson Photography", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:Monaco_F1_2023.jpg" }],
];

export const GRID_RENDER: Photo = { ...sharp("grid"), place: "", title: "", author: "", license: "", url: "" };

/** the copy to draw into a tall share card, which needs more height than the fallback has */
export const cardPhoto = (p: Photo): string => p.srcSet?.split(", ")[1]?.split(" ")[0] ?? p.src;

export function circuitPhoto(circuit: string): Photo {
  return PHOTOS.find(([re]) => re.test(circuit))?.[1] ?? GRID_RENDER;
}
