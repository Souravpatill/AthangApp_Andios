import fs from "node:fs";
import path from "node:path";
import type { ConfigContext, ExpoConfig } from "expo/config";

const PUBLIC_KEYS = [
  "EXPO_PUBLIC_SUPABASE_URL",
  "EXPO_PUBLIC_SUPABASE_ANON_KEY",
  "EXPO_PUBLIC_API_URL",
] as const;

function readRootPublicEnv(): Partial<Record<(typeof PUBLIC_KEYS)[number], string>> {
  const envPath = path.resolve(__dirname, "../../.env.local");
  if (!fs.existsSync(envPath)) {
    return {};
  }

  const parsed: Partial<Record<(typeof PUBLIC_KEYS)[number], string>> = {};
  const content = fs.readFileSync(envPath, "utf8");

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;

    const key = line.slice(0, eqIdx).trim();
    if (!PUBLIC_KEYS.includes(key as (typeof PUBLIC_KEYS)[number])) continue;

    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    parsed[key as (typeof PUBLIC_KEYS)[number]] = value;
  }

  return parsed;
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const rootPublicEnv = readRootPublicEnv();

  return {
    ...config,
    name: config.name ?? "Athang Dairy Farm",
    slug: config.slug ?? "athang-dairy-farm",
    extra: {
      ...config.extra,
      EXPO_PUBLIC_SUPABASE_URL:
        process.env.EXPO_PUBLIC_SUPABASE_URL ??
        rootPublicEnv.EXPO_PUBLIC_SUPABASE_URL ??
        "",
      EXPO_PUBLIC_SUPABASE_ANON_KEY:
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
        rootPublicEnv.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
        "",
      EXPO_PUBLIC_API_URL:
        process.env.EXPO_PUBLIC_API_URL ??
        rootPublicEnv.EXPO_PUBLIC_API_URL ??
        "http://localhost:3000",
    },
  };
};
