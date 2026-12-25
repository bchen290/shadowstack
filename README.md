# Shadowstack

Design layered paper shadow boxes, check that the paper will hold together, and export cut-ready SVGs for Cricut, Silhouette and similar machines.

Runs in the browser with no account. Designs stay on your computer.

![The editor with a layered cat scene](docs/editor.png)

![The same scene in 3D, lit from behind](docs/preview.png)

- **Compose** sheets from ready-made shapes and your own SVG files.
- **Start from a picture**: a photo, a drawing or a flat SVG becomes a stack of full sheets, one per color. Reorder the colors, and hold loose pieces with bridges or turn them into glue-ons. It works best with flat colors and clear shapes; photos need a clear subject and some cleanup.
- **Add text** in any font on your computer, with stencil letters so the middle of an O stays in.
- **Describe a scene** and let a model on your own hardware lay it out.
- **Paper check** finds pieces that would fall out, parts thin enough to tear, holes too small to cut, and stacks too deep for the frame. Bridges can be added for you.
- **3D preview**, including lighting from behind.
- **Export** a zip with one SVG per sheet at real size, separate files for glue-on pieces, and printable step-by-step instructions with a supply list.

## Try it

**https://bchen290.github.io/shadowstack/**

The whole app is one HTML file. To keep a copy, or to use a model on another computer, use **Download this app** under Model settings and open the file.

## Build it yourself

```sh
npm install
npm run build
```

Then open `dist/index.html`. It is a single file, so double-clicking it works. For development, use `npm run dev`.

## Use your own model

Open **Model settings**, pick your server, press **Connect** and choose a model. Any server with OpenAI-compatible `/v1/models` and `/v1/chat/completions` works. The address and key are stored in your browser and sent only to that server.

The server must accept requests from web pages (CORS):

| Server | What to do |
| --- | --- |
| LM Studio | Turn on CORS in the server settings |
| Ollama | Set `OLLAMA_ORIGINS`. Opening the file directly needs `*`, which lets any web page you visit use Ollama; with `npm run dev`, use `http://localhost:5173` instead |
| llama.cpp, llama-swap, vLLM | Check that your version sends CORS headers for the page's address |

The website is served over `https://`, and browsers usually block such pages from calling a plain `http://` server on another computer. Download the app and open the file, or serve it over `http://`.

Models are asked to skip their thinking step, which can take minutes on a home machine. Tick **Let the model think first** to allow it. Not every model or server honors that switch.

Servers with JSON schema support give the most reliable results. Without it, the schema is written into the prompt instead. Models vary: treat the result as a first draft and edit it.

## Cutting

1. Upload each numbered SVG to your cutting app. For Cricut that is Upload in Design Space; there is no direct link to the machine.
2. Check that the size matches the instructions before you cut.
3. Cut one test sheet first. The thickness limits are sensible defaults, not measurements of your paper and blade.

## Limits

- **Import SVG shape** reads filled shapes only: convert text and strokes to paths first. Clip paths, masks and CSS transforms are ignored there. **Picture or flat SVG to sheets** traces what you see, so it handles all of those.

## Tests

`npm run typecheck`, `npm test`, and after a build `node tests/browser.mjs <output folder>` (needs Chrome).

MIT license.
