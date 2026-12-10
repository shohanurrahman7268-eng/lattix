import { Buffer } from "node:buffer";

process.env.SERVER_ENCRYPTION_KEY = Buffer.from(new Uint8Array(32).fill(9)).toString("base64");
process.env.DATABASE_DRIVER = "pglite";
process.env.PGLITE_DATA_DIR = "memory";
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
