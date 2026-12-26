# Helium

A fast, VS Code-style code editor with Worldwide P2P collaboration, native Open VSX extensions, MCP host & client tooling, Git integration, and automatic desktop updates.

## Features

- **Monaco-powered editor** with multi-tab editing, command palette, workspace search, themes, snippets, and keybindings.
- **Worldwide P2P collaboration** built on WebRTC and Yjs CRDTs—share a `helium://` link across networks with zero relay setup, or connect to a custom WebSocket relay when needed.
- **Open VSX extension host** that unpacks and runs VS Code extensions natively in Node.js with live webview rendering.
- **MCP host & client** (local-only by default at `/mcp` with tool permissions, workspace scoping, and write approval diffs).
- **Integrated Git & terminal** with diffs, commits, blame, and optional output broadcasting.
- **Automatic desktop updates** with configurable notifications, background downloads, and pre-release channel selection.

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

Pushing a version tag (e.g. `v1.1.1`) triggers `.github/workflows/release.yml` to build Windows, macOS, and Linux installers with update manifests.

## Environment Variables

See `.env.example` for optional self-hosting configuration (`PORT`, `HOST`, `MCP_PUBLIC_URL`, `DISCORD_CLIENT_ID`).

## License

MIT
