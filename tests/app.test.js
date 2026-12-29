// The app itself, in a real browser with a fake Alt1
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("fs"), path = require("path");
const { testApp } = require("./lib/browser");
const { draw, lastLines, source } = require("./lib/chat");

const red = [255, 0, 0];
const time = (ago = 0) => new Date(Date.now() - ago * 60000).toTimeString().slice(0, 8);
const hello = { text: "Some player: hello there", time: time(2) };
const broadcast = (text, ago) => ({ text: "Archaeology: " + text, color: red, time: time(ago) });
const chat = (...lines) => draw(lastLines([hello, ...lines], 8), { width: 560 }).toData();

// Saves a picture of the page when SCREENSHOTS is set to a folder
async function picture({ send }, name) {
  if (process.env.SCREENSHOTS) {
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(process.env.SCREENSHOTS, name + ".png"), Buffer.from(data, "base64"));
  }
}

test("in Alt1", () => testApp({}, async browser => {
  const { errors, open, resize, run, show, waitFor } = browser;
  const text = id => run(`document.getElementById("${id}").textContent`);
  const config = JSON.parse(source("appconfig.json"));

  await resize(config.defaultWidth, config.defaultHeight);
  await open("index.html");
  assert.ok(await waitFor('document.getElementById("status").textContent.includes("No chat window")'));

  await show(chat());
  assert.ok(await waitFor('document.getElementById("status").textContent == "Watching the chat"'), await text("status"));
  assert.equal(await text("roarState"), "Not seen yet");

  const messages = [broadcast("Osseous has unleashed her mighty roar!")];

  await show(chat(...messages));
  assert.ok(await waitFor('document.getElementById("roar").classList.contains("active")'), await text("lines"));
  assert.match(await text("roarTime"), /^6[45]:\d\d$/);
  assert.equal(await text("pylonState"), "Not seen yet");

  const overlays = () => run("__overlays.filter(o => o[0] == 'worldAlert').map(o => o[1])");

  assert.deepEqual(await overlays(), ["Roar of Osseous: 65 minutes left"]);
  assert.match(await run("__title"), /^Roar of Osseous 65m$/);

  // No alert for an event that is turned off, but it does count down
  await run('document.getElementById("pylonSetting").click()');
  messages.push(broadcast("The shield pylons at Kharid-et are active!"));
  await show(chat(...messages));
  assert.ok(await waitFor('document.getElementById("pylon").classList.contains("active")'));
  assert.equal((await overlays()).length, 1);
  assert.deepEqual(await run("[document.documentElement.scrollWidth, document.documentElement.scrollHeight]"),
    [config.defaultWidth, config.defaultHeight], "fits in the default window");
  await picture(browser, "active");

  await open("index.html");
  assert.ok(await run('document.getElementById("roar").classList.contains("active")'), "remembered after a restart");
  assert.equal(await run('document.getElementById("pylonSetting").checked'), false);
  await show(chat(...messages));
  assert.ok(await waitFor('document.getElementById("status").textContent == "Watching the chat"'));
  assert.ok(await waitFor('document.getElementById("lines").children.length == 3'));
  assert.deepEqual(await overlays(), []);

  await run('document.getElementById("settingsButton").click()');
  await resize(290, 420);
  await picture(browser, "settings");
  await resize(config.minWidth, 420);
  assert.ok(await run("document.documentElement.scrollWidth <= innerWidth"), "fits in the smallest width");

  await run("localStorage.clear()");
  await open("index.html");
  await show(chat(broadcast("Osseous has unleashed her mighty roar!", 20)));
  assert.ok(await waitFor('document.getElementById("roarTime").textContent.startsWith("44:")'), await text("roarTime"));
  assert.deepEqual(errors, []);
}));

// A browser slows down the timers of a hidden page. Here they don't run at all, so only the worker keeps the app going
test("keeps watching while minimized", () => testApp({}, async ({ errors, open, run, send, show, waitFor }) => {
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.setInterval = () => 0;" });
  await open("index.html");
  await show(chat());
  assert.ok(await waitFor('document.getElementById("status").textContent == "Watching the chat"'));
  await show(chat(broadcast("Osseous has unleashed her mighty roar!")));
  assert.ok(await waitFor("__overlays.some(o => o[1] == 'Roar of Osseous: 65 minutes left')"));
  assert.match(await run("__title"), /^Roar of Osseous 65m$/);
  assert.deepEqual(errors, []);
}));

test("works without the worker too", () => testApp({}, async ({ errors, open, send, show, waitFor }) => {
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.Worker = class { constructor() { throw new Error('No workers'); } };" });
  await open("index.html");
  await show(chat());
  assert.ok(await waitFor('document.getElementById("status").textContent == "Watching the chat"'));
  assert.deepEqual(errors, []);
}));

test("without Alt1 a screenshot can be tested", () => testApp({ withAlt1: false }, async browser => {
  const { errors, open, run, show, waitFor } = browser;

  await open("index.html");
  assert.match(await run("document.getElementById('install').href"), /^alt1:\/\/addapp\/http.*appconfig\.json$/);
  await show(chat(broadcast("The shield pylons at Kharid-et are active!")), "__pasted");
  await run(`new Promise(resolve => {
    const canvas = document.createElement("canvas");

    canvas.width = __pasted.width;
    canvas.height = __pasted.height;
    canvas.getContext("2d").putImageData(new ImageData(__pasted.data, __pasted.width, __pasted.height), 0, 0);
    canvas.toBlob(blob => {
      const clipboardData = new DataTransfer();

      clipboardData.items.add(new File([blob], "game.png", { type: "image/png" }));
      document.dispatchEvent(new ClipboardEvent("paste", { clipboardData }));
      resolve();
    });
  })`);
  assert.ok(await waitFor('document.getElementById("status").textContent == "2 messages read. Found: Shield pylons"'),
    await run("document.getElementById('status').textContent"));
  assert.equal(await run('document.getElementById("pylon").classList.contains("active")'), false);
  await picture(browser, "screenshot");
  assert.deepEqual(errors, []);
}));
