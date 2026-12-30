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

test("tells about a new version and gets it", () => testApp({}, async browser => {
  const { errors, open, resize, run, show, waitFor } = browser;
  const isShown = () => run('!document.getElementById("newVersion").classList.contains("d-none")');
  const check = version => run(`__version = ${JSON.stringify(version)}; nextVersionCheck = 0; checkVersion(Date.now())`);

  await open("index.html");
  await show(chat(broadcast("Osseous has unleashed her mighty roar!")));
  assert.ok(await waitFor('document.getElementById("roar").classList.contains("active")'));

  for (const version of [await run("appVersion"), "0.9.9", null, "<b>9</b>"]) {
    await check(version);
    assert.equal(await isShown(), false, String(version));
  }

  assert.deepEqual(await run('[isNewer("1.10.0", "1.9.9"), isNewer("2.0.0", "1.9.9"), isNewer("1.9.9", "2.0.0"), isNewer("1.2.0", "1.2.0")]'),
    [true, true, false, false]);

  await check("99.0.0");
  assert.equal(await isShown(), true);
  assert.equal(await run('document.getElementById("newVersionText").textContent'), "Version 99.0.0 is out");
  await picture(browser, "new-version");
  await resize(230, 420);
  assert.ok(await run("document.documentElement.scrollWidth <= innerWidth"), "fits in the smallest width");

  // Without a connection the app keeps running, and it can be tried again
  await run("window.__isOld = true; window.__real = fetch; window.fetch = async () => { throw new Error('offline'); }; getNewVersion()");
  assert.match(await run('document.getElementById("newVersionText").textContent'), /^That didn't work/);
  assert.equal(await run('document.getElementById("updateButton").disabled'), false);

  await run('window.fetch = __real; document.getElementById("updateButton").click()');
  assert.ok(await waitFor('!window.__isOld && document.readyState == "complete"'), "loaded again");
  assert.equal(await isShown(), false);
  assert.ok(await run('document.getElementById("roar").classList.contains("active")'), "the countdown is still there");
  assert.deepEqual(errors, []);
}));

// Opens in a window of its own, here in a frame because the test can only see one page
test("the information window", () => testApp({}, async browser => {
  const { errors, open, resize, run, show, waitFor } = browser;

  await open("index.html");
  await show(chat());
  assert.ok(await waitFor('document.getElementById("status").textContent == "Watching the chat"'));
  await run('window.open = (...args) => { window.__opened = args; }; document.getElementById("infoButton").click()');
  assert.equal(await run("__opened[0]"), "info.html");

  const report = await run("getReport()");

  const version = await run("appVersion");

  assert.equal(version, source("CHANGELOG.md").match(/^## (\d+\.\d+\.\d+) /m)[1], "the newest version is in CHANGELOG.md");
  assert.equal(report[0], "World Alert " + version);
  assert.ok(report.includes("Status: Watching the chat"), report.join("\n"));
  assert.ok(report.includes("Chat windows: 1 found, 1 with text"), report.join("\n"));
  assert.ok(!report.join().includes("hello there"), "no text from the chat");

  await run(`new Promise(resolve => {
    const frame = document.createElement("iframe");

    frame.id = "info";
    frame.src = "info.html";
    frame.onload = () => {
      frame.contentWindow.opener = window;
      frame.contentDocument.getElementById("reportButton").click();
      resolve();
    };
    document.body.appendChild(frame);
  })`);
  assert.deepEqual(await run('Array.from(document.getElementById("info").contentDocument.querySelectorAll("#report li"), line => line.textContent)'), report);

  // On its own it can't reach the app, and says so
  await resize(420, 640);
  await open("info.html");
  await run('document.getElementById("reportButton").click()');
  assert.match(await run('document.getElementById("report").textContent'), /^Open this window with the i/);
  assert.equal(await run('document.getElementById("version").textContent'), version);
  assert.ok(await run("document.documentElement.scrollWidth <= innerWidth"));
  await run("scrollTo(0, document.body.scrollHeight)");
  assert.ok(await run('fetch(document.querySelector("link[rel=stylesheet]").href).then(answer => answer.ok)'));
  await picture(browser, "info");
  assert.deepEqual(errors, []);
}));

test("comes to Kharid-et while the pylons are active", () => testApp({}, async browser => {
  const { errors, open, run, show, waitFor } = browser, text = id => run(`document.getElementById("${id}").textContent`);
  const active = { text: "The shield pylons are now active! While they remain so,", time: time() };

  await open("index.html");
  await show(chat(active));
  assert.ok(await waitFor('document.getElementById("pylonTime").textContent == "Active"'), await text("lines"));
  assert.match(await text("pylonState"), /^At most (30|29) minutes left\. More XP/);
  assert.match(await run("__title"), /^Shield pylons max (30|29)m$/);
  assert.deepEqual(await run("[document.documentElement.scrollWidth, document.documentElement.scrollHeight]"), [290, 360], "still fits");
  await picture(browser, "at-most");
  await open("index.html");
  assert.ok(await waitFor('document.getElementById("pylonTime").textContent == "Active"'), "remembered after a restart");
  assert.ok(await run('!__requests.some(([, body]) => (body || "").includes("pylon"))'), "not passed on");

  // The broadcast was in the chat before the app started, and then a new message comes in
  await run("localStorage.clear()");
  await open("index.html");
  const lines = [{ ...hello, time: time(12) }, broadcast("The shield pylons at Kharid-et are active!", 10)];

  await show(draw(lastLines(lines, 8), { width: 560 }).toData());
  assert.ok(await waitFor('document.getElementById("pylonTime").textContent.startsWith("19:")'), await text("pylonTime"));
  await show(draw(lastLines([...lines, { text: "Welcome back", time: time() }], 8), { width: 560 }).toData());
  assert.ok(await waitFor(`__requests.some(([, body]) => { const { pylon } = JSON.parse(body || "{}").seen || {}; return pylon > 9 * minute && pylon < 11 * minute; })`),
    JSON.stringify(await run("getReport()")));
  assert.ok((await run("getReport()")).includes("Clock of the chat: local time"));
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
