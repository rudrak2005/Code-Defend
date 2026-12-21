import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@codedefend/ast-engine", "@codedefend/db", "@codedefend/rubric"],
};

export default nextConfig;
