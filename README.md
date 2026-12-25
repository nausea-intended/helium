# Helium

A fast, VS Code-style code editor with native Open VSX extensions, MCP host & client tooling, collaborative editing, Git integration, and GitHub Releases auto-updates.

## Features

- **Monaco-powered editor** with multi-tab editing, command palette, workspace search, themes, snippets, and keybindings.
- **Open VSX extension host** that unpacks and runs VS Code extensions natively in Node.js with live webview rendering.
- **MCP host & client** (local-only by default at `/mcp` with tool permissions, workspace scoping, and write approval diffs).
- **Source control & real-time collaboration** built on Git and Yjs WebSockets.
- **GitHub Releases auto-updates** wired to `nausea-intended/helium` via `electron-updater`.
- **Optional Discord Rich Presence** via the lightweight IPC bridge in `scripts/discord-rpc-bridge.mjs`.

## Local Development

```bash
npm install
npm run dev
```

Helium starts at `http://127.0.0.1:3000`.

## Production Build

```bash
npm run build
npm run build:server
npm run start:prod
```

## Desktop App & Releases

The Electron wrapper in `desktop/` bundles the built web UI and server so packaged installers run standalone with no manual terminal setup.

```bash
npm run build
npm run build:server
node -e "const fs=require('fs'); fs.rmSync('desktop/resources',{recursive:true,force:true}); fs.mkdirSync('desktop/resources',{recursive:true}); fs.cpSync('dist','desktop/resources/dist',{recursive:true}); fs.cpSync('dist-server','desktop/resources/dist-server',{recursive:true}); fs.cpSync('scripts','desktop/resources/scripts',{recursive:true});"
cd desktop && npm install && npm run dist
```

Pushing a version tag (`v1.0.0`, `v1.0.1`, …) triggers `.github/workflows/release.yml`, which builds Windows, macOS, and Linux installers and publishes them with `latest*.yml` manifests for in-app updates.

## Environment Variables

See `.env.example` for optional configuration (`PORT`, `HOST`, `HELIUM_DATA_DIR`, `HELIUM_WORKSPACES_DIR`, `MCP_PUBLIC_URL`, `DISCORD_CLIENT_ID`).

## License

MIT
