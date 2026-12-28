import { LinkButton } from "@/components/common";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <h1 className="text-lg font-semibold">This record was not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">It may have been deleted or merged into another one.</p>
      <LinkButton href="/" className="mt-5">
        Go to the dashboard
      </LinkButton>
    </div>
  );
}
