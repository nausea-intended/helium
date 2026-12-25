/**
 * App project templates for Helium / Cyrin OS matching reverie-sdk 3.0.0
 * and the real .erf (RVEF) / .irf (RVIF) packer schemas.
 */

import { ProjectWorkspace, WorkspaceFile } from './workspace';

export type TemplateId = 'basic' | 'canvas' | 'browser';

export interface TemplateMeta {
  id: TemplateId;
  title: string;
  tagline: string;
  description: string;
  permissions: string[];
  caps: string[];
  defaultName: string;
}

export const APP_TEMPLATES: TemplateMeta[] = [
  {
    id: 'basic',
    title: 'Basic',
    tagline: 'VM executable + manifest',
    description: 'Minimal Cyrin OS package with RVEF stack-VM bytecode, capability checks, manifest.json, and README.',
    permissions: ['system_notify'],
    caps: ['system'],
    defaultName: 'hello-cyrin',
  },
  {
    id: 'canvas',
    title: 'Canvas',
    tagline: 'Software-rendered window app',
    description: 'Host-side reverie-sdk 3.0.0 UI example using Canvas drawing, FontFamily, rounded cards, and Event loop.',
    permissions: ['system_notify', 'fs_shared_read'],
    caps: ['display', 'storage'],
    defaultName: 'pulse-canvas',
  },
  {
    id: 'browser',
    title: 'Browser',
    tagline: 'NetClient + HTML/CSS tabs',
    description: 'Starter using reverie_sdk::net and reverie_sdk::browser with tab management, history, and safe HTTP.',
    permissions: ['net_client', 'system_notify'],
    caps: ['display', 'network'],
    defaultName: 'mini-browser',
  },
];

function sanitizePkgName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned || 'cyrin-app';
}

function makeFile(path: string, content: string): WorkspaceFile {
  return {
    path,
    content,
    savedContent: content,
    updatedAt: Date.now(),
  };
}

export function createWorkspaceFromTemplate(template: TemplateId, rawName?: string): ProjectWorkspace {
  const meta = APP_TEMPLATES.find((t) => t.id === template) ?? APP_TEMPLATES[0];
  const name = sanitizePkgName(rawName || meta.defaultName);

  const files: WorkspaceFile[] = [];

  if (template === 'basic') {
    files.push(
      makeFile(
        'app.json',
        JSON.stringify(
          {
            name,
            flags: 0,
            required_caps: ['system'],
            instructions: [
              { op: 'require_cap', imm: 3 },
              { op: 'emit', text: `${name}: starting on Cyrin VM\n` },
              { op: 'push', imm: 21 },
              { op: 'push', imm: 2 },
              { op: 'mul' },
              { op: 'emit', text: 'computed value = ' },
              { op: 'print_int' },
              { op: 'emit', text: '\n' },
              { op: 'halt' },
            ],
          },
          null,
          2
        )
      ),
      makeFile(
        'manifest.json',
        JSON.stringify(
          {
            name,
            version: 1,
            permissions: ['system_notify'],
            files: [
              { path: 'app.erf', source: 'app.erf' },
              { path: 'app.cfg', source: 'app.cfg' },
              { path: 'README.md', source: 'README.md' },
            ],
          },
          null,
          2
        )
      ),
      makeFile(
        'src/main.rs',
        `// ${name} — Cyrin OS SDK 3.0.0 basic starter
// Note: Host-side prototype via reverie-sdk. The in-OS .erf VM runs
// sandboxed 8-byte stack instructions (see app.json), not native GUI binaries.

use reverie_sdk::{Notifications, Permission};

fn main() {
    let required = [Permission::SystemNotify];
    println!("app: ${name} (permissions: {:?})", required);

    let mut notify = Notifications::new("${name}");
    notify.push("Ready", "Package built and verified with Helium.");
    println!("sent {} notification(s)", notify.len());
}
`
      ),
      makeFile(
        'app.cfg',
        `# Cyrin OS Config (RVCF)
app.name=${name}
app.version=1
log.level=info
vm.step_limit=100000
`
      ),
      makeFile(
        'README.md',
        `# ${name}

A minimal Cyrin OS application scaffolded with **Helium** (\`basic\` template).

## Build and pack

1. Build \`app.json\` -> \`app.erf\` (RVEF executable)
2. Pack \`manifest.json\` -> \`app.irf\` (RVIF installable package)
3. Verify header magic, version (\`1\`), payload length, and CRC-32 checksum

## Current VM boundary

The Cyrin OS \`.erf\` runtime is a sandboxed 13-opcode stack machine with a
100,000-step execution cap. Native GUI binaries (\`flags\` bit 0) are denied at
run time; keep \`flags: 0\` and use \`reverie-sdk\` for host-side prototyping.
`
      )
    );
  } else if (template === 'canvas') {
    files.push(
      makeFile(
        'app.json',
        JSON.stringify(
          {
            name,
            flags: 0,
            required_caps: ['display', 'storage'],
            instructions: [
              { op: 'require_cap', imm: 0 },
              { op: 'require_cap', imm: 1 },
              { op: 'emit', text: `${name}: canvas metadata verified\n` },
              { op: 'push', imm: 1280 },
              { op: 'push', imm: 720 },
              { op: 'mul' },
              { op: 'emit', text: 'logical pixels = ' },
              { op: 'print_int' },
              { op: 'emit', text: '\n' },
              { op: 'halt' },
            ],
          },
          null,
          2
        )
      ),
      makeFile(
        'manifest.json',
        JSON.stringify(
          {
            name,
            version: 1,
            permissions: ['system_notify', 'fs_shared_read'],
            files: [
              { path: 'app.erf', source: 'app.erf' },
              { path: 'layout.swl', source: 'layout.swl' },
              { path: 'app.cfg', source: 'app.cfg' },
            ],
          },
          null,
          2
        )
      ),
      makeFile(
        'src/main.rs',
        `// ${name} — reverie-sdk 3.0.0 Canvas & Window example
// Logical Cyrin OS viewport is 1280x720.

use reverie_sdk::{Canvas, Event, FontFamily, Theme, Window};

fn main() {
    let theme = Theme::default();
    let mut win = Window::new("${name}", 640, 420);
    let mut canvas = Canvas::new(win.width(), win.height());

    // Render frosted background gradient
    canvas.vertical_gradient(0, 0, win.width(), win.height(), theme.bg_top, theme.bg_bottom);

    // Draw primary surface card
    canvas.fill_rounded_rect(32, 32, win.width() - 64, 180, 14, theme.surface);
    canvas.draw_text(56, 62, "${name}", FontFamily::Title, theme.text_primary);
    canvas.wrap_text(
        56,
        104,
        win.width() - 112,
        "Software-rendered with reverie-sdk 3.0.0 Canvas primitives.",
        FontFamily::Ui,
        theme.text_muted,
    );

    // Subtle geometric mark
    canvas.fill_circle(win.width() - 88, 96, 28, theme.accent);
    canvas.line(56, 168, win.width() - 56, 168, theme.border);
    canvas.text_centered(
        32,
        180,
        win.width() - 64,
        "Ready for Cyrin OS package verification",
        FontFamily::Small,
        theme.text_muted,
    );

    // Handle one sample event tick
    while let Some(ev) = win.poll_event() {
        match ev {
            Event::Close => break,
            Event::KeyDown(key) => {
                if key == "Escape" {
                    break;
                }
            }
            _ => {}
        }
    }

    let _ = canvas;
}
`
      ),
      makeFile(
        'layout.swl',
        `# Cyrin OS Saved Window Layout (RVSL)
window.title=${name}
window.x=180
window.y=120
window.width=640
window.height=420
window.resizable=true
`
      ),
      makeFile(
        'app.cfg',
        `# Cyrin OS Config (RVCF)
app.name=${name}
canvas.width=640
canvas.height=420
font.primary=Ui
`
      ),
      makeFile(
        'README.md',
        `# ${name}

A \`canvas\` starter showcasing \`reverie-sdk\` 3.0.0 software rendering (\`Canvas\`,
\`FontFamily\`, \`Window\`, \`Event\`, and \`Theme\`).

Build \`app.json\` to produce a valid \`.erf\` VM stub, then pack \`manifest.json\`
into \`${name}.irf\`.
`
      )
    );
  } else {
    files.push(
      makeFile(
        'app.json',
        JSON.stringify(
          {
            name,
            flags: 0,
            required_caps: ['display', 'network'],
            instructions: [
              { op: 'require_cap', imm: 0 },
              { op: 'require_cap', imm: 5 },
              { op: 'emit', text: `${name}: browser module ready\n` },
              { op: 'syscall', imm: 1 },
              { op: 'halt' },
            ],
          },
          null,
          2
        )
      ),
      makeFile(
        'manifest.json',
        JSON.stringify(
          {
            name,
            version: 1,
            permissions: ['net_client', 'system_notify'],
            files: [
              { path: 'app.erf', source: 'app.erf' },
              { path: 'start.cmd', source: 'start.cmd' },
              { path: 'app.cfg', source: 'app.cfg' },
            ],
          },
          null,
          2
        )
      ),
      makeFile(
        'src/main.rs',
        `// ${name} — reverie-sdk 3.0.0 Browser & NetClient example
// Uses reverie_sdk::net and reverie_sdk::browser with tabs and history.

use reverie_sdk::browser::Browser;
use reverie_sdk::net::{NetClient, Request};

fn main() {
    let client = NetClient::new();
    let req = Request::get("https://example.org/");

    // Execute through configured NetTransport (host-side)
    if let Ok(resp) = client.send(&req) {
        println!("fetched {} bytes (status {})", resp.body.len(), resp.status);
    }

    // Initialize tabbed browser session
    let mut browser = Browser::new();
    browser.open_tab("https://example.org/");
    browser.navigate("https://cyrin.local/welcome");

    if browser.can_go_back() {
        browser.go_back();
    }

    println!("active tab count: {}", browser.tab_count());
}
`
      ),
      makeFile(
        'start.cmd',
        `# Cyrin OS Command Script (RVSP)
verify /apps/${name}/app.erf
notify "${name} installed"
`
      ),
      makeFile(
        'app.cfg',
        `# Cyrin OS Config (RVCF)
app.name=${name}
net.timeout_ms=5000
browser.home=https://cyrin.local/welcome
`
      ),
      makeFile(
        'README.md',
        `# ${name}

A \`browser\` starter using \`reverie_sdk::net\` and \`reverie_sdk::browser\`.
Declares \`net_client\` in \`manifest.json\` and requests capability bit 5
(\`network\`) in \`app.json\`.
`
      )
    );
  }

  return {
    id: `${name}-${Date.now().toString(36)}`,
    name,
    template,
    files,
    lastOpened: Date.now(),
  };
}
