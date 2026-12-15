# Paint by numbers

Turn a photo into a numbered canvas PDF, a colour reference PNG and an A4 paint sheet. Photos and face detection stay in your browser. The generator runs offline.

## Make a painting

1. Choose **Code → Download ZIP** on GitHub. Extract the folder and open **index.html** in a browser. Keep the JavaScript files and `vendor` folder alongside it.
2. Choose a photo. A4 fits the whole photo by default. You can also choose A5, A3, A2 or a canvas size.
3. Drag a corner of the grid to crop and drag inside to reposition. White margins stay blank. Shaded areas are excluded.
4. Select **Make painting** and save the files. Print the numbered PDF at actual size on the selected paper. For edge-to-edge artwork, use borderless printing or larger paper.

The paint sheet gives sRGB and hex targets, the area covered by each colour and space for the shop's paint codes. Check a dried swatch before mixing the full amount.

Detected faces get an enlarged numbered guide. Small or angled faces can be missed. If the eyes and mouth are too small to paint, use **Adjust crop** to bring the face closer or choose a larger canvas.

## Contribute

Open an issue with the browser, paper size and steps to reproduce the problem. Use a photo you have permission to share. Pull requests are welcome.

Run the tests with a recent version of Node.js. The browser app needs no package installation.

```sh
node --test test-framing.cjs test-painting.cjs
```

For changes to framing or exports, open `index.html`, crop a two-colour image to one colour and check the preview, PDF page dimensions and paint sheet.

## Licence

[MIT](LICENSE). The bundled [pico.js detector](https://github.com/nenadmarkus/picojs/tree/afffa50ec4134a47005f2cbf8112eaa69f65f37e) and [facefinder cascade](https://github.com/nenadmarkus/pico/tree/7d550c78b2c31a4e1dfc5bcdfe9da013297b5cc8) are by Nenad Markus. See the [third-party licence](vendor/pico/LICENSE). The cascade is encoded as JavaScript so the browser can load it offline.
