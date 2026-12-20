import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { commCopy } from "@/features/fixhub24/communications-copy";
import { FixHub24Provider, useFixHub24 } from "@/features/fixhub24/context";
import { demoCopy } from "@/features/fixhub24/demo-copy";
import { DemoProvider } from "@/features/fixhub24/demo-provider";
import { messages } from "@/features/fixhub24/locales";
import { locationCopy } from "@/features/fixhub24/location-copy";

const globalKey = "fixhub24-locale";
const personaKey = "fixhub24-demo-persona";
const languageKey = "fixhub24-demo-language-sample-c1";

function LocaleLabel() {
  const { locale, t } = useFixHub24();
  return (
    <output aria-label="locale">
      {locale}: {t("home")}
    </output>
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.removeAttribute("lang");
});

describe("FixHub24 localization boundaries", () => {
  it("starts in Telugu on a first visit with no stored preference", () => {
    localStorage.removeItem(globalKey);
    render(
      <FixHub24Provider>
        <LocaleLabel />
      </FixHub24Provider>,
    );
    expect(screen.getByLabelText("locale")).toHaveTextContent(`te-IN: ${messages.home[1]}`);
    expect(document.documentElement).toHaveAttribute("lang", "te");
    // The default is not written back as if the user had chosen it.
    expect(localStorage.getItem(globalKey)).toBeNull();
  });

  it.each([
    ["en-IN", "en-IN: Home", "en"],
    ["te-IN", `te-IN: ${messages.home[1]}`, "te"],
  ])("respects a stored %s choice over the Telugu default", (stored, label, lang) => {
    localStorage.setItem(globalKey, stored);
    render(
      <FixHub24Provider>
        <LocaleLabel />
      </FixHub24Provider>,
    );
    expect(screen.getByLabelText("locale")).toHaveTextContent(label);
    expect(document.documentElement).toHaveAttribute("lang", lang);
    expect(localStorage.getItem(globalKey)).toBe(stored);
  });

  it.each(["hi-IN", "xx-XX", ""])(
    "falls back to the Telugu default for unsupported stored locale %j",
    (stored) => {
      localStorage.setItem(globalKey, stored);
      render(
        <FixHub24Provider>
          <LocaleLabel />
        </FixHub24Provider>,
      );
      expect(screen.getByLabelText("locale")).toHaveTextContent(`te-IN: ${messages.home[1]}`);
      expect(document.documentElement).toHaveAttribute("lang", "te");
      expect(localStorage.getItem(globalKey)).toBe("te-IN");
    },
  );

  it("preserves Telugu when a demo persona has an unsupported locale", async () => {
    localStorage.setItem(globalKey, "te-IN");
    localStorage.setItem(languageKey, "hi-IN");
    sessionStorage.setItem(personaKey, "sample-c1");
    render(
      <FixHub24Provider>
        <DemoProvider>
          <LocaleLabel />
        </DemoProvider>
      </FixHub24Provider>,
    );
    expect(await screen.findByLabelText("locale")).toHaveTextContent(`te-IN: ${messages.home[1]}`);
    expect(document.documentElement).toHaveAttribute("lang", "te");
    expect(localStorage.getItem(languageKey)).toBe("te-IN");
  });

  it.each([
    ["main messages", messages],
    ["communications", commCopy],
    ["demo", demoCopy],
    ["location", locationCopy],
  ])("has nonempty EN/TE string pairs in %s", (_name, catalog) => {
    expect(Object.keys(catalog).length).toBeGreaterThan(0);
    for (const [key, value] of Object.entries(catalog)) {
      expect(value, key).toHaveLength(2);
      expect(value[0], key).toMatch(/\S/u);
      expect(value[1], key).toMatch(/\p{Script=Telugu}/u);
    }
  });
});
