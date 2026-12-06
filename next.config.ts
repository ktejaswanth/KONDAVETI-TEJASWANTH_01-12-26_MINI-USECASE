import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ship user-recorded narration clips with the voice-clips API route on serverless deploys
  outputFileTracingIncludes: {
    "/api/v1/voice/clips": ["./public/voice/**/*"],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/**",
      },
    ],
  },
};

export default nextConfig;
