import { describe, expect, it } from "vitest";
import { PALETA_IDS } from "../lib/paletas";
import { PALETA_IDS as PALETA_IDS_FRONT } from "../../../seshat/src/lib/paleta-ids";

describe("paridade de ids de paleta front/API", () => {
  it("as listas são idênticas", () => {
    expect([...PALETA_IDS_FRONT]).toEqual([...PALETA_IDS]);
  });
});
