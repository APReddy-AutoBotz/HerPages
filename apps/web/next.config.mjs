/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Pages get their headers in src/proxy.ts, where each one gets a number of its own. These
  // also go on the files that are the same for everyone, which that part does not touch. No
  // other website may show this one inside itself: the pages say so in the newer way, and
  // X-Frame-Options says it to a browser that only knows the older one.
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      { key: "X-Frame-Options", value: "DENY" },
    ],
  }],
  // No picture is resized by the server, so the part that would do it for anybody who asks is off.
  images: { unoptimized: true },
  // By default Next sends a page's title after the page. A screen reader could then find a page
  // without a name for up to a third of a second. This sends the title along with the page.
  htmlLimitedBots: /.*/,
  // For the container only (see Dockerfile): everything the website needs in one folder.
  ...(process.env.WEB_STANDALONE === "1" ? { output: "standalone" } : {}),
  transpilePackages: ["@herpages/catalog", "@herpages/contracts", "@herpages/design-tokens", "@herpages/domain", "@herpages/plant"],
  // Workspace packages are used from source and write ".js" in their imports, as Node
  // requires. Turbopack cannot map that to ".ts" yet, so the build uses webpack.
  webpack: (config) => {
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
};

export default nextConfig;
