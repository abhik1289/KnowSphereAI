import { z } from "zod";

const databaseEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
});

const authEnvSchema = databaseEnvSchema.extend({
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  AUTH_GOOGLE_ID: z.string().min(1, "AUTH_GOOGLE_ID is required"),
  AUTH_GOOGLE_SECRET: z.string().min(1, "AUTH_GOOGLE_SECRET is required"),
  AUTH_TRUST_HOST: z.literal("true").transform(() => true),
});

export function getDatabaseEnv() {
  return databaseEnvSchema.parse(process.env);
}

export function getAuthEnv() {
  return authEnvSchema.parse(process.env);
}

const imageKitEnvSchema = z.object({
  IMAGEKIT_PRIVATE_KEY: z.string().min(1, "IMAGEKIT_PRIVATE_KEY is required"),
  IMAGEKIT_URL_ENDPOINT: z.string().url("IMAGEKIT_URL_ENDPOINT must be a URL"),
});

export function getImageKitEnv() {
  return imageKitEnvSchema.parse(process.env);
}

const deepSeekEnvSchema = z.object({
  DEEPSEEK_API_KEY: z.string().min(1, "DEEPSEEK_API_KEY is required"),
  DEEPSEEK_MODEL: z.string().trim().min(1).default("deepseek-chat"),
});

export function getDeepSeekEnv() {
  return deepSeekEnvSchema.parse(process.env);
}

const pineconeEnvSchema = z.object({
  PINECONE_API_KEY: z.string().min(1, "PINECONE_API_KEY is required"),
  PINECONE_INDEX: z.string().trim().min(1, "PINECONE_INDEX is required"),
  PINECONE_EMBED_MODEL: z
    .string()
    .trim()
    .min(1)
    .default("llama-text-embed-v2"),
  PINECONE_EMBED_DIMENSION: z.coerce.number().int().positive().default(1024),
});

export function getPineconeEnv() {
  return pineconeEnvSchema.parse(process.env);
}
