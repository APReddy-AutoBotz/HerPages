/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@herpages/catalog", "@herpages/contracts", "@herpages/design-tokens", "@herpages/domain", "@herpages/marble"],
  // Workspace packages are used from source and write ".js" in their imports, as Node
  // requires. Turbopack cannot map that to ".ts" yet, so the build uses webpack.
  webpack: (config) => {
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
};

export default nextConfig;
