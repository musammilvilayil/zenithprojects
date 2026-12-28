import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth-forms";
import { TextLink } from "@/components/common";
import { getUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getUser()) redirect("/");
  const { next } = await searchParams;
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Sign in</h1>
      <LoginForm next={next} />
      <p className="mt-6 text-sm text-muted-foreground">
        <TextLink href="/forgot-password">Forgot your password?</TextLink>
      </p>
    </>
  );
}
