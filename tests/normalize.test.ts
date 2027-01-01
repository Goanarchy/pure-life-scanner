import { describe, expect, it } from "vitest";
import { extractECodes, matchLexicon, normalizeText, tidyRawName } from "@/lib/engine/normalize";

describe("normalizeText", () => {
  it("pasa a minúsculas, quita acentos y puntuación", () => {
    expect(normalizeText("  Ácido   Cítrico  ")).toBe("acido citrico");
    expect(normalizeText("Azúcar de CAÑA")).toBe("azucar de cana");
    expect(normalizeText("FD&C Yellow 5")).toBe("fd and c yellow 5");
  });

  it("normaliza códigos E/INS a la forma eNNN", () => {
    expect(normalizeText("E-171")).toBe("e171");
    expect(normalizeText("e 171")).toBe("e171");
    expect(normalizeText("INS 330")).toBe("e330");
    expect(normalizeText("E129")).toBe("e129");
    expect(normalizeText("Tartrazine (E-102)")).toBe("tartrazine e102");
  });
});

describe("extractECodes", () => {
  it("extrae códigos E/INS normalizados, sin duplicados y en orden de aparición", () => {
    expect(extractECodes("E-171, INS 330, e 102, E129, E129")).toEqual(["E171", "E330", "E102", "E129"]);
    expect(extractECodes("Tartrazine (E102) · Allura Red AC (E129)")).toEqual(["E102", "E129"]);
    expect(extractECodes("Sin aditivos")).toEqual([]);
    // No confunde números sueltos con códigos E.
    expect(extractECodes("Vitamina B12 100 g")).toEqual([]);
  });
});

describe("matchLexicon", () => {
  it.each([
    ["Whole grain oats", "oats", "beneficial"],
    ["Almendras", "almonds", "beneficial"],
    ["Chia seeds", "chia_flax", "beneficial"],
    ["Aceite de girasol", "sunflower_oil", "neutral"],
    ["Agua carbonatada", "water", "neutral"],
    ["Ácido cítrico", "citric_acid", "neutral"],
    ["INS 330", "citric_acid", "neutral"],
    ["Sal", "salt", "neutral"],
    ["Canela", "single_spices", "neutral"],
    ["Natural flavors", "natural_flavors", "caution"],
    ["High fructose corn syrup", "added_sugars", "caution"],
    ["BHT (E321)", "bht", "caution"],
    ["Butilhidroxitolueno", "bht", "caution"],
    ["Benzoato de sodio", "sodium_benzoate", "caution"],
    ["Tartrazine (E102)", "dye_e102", "harmful"],
    ["FD&C Yellow 5", "dye_e102", "harmful"],
    ["Allura Red AC (E129)", "dye_e129", "harmful"],
    ["E-171", "tio2", "harmful"],
    ["Aceite parcialmente hidrogenado", "pho", "harmful"],
    ["Nitrito de sodio (E250)", "nitrites", "harmful"],
    ["BHA (E320)", "bha", "harmful"],
  ])("empareja %s -> %s (%s)", (raw, expectedId, expectedRating) => {
    const match = matchLexicon(raw);
    expect(match.entry?.id).toBe(expectedId);
    expect(match.entry?.rating).toBe(expectedRating);
    expect(match.matchedPattern).not.toBeNull();
    expect(match.normalizedText.length).toBeGreaterThan(0);
  });

  it("no confunde coincidencias parciales dentro de otra palabra", () => {
    // "sal" no debe coincidir dentro de "salami" ni "salmon".
    expect(matchLexicon("Salami artesanal").entry).toBeNull();
    expect(matchLexicon("Salmon").entry?.id).toBe("fish");
    expect(matchLexicon("Sal").entry?.id).toBe("salt");
  });

  it("deja como no clasificados los ingredientes desconocidos", () => {
    for (const raw of ["Polvo de estrella", "Extracto de mandioca", "Ingrediente misterioso 42", ""]) {
      const match = matchLexicon(raw);
      expect(match.entry).toBeNull();
      expect(match.matchedPattern).toBeNull();
    }
  });

  it("BHT es caution (no harmful) en lexicon@1.0", () => {
    const match = matchLexicon("E321");
    expect(match.entry?.id).toBe("bht");
    expect(match.entry?.rating).toBe("caution");
    expect(match.entry?.hazardKey).toBe("bht");
    expect(match.entry?.restriction).toBeUndefined();
  });

  it("las entradas del glosario tienen evidencia con URL y fecha de revisión", () => {
    const match = matchLexicon("E-171");
    expect(match.entry?.evidence.length).toBeGreaterThan(0);
    for (const ev of match.entry?.evidence ?? []) {
      expect(() => new URL(ev.url)).not.toThrow();
    }
    expect(match.entry?.reviewedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(match.entry?.restriction?.severity).toBe("banned");
  });
});

describe("tidyRawName", () => {
  it("colapsa espacios sin cambiar el contenido", () => {
    expect(tidyRawName("  Whole   grain \n oats ")).toBe("Whole grain oats");
    expect(tidyRawName("   ")).toBe("");
  });
});
