import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { PageTop, Notice } from "../shared";
import { useDemo } from "../demo-context";
import { useFixHub24 } from "../context";
import { dt } from "../demo-copy";
import { type Role } from "../demo-model";

export function RoleGate({ role, children }: { role: Role; children: React.ReactNode }) {
  const { persona } = useDemo();
  const { locale } = useFixHub24();
  if (!persona || !(persona.role === role || (role === "admin" && persona.role === "operations")))
    return (
      <>
        <PageTop title={dt("signin", locale)} />
        <Notice warning>{dt("permission", locale)}</Notice>
        <Button asChild>
          <Link to="/sign-in">{dt("signin", locale)}</Link>
        </Button>
      </>
    );
  return <>{children}</>;
}
