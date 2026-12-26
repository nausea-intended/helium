# Helium v1.1.1 — First Light (Stable) 🚀✨

Welcome to **Helium v1.1.1 (First Light)**! This is our flagship stable release, delivering a blazing-fast, VS Code-inspired collaborative IDE built for developers who want powerful real-time coding, seamless cross-internet P2P collaboration, and a polished desktop experience.

---

### ✨ What's New in First Light (v1.1.1)

#### 🌐 True Worldwide P2P Collaboration (400 km+ Across Networks)
- **Zero-Config P2P WebRTC Signaling:** You can now host a collaboration session on your local PC or a rented cloud VM and share an invite link (`helium://join?collab=...&p2p=...`) with anyone across the globe—no manual relay server or port forwarding required!
- **Chunked Envelope Transport:** Large workspace files and binary assets transfer reliably over WebRTC DataChannels using smart 12 KB frame chunking.
- **Robust Custom Relay Fallback:** Prefer hosting your own private relay? Simply input your custom WebSocket endpoint in the Collaboration settings.

#### 🖥️ Native Desktop & Protocol Integration
- **Deep Link Protocol Support:** Clicking any `helium://` invite link or pasting it into Helium instantly opens the desktop app and joins the active session.
- **Smart Auto-Updates:** Configurable background update checks (`autoCheck`, `autoDownload`, and pre-release toggle) integrated with GitHub Releases (`nausea-intended/helium`).
- **Clean UI & Confirmation Dialogs:** Added custom confirmation prompts for destructive operations (deleting files, folders, workspaces, resetting settings, removing MCP servers and extensions) and cleaned up external repository noise.

#### ⚡ Real-Time CRDT Sync & Rich Dev Tools
- **Yjs CRDT Engine:** Conflict-free simultaneous editing with live remote cursor tracking, smooth color customisation, inline commenting, and audit logging.
- **Model Context Protocol (MCP):** Connect AI assistants and local MCP tools securely with dedicated HTTP streamable transport and fine-grained permissions.
- **Integrated Terminal & Git:** Full terminal support with output broadcasting and complete source control diff/commit workflows.

---

### 📦 Installation & Assets
Download the official installer for your platform below:
- **Windows:** `Helium-Setup-1.1.1-win-x64.exe` (Frameless flagship setup launcher) or `Helium-1.1.1-win-x64.exe`
- **macOS:** `Helium-1.1.1-mac-arm64.dmg` / `.zip`
- **Linux:** `Helium-1.1.1-linux-x86_64.AppImage` & `.deb`

> **macOS note:** Because the macOS build is currently unsigned, right-click `Helium.app` and choose **Open** the first time you launch it (or run `xattr -cr /Applications/Helium.app` if Gatekeeper blocks it).

*Enjoy coding with Helium!* 💙
