import { Document } from "@langchain/core/documents";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import WordExtractor from "word-extractor";
import * as XLSX from "xlsx";

export class DocumentParsingError extends Error {}

export interface DocumentChunkMetadata {
  workspaceId: string;
  documentId: string;
  ownerId: string;
  originalName: string;
}

const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 200;

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const parser = new PDFParse({ data: bytes });
  try {
    const result = await parser.getText();
    return result.text;
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

async function extractDocxText(bytes: Uint8Array): Promise<string> {
  const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return result.value;
}

async function extractDocText(bytes: Uint8Array): Promise<string> {
  const extractor = new WordExtractor();
  const extracted = await extractor.extract(Buffer.from(bytes));
  return [
    extracted.getHeaders({ includeFooters: false }),
    extracted.getBody(),
    extracted.getTextboxes({ includeHeadersAndFooters: false }),
    extracted.getFootnotes(),
    extracted.getEndnotes(),
  ]
    .filter((section) => section.trim().length > 0)
    .join("\n\n");
}

function extractXlsxText(bytes: Uint8Array): string {
  const workbook = XLSX.read(bytes, { type: "array" });
  return workbook.SheetNames.map((sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) return "";
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false }).trim();
    return csv ? `Sheet: ${sheetName}\n${csv}` : "";
  })
    .filter(Boolean)
    .join("\n\n");
}

function extractUtf8Text(bytes: Uint8Array): string {
  return new TextDecoder("utf-8").decode(bytes);
}

const extractorsByExtension: Record<
  string,
  (bytes: Uint8Array) => Promise<string> | string
> = {
  ".pdf": extractPdfText,
  ".docx": extractDocxText,
  ".doc": extractDocText,
  ".xlsx": extractXlsxText,
  ".txt": extractUtf8Text,
  ".csv": extractUtf8Text,
  ".md": extractUtf8Text,
};

/**
 * Extracts normalized plain text from supported workspace document bytes.
 */
export async function extractDocumentText(
  bytes: Uint8Array,
  originalName: string,
): Promise<string> {
  const extension = originalName.match(/\.[^.]+$/)?.[0]?.toLowerCase();
  const extractor = extension ? extractorsByExtension[extension] : undefined;
  if (!extractor) {
    throw new DocumentParsingError(
      `Unsupported file format for indexing: ${originalName}`,
    );
  }

  let rawText: string;
  try {
    rawText = await extractor(bytes);
  } catch (error) {
    throw new DocumentParsingError(
      error instanceof Error
        ? `Could not read text from ${originalName}: ${error.message}`
        : `Could not read text from ${originalName}.`,
    );
  }

  const normalized = rawText.replace(/\r\n/g, "\n").replace(/\0/g, "").trim();
  if (!normalized) {
    throw new DocumentParsingError(
      `No readable text was found in "${originalName}". Scanned images or empty files cannot be indexed.`,
    );
  }

  return normalized;
}

/**
 * Splits extracted document text into overlapping LangChain Document chunks
 * stamped with workspace and document ownership metadata.
 */
export async function splitDocumentText(
  text: string,
  metadata: DocumentChunkMetadata,
): Promise<Document[]> {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: CHUNK_SIZE,
    chunkOverlap: CHUNK_OVERLAP,
  });

  const chunks = await splitter.splitText(text);
  return chunks
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0)
    .map(
      (pageContent, chunkIndex) =>
        new Document({
          pageContent,
          metadata: {
            workspaceId: metadata.workspaceId,
            documentId: metadata.documentId,
            ownerId: metadata.ownerId,
            originalName: metadata.originalName,
            chunkIndex,
          },
        }),
    );
}
