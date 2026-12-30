import type { Metadata } from "next";
import Image from "next/image";
import { connection } from "next/server";
import { ClientForm } from "@/components/crm/client-form";
import { listedColleges } from "@/server/crm/client-form";
import { env } from "@/server/env";
import { getBusiness } from "@/server/settings";

/** Includes the time to read the abstract after the form is saved. */
export const maxDuration = 120;

/** The title and picture also appear when the link is shared on WhatsApp. */
export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const { name } = await getBusiness();
  const title = `Start your project | ${name}`;
  const description = "Send your details and abstract. No idea yet? Tell us what you like.";
  return { title: { absolute: title }, description, openGraph: { title, description, url: `${env.appUrl}/start`, siteName: name, images: [{ url: `${env.appUrl}/icon-512.png`, width: 512, height: 512, alt: name }] } };
}

/** Public: clients fill this in without an account. Of what is stored in the app it shows only the business name and the names of listed colleges. */
export default async function StartPage() {
  await connection();
  const [{ name }, colleges] = await Promise.all([getBusiness(), listedColleges()]);
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-12">
      <div className="mb-8 flex items-center gap-3">
        <Image src="/icon-512.png" alt="" width={36} height={36} priority />
        <p className="font-semibold">{name}</p>
      </div>
      <ClientForm business={name} colleges={colleges} />
    </main>
  );
}
