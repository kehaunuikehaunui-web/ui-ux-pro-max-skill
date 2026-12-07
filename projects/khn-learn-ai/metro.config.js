// Learn more: https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// expo-sqlite on web runs SQLite compiled to WebAssembly.
config.resolver.assetExts.push('wasm');

// Deno-only Edge Function code must never be bundled into the app: everything under
// supabase/functions is blocked except the runtime-neutral contracts the app shares.
// The `_shared` folder itself must stay visible, or Metro never crawls into it.
config.resolver.blockList = [
  ...[config.resolver.blockList ?? []].flat(),
  /supabase[\\/]functions[\\/](?!_shared(?:[\\/](?:contracts|normalize|database\.types)\.ts)?[\\/]?$).*/,
  /supabase[\\/]\.temp[\\/].*/,
];

// expo-sqlite on web needs SharedArrayBuffer => cross-origin isolation headers.
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  return middleware(req, res, next);
};

module.exports = config;
