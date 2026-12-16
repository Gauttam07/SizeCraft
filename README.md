# SizeCraft — PDF, JPEG, JPG & PNG Size Reducer

A 100% client-side web app to **reduce or increase** the file size of **PDF, JPEG, JPG, and PNG** files, with optional **Aspect Ratio** controls (for JPEG/JPG/PNG) and editable download filenames.

## Features
- **Reduce or Increase Size**: Set an exact target size in KB/MB or use quick percentage presets.
- **Aspect Ratio (JPEG / JPG / PNG only)**: Disabled by default to preserve original aspect ratio; enable to choose presets (`1:1`, `4:3`, `16:9`, `3:2`, `4:5`, `9:16`), custom ratios, and fit modes (`Crop to Fill`, `Fit (Pad)`, `Stretch`).
- **Editable Download Filename**: Rename your output file right before downloading.
- **100% Client-Side**: All processing runs locally in the browser — files are never uploaded to a server.

## Run Locally
```bash
npm install
npm run dev
```

## Build
```bash
npm run build
```

## Deploy Live on GitHub Pages
1. Create a new repository on GitHub (e.g. `size-reducer`).
2. Push this folder:
   ```bash
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
3. In your GitHub repository, go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
4. The included workflow (`.github/workflows/deploy.yml`) will automatically build and publish the site live at `https://<your-username>.github.io/<your-repo>/`.
