<p align="center">
  <a href="https://glintfold.z.tools/"><img src="public/glintfold.jpg" width="820" alt="Glintfold — Plastic Texture Studio"></a>
</p>

<p align="center">
  <a href="https://glintfold.z.tools/en/"><strong>Open Glintfold ↗</strong></a> &nbsp; · &nbsp;
  <a href="docs/guide.zh.md">中文指南</a> &nbsp; · &nbsp;
  <a href="docs/deployment.md">Self-hosting</a> &nbsp; · &nbsp;
  <a href="LICENSE.md">MIT</a>
</p>

**Glintfold** adds crinkles, glossy reflections and zip seals to photos. Drag to shape the wrap, hold **B** to see the original, then export the wrapped image or a transparent PNG overlay. Your photos stay on your device.

![A seafood photo in the editor with a procedural zip seal and hand-shaping tools](docs/editor.jpg)

- **Seven materials** · Choose loose packaging, a sleeve, stretch wrap, crinkle, flow, swirl or a zip bag. Randomize the folds or reuse a seed.
- **Direct control** · Pull, twist, crease and smooth with a mouse or touch. In Packaging, press the wrap against the print to sharpen it or lift it to soften the edges. Hold **Alt / ⌥** and drag to move the light.
- **Local rendering** · WebGL 2 draws the visible area. Tiled PNG and JPG exports go up to 8K on supported devices.
- **Offline editing** · Install the app or reopen it after the first online load. Available in [English](https://glintfold.z.tools/en/), [中文](https://glintfold.z.tools/zh/), [日本語](https://glintfold.z.tools/ja/) and [Español](https://glintfold.z.tools/es/).

### Run locally

Use Node.js 22.19+ and a browser with WebGL 2.

```sh
git clone https://github.com/Ice-Hazymoon/glintfold.git
cd glintfold
npm ci
npm run dev
```

The [fragment shader](src/app/plastic.frag) builds the folds from procedural noise, [brush strokes](src/app/strokes.ts) and the lighting model. The transparent layer carries highlights and shadows. Export the composite to keep refraction and [depth blur](src/app/packaging.glsl).

Built with [Toolcraft](https://github.com/pixel-point/toolcraft), React and Vite. [Deployment & tests](docs/deployment.md) · [Credits](NOTICE.md)
