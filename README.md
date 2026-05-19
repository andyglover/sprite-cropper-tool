# Sprite Cropper

Sprite Cropper is a standalone browser tool for drawing crop rectangles on a spritesheet and exporting exact-size PNG crops plus JSON metadata.

It is plain HTML, CSS, and JavaScript. There is no npm install, build step, backend server, CDN, analytics, or remote script.

## Screenshots

![Sprite Cropper workspace with sample crops](examples/Screenshot1.png)

![Crop precision and export controls](examples/Screenshot2.png)

## Open Locally

Open `index.html` in a browser.

The bundled sample loads `examples/sample-project.json` and `examples/sample-spritesheet.png`. Some browsers block `fetch()` for local JSON files opened with `file://`; when that happens the app uses the same built-in sample data and still loads the local sample image.

## Controls

- Draw a new crop by dragging on empty canvas space.
- Move a crop by dragging its box.
- Resize the selected crop with its handles.
- Pan with right-drag, `Space + drag`, or middle-drag.
- Zoom with `Shift + wheel` or the zoom slider.
- Nudge with arrow keys. Hold `Shift` to move 10px at a time.
- Resize with `Ctrl + Arrow` or `Cmd + Arrow`.
- Undo crop edits with `Ctrl + Z`, `Cmd + Z`, or the `Undo` button.

Undo is intentionally crop-only. It covers draw, drag, resize, nudge, numeric crop edits, auto-trim, pad, reset selected, and reset all. It does not undo item renames, added items, imported projects, or loaded spritesheets.

## Bundled Sample

The included sample spritesheet is AI-generated geometric placeholder art created for this repository.

## Import Your Own Spritesheet

Use **Load Spritesheet** and choose a local image file. The image is loaded through a browser object URL, so PNG exports remain browser-only and the canvas stays origin-clean.

Use **Import Project JSON** to load a saved project. A project looks like:

```json
{
	"version": 1,
	"projectName": "My Project",
	"spritesheet": {
		"name": "sprites.png",
		"url": "examples/sprites.png",
		"width": 768,
		"height": 512
	},
	"items": [{ "id": "sprite", "name": "Sprite" }],
	"crops": {
		"sprite": { "x": 40, "y": 40, "w": 128, "h": 128 }
	}
}
```

## Export Formats

- `sprite-cropper-project.json`: full editable project with version, project name, spritesheet info, items, and crops.
- `crops.json`: minimal crop rectangle map keyed by item id.
- `manifest.json`: metadata for another app, including item id, display name, PNG filename, and crop rectangle.
- `{id}.png`: exact-size PNG crop for the selected item or each item when exporting all.

## GitHub Pages

Publish from the repository root with `index.html` as the Pages source. `.nojekyll` is included so GitHub Pages serves these static files directly.

## License

MIT. See `LICENSE`.
