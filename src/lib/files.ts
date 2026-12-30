/** File types people may upload. The server checks the real content as well as the name. */
export const FILE_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  doc: "application/msword",
  ppt: "application/vnd.ms-powerpoint",
  xls: "application/vnd.ms-excel",
  txt: "text/plain",
  md: "text/plain",
  csv: "text/csv",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  zip: "application/zip",
} as const;

export type Extension = keyof typeof FILE_TYPES;
export const ABSTRACT_EXTENSIONS: readonly Extension[] = ["pdf", "docx", "txt"];
/** What a client may send with the form. Wider than what can be read, since many only have a photo or slides. */
export const CLIENT_FILE_EXTENSIONS: readonly Extension[] = ["pdf", "docx", "doc", "pptx", "ppt", "txt", "jpg", "jpeg", "png", "webp"];
export const CLIENT_FILE_MAX_BYTES = 10 * 1024 * 1024;

export function extensionOf(name: string): Extension | null {
  const extension = /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toLowerCase();
  return extension && extension in FILE_TYPES ? (extension as Extension) : null;
}

export const acceptList = (extensions: readonly Extension[] = Object.keys(FILE_TYPES) as Extension[]) => extensions.map((item) => `.${item}`).join(",");

export function previewKind(mimeType: string): "pdf" | "image" | "text" | null {
  if (mimeType === "application/pdf") return "pdf";
  if (/^image\/(png|jpeg|webp)$/.test(mimeType)) return "image";
  if (mimeType === "text/plain" || mimeType === "text/csv") return "text";
  return null;
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  return signature.every((value, index) => bytes[offset + index] === value);
}

function contains(bytes: Uint8Array, text: string): boolean {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).includes(text);
}

/** Whether the content really is what the file name claims. */
export function matchesType(extension: Extension, bytes: Uint8Array): boolean {
  if (!bytes.length) return false;
  const zip = startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);
  const legacyOffice = startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0]);
  switch (extension) {
    case "pdf":
      return contains(bytes.subarray(0, 1024), "%PDF-");
    case "docx":
      return zip && contains(bytes, "word/document.xml");
    case "pptx":
      return zip && contains(bytes, "ppt/presentation.xml");
    case "xlsx":
      return zip && contains(bytes, "xl/workbook.xml");
    case "zip":
      return zip;
    case "doc":
    case "ppt":
    case "xls":
      return legacyOffice;
    case "png":
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]);
    case "jpg":
    case "jpeg":
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case "webp":
      return startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8);
    default: {
      const utf16 = startsWith(bytes, [0xff, 0xfe]) || startsWith(bytes, [0xfe, 0xff]);
      return utf16 || !bytes.subarray(0, 8192).includes(0);
    }
  }
}
