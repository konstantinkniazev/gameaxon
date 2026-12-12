import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep native/driver packages out of the bundle.
  serverExternalPackages: ["pg", "bcryptjs", "@electric-sql/pglite"],
};

export default nextConfig;
