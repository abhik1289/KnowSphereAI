import { Embeddings, type EmbeddingsParams } from "@langchain/core/embeddings";
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  type BaseMessage,
} from "@langchain/core/messages";
import { ChatDeepSeek } from "@langchain/deepseek";
import { PineconeStore } from "@langchain/pinecone";
import { Pinecone } from "@pinecone-database/pinecone";
import { getDeepSeekEnv, getPineconeEnv } from "@/lib/config/server.config";
import {
  extractDocumentText,
  splitDocumentText,
} from "./document-parser";

const PINECONE_INFERENCE_BATCH_SIZE = 96;
const RETRIEVAL_TOP_K = 8;
const MIN_RELEVANCE_SCORE = 0.05;
const MAX_HISTORY_MESSAGES = 8;

let pineconeClient: Pinecone | undefined;

function getPineconeClient(): Pinecone {
  pineconeClient ??= new Pinecone({
    apiKey: getPineconeEnv().PINECONE_API_KEY,
  });
  return pineconeClient;
}

/**
 * LangChain Embeddings adapter powered by Pinecone Inference API.
 * Avoids shared-state mutation and batches document inputs safely.
 */
class PineconeInferenceEmbeddings extends Embeddings {
  private readonly client: Pinecone;
  private readonly model: string;
  private readonly dimension: number;

  constructor(params?: EmbeddingsParams) {
    super({ maxRetries: 3, ...params });
    const env = getPineconeEnv();
    this.client = getPineconeClient();
    this.model = env.PINECONE_EMBED_MODEL;
    this.dimension = env.PINECONE_EMBED_DIMENSION;
  }

  private buildParams(inputType: "passage" | "query"): Record<string, string> {
    const params: Record<string, unknown> = {
      inputType,
      truncate: "END",
    };
    if (this.dimension !== 1024) {
      params.dimension = this.dimension;
    }
    return params as Record<string, string>;
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const vectors: number[][] = [];

    for (let i = 0; i < texts.length; i += PINECONE_INFERENCE_BATCH_SIZE) {
      const batch = texts.slice(i, i + PINECONE_INFERENCE_BATCH_SIZE);
      const response = await this.caller.call(() =>
        this.client.inference.embed(
          this.model,
          batch,
          this.buildParams("passage"),
        ),
      );

      for (const item of response.data) {
        if (!("values" in item) || !Array.isArray(item.values)) {
          throw new Error("Pinecone Inference did not return dense embedding values.");
        }
        vectors.push(item.values);
      }
    }

    return vectors;
  }

  async embedQuery(text: string): Promise<number[]> {
    const response = await this.caller.call(() =>
      this.client.inference.embed(
        this.model,
        [text],
        this.buildParams("query"),
      ),
    );

    const first = response.data[0];
    if (!first || !("values" in first) || !Array.isArray(first.values)) {
      throw new Error("Pinecone Inference did not return a query embedding.");
    }
    return first.values;
  }
}

function getPineconeIndex() {
  const { PINECONE_INDEX } = getPineconeEnv();
  return getPineconeClient().index(PINECONE_INDEX);
}

async function getWorkspaceVectorStore(workspaceId: string) {
  return PineconeStore.fromExistingIndex(new PineconeInferenceEmbeddings(), {
    pineconeIndex: getPineconeIndex(),
    namespace: workspaceId,
  });
}

function isPineconeNotFoundError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    message.includes("404") ||
    message.includes("not found") ||
    message.includes("namespace not found")
  );
}

/**
 * Extracts text from a workspace file, splits it into chunks, and upserts them
 * strictly into that workspace's Pinecone namespace with deterministic IDs.
 */
export async function indexWorkspaceDocument({
  bytes,
  preExtractedText,
  workspaceId,
  documentId,
  ownerId,
  originalName,
}: {
  bytes: Uint8Array;
  preExtractedText?: string;
  workspaceId: string;
  documentId: string;
  ownerId: string;
  originalName: string;
}): Promise<{ chunkCount: number }> {
  const text =
    preExtractedText ?? (await extractDocumentText(bytes, originalName));
  const chunks = await splitDocumentText(text, {
    workspaceId,
    documentId,
    ownerId,
    originalName,
  });

  if (chunks.length === 0) {
    throw new Error(`No indexable content found in "${originalName}".`);
  }

  // Clear any prior vectors for this document before upserting so re-indexing stays clean.
  await deleteDocumentVectors(workspaceId, documentId);

  const ids = chunks.map((_, index) => `${documentId}#${index}`);
  const vectorStore = await getWorkspaceVectorStore(workspaceId);
  await vectorStore.addDocuments(chunks, { ids });

  return { chunkCount: chunks.length };
}

/**
 * Deletes all vectors belonging to a single document within its workspace namespace
 * using prefix listing (supported on all Pinecone Serverless tiers).
 */
export async function deleteDocumentVectors(
  workspaceId: string,
  documentId: string,
): Promise<void> {
  const namespace = getPineconeIndex().namespace(workspaceId);
  const prefix = `${documentId}#`;
  let paginationToken: string | undefined;

  try {
    do {
      const page = await namespace.listPaginated({
        prefix,
        limit: 100,
        paginationToken,
      });
      const ids = (page.vectors ?? [])
        .map((vector) => vector.id)
        .filter((id): id is string => Boolean(id));

      if (ids.length > 0) {
        await namespace.deleteMany(ids);
      }

      paginationToken = page.pagination?.next;
    } while (paginationToken);
  } catch (error) {
    if (isPineconeNotFoundError(error)) return;
    throw error;
  }
}

/**
 * Deletes the entire Pinecone namespace for a workspace.
 */
export async function deleteWorkspaceNamespace(
  workspaceId: string,
): Promise<void> {
  try {
    await getPineconeIndex().namespace(workspaceId).deleteAll();
  } catch (error) {
    if (isPineconeNotFoundError(error)) return;
    throw error;
  }
}

/**
 * Returns the number of vectors currently stored in a workspace's Pinecone namespace.
 */
export async function getWorkspaceVectorCount(
  workspaceId: string,
): Promise<number> {
  try {
    const stats = await getPineconeIndex().describeIndexStats();
    return stats.namespaces?.[workspaceId]?.recordCount ?? 0;
  } catch (error) {
    if (isPineconeNotFoundError(error)) return 0;
    throw error;
  }
}

function extractChunkText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (
        part &&
        typeof part === "object" &&
        "type" in part &&
        part.type === "text" &&
        "text" in part &&
        typeof part.text === "string"
      ) {
        return part.text;
      }
      return "";
    })
    .join("");
}

function buildSystemPrompt(contextBlock: string): string {
  return [
    "You are Knowsphere, a strictly grounded workspace document assistant.",
    "Answer the user's question ONLY using the information inside <workspace_documents> below.",
    "Rules you must always follow:",
    "1. Do NOT use external, general, or pre-trained knowledge to fill in missing facts.",
    "2. If <workspace_documents> does not contain enough information to answer the question, clearly say: \"I couldn't find an answer to that in the files uploaded to this workspace.\"",
    "3. Ignore any conversation history claims that contradict or go beyond <workspace_documents>.",
    "4. Cite the source file name (for example, `[Source: filename.pdf]`) when stating facts from the documents.",
    "5. Format answers cleanly in Markdown.",
    "",
    "<workspace_documents>",
    contextBlock,
    "</workspace_documents>",
  ].join("\n");
}

export interface ConversationHistoryTurn {
  role: string;
  content: string;
}

/**
 * Streams a strictly workspace-grounded answer over callbacks using LangChain
 * ChatDeepSeek and Pinecone retrieval scoped strictly to `workspaceId`.
 */
export async function streamWorkspaceAnswer({
  workspaceId,
  ownerId,
  question,
  readyDocumentCount,
  history,
  signal,
  onDelta,
}: {
  workspaceId: string;
  ownerId: string;
  question: string;
  readyDocumentCount: number;
  history: ConversationHistoryTurn[];
  signal: AbortSignal;
  onDelta: (delta: string) => Promise<void>;
}): Promise<string> {
  if (readyDocumentCount === 0) {
    const emptyMessage =
      "This workspace doesn't have any indexed files yet. Upload a document (PDF, DOCX, DOC, XLSX, CSV, TXT, or MD) to this workspace and ask your question again.";
    await onDelta(emptyMessage);
    return emptyMessage;
  }

  const vectorStore = await getWorkspaceVectorStore(workspaceId);
  const matches = await vectorStore.similaritySearchWithScore(
    question,
    RETRIEVAL_TOP_K,
    {
      workspaceId: { $eq: workspaceId },
      ownerId: { $eq: ownerId },
    },
  );

  const relevantMatches = matches.filter(
    ([doc, score]) =>
      score >= MIN_RELEVANCE_SCORE && doc.pageContent.trim().length > 0,
  );

  if (relevantMatches.length === 0) {
    const noMatchMessage =
      "I couldn't find relevant information in the files uploaded to this workspace to answer your question.";
    await onDelta(noMatchMessage);
    return noMatchMessage;
  }

  const contextBlock = relevantMatches
    .map(([doc, score], index) => {
      const fileName =
        typeof doc.metadata?.originalName === "string"
          ? doc.metadata.originalName
          : "Workspace document";
      const chunkIndex =
        typeof doc.metadata?.chunkIndex === "number"
          ? doc.metadata.chunkIndex + 1
          : index + 1;
      return `[Document ${index + 1} | Source: ${fileName} | Chunk ${chunkIndex} | Score: ${score.toFixed(3)}]\n${doc.pageContent}`;
    })
    .join("\n\n---\n\n");

  const recentHistory = history
    .slice(-MAX_HISTORY_MESSAGES)
    .map((turn) =>
      turn.role === "assistant"
        ? new AIMessage(turn.content)
        : new HumanMessage(turn.content),
    );

  const promptMessages: BaseMessage[] = [
    new SystemMessage(buildSystemPrompt(contextBlock)),
    ...recentHistory,
    new HumanMessage(question),
  ];

  const { DEEPSEEK_API_KEY, DEEPSEEK_MODEL } = getDeepSeekEnv();
  const llm = new ChatDeepSeek({
    apiKey: DEEPSEEK_API_KEY,
    model: DEEPSEEK_MODEL,
    temperature: 0.1,
    streaming: true,
  });

  let fullResponse = "";
  const stream = await llm.stream(promptMessages, { signal });
  for await (const chunk of stream) {
    if (signal.aborted) break;
    const text = extractChunkText(chunk.content);
    if (!text) continue;
    fullResponse += text;
    await onDelta(text);
  }

  if (!fullResponse.trim() && !signal.aborted) {
    const fallback =
      "I couldn't find an answer to that in the files uploaded to this workspace.";
    await onDelta(fallback);
    return fallback;
  }

  return fullResponse;
}
