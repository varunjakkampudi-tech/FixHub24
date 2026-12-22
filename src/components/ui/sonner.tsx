import { CircleCheck, Info, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/**
 * Theme A toasts: white card, charcoal border, safety-orange accent rule,
 * soft shadow, radius 12. Type accents stay inside the palette
 * (success = burnt orange, error = destructive, warning = safety orange,
 * info = charcoal). Bottom offset clears the cookie banner via the same
 * --cookie-banner-offset the banner publishes; status.css additionally
 * clears the mobile bottom nav. Close button always available so a toast
 * never traps attention; sonner pauses its timer on hover/focus.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      position="bottom-right"
      closeButton
      duration={4500}
      gap={10}
      visibleToasts={3}
      offset={{
        bottom: "calc(var(--cookie-banner-offset, 0px) + 16px + env(safe-area-inset-bottom))",
        right: 16,
      }}
      mobileOffset={{
        bottom: "calc(var(--cookie-banner-offset, 0px) + 16px + env(safe-area-inset-bottom))",
        right: 16,
        left: 16,
      }}
      icons={{
        success: <CircleCheck aria-hidden="true" className="size-5 text-primary" />,
        error: <TriangleAlert aria-hidden="true" className="size-5 text-destructive" />,
        warning: <TriangleAlert aria-hidden="true" className="size-5 text-orange-ink" />,
        info: <Info aria-hidden="true" className="size-5 text-foreground" />,
        loading: (
          <LoaderCircle
            aria-hidden="true"
            className="size-5 animate-spin text-orange-ink motion-reduce:animate-none"
          />
        ),
        close: <X aria-hidden="true" className="size-4" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-card group-[.toaster]:text-foreground group-[.toaster]:border group-[.toaster]:border-foreground group-[.toaster]:border-l-4 group-[.toaster]:border-l-cta group-[.toaster]:rounded-xl group-[.toaster]:shadow-md group-[.toaster]:p-4",
          title: "group-[.toast]:text-sm group-[.toast]:font-bold group-[.toast]:text-foreground",
          description: "group-[.toast]:text-sm group-[.toast]:text-muted-foreground",
          success: "group-[.toaster]:border-l-primary",
          error: "group-[.toaster]:border-l-destructive",
          warning: "group-[.toaster]:border-l-cta",
          info: "group-[.toaster]:border-l-foreground",
          actionButton:
            "group-[.toast]:min-h-11 group-[.toast]:rounded-lg group-[.toast]:border group-[.toast]:border-foreground group-[.toast]:bg-cta group-[.toast]:px-4 group-[.toast]:text-sm group-[.toast]:font-bold group-[.toast]:text-cta-foreground",
          cancelButton:
            "group-[.toast]:min-h-11 group-[.toast]:rounded-lg group-[.toast]:border group-[.toast]:border-border group-[.toast]:bg-card group-[.toast]:px-4 group-[.toast]:text-sm group-[.toast]:font-bold group-[.toast]:text-foreground",
          closeButton:
            "group-[.toast]:border-border group-[.toast]:bg-card group-[.toast]:text-muted-foreground group-[.toast]:hover:text-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
