import "server-only";
import { AlignmentType, BorderStyle, Document, Footer, Header, ImageRun, LevelFormat, Packer, PageNumber, Paragraph, TabStopType, TextRun } from "docx";
import type { AbstractTemplate } from "@/generated/prisma/client";
import type { GeneratedContent, GeneratedSection } from "@/lib/abstracts/sections";
import { loadLogo, PdfWriter, type Logo } from "../pdf/writer";

export interface AbstractExport {
  title: string;
  content: GeneratedContent;
  template: Pick<AbstractTemplate, "companyName" | "tagline" | "footerText" | "accentColor" | "showLogo">;
}

/** Sections without any content are left out instead of being printed as empty headings. */
export const filledSections = (content: GeneratedContent): GeneratedSection[] => content.sections.filter((section) => section.body.trim() || section.items.length);

export async function abstractPdf(input: AbstractExport): Promise<Uint8Array> {
  const { template } = input;
  const writer = await PdfWriter.create({ title: input.title, author: template.companyName, accent: template.accentColor });
  await writer.letterhead({ logo: template.showLogo ? await loadLogo() : null, name: template.companyName, tagline: template.tagline });
  writer.space(4);
  writer.text(input.title, { size: 19, bold: true, leading: 1.3, after: 8 });
  for (const section of filledSections(input.content)) {
    writer.heading(section.heading);
    const paragraphs = section.body.split(/\n{2,}/).filter((item) => item.trim());
    for (const paragraph of paragraphs) writer.text(paragraph.trim(), { after: 6 });
    if (section.items.length) writer.bullets(section.items, section.key === "modules" || section.key === "references");
  }
  return writer.finish(template.footerText ?? template.companyName);
}

/** Width and height from the file itself, so the logo keeps its shape. */
export function imageSize(logo: Logo): { width: number; height: number } | null {
  const view = new DataView(logo.bytes.buffer, logo.bytes.byteOffset, logo.bytes.byteLength);
  if (logo.type === "png") return logo.bytes.length > 24 ? { width: view.getUint32(16), height: view.getUint32(20) } : null;
  let offset = 2;
  while (offset + 9 < logo.bytes.length) {
    const marker = view.getUint16(offset);
    if (marker >= 0xffc0 && marker <= 0xffcf && ![0xffc4, 0xffc8, 0xffcc].includes(marker)) return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) };
    offset += 2 + view.getUint16(offset + 2);
  }
  return null;
}

export async function abstractDocx(input: AbstractExport): Promise<Uint8Array> {
  const { template } = input;
  const accent = template.accentColor.slice(1);
  const logo = template.showLogo ? await loadLogo() : null;
  const size = logo ? imageSize(logo) : null;
  const scale = size ? Math.min(44 / size.height, 140 / size.width) : 1;
  const header = new Header({
    children: [
      new Paragraph({
        spacing: { after: 160 },
        border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: accent, space: 6 } },
        children: [
          ...(logo && size ? [new ImageRun({ type: logo.type, data: Buffer.from(logo.bytes), transformation: { width: Math.round(size.width * scale), height: Math.round(size.height * scale) }, altText: { name: "logo", title: template.companyName, description: `${template.companyName} logo` } })] : []),
          new TextRun({ text: `${logo ? "  " : ""}${template.companyName}`, bold: true, size: 30 }),
          ...(template.tagline ? [new TextRun({ text: `   ${template.tagline}`, size: 18, color: "6B6B74" })] : []),
        ],
      }),
    ],
  });
  const footer = new Footer({
    children: [
      new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: 9026 }],
        children: [
          new TextRun({ text: template.footerText ?? template.companyName, size: 16, color: "6B6B74" }),
          new TextRun({ children: ["\tPage ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES], size: 16, color: "6B6B74" }),
        ],
      }),
    ],
  });
  let lists = 0;
  const body = filledSections(input.content).flatMap((section) => {
    lists += 1;
    const numbered = section.key === "modules" || section.key === "references";
    return [
      new Paragraph({ heading: "Heading1", keepNext: true, children: [new TextRun(section.heading)] }),
      ...section.body.split(/\n{2,}/).filter((item) => item.trim()).map(
        (paragraph) => new Paragraph({ spacing: { after: 140, line: 320 }, children: paragraph.trim().split("\n").map((line, index) => new TextRun({ text: line, break: index ? 1 : 0 })) }),
      ),
      ...section.items.map((item) => new Paragraph({ numbering: { reference: numbered ? "numbers" : "bullets", level: 0, instance: lists }, spacing: { after: 60, line: 300 }, children: [new TextRun(item)] })),
    ];
  });
  const document = new Document({
    title: input.title,
    creator: template.companyName,
    lastModifiedBy: template.companyName,
    description: "",
    styles: {
      default: {
        document: { run: { font: "Calibri", size: 22, color: "1A1A1F" } },
        title: { run: { font: "Calibri", size: 38, bold: true, color: "1A1A1F" }, paragraph: { spacing: { before: 120, after: 200 } } },
        heading1: { run: { font: "Calibri", size: 26, bold: true, color: accent }, paragraph: { spacing: { before: 280, after: 100 } } },
      },
    },
    numbering: {
      config: [
        { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 500, hanging: 280 } } } }] },
        { reference: "numbers", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 500, hanging: 340 } } } }] },
      ],
    },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1200, left: 1440 } } },
        headers: { default: header },
        footers: { default: footer },
        children: [new Paragraph({ heading: "Title", children: [new TextRun(input.title)] }), ...body],
      },
    ],
  });
  return new Uint8Array(await Packer.toBuffer(document));
}
