import fontkit from "@pdf-lib/fontkit";
import { decodePDFRawStream, PDFDict, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";

/**
 * Characters that have no shape in one of the fonts stored in a PDF. Reading the text back is not
 * enough: a badly trimmed font still gives the right text while the page shows gaps.
 */
export async function undrawable(bytes: Uint8Array, characters: string): Promise<string[]> {
  const pdf = await PDFDocument.load(bytes);
  const files = pdf.context.enumerateIndirectObjects().flatMap(([, object]) => {
    const file = object instanceof PDFDict ? (object.lookup(PDFName.of("FontFile2")) ?? object.lookup(PDFName.of("FontFile3"))) : undefined;
    return file instanceof PDFRawStream ? [decodePDFRawStream(file).decode()] : [];
  });
  if (!files.length) return ["no fonts"];
  return files.flatMap((file) => {
    const font = fontkit.create(file as never) as unknown as { characterSet?: number[]; glyphForCodePoint(code: number): { path: { commands: unknown[] } } };
    if (!font.characterSet?.length) return ["font without a character table"];
    return [...new Set(characters)].filter((char) => char.trim() && !font.glyphForCodePoint(char.codePointAt(0)!).path.commands.length);
  });
}
