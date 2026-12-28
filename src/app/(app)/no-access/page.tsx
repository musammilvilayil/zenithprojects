import { LinkButton } from "@/components/common";

export default function NoAccess() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <h1 className="text-lg font-semibold">Only the owner can open this page</h1>
      <p className="mt-2 text-sm text-muted-foreground">Ask the owner to make the change, or to change your role in Settings.</p>
      <LinkButton href="/" className="mt-5">
        Go to the dashboard
      </LinkButton>
    </div>
  );
}
