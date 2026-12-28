import type { GeneratedSection } from "@/lib/abstracts/sections";

/** What the client receives, on white paper as in the PDF and Word files. */
export function AbstractPreview({ title, sections, template }: { title: string; sections: GeneratedSection[]; template: { companyName: string; tagline: string | null; footerText: string | null; accentColor: string; showLogo: boolean } }) {
  const filled = sections.filter((section) => section.body.trim() || section.items.length);
  return (
    <article aria-label="Preview" className="rounded-xl bg-white px-6 py-8 text-[#1c1c20] shadow-sm sm:px-10 sm:py-12" lang="en">
      <header className="flex items-center gap-3 border-b pb-4" style={{ borderColor: template.accentColor }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a private image served by this app */}
        {template.showLogo && <img src="/api/settings/logo" alt="" className="size-11 object-contain" />}
        <div className="min-w-0">
          <p className="text-base font-semibold" style={{ color: template.accentColor }}>
            {template.companyName}
          </p>
          {template.tagline && <p className="text-xs text-[#5c5c66]">{template.tagline}</p>}
        </div>
      </header>
      <h2 className="mt-7 text-center text-xl font-semibold text-balance break-words">{title || "Untitled"}</h2>
      {filled.map((section, index) => (
        <section key={`${section.key}${index}`} className="mt-6">
          <h3 className="mb-1.5 text-sm font-semibold" style={{ color: template.accentColor }}>
            {section.heading}
          </h3>
          {section.body.trim() && <p className="text-sm leading-relaxed break-words whitespace-pre-line">{section.body.trim()}</p>}
          {section.items.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
              {section.items.map((item, at) => (
                <li key={at} className="break-words">
                  {item}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      {!filled.length && <p className="mt-8 text-center text-sm text-[#5c5c66]">Every section is empty.</p>}
      {template.footerText && <footer className="mt-10 border-t pt-3 text-center text-xs text-[#5c5c66]">{template.footerText}</footer>}
    </article>
  );
}
