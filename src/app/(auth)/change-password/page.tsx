import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { logout } from "@/actions/auth";
import { ChangePasswordForm } from "@/components/auth-forms";
import { getUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Choose a password" };

export default async function ChangePasswordPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (!user.mustChangePassword) redirect("/settings");
  return (
    <>
      <h1 className="mb-2 text-xl font-semibold">Choose your own password</h1>
      <p className="mb-6 text-sm text-muted-foreground">You signed in as {user.email} with a temporary password. Replace it to continue.</p>
      <ChangePasswordForm first />
      <form action={logout} className="mt-6">
        <button type="submit" className="text-sm text-muted-foreground underline decoration-input underline-offset-4">
          Sign out
        </button>
      </form>
    </>
  );
}
