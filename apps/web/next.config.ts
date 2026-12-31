import type { NextConfig } from 'next';
import { resolveBasePath } from './lib/base-path.ts';

const nextConfig: NextConfig = {
  output: 'export',
  basePath: resolveBasePath(process.env.NEXT_PUBLIC_BASE_PATH),
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
