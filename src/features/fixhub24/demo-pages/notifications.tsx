import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { PageTop } from "../shared";
import { useDemo } from "../demo-context";
import { useFixHub24 } from "../context";
import { dt, eventLabel } from "../demo-copy";

export function DemoNotifications({ showTitle = true }: { showTitle?: boolean }) {
  const demo = useDemo();
  const { locale } = useFixHub24();
  const notes = demo.state.notifications.filter((n) => n.to === demo.persona?.id);
  return (
    <>
      {showTitle && <PageTop title={dt("notifications", locale)} />}
      <Button disabled={demo.busy || !demo.persona} onClick={() => demo.act({ type: "read" })}>
        {dt("read", locale)}
      </Button>
      <ul className="demo-notifications">
        {notes
          .slice()
          .reverse()
          .map((n) => (
            <li className={n.read ? "" : "unread"} key={n.id}>
              <strong>{eventLabel(n.event, locale)}</strong>
              <time>
                {new Intl.DateTimeFormat(locale, {
                  dateStyle: "medium",
                  timeStyle: "short",
                }).format(n.at)}
              </time>
              {n.bookingId && (
                <Link to="/demo/bookings/$id" params={{ id: n.bookingId }}>
                  {n.bookingId} · {dt("view", locale)}
                </Link>
              )}
            </li>
          ))}
      </ul>
      {!notes.length && <p>{dt("empty", locale)}</p>}
    </>
  );
}
