// Top-down car renders made for this site: generic cars in team colours, no logos.
const KEYS: [RegExp, string][] = [
  [/mclaren/i, "MCL"], [/ferrari/i, "FER"], [/mercedes/i, "MER"], [/racing bulls|alphatauri|toro rosso|^rb\b|visa|vcarb/i, "RB"], [/red bull/i, "RBR"],
  [/aston/i, "AST"], [/alpine|renault/i, "ALP"], [/williams/i, "WIL"], [/haas/i, "HAA"], [/audi|sauber|kick|alfa/i, "AUD"], [/cadillac/i, "CAD"],
];

export function teamSprite(team: string): string {
  const k = KEYS.find(([re]) => re.test(team))?.[1] ?? "GEN";
  return `${import.meta.env.BASE_URL}img/cars/${k}.png`;
}
