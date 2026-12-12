import type { NextConfig } from "next";
import path from "path";
import { fileURLToPath } from "url";

const appDir = path.dirname(fileURLToPath(import.meta.url));

// Coming-soon placeholder of the DAO app (main only, until mainnet runs chain v8.3.0).
// Same image shape as every other app: a standalone server traced from the monorepo root.
const nextConfig: NextConfig = {
    output: "standalone",
    outputFileTracingRoot: path.join(appDir, "../.."),
};

export default nextConfig;
