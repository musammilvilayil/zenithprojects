import Image from "next/image";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-10">
      <div className="mb-8 flex items-center gap-3">
        <Image src="/icon-512.png" alt="" width={36} height={36} priority />
        <div>
          <p className="font-semibold">Zenith Business Manager</p>
          <p className="text-xs text-muted-foreground">Zenith Softworks</p>
        </div>
      </div>
      {children}
    </main>
  );
}
