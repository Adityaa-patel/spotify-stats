import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

export interface Sealer {
  seal(value: unknown): string;
  open<T>(payload: string): T | null;
  /** Re-seal a legacy "plain:" payload (used by the startup migration).
   *  Returns the payload unchanged when there is no key or it is already
   *  sealed, and null when it cannot be understood. */
  reseal(payload: string): string | null;
  hasKey: boolean;
}

/**
 * Tokens are sealed with AES-256-GCM when TOKEN_KEY is set. Without a key the
 * payload is stored with a "plain:" prefix so the bot still runs locally, but
 * production deployments should always set the key. Once a key is configured,
 * plain payloads are refused by open() — migrate them with reseal() first.
 */
export function createSealer(keyMaterial: string | null): Sealer {
  const key = keyMaterial ? createHash("sha256").update(keyMaterial).digest() : null;

  const sealer: Sealer = {
    hasKey: Boolean(key),

    seal(value: unknown): string {
      const json = JSON.stringify(value);
      if (!key) return `plain:${json}`;

      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const data = Buffer.concat([cipher.update(json, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      return [
        "enc1",
        iv.toString("base64url"),
        tag.toString("base64url"),
        data.toString("base64url"),
      ].join(":");
    },

    reseal(payload: string): string | null {
      if (!payload.startsWith("plain:")) {
        return payload.startsWith("enc1:") ? payload : null;
      }
      if (!key) return payload;
      try {
        return sealer.seal(JSON.parse(payload.slice(6)) as unknown);
      } catch {
        return null;
      }
    },

    open<T>(payload: string): T | null {
      try {
        if (payload.startsWith("plain:")) {
          // Plain storage is a local-dev fallback only. With a key set,
          // refuse it so setting TOKEN_KEY (plus the startup migration)
          // actually retires cleartext rows.
          if (key) return null;
          return JSON.parse(payload.slice(6)) as T;
        }
        if (!key || !payload.startsWith("enc1:")) return null;

        const [, ivPart, tagPart, dataPart] = payload.split(":");
        const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivPart, "base64url"));
        decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
        const json = Buffer.concat([
          decipher.update(Buffer.from(dataPart, "base64url")),
          decipher.final(),
        ]).toString("utf8");
        return JSON.parse(json) as T;
      } catch {
        return null;
      }
    },
  };

  return sealer;
}
