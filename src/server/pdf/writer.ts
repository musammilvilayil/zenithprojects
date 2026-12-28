import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import { db } from "../db";
import { storageFor } from "../documents/storage";
import { logError } from "../errors";
import { readBusiness } from "../settings";

export interface Logo {
  bytes: Uint8Array;
  type: "png" | "jpg";
}

/** The logo from Settings, or the built-in Zenith mark. */
export async function loadLogo(): Promise<Logo | null> {
  const business = await readBusiness(db);
  try {
    if (business.logoKey) return { bytes: await storageFor(business.logoDriver).read(business.logoKey), type: business.logoType === "image/jpeg" ? "jpg" : "png" };
  } catch (error) {
    logError("logo", error);
  }
  return { bytes: new Uint8Array(await readFile(path.join(process.cwd(), "assets", "logo.png"))), type: "png" };
}

const fonts = new Map<string, Promise<Uint8Array>>();
function font(name: "Regular" | "Bold"): Promise<Uint8Array> {
  let bytes = fonts.get(name);
  if (!bytes) {
    bytes = readFile(path.join(process.cwd(), "assets", "fonts", `NotoSans-${name}.ttf`)).then((data) => new Uint8Array(data));
    fonts.set(name, bytes);
  }
  return bytes;
}

export function colour(hex: string): RGB {
  const value = Number.parseInt(hex.slice(1), 16);
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.42, 0.42, 0.46);
const LINE = rgb(0.85, 0.85, 0.87);

export interface TableColumn {
  label: string;
  /** Relative width. */
  width: number;
  align?: "left" | "right";
}

/** A small flowing-text layout on top of pdf-lib: wrapping, bullets, tables, page breaks, headers and footers. */
export class PdfWriter {
  page!: PDFPage;
  y = 0;
  private started = 0;
  private constructor(
    readonly document: PDFDocument,
    readonly regular: PDFFont,
    readonly bold: PDFFont,
    readonly size: [number, number],
    readonly margin: number,
    readonly accent: RGB,
    private readonly glyphs: Set<number>,
  ) {}

  static async create(options: { title: string; author: string; landscape?: boolean; margin?: number; accent?: string }): Promise<PdfWriter> {
    const document = await PDFDocument.create();
    document.registerFontkit(fontkit);
    // Embedded whole: pdf-lib's own trimming loses the shapes of many letters. The files in assets/fonts are already cut down to
    // Latin, Greek, punctuation, currency and maths, which keeps a PDF near 200 KB. Joined letters such as "fi" are off because pdf-lib gives them the wrong width.
    const embed = { features: { liga: false } };
    const [regular, bold] = await Promise.all([font("Regular"), font("Bold")]).then(([a, b]) => Promise.all([document.embedFont(a, embed), document.embedFont(b, embed)]));
    document.setTitle(options.title, { showInWindowTitleBar: true });
    document.setAuthor(options.author);
    document.setCreator("Zenith Business Manager");
    const size: [number, number] = options.landscape ? [841.89, 595.28] : [595.28, 841.89];
    const writer = new PdfWriter(document, regular, bold, size, options.margin ?? 56, colour(options.accent ?? "#9A7B1F"), new Set(regular.getCharacterSet()));
    writer.newPage();
    return writer;
  }

  get width(): number {
    return this.size[0] - this.margin * 2;
  }

  newPage(): void {
    this.page = this.document.addPage(this.size);
    this.y = this.size[1] - this.margin;
    this.started += 1;
  }

  /** Starts a new page when there is not enough room left. The last 40 points belong to the footer. */
  need(height: number): boolean {
    if (this.y - height >= this.margin + 24) return false;
    this.newPage();
    return true;
  }

  space(height: number): void {
    this.y -= height;
  }

  /** The font has no Malayalam or emoji, so characters it cannot draw become "?" instead of breaking the export. */
  safe(text: string): string {
    return [...text.replace(/\t/g, "  ").replace(/[\u200b-\u200f\u2028-\u202f\u2060\ufeff]/g, " ")].map((char) => (char === "\n" || this.glyphs.has(char.codePointAt(0)!) ? char : "?")).join("");
  }

  wrap(text: string, font: PDFFont, size: number, width: number): string[] {
    const result: string[] = [];
    for (const paragraph of this.safe(text).split("\n")) {
      let line = "";
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const candidate = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, size) <= width) {
          line = candidate;
          continue;
        }
        if (line) result.push(line);
        line = word;
        // A single word wider than the line, such as a long web address.
        while (font.widthOfTextAtSize(line, size) > width && line.length > 1) {
          let cut = line.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(line.slice(0, cut), size) > width) cut -= 1;
          result.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      }
      result.push(line);
    }
    return result;
  }

  text(value: string, options: { size?: number; bold?: boolean; color?: RGB; indent?: number; leading?: number; after?: number } = {}): void {
    const size = options.size ?? 10.5;
    const font = options.bold ? this.bold : this.regular;
    const leading = size * (options.leading ?? 1.55);
    const indent = options.indent ?? 0;
    for (const line of this.wrap(value, font, size, this.width - indent)) {
      this.need(leading);
      this.y -= leading;
      if (line) this.page.drawText(line, { x: this.margin + indent, y: this.y + leading - size, size, font, color: options.color ?? INK });
    }
    this.y -= options.after ?? 0;
  }

  muted(value: string, size = 9): void {
    this.text(value, { size, color: MUTED });
  }

  heading(value: string): void {
    // Keeps a heading together with the first lines below it.
    this.need(64);
    this.space(10);
    this.text(value, { size: 13, bold: true, color: this.accent, after: 3 });
  }

  bullets(items: readonly string[], numbered = false): void {
    for (const [index, item] of items.entries()) {
      const size = 10.5;
      const leading = size * 1.55;
      const marker = numbered ? `${index + 1}.` : "•";
      for (const [at, line] of this.wrap(item, this.regular, size, this.width - 20).entries()) {
        this.need(leading);
        this.y -= leading;
        if (at === 0) this.page.drawText(marker, { x: this.margin + 4, y: this.y + leading - size, size, font: this.regular, color: this.accent });
        this.page.drawText(line, { x: this.margin + 20, y: this.y + leading - size, size, font: this.regular, color: INK });
      }
      this.space(2);
    }
  }

  rule(color: RGB = LINE, thickness = 0.7): void {
    this.page.drawLine({ start: { x: this.margin, y: this.y }, end: { x: this.margin + this.width, y: this.y }, thickness, color });
  }

  async image(logo: Logo): Promise<PDFImage | null> {
    try {
      return logo.type === "png" ? await this.document.embedPng(logo.bytes) : await this.document.embedJpg(logo.bytes);
    } catch (error) {
      logError("pdf.logo", error);
      return null;
    }
  }

  async letterhead(options: { logo: Logo | null; name: string; tagline?: string | null }): Promise<void> {
    const image = options.logo ? await this.image(options.logo) : null;
    const top = this.y;
    let x = this.margin;
    if (image) {
      const scale = Math.min(40 / image.height, 120 / image.width);
      this.page.drawImage(image, { x, y: top - 40 + (40 - image.height * scale) / 2, width: image.width * scale, height: image.height * scale });
      x += image.width * scale + 12;
    }
    const name = this.safe(options.name);
    this.page.drawText(name, { x, y: top - (options.tagline ? 18 : 26), size: 16, font: this.bold, color: INK });
    if (options.tagline) this.page.drawText(this.safe(options.tagline), { x, y: top - 33, size: 9.5, font: this.regular, color: MUTED });
    this.y = top - 50;
    this.rule(this.accent, 1.2);
    this.space(14);
  }

  table(columns: readonly TableColumn[], rows: readonly (readonly string[])[], options: { totals?: readonly string[] | null; size?: number } = {}): void {
    const size = options.size ?? 8.5;
    const pad = 5;
    const total = columns.reduce((sum, column) => sum + column.width, 0);
    const widths = columns.map((column) => (column.width / total) * this.width);
    const draw = (cells: readonly string[], style: { bold?: boolean; header?: boolean }) => {
      const font = style.bold || style.header ? this.bold : this.regular;
      const leading = size * 1.35;
      const wrapped = cells.map((cell, index) => this.wrap(cell, font, size, widths[index]! - pad * 2).slice(0, 6));
      const height = Math.max(...wrapped.map((lines) => lines.length)) * leading + pad * 2;
      if (this.need(height) && !style.header) draw(columns.map((column) => column.label), { header: true });
      if (style.header) this.page.drawRectangle({ x: this.margin, y: this.y - height, width: this.width, height, color: rgb(0.95, 0.94, 0.9) });
      let x = this.margin;
      for (const [index, lines] of wrapped.entries()) {
        for (const [at, line] of lines.entries()) {
          const offset = columns[index]!.align === "right" ? widths[index]! - pad - font.widthOfTextAtSize(line, size) : pad;
          if (line) this.page.drawText(line, { x: x + offset, y: this.y - pad - leading * (at + 1) + (leading - size) + 1.5, size, font, color: INK });
        }
        x += widths[index]!;
      }
      this.y -= height;
      this.rule(style.header ? this.accent : LINE, 0.5);
    };
    draw(columns.map((column) => column.label), { header: true });
    for (const row of rows) draw(row, {});
    if (options.totals) draw(options.totals, { bold: true });
  }

  async finish(footer: string): Promise<Uint8Array> {
    const pages = this.document.getPages();
    for (const [index, page] of pages.entries()) {
      const label = `Page ${index + 1} of ${pages.length}`;
      const y = this.margin - 18;
      page.drawLine({ start: { x: this.margin, y: y + 14 }, end: { x: this.margin + this.width, y: y + 14 }, thickness: 0.5, color: LINE });
      page.drawText(this.wrap(footer, this.regular, 8, this.width - 80)[0] ?? "", { x: this.margin, y, size: 8, font: this.regular, color: MUTED });
      page.drawText(label, { x: this.margin + this.width - this.regular.widthOfTextAtSize(label, 8), y, size: 8, font: this.regular, color: MUTED });
    }
    return this.document.save();
  }
}
