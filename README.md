# Shadowstack

Design layered paper shadow boxes, check that the paper will hold together, and export cut-ready SVGs for Cricut, Silhouette and similar machines.

Runs in the browser with no account. Designs stay on your computer.

![The editor with a layered cat scene](docs/editor.png)

![The same scene in 3D, lit from behind](docs/preview.png)

- **Compose** sheets from ready-made shapes and your own SVG files.
- **Test it on plain paper first**: print the finished front at actual size before you cut any cardstock.
- **Print detailed pictures in layers** if you have a color printer. Draw around what should stand in front, and the app makes a picture file for every layer, to print and cut. Any other design can be printed on white cardstock too.
- **Turn a picture into colored paper**: a photo, a drawing or an SVG becomes a stack of full sheets, one per color. Most SVGs keep their exact shapes. Reorder the colors, and hold loose pieces with bridges or turn them into glue-ons. It works best with flat colors and clear shapes; photos need a clear subject and some cleanup.
- **Open layered cut files** you already have: one SVG with layers, several SVGs, or a zip.
- **Place things precisely**: zoom in, and shapes snap to the middle or line up with each other.
- **Work on several shapes at once**: move, resize, line up, space, join, copy and paste them together.
- **Add text** in any font on your computer, straight or curved, with stencil letters so the middle of an O stays in.
- **Describe a scene** and let a model on your own hardware lay it out.
- **Paper check** finds pieces that would fall out, parts thin enough to tear, holes too small to cut, and stacks too deep for the frame. Bridges can be added for you.
- **Use less cardstock** by joining sheets that look alike, using fewer colors, and cutting small pieces from leftover paper.
- **Ready-made designs**: twenty scenes you can cut as they are or change first.
- **Lights and hardware**: add a USB strip, fairy lights or a tap light in one click. The app makes room behind the paper, checks the depth, shows the glow in 3D, and adds a light frame, a back panel and safety steps. You can also place battery boxes, switches, hangers and your own parts.
- **Start with depth**: openings of rock, leaves, clouds or arches that step back into the frame, ready for your own shapes.
- **Frame a photo** behind a heart or any other shaped opening.
- **Repeat one shape on every sheet**, a little larger each time, for the classic layered look.
- **Recolor a design** in one click with paper colors that belong together.
- **A frame that fits**: fold one from cardstock, cut to match the size and depth of the design, or use one you bought.
- **Spacers without foam**: cut files for frames from thick card, or strips that fold from cardstock.
- **3D preview**, including lighting from behind.
- **Export** a zip with one SVG per sheet at real size, separate files for glue-on pieces, picture files for printed sheets, a size-check square, and printable step-by-step instructions with a supply list.

## Try it

**https://bchen290.github.io/shadowstack/**

Pictures, shapes, text, the paper check and exports all work there, with nothing to install.

## Want AI-generated designs? Use the download

> [!IMPORTANT]
> **To have AI design a scene, download the app instead of using the website.** Browsers usually block websites from reaching a model on another computer in your home. The downloaded app doesn't have that limit.

### [Download shadowstack.html](https://github.com/bchen290/shadowstack/releases/latest/download/shadowstack.html)

1. Download the file above. It's the whole app in one file.
2. Double-click it to open it in your browser.
3. Start your model server, such as LM Studio or Ollama, and allow requests from web pages (CORS). See [Use your own model](#use-your-own-model).
4. Under **Model settings**, pick your server, press **Connect** and choose a model.
5. Describe a scene and press **Design it**.

**No AI comes with the app.** You need a model running on your own computer or server. The website keeps this part folded away; the download always shows it.

## Updates

The website is always the newest version. The downloaded app asks GitHub once a day whether there is a newer release and shows a notice with a download link and what changed, read from the [changelog](CHANGELOG.md). Your designs are never sent, though GitHub sees your IP address, as with any request. To turn it off, untick **Check GitHub for updates once a day** at the bottom of the right side.

To update, save your design, download the new file and replace the old one.

## Build it yourself

```sh
npm install
npm run build
```

Then open `dist/index.html`. It is a single file, so double-clicking it works. For development, use `npm run dev`.

## Use your own model

Use [the download](#want-ai-generated-designs-use-the-download). Open **Model settings**, pick your server, press **Connect** and choose a model. Any server with OpenAI-compatible `/v1/models` and `/v1/chat/completions` works. The address and key are stored in your browser and sent only to that server.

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

## Publishing a release

Set the version in `package.json`, add a section for it at the top of `CHANGELOG.md`, then push a matching tag such as `v0.3.2`. GitHub runs the tests, builds the app and attaches it to the release, with that section as the notes. Downloaded copies show it too.

## Limits

- **Import SVG shape** reads filled shapes only: convert text and strokes to paths first. Clip paths, masks and CSS transforms are ignored there. **Picture or flat SVG to sheets** traces what you see, so it handles all of those.

## Tests

`npm run typecheck`, `npm test`, and after a build `node tests/browser.mjs <output folder>` (needs Chrome).

MIT license.
