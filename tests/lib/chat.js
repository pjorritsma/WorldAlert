// Runs the chat reader of the app in Node, and draws chat windows like the game does
const fs = require("fs"), path = require("path");
const alt1 = require("alt1/base");

alt1.NodePolyfill.polyfillRequire(name => {
  if (name == "electron/common") {
    throw new Error("Not in Electron");
  }

  return require(name);
});

const root = path.join(__dirname, "..", "..");
const source = file => fs.readFileSync(path.join(root, file), "utf8").replace(/\r/g, "");

// What the app sees: screen is the game window, with broken every capture fails
const game = { screen: null, broken: false };

function capture() {
  if (game.broken) {
    throw new Error("No pixels");
  }

  return game.screen;
}

// The app loads its images without waiting for them, ready() does that for the tests
const loading = [];

globalThis.window ??= globalThis;
globalThis.A1lib = {
  ...alt1,
  capture: (x, y, width, height) => capture().toData(x, y, width, height),
  captureHoldFullRs: capture,
  imageDataFromUrl(url) {
    const image = alt1.imageDataFromUrl(url);
    loading.push(image);
    return image;
  }
};

const readerSource = source("scripts/chatreader.js");
const { GameChatReader } = new Function(readerSource + "\nreturn { GameChatReader };")();

const decode = async png => alt1.imageDataFromUrl("data:image/png;base64," + Buffer.from(png).toString("base64"));
const toImage = data => new alt1.ImgRefData(data);

// The letters and window parts are the ones the app looks for
const [small, middle, big] = new Function(readerSource.slice(
  readerSource.indexOf("  // Letter shapes"), readerSource.indexOf("  // Brightness of a solid pixel")) + "\nreturn fonts;")();
const fonts = { small, middle, big };

// The middle size drawn from the font file instead, see notosans.py
fonts.fromFile = {
  rows: 13, up: 9, lineHeight: 16, space: 2,
  glyphs: JSON.parse(fs.readFileSync(path.join(__dirname, "notosans.json"), "utf8"))
    .map(({ chr, width, pixels }) => ({ chr, width, pixels: pixels.map(p => p / 255) }))
};

const parts = {};

async function ready() {
  for (const name of ["minus", "bubble", "left0"]) {
    parts[name] = await decode(Buffer.from(readerSource.match(new RegExp(`\\["${name}", "([^"]+)"\\]`))[1], "base64"));
  }

  await Promise.all(loading);
}

// Draws a chat window. lines are { text, color, time, behind } from top to bottom, behind are light spots of the game after the
// text that look like letters. tight puts every so many letters 1px closer
function draw(lines, { font = small, width = 520, background = [20, 22, 24], left = 60, top = 50, noise = 0, tight = 0 } = {}) {
  const right = left + width;
  const image = new alt1.ImageData(width + 200, font.lineHeight * lines.length + 195);
  let seed = 1;

  for (let i = 0; i < image.data.length; i += 4) {
    seed = seed * 16807 % 2147483647;

    for (let c = 0; c < 3; c++) {
      image.data[i + c] = background[c] + (seed / 2147483647 - 0.5) * noise;
    }

    image.data[i + 3] = 255;
  }

  const bubbleY = top + 51 + font.lineHeight * lines.length;

  paste(image, parts.minus, right, top);
  paste(image, parts.left0, left, top);
  paste(image, parts.bubble, left + 2, bubbleY);

  let letters = 0;

  const drawLetter = function (chr, x, y, color) {
    const glyph = font.glyphs.find(g => g.chr == chr);

    if (!glyph) {
      return chr == " " ? font.space + 1 : 3;
    }

    for (let column = 0; column < glyph.width; column++) {
      for (let row = 0; row < font.rows; row++) {
        const strength = glyph.pixels[column * font.rows + row] || 0;
        const i = ((y - font.up + row) * image.width + x + column) * 4;

        for (let c = 0; strength && c < 3; c++) {
          image.data[i + c] = Math.round(image.data[i + c] * (1 - strength) + color[c] * strength);
        }
      }
    }

    return glyph.width - (tight && ++letters % tight == 0 ? 1 : 0);
  };

  lines.forEach((line, n) => {
    const y = bubbleY - 15 - (lines.length - 1 - n) * font.lineHeight;
    let x = left + 3;

    for (const chr of line.time ? "[" + line.time + "] " : "") {
      x += drawLetter(chr, x, y, [255, 255, 255]);
    }

    for (const chr of line.text) {
      x += drawLetter(chr, x, y, line.color || [255, 255, 255]);
    }

    for (const chr of line.behind || "") {
      x += drawLetter(chr, x, y, [215, 220, 225]);
    }

    if (x > right) {
      throw new Error("Doesn't fit in the chat window: " + line.text);
    }
  });

  return toImage(image);
}

// Copies the visible pixels of an image, parts outside the target are left out
function paste(target, image, x, y) {
  for (let row = Math.max(0, -y); row < image.height && y + row < target.height; row++) {
    for (let column = Math.max(0, -x); column < image.width && x + column < target.width; column++) {
      const from = (row * image.width + column) * 4;

      if (image.data[from + 3]) {
        target.data.set(image.data.subarray(from, from + 3), ((y + row) * target.width + x + column) * 4);
      }
    }
  }
}

// A black game window with images on it, each is [image, x, y]
function screen(width, height, images) {
  const data = new alt1.ImageData(width, height);

  for (let i = 3; i < data.data.length; i += 4) {
    data.data[i] = 255;
  }

  images.forEach(([image, x, y]) => paste(data, image.toData(), x, y));

  return toImage(data);
}

// The last lines that fit in a window of this height, with empty ones above them if there are less
function lastLines(lines, count) {
  lines = lines.slice(-count).map(line => typeof line == "string" ? { text: line } : line);

  return [...Array(count - lines.length).fill({ text: "" }), ...lines];
}

module.exports = { alt1, decode, draw, fonts, game, GameChatReader, lastLines, paste, ready, screen, source, toImage };
