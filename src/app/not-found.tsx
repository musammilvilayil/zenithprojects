import { LinkButton } from "@/components/common";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-5 py-28 text-center">
      <h1 className="text-lg font-semibold">Page not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">Check the address, or start again from the dashboard.</p>
      <LinkButton href="/" className="mt-5">
        Go to the dashboard
      </LinkButton>
    </main>
  );
}
