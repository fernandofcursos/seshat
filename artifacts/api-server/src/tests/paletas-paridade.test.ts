import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PALETA_IDS } from "../lib/paletas";
import { PALETA_IDS as PALETA_IDS_FRONT } from "../../../seshat/src/lib/paleta-ids";

describe("paridade de ids de paleta front/API", () => {
  it("as listas são idênticas", () => {
    expect([...PALETA_IDS_FRONT]).toEqual([...PALETA_IDS]);
  });

  it("os enums do openapi.yaml (AuthMe.paleta, UpdatePaletaInput) batem com PALETA_IDS", () => {
    const yaml = readFileSync(resolve(__dirname, "../../../../lib/api-spec/openapi.yaml"), "utf8");
    const enums = [...yaml.matchAll(/^\s+paleta:\n(?:\s+.*\n)*?\s+enum:\s*\[([^\]]*)\]/gm)]
      .map((m) => m[1].split(",").map((x) => x.trim()));
    expect(enums).toHaveLength(2);
    for (const e of enums) expect(e).toEqual([...PALETA_IDS]);
  });
});
