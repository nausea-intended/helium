# Helium Desktop Wrapper

Runs Helium as a standalone native desktop app by launching the bundled Helium server locally on `127.0.0.1`, saving user data under the OS app-data folder, optionally launching the Discord Rich Presence bridge, and checking **GitHub Releases** (`nausea-intended/helium`) for real in-app updates via `electron-updater`.

## Running Locally

1. Build the web UI and standalone server bundle from the repo root:
   ```bash
   npm install
   npm run build
   npm run build:server
   ```
2. Launch the desktop app (optionally pass `HELIUM_URL=http://127.0.0.1:3000` to connect to `npm run dev` instead):
   ```bash
   cd desktop
   npm install
   npm start
   ```
   Optional Discord Rich Presence:
   ```bash
   DISCORD_CLIENT_ID=YOUR_DISCORD_APP_ID npm start
   ```

## Building Standalone Installers

Stage the built artifacts into `desktop/resources/` and package:
```bash
npm run build && npm run build:server
node -e "const fs=require('fs'); fs.rmSync('desktop/resources',{recursive:true,force:true}); fs.mkdirSync('desktop/resources',{recursive:true}); fs.cpSync('dist','desktop/resources/dist',{recursive:true}); fs.cpSync('dist-server','desktop/resources/dist-server',{recursive:true}); fs.cpSync('scripts','desktop/resources/scripts',{recursive:true});"
cd desktop && npm run dist
```

## Publishing a Release

Push a version tag matching `v*.*.*`:
```bash
git tag v1.0.0 && git push origin v1.0.0
```
GitHub Actions (`.github/workflows/release.yml`) syncs the package versions, builds the web + server bundles, packages Windows (`.exe`), macOS (`.dmg`/`.zip`), and Linux (`.AppImage`/`.deb`) installers, and attaches `latest*.yml` manifests for in-app updates.
