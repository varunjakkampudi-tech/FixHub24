import { describe, expect, it } from "vitest";
import { seed, type DemoState } from "@/features/fixhub24/demo-model";
import {
  checkDemoVerification,
  demoActionToken,
  enqueueNotification,
  estimateMessageCost,
  maskPhone,
  mutateCommunications,
  samplePhone,
  smsSegments,
  startDemoVerification,
  whatsappAllowed,
  type Message,
} from "@/features/fixhub24/communications-model";

// Fixed clock for deterministic delivery/session/expiry behaviour.
const now = Date.parse("2026-10-15T19:00:00Z");

function stateWithMessages(): { s: DemoState; whatsapp: Message; sms: Message } {
  const s = seed(now);
  s.communications.preferences["sample-m1"] = {
    sms: true,
    whatsapp: true,
    quiet: false,
    marketing: false,
    updatedAt: now,
  };
  enqueueNotification(s, {
    id: "DEMO-msg",
    to: "sample-m1",
    bookingId: "PREVIEW-003",
    event: "created",
    at: now,
    read: false,
  });
  const whatsapp = s.communications.messages.find((m) => m.channel === "whatsapp");
  const sms = s.communications.messages.find((m) => m.channel === "sms");
  if (!whatsapp || !sms) throw new Error("messages not enqueued");
  return { s, whatsapp, sms };
}

describe("communications mutations: preferences and enqueue policy", () => {
  it("rejects malformed payloads and unknown actors", () => {
    const { s } = stateWithMessages();
    expect(mutateCommunications(s, "sample-m1", { action: "explode" }, now)).toBe("required");
    expect(mutateCommunications(s, "nobody", { action: "preferences" }, now)).toBe("session");
  });

  it("opting out suppresses queued messages and records language and audit", () => {
    const { s, whatsapp, sms } = stateWithMessages();
    const code = mutateCommunications(
      s,
      "sample-m1",
      { action: "preferences", sms: true, whatsapp: false, quiet: false, language: "te-IN" },
      now + 1,
    );
    expect(code).toBe("ok");
    expect(s.communications.preferences["sample-m1"]).toMatchObject({
      sms: true,
      whatsapp: false,
      language: "te-IN",
      marketing: false,
      updatedAt: now + 1,
    });
    expect(whatsapp.status).toBe("suppressed");
    expect(whatsapp.error).toBe("consent");
    expect(sms.status).toBe("queued");
    expect(s.communications.audit.at(-1)).toMatchObject({
      actor: "sample-m1",
      action: "preferences",
    });
    // Quiet hours suppress everything still queued for the actor.
    expect(
      mutateCommunications(s, "sample-m1", { action: "preferences", sms: true, quiet: true }, now),
    ).toBe("ok");
    expect(sms.status).toBe("suppressed");
  });

  it("suppresses on quiet hours, policy opt-out and daily/monthly caps", () => {
    const quiet = seed(now);
    quiet.communications.preferences["sample-c1"] = {
      sms: true,
      whatsapp: true,
      quiet: true,
      marketing: false,
      updatedAt: now,
    };
    enqueueNotification(quiet, {
      id: "n1",
      to: "sample-c1",
      bookingId: "missing-booking",
      event: "created",
      at: now,
      read: false,
    });
    expect(quiet.communications.messages.every((m) => m.error === "quiet")).toBe(true);
    expect(quiet.communications.messages[0]?.cityId).toBe("tanuku");

    const capped = seed(now);
    capped.communications.dailyCap = 0;
    capped.communications.preferences["sample-c1"] = {
      sms: true,
      whatsapp: true,
      quiet: false,
      marketing: false,
      updatedAt: now,
    };
    enqueueNotification(capped, {
      id: "n2",
      to: "sample-c1",
      bookingId: "PREVIEW-001",
      event: "created",
      at: now,
      read: false,
    });
    expect(capped.communications.messages.every((m) => m.error === "limit")).toBe(true);

    const monthly = seed(now);
    monthly.communications.monthlyCap = 0;
    monthly.communications.preferences["sample-c1"] = {
      sms: true,
      whatsapp: true,
      quiet: false,
      marketing: false,
      updatedAt: now,
      language: "te-IN",
    };
    enqueueNotification(monthly, {
      id: "n3",
      to: "sample-c1",
      bookingId: "PREVIEW-001",
      event: "created",
      at: now,
      read: false,
    });
    expect(monthly.communications.messages.every((m) => m.error === "limit")).toBe(true);
    // Telugu preference selects the Telugu template for WhatsApp.
    expect(monthly.communications.messages.find((m) => m.channel === "whatsapp")?.templateId).toBe(
      "DEMO-created-te-IN",
    );

    const policyOff = seed(now);
    policyOff.communications.policy["created"] = { sms: false, whatsapp: true };
    policyOff.communications.preferences["sample-c1"] = {
      sms: true,
      whatsapp: true,
      quiet: false,
      marketing: false,
      updatedAt: now,
    };
    enqueueNotification(policyOff, {
      id: "n4",
      to: "sample-c1",
      bookingId: "PREVIEW-001",
      event: "created",
      at: now,
      read: false,
    });
    expect(policyOff.communications.messages.find((m) => m.channel === "sms")?.error).toBe(
      "consent",
    );
    expect(policyOff.communications.messages.find((m) => m.channel === "whatsapp")?.status).toBe(
      "queued",
    );
  });
});

describe("communications mutations: delivery lifecycle", () => {
  it("guards ownership, suppressed messages, consent and WhatsApp templates", () => {
    const { s, whatsapp, sms } = stateWithMessages();
    expect(
      mutateCommunications(
        s,
        "sample-m1",
        { action: "delivery", recordId: "missing", status: "sent" },
        now,
      ),
    ).toBe("not_found");
    expect(
      mutateCommunications(
        s,
        "sample-c1",
        { action: "delivery", recordId: sms.id, status: "sent" },
        now,
      ),
    ).toBe("permission");
    expect(
      mutateCommunications(s, "sample-m1", { action: "delivery", recordId: sms.id }, now),
    ).toBe("status");
    sms.status = "suppressed";
    expect(
      mutateCommunications(
        s,
        "sample-m1",
        { action: "delivery", recordId: sms.id, status: "sent" },
        now,
      ),
    ).toBe("status");
    sms.status = "queued";
    const pref = s.communications.preferences["sample-m1"];
    if (pref) pref.sms = false;
    expect(
      mutateCommunications(
        s,
        "sample-m1",
        { action: "delivery", recordId: sms.id, status: "sent" },
        now,
      ),
    ).toBe("consent");
    if (pref) pref.sms = true;
    whatsapp.templateId = "missing-template";
    expect(
      mutateCommunications(
        s,
        "sample-m1",
        { action: "delivery", recordId: whatsapp.id, status: "sent" },
        now,
      ),
    ).toBe("template_required");
  });

  it("applies monotonic delivery ranks and protects confirmed deliveries", () => {
    const { s, sms } = stateWithMessages();
    const deliver = (status: string) =>
      mutateCommunications(s, "sample-m1", { action: "delivery", recordId: sms.id, status }, now);
    expect(deliver("accepted")).toBe("ok");
    expect(sms.attempts).toBe(1);
    expect(deliver("queued" as never)).toBe("required");
    expect(deliver("delivered")).toBe("ok");
    // Late failure/unknown callbacks cannot erase a confirmed delivery.
    expect(deliver("failed")).toBe("stale");
    expect(deliver("unknown")).toBe("stale");
    expect(deliver("sent")).toBe("stale");
    expect(deliver("read")).toBe("ok");
    expect(deliver("replied")).toBe("ok");
    expect(sms.status).toBe("replied");
    expect(sms.error).toBe("");
  });

  it("dead-letters failures and bounds retries by attempts, consent and policy", () => {
    const { s, sms } = stateWithMessages();
    expect(mutateCommunications(s, "sample-m1", { action: "retry", recordId: sms.id }, now)).toBe(
      "rate_limited",
    );
    expect(
      mutateCommunications(
        s,
        "sample-m1",
        { action: "delivery", recordId: sms.id, status: "failed" },
        now,
      ),
    ).toBe("ok");
    expect(sms.error).toBe("PREVIEW delivery failure");
    expect(s.communications.deadLetters).toContain(sms.id);
    // A failed message cannot transition again without a retry.
    expect(
      mutateCommunications(
        s,
        "sample-m1",
        { action: "delivery", recordId: sms.id, status: "sent" },
        now,
      ),
    ).toBe("status");
    const pref = s.communications.preferences["sample-m1"];
    if (pref) pref.sms = false;
    expect(mutateCommunications(s, "sample-m1", { action: "retry", recordId: sms.id }, now)).toBe(
      "consent",
    );
    if (pref) {
      pref.sms = true;
      pref.quiet = true;
    }
    expect(mutateCommunications(s, "sample-m1", { action: "retry", recordId: sms.id }, now)).toBe(
      "policy",
    );
    if (pref) pref.quiet = false;
    s.communications.policy["created"] = { sms: false, whatsapp: true };
    expect(mutateCommunications(s, "sample-m1", { action: "retry", recordId: sms.id }, now)).toBe(
      "policy",
    );
    s.communications.policy["created"] = { sms: true, whatsapp: true };
    expect(mutateCommunications(s, "sample-m1", { action: "retry", recordId: sms.id }, now)).toBe(
      "ok",
    );
    expect(sms).toMatchObject({ status: "queued", error: "", attempts: 2 });
    expect(s.communications.deadLetters).not.toContain(sms.id);
    sms.status = "failed";
    sms.attempts = 3;
    expect(mutateCommunications(s, "sample-m1", { action: "retry", recordId: sms.id }, now)).toBe(
      "rate_limited",
    );
  });

  it("opens a WhatsApp session window and validates offer replies", () => {
    const { s, whatsapp, sms } = stateWithMessages();
    expect(
      mutateCommunications(s, "sample-m1", { action: "session", recordId: whatsapp.id }, now),
    ).toBe("ok");
    expect(whatsapp.sessionUntil).toBe(now + 86_400_000);
    // Replies only work on the recipient's WhatsApp message for an offered booking.
    expect(mutateCommunications(s, "sample-m1", { action: "reply", recordId: sms.id }, now)).toBe(
      "permission",
    );
    expect(
      mutateCommunications(s, "sample-admin", { action: "reply", recordId: whatsapp.id }, now),
    ).toBe("permission");
    const booking = s.bookings.find((b) => b.id === "PREVIEW-003");
    if (!booking) throw new Error("fixture booking missing");
    expect(
      mutateCommunications(
        s,
        "sample-m1",
        { action: "reply", recordId: whatsapp.id, token: "forged" },
        now,
      ),
    ).toBe("expired");
    expect(
      mutateCommunications(
        s,
        "sample-m1",
        {
          action: "reply",
          recordId: whatsapp.id,
          token: demoActionToken(whatsapp, booking.expiresAt),
        },
        booking.expiresAt + 1,
      ),
    ).toBe("expired");
    booking.merchantId = "sample-m2";
    expect(
      mutateCommunications(
        s,
        "sample-m1",
        {
          action: "reply",
          recordId: whatsapp.id,
          token: demoActionToken(whatsapp, booking.expiresAt),
        },
        now,
      ),
    ).toBe("closed");
    booking.merchantId = null;
    booking.offers = ["sample-m2"];
    expect(
      mutateCommunications(
        s,
        "sample-m1",
        {
          action: "reply",
          recordId: whatsapp.id,
          token: demoActionToken(whatsapp, booking.expiresAt),
        },
        now,
      ),
    ).toBe("permission");
  });
});

describe("communications mutations: admin configuration", () => {
  it("requires admin for limits, templates, rates and policy", () => {
    const { s } = stateWithMessages();
    for (const payload of [
      { action: "limits", dailyCap: 1 },
      { action: "template", record: {} },
      { action: "delete_template", recordId: "x" },
      { action: "rates", record: {} },
      { action: "policy", record: {} },
    ]) {
      expect(mutateCommunications(s, "sample-ops", payload, now)).toBe("permission");
    }
  });

  it("updates caps partially and validates template, rate and policy records", () => {
    const { s } = stateWithMessages();
    expect(mutateCommunications(s, "sample-admin", { action: "limits", dailyCap: 5 }, now)).toBe(
      "ok",
    );
    expect(s.communications).toMatchObject({ dailyCap: 5, monthlyCap: 500 });
    expect(mutateCommunications(s, "sample-admin", { action: "limits", monthlyCap: 50 }, now)).toBe(
      "ok",
    );
    expect(s.communications.monthlyCap).toBe(50);

    const template = {
      id: "DEMO-custom-en",
      language: "en-IN",
      purpose: "created",
      body: "PREVIEW custom template body",
      approved: true,
      archived: false,
    };
    expect(
      mutateCommunications(
        s,
        "sample-admin",
        { action: "template", record: { ...template, id: "not-demo" } },
        now,
      ),
    ).toBe("required");
    expect(
      mutateCommunications(s, "sample-admin", { action: "template", record: template }, now),
    ).toBe("ok");
    expect(
      mutateCommunications(
        s,
        "sample-admin",
        { action: "template", record: { ...template, approved: false } },
        now,
      ),
    ).toBe("ok");
    expect(s.communications.templates.filter((t) => t.id === template.id)).toHaveLength(1);
    expect(s.communications.templates.find((t) => t.id === template.id)?.approved).toBe(false);

    const rates = {
      smsUsd: 0.01,
      metaUsd: 0.02,
      verifyBaseUsd: 0.05,
      whatsappUsd: 0.03,
      fx: 83,
      taxPercent: 18,
    };
    expect(
      mutateCommunications(
        s,
        "sample-admin",
        { action: "rates", record: { ...rates, fx: -1 } },
        now,
      ),
    ).toBe("required");
    expect(mutateCommunications(s, "sample-admin", { action: "rates", record: rates }, now)).toBe(
      "ok",
    );
    expect(s.communications.rates).toEqual(rates);

    expect(
      mutateCommunications(
        s,
        "sample-admin",
        { action: "policy", record: { event: "unknown", sms: true, whatsapp: true } },
        now,
      ),
    ).toBe("required");
    expect(
      mutateCommunications(
        s,
        "sample-admin",
        { action: "policy", record: { event: "otp", sms: true, whatsapp: false } },
        now,
      ),
    ).toBe("ok");
    expect(s.communications.policy["otp"]).toEqual({ sms: true, whatsapp: false });
  });

  it("archives referenced templates and deletes unreferenced ones", () => {
    const { s, whatsapp } = stateWithMessages();
    expect(
      mutateCommunications(
        s,
        "sample-admin",
        { action: "delete_template", recordId: "missing" },
        now,
      ),
    ).toBe("not_found");
    // The WhatsApp message references its template, so it is archived, not removed.
    expect(
      mutateCommunications(
        s,
        "sample-admin",
        { action: "delete_template", recordId: whatsapp.templateId },
        now,
      ),
    ).toBe("ok");
    expect(s.communications.templates.find((t) => t.id === whatsapp.templateId)?.archived).toBe(
      true,
    );
    const unused = s.communications.templates.find((t) => t.purpose === "outage");
    if (!unused) throw new Error("template fixture missing");
    expect(
      mutateCommunications(
        s,
        "sample-admin",
        { action: "delete_template", recordId: unused.id },
        now,
      ),
    ).toBe("ok");
    expect(s.communications.templates.some((t) => t.id === unused.id)).toBe(false);
  });
});

describe("communications primitives", () => {
  it("reports WhatsApp consent, session and template reasons", () => {
    const { s, whatsapp } = stateWithMessages();
    expect(whatsappAllowed(s.communications, whatsapp, now)).toEqual({
      ok: true,
      reason: "template",
    });
    whatsapp.sessionUntil = now + 1000;
    expect(whatsappAllowed(s.communications, whatsapp, now).reason).toBe("session");
    const pref = s.communications.preferences["sample-m1"];
    if (pref) pref.whatsapp = false;
    expect(whatsappAllowed(s.communications, whatsapp, now)).toEqual({
      ok: false,
      reason: "consent",
    });
    if (pref) pref.whatsapp = true;
    whatsapp.sessionUntil = 0;
    whatsapp.templateId = "missing";
    expect(whatsappAllowed(s.communications, whatsapp, now)).toEqual({
      ok: false,
      reason: "template_required",
    });
  });

  it("bounds OTP attempts and handles empty/extension SMS text and costs", () => {
    const pending = startDemoVerification(
      { state: "idle", requestedAt: 0, expiresAt: 0, requests: 0, attempts: 0, cooldownUntil: 0 },
      now,
    );
    expect(checkDemoVerification({ ...pending, attempts: 5 }, "000000", now + 1).state).toBe(
      "rate_limited",
    );
    expect(checkDemoVerification({ ...pending, state: "verified" }, "000000", now + 1).state).toBe(
      "verified",
    );
    expect(smsSegments("")).toEqual({ encoding: "GSM-7", units: 0, segments: 0 });
    expect(smsSegments("€".repeat(80)).segments).toBe(1);
    expect(maskPhone("+12025550100")).toContain("+12");
    expect(maskPhone("not a phone")).toBe("+91 PREVIEW ••••");
    expect(samplePhone("sample-m1")).toBe("+91 PREVIEW M1");

    const { s } = stateWithMessages();
    s.communications.rates = {
      smsUsd: 0.01,
      metaUsd: 0.02,
      verifyBaseUsd: 0.05,
      whatsappUsd: 0.03,
      fx: 100,
      taxPercent: 10,
    };
    const whatsappCost = estimateMessageCost(s.communications, "whatsapp", "hello", true);
    expect(whatsappCost.configured).toBe(true);
    expect(whatsappCost.usd).toBeCloseTo(0.1);
    expect(whatsappCost.inr).toBe(11);
    s.communications.rates.fx = 0;
    expect(estimateMessageCost(s.communications, "sms", "hello").inr).toBeNull();
  });
});
