import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@athang/shared", "@athang/db"],
};

export default nextConfig;
