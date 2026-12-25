/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // By default Next sends a page's title after the page. A screen reader could then find a page
  // without a name for up to a third of a second. This sends the title along with the page.
  htmlLimitedBots: /.*/,
  transpilePackages: ["@herpages/catalog", "@herpages/contracts", "@herpages/design-tokens", "@herpages/domain", "@herpages/plant"],
  // Workspace packages are used from source and write ".js" in their imports, as Node
  // requires. Turbopack cannot map that to ".ts" yet, so the build uses webpack.
  webpack: (config) => {
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
};

export default nextConfig;
