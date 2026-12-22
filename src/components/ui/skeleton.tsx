import { cn } from "@/lib/utils";

/**
 * Loading placeholder. The shimmer sweep lives in styles/status.css
 * (.skeleton); it is a muted highlight moving across the block and is
 * fully disabled under prefers-reduced-motion. Decorative by default:
 * the surrounding region owns the role="status" announcement.
 */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn("skeleton rounded-lg border border-border", className)}
      {...props}
    />
  );
}

export { Skeleton };
