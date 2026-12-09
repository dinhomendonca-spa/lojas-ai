import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  images: {
    dangerouslyAllowLocalIP: isDev,

    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
      },

      ...(isDev
        ? [
            {
              protocol: "http" as const,
              hostname: "127.0.0.1",
              port: "54321",
              pathname: "/storage/v1/object/public/product-images/**",
              search: "",
            },
            {
              protocol: "http" as const,
              hostname: "localhost",
              port: "54321",
              pathname: "/storage/v1/object/public/product-images/**",
              search: "",
            },
          ]
        : []),
    ],
  },

  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/",
          destination: "/vendas/index.html",
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;