import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { meta } from "@/features/fixhub24/context";
import { bilingualMetaTitle, metaTitleTe } from "@/features/fixhub24/meta-titles";

describe("bilingual route meta", () => {
  it("emits Telugu-first title, description and og:locale", () => {
    const head = meta("Services", false, "/services");
    const byKey = new Map(
      head.meta.map((entry) => [
        "title" in entry ? "title" : (entry.name ?? entry.property),
        "title" in entry ? entry.title : entry.content,
      ]),
    );
    expect(byKey.get("title")).toBe("సేవలు · Services | FixHub24");
    expect(byKey.get("og:title")).toBe("సేవలు · Services | FixHub24");
    expect(byKey.get("description")).toContain("తణుకులో తెలుగు");
    expect(byKey.get("description")).toContain("English and Telugu");
    expect(byKey.get("og:locale")).toBe("te_IN");
    expect(byKey.get("og:locale:alternate")).toBe("en_IN");
  });

  it("translates compositional private titles segment by segment", () => {
    expect(metaTitleTe("Admin · Bookings · Id")).toBe("నిర్వాహకుడు · బుకింగ్‌లు · వివరాలు");
    expect(bilingualMetaTitle("Sign In")).toBe("సైన్ ఇన్ · Sign In | FixHub24");
    const head = meta("Admin", true);
    expect(head.meta).toContainEqual({ name: "robots", content: "noindex,nofollow" });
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
