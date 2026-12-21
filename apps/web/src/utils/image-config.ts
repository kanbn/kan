interface ImageRemotePattern {
  protocol: "http" | "https";
  hostname: string;
}

export interface ImagesConfig {
  remotePatterns: ImageRemotePattern[];
  dangerouslyAllowLocalIP: boolean;
}

/**
 * Next.js blocks the image optimizer from fetching private IP addresses by
 * default. Self-hosters with S3 on a LAN or VPC can opt in with
 * IMAGE_ALLOW_PRIVATE_IPS=true.
 */
export function getImagesConfig(
  allowPrivateIps: string | undefined,
): ImagesConfig {
  return {
    remotePatterns: [
      { protocol: "https", hostname: "**" },
      { protocol: "http", hostname: "localhost" },
    ],
    dangerouslyAllowLocalIP: allowPrivateIps === "true",
  };
}
