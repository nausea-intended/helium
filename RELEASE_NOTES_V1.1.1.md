# Helium v1.1.1 — First Light (Stable)

Welcome to **Helium v1.1.1 — First Light**, our inaugural stable release. Helium is a fast, VS Code-style collaborative desktop editor built for real-time coding across networks, native Open VSX extensions, MCP tooling, and a clean standalone desktop experience.

---

## Highlights

### Worldwide P2P Collaboration
- **Zero-config cross-internet sessions:** Host a room on your PC or a cloud VM and share a single `helium://join?...` link—anyone can join from another network or city without port forwarding or setting up a relay server.
- **Chunked WebRTC transport:** Large workspace snapshots and binary assets transfer reliably over WebRTC DataChannels using automatic frame chunking.
- **Custom relay fallback:** Prefer hosting your own server? Point Collaboration to any custom WebSocket relay URL whenever you need guaranteed routing behind strict corporate firewalls.
- **Yjs CRDT editing:** Conflict-free simultaneous editing with live remote cursors, customizable pointer styles, inline line comments, file locks, snapshots, knock-to-join approval, and session audit logs.

### Native Desktop Experience
- **Seamless `helium://` deep links:** Clicking an invite link opens Helium Desktop and joins immediately inside the open window without reloading or losing unsaved edits.
- **Window memory & crash resilience:** Helium remembers your window size, position, and maximized state across launches, and isolates editor views with an error boundary so a misbehaving tab or webview won't crash the whole app.
- **Built-in updates & notifications:** Check for updates manually or automatically, enable background download & install on restart, and opt in or out of pre-release builds.
- **Automatic Discord Rich Presence:** Displays your active Helium session directly in Discord on desktop.

### Developer Tooling & Polish
- **Open VSX extension host:** Browse, install, and run VS Code extensions with native themes, snippets, commands, and webview panels.
- **MCP host & client:** Built-in local-only Model Context Protocol server at `/mcp` with tool permissions, workspace scoping, and write approval diffs, plus remote MCP client support.
- **Integrated Git & terminal:** Complete source control diffs, commits, blame, and integrated terminal with optional session broadcasting.
- **Confirmation dialogs everywhere:** Clear in-app confirmation prompts before deleting files, folders, projects, snapshots, saved sessions, MCP servers, extensions, or resetting settings.
- **Clean first-run experience:** Refreshed Welcome screen, streamlined settings and update labels, and a tidy self-hosting configuration.

---

## Downloads

- **Windows (recommended):** `Helium-Setup-1.1.1-win-x64.exe` (flagship setup launcher) or `Helium-1.1.1-win-x64.exe`
- **macOS (Apple Silicon):** `Helium-1.1.1-mac-arm64.dmg` or `Helium-1.1.1-mac-arm64.zip`
- **Linux:** `Helium-1.1.1-linux-x86_64.AppImage` or `Helium-1.1.1-linux-amd64.deb`

> **macOS note:** Because the macOS build is currently unsigned, right-click `Helium.app` and choose **Open** on first launch (or run `xattr -cr /Applications/Helium.app` if Gatekeeper blocks it).
>
> **Windows/P2P note:** Direct Worldwide P2P works over standard home, mobile, and VM internet connections. If either side is behind a strict corporate firewall, configure a custom Relay URL in the Collaboration panel.

---

**Release type:** Stable (latest)
