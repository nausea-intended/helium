/**
 * Searchable reverie-sdk 3.0.0 API reference and copyable snippets
 * aligned with docs/sdk.md and reverie-loader VM specifications.
 */

export interface SdkEntry {
  id: string;
  category:
    | 'Canvas'
    | 'Window & Event'
    | 'Files & Theme'
    | 'Notifications'
    | 'NetClient'
    | 'Browser'
    | 'Manifest & Permissions'
    | 'VM Opcodes';
  title: string;
  signature: string;
  summary: string;
  snippet: string;
}

export const SDK_CATEGORIES: SdkEntry['category'][] = [
  'Canvas',
  'Window & Event',
  'Files & Theme',
  'Notifications',
  'NetClient',
  'Browser',
  'Manifest & Permissions',
  'VM Opcodes',
];

export const SDK_ENTRIES: SdkEntry[] = [
  {
    id: 'canvas-basics',
    category: 'Canvas',
    title: 'Software Canvas & Shapes',
    signature: 'Canvas::{fill_rect, fill_rounded_rect, vertical_gradient, fill_circle, line}',
    summary: 'Immediate-mode software rasterizer for cards, gradients, lines, and clipped surfaces.',
    snippet: `use reverie_sdk::{Canvas, Theme};

let theme = Theme::default();
let mut canvas = Canvas::new(640, 400);
canvas.vertical_gradient(0, 0, 640, 400, theme.bg_top, theme.bg_bottom);
canvas.fill_rounded_rect(24, 24, 592, 160, 12, theme.surface);
canvas.fill_circle(580, 64, 18, theme.accent);
canvas.line(48, 130, 592, 130, theme.border);`,
  },
  {
    id: 'canvas-text',
    category: 'Canvas',
    title: 'Typography & Wrapping',
    signature: 'FontFamily::{Ui, Small, Title, Mono} · draw_text · text_centered · wrap_text',
    summary: 'Draw crisp bitmap text using Cyrin OS built-in font families with automatic word wrap.',
    snippet: `use reverie_sdk::{Canvas, FontFamily, Theme};

let theme = Theme::default();
let mut canvas = Canvas::new(480, 200);
canvas.draw_text(24, 24, "Status Report", FontFamily::Title, theme.text_primary);
canvas.wrap_text(
    24,
    64,
    432,
    "Cleanly wraps long paragraphs inside bounded panels.",
    FontFamily::Ui,
    theme.text_muted,
);
canvas.text_centered(0, 160, 480, "UTF-8 · RVFS Ready", FontFamily::Mono, theme.text_muted);`,
  },
  {
    id: 'canvas-image-clip',
    category: 'Canvas',
    title: 'Draw Image & Clipping Region',
    signature: 'canvas.draw_image(x, y, w, h, &rgba) · canvas.set_clip(x, y, w, h)',
    summary: 'Blit decoded RGBA image buffers inside a clipped sub-rectangle.',
    snippet: `canvas.set_clip(16, 16, 256, 256);
canvas.draw_image(16, 16, 128, 128, &icon_rgba);
canvas.clear_clip();`,
  },
  {
    id: 'window-event',
    category: 'Window & Event',
    title: 'Window & Event Loop',
    signature: 'Window::new(title, width, height) · Event::{Close, KeyDown, Pointer}',
    summary: 'Host-side window container and event queue for interactive SDK apps.',
    snippet: `use reverie_sdk::{Event, Window};

let mut win = Window::new("demo-app", 640, 420);
while let Some(ev) = win.poll_event() {
    match ev {
        Event::Close => break,
        Event::KeyDown(key) if key == "Escape" => break,
        _ => {}
    }
}`,
  },
  {
    id: 'fs-access',
    category: 'Files & Theme',
    title: 'Filesystem Access',
    signature: 'FsAccess::{read_bytes, write_bytes, list_dir}',
    summary: 'Scoped read/write helper governed by fs_shared_read and fs_shared_write permissions.',
    snippet: `use reverie_sdk::FsAccess;

let fs = FsAccess::scoped("/apps/my-app");
if let Ok(cfg) = fs.read_bytes("app.cfg") {
    println!("loaded {} config bytes", cfg.len());
}`,
  },
  {
    id: 'theme-defaults',
    category: 'Files & Theme',
    title: 'Theme Tokens',
    signature: 'Theme::default()',
    summary: 'Balanced palette matching the Cyrin OS crystal-glass shell hierarchy.',
    snippet: `use reverie_sdk::Theme;

let theme = Theme::default();
let _bg = (theme.bg_top, theme.bg_bottom);
let _fg = (theme.text_primary, theme.text_muted);`,
  },
  {
    id: 'notifications',
    category: 'Notifications',
    title: 'System Notifications',
    signature: 'Notifications::new(app_name) · push(title, body)',
    summary: 'Send structured user notifications when system_notify permission is granted.',
    snippet: `use reverie_sdk::Notifications;

let mut notify = Notifications::new("my-app");
notify.push("Build Complete", "my-app.irf passed CRC-32 verification.");`,
  },
  {
    id: 'net-client',
    category: 'NetClient',
    title: 'HTTP Client & Transport',
    signature: 'reverie_sdk::net::{NetClient, Request, Response, NetTransport}',
    summary: 'Pluggable transport HTTP client for apps declaring net_client.',
    snippet: `use reverie_sdk::net::{NetClient, Request};

let client = NetClient::new();
let req = Request::get("https://example.org/status.json");
let resp = client.send(&req)?;
println!("HTTP {} ({} bytes)", resp.status, resp.body.len());`,
  },
  {
    id: 'browser-session',
    category: 'Browser',
    title: 'Tabbed Browser Session',
    signature: 'reverie_sdk::browser::Browser::{new, open_tab, navigate, go_back, tab_count}',
    summary: 'Built-in URL parser, HTML/CSS subset renderer, tab list, and back/forward history.',
    snippet: `use reverie_sdk::browser::Browser;

let mut browser = Browser::new();
browser.open_tab("https://example.org/");
browser.navigate("https://cyrin.local/docs");
if browser.can_go_back() {
    browser.go_back();
}
println!("tabs: {}", browser.tab_count());`,
  },
  {
    id: 'manifest-perms',
    category: 'Manifest & Permissions',
    title: 'Package Manifest & Tokens',
    signature: 'Manifest · Permission · PERMISSION_NAMES',
    summary: 'Validates package names (a-z0-9-_ 1..=32), version >= 1, up to 64 files, <= 8 MiB each.',
    snippet: `{
  "name": "my-app",
  "version": 1,
  "permissions": [
    "net_client",
    "fs_shared_read",
    "system_notify"
  ],
  "files": [
    { "path": "app.erf", "source": "app.erf" },
    { "path": "app.cfg", "text": "theme=glass\\n" }
  ]
}`,
  },
  {
    id: 'vm-erf-spec',
    category: 'VM Opcodes',
    title: 'RVEF Stack VM Program',
    signature: 'op u32 LE | imm i32 LE · 13 opcodes · 100,000 step limit',
    summary: 'Compact sandboxed bytecode format executed by reverie-loader/src/vm.rs. Keep flags bit 0 = 0.',
    snippet: `{
  "name": "hello-vm",
  "flags": 0,
  "required_caps": ["system"],
  "instructions": [
    { "op": "require_cap", "imm": 3 },
    { "op": "emit", "text": "hello from Cyrin VM\\n" },
    { "op": "push", "imm": 40 },
    { "op": "push", "imm": 2 },
    { "op": "add" },
    { "op": "print_int" },
    { "op": "halt" }
  ]
}`,
  },
];
