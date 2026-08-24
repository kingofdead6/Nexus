import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * Keep PDF and DOCX extraction out of the server bundle.
   *
   * pdfjs (via pdf-parse) loads `pdf.worker.mjs` at runtime by path. The
   * bundler does not emit that file into .next/server/chunks, so bundling it
   * produces "Cannot find module pdf.worker.mjs" and every PDF upload fails.
   * Marking these external makes them resolve from node_modules at runtime,
   * which is where the worker actually lives.
   */
  serverExternalPackages: ["pdf-parse", "pdfjs-dist", "mammoth"],
};

export default nextConfig;
