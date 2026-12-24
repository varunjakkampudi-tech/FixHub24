import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { meta } from "@/features/fixhub24/context";
import { bilingualMetaTitle, metaTitleTe } from "@/features/fixhub24/meta-titles";

describe("bilingual route meta", () => {
  it("emits English-first title, description and og:locale", () => {
    const head = meta("Services", false, "/services");
    const byKey = new Map(
      head.meta.map((entry) => [
        "title" in entry ? "title" : (entry.name ?? entry.property),
        "title" in entry ? entry.title : entry.content,
      ]),
    );
    expect(byKey.get("title")).toBe("Services · సేవలు | FixHub24");
    expect(byKey.get("og:title")).toBe("Services · సేవలు | FixHub24");
    expect(byKey.get("description")).toContain("English and Telugu");
    expect(byKey.get("description")).toContain("తణుకులో తెలుగు");
    expect(String(byKey.get("description")).indexOf("English and Telugu")).toBeLessThan(
      String(byKey.get("description")).indexOf("తణుకులో తెలుగు"),
    );
    expect(byKey.get("og:locale")).toBe("en_IN");
    expect(byKey.get("og:locale:alternate")).toBe("te_IN");
  });

  it("translates compositional private titles segment by segment", () => {
    expect(metaTitleTe("Admin · Bookings · Id")).toBe("నిర్వాహకుడు · బుకింగ్‌లు · వివరాలు");
    expect(bilingualMetaTitle("Sign In")).toBe("Sign In · సైన్ ఇన్ | FixHub24");
    const head = meta("Admin", true);
    expect(head.meta).toContainEqual({ name: "robots", content: "noindex,nofollow" });
  });

  it("preview-renamed routes (7) keep Telugu titles, not English fallback", () => {
    // admin cities x2, admin leads x2, admin users, /demo, /demo/bookings/$id
    const titles: Record<string, string> = {
      "FixHub24 preview cities": "FixHub24 ప్రివ్యూ నగరాలు",
      "FixHub24 preview leads": "FixHub24 ప్రివ్యూ లీడ్‌లు",
      "FixHub24 preview users": "FixHub24 ప్రివ్యూ వినియోగదారులు",
      "End-to-End Marketplace Preview": "మార్కెట్‌ప్లేస్ ప్రివ్యూ",
      "Preview Booking Timeline and Quote": "ప్రివ్యూ బుకింగ్ కాలక్రమం మరియు కోట్",
    };
    for (const [en, te] of Object.entries(titles)) {
      expect(metaTitleTe(en)).toBe(te);
      expect(bilingualMetaTitle(en)).toContain(te);
      expect(bilingualMetaTitle(en)).not.toMatch(/demo/i);
    }
  });

  it("every route meta title segment has a Telugu equivalent", () => {
    const routesDir = join(process.cwd(), "src/routes");
    const untranslated: string[] = [];
    for (const file of readdirSync(routesDir)) {
      if (!file.endsWith(".tsx")) continue;
      const source = readFileSync(join(routesDir, file), "utf8");
      for (const match of source.matchAll(/meta\("([^"]+)"/g)) {
        const title = match[1]!.replace(/\\u00b7/g, "·");
        for (const segment of title.split("·").map((part) => part.trim())) {
          if (metaTitleTe(segment) === segment && !/^(FixHub24|OTP)$/.test(segment))
            untranslated.push(`${file}: ${segment}`);
        }
      }
    }
    expect(untranslated).toEqual([]);
  });
});
