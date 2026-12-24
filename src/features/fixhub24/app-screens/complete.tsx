import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Star, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { money } from "../demo-model";
import { demoBillLines, demoServiceRecordFile } from "../demo-bill";
import { DemoOnly } from "../not-available";
import { useApp, Top, AppShell } from "./shared";

function AppCompleteDemo({ id }: { id: string }) {
  const { tr, locale, state } = useApp();
  const b = state.bookings.find((x) => x.id === id);
  const [stars, setStars] = useState(0);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const final = b?.approvedQuote ?? b?.estimate;
  const bill = b?.status === "complete" && b.approvedQuote ? b.approvedQuote : null;
  const recordFile = bill && b ? demoServiceRecordFile(b.id, b.category, bill, locale) : null;
  return (
    <AppShell nav={false}>
      <Top />
      <section className="app-body text-center">
        <span
          className={`app-success ${b?.status === "complete" ? "app-success-complete" : "app-success-pending"}`}
          aria-hidden="true"
        >
          {b?.status === "complete" ? <Check /> : <Timer />}
        </span>
        <h1 className="app-h1">
          {b?.status === "complete"
            ? tr("Service completed", "సేవ పూర్తయింది")
            : tr("Not completed yet", "ఇంకా పూర్తి కాలేదు")}
        </h1>
        <p className="app-muted">
          {tr("Thank you for trying FixHub24 (PREVIEW).", "FixHub24 (PREVIEW) ఉపయోగించినందుకు ధన్యవాదాలు.")}
        </p>
        {final && (
          <p className="app-price-line">
            {tr("Approved amount (PREVIEW receipt)", "ఆమోదించిన మొత్తం (PREVIEW రసీదు)")}:{" "}
            <strong>{money(final.total, locale)}</strong>
          </p>
        )}
        {bill && b && (
          <section className="app-bill" aria-labelledby="demo-bill-title">
            <div className="app-bill-heading">
              <div>
                <h2 id="demo-bill-title" className="app-h2">
                  {tr("Service bill · PREVIEW", "సేవా బిల్లు · PREVIEW")}
                </h2>
                <p className="app-muted">
                  {tr("Reference", "రిఫరెన్స్")}: {b.id}
                </p>
              </div>
              <span className="app-demo-badge">PREVIEW</span>
            </div>
            <p className="app-muted">
              {tr("Service", "సేవ")}: {b.category}
            </p>
            <dl className="app-bill-lines">
              {demoBillLines(bill, locale).map((line) => (
                <div key={line.label}>
                  <dt>{line.label}</dt>
                  <dd>{line.amount === null ? line.note : money(line.amount, locale)}</dd>
                </div>
              ))}
              <div className="app-bill-total">
                <dt>{tr("Approved total", "ఆమోదించిన మొత్తం")}</dt>
                <dd>{money(bill.total, locale)}</dd>
              </div>
            </dl>
            <p className="app-note">
              {tr(
                "Cash collection is outside this preview. No payment was processed or recorded; this is not proof of payment or a tax invoice.",
                "నగదు చెల్లింపు ఈ ప్రివ్యూ వెలుపల ఉంటుంది. చెల్లింపు ప్రాసెస్ చేయలేదు, నమోదు చేయలేదు; ఇది చెల్లింపు రుజువు లేదా పన్ను ఇన్వాయిస్ కాదు.",
              )}
            </p>
            <div className="app-bill-actions">
              {recordFile && (
                <Button asChild variant="outline" className="app-cta">
                  <a href={recordFile.href} download={recordFile.filename}>
                    {tr("Download service record (.txt)", "సేవా రికార్డు డౌన్‌లోడ్ చేయండి (.txt)")}
                  </a>
                </Button>
              )}
              <Button type="button" className="app-cta" onClick={() => window.print()}>
                {tr("Print / save bill as PDF", "బిల్లును ప్రింట్ / PDFగా సేవ్ చేయండి")}
              </Button>
              <p className="app-small">
                {tr(
                  "Choose “Save as PDF” in your browser’s print dialog to download a copy.",
                  "కాపీ డౌన్‌లోడ్ చేయడానికి బ్రౌజర్ ప్రింట్ విండోలో “PDFగా సేవ్ చేయండి” ఎంచుకోండి.",
                )}
              </p>
            </div>
          </section>
        )}
        {sent ? (
          <p className="app-note justify-center" role="status">
            <Check />
            {tr("Thanks! Review saved in this preview only.", "ధన్యవాదాలు! సమీక్ష ఈ ప్రివ్యూలోనే సేవ్ అయింది.")}
          </p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (stars) setSent(true);
            }}
          >
            <fieldset>
              <legend className="app-h2">{tr("Rate your experience", "మీ అనుభవాన్ని రేట్ చేయండి")}</legend>
              <div className="app-stars">
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n}>
                    <span className="sr-only">
                      {tr(
                        `${n} ${n === 1 ? "star" : "stars"}`,
                        `${n} ${n === 1 ? "స్టార్" : "స్టార్‌లు"}`,
                      )}
                    </span>
                    <input
                      type="radio"
                      name="star-rating"
                      className="sr-only"
                      checked={stars === n}
                      onChange={() => setStars(n)}
                    />
                    <Star aria-hidden="true" className={stars >= n ? "on" : ""} />
                  </label>
                ))}
              </div>
            </fieldset>
            <textarea
              className="app-input"
              rows={4}
              maxLength={500}
              aria-label={tr("Your feedback", "మీ అభిప్రాయం")}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={tr("Tell us about your experience…", "మీ అనుభవం చెప్పండి…")}
            />
            <Button size="lg" className="app-cta mt-4" disabled={!stars}>
              {tr("Submit review", "సమీక్ష పంపండి")}
            </Button>
          </form>
        )}
        <div className="app-links justify-center">
          {b && (
            <Link to="/customer/bookings/$id/complaint" params={{ id: b.id }} className="text-link">
              {tr("Raise an issue", "సమస్య తెలియజేయండి")}
            </Link>
          )}
          {b && (
            <Link to="/app/service/$id" params={{ id: b.category }} className="text-link">
              {tr("Book again", "మళ్లీ బుక్ చేయండి")}
            </Link>
          )}
        </div>
      </section>
    </AppShell>
  );
}

/* ---------- 12. Profile ---------- */

export function AppComplete({ id }: { id: string }) {
  return (
    <DemoOnly>
      <AppCompleteDemo id={id} />
    </DemoOnly>
  );
}
