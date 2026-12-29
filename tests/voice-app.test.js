// The Voice of Seren and the clan code in the app itself, in a real browser
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("fs"), http = require("http"), path = require("path");
const { testApp } = require("./lib/browser");
const { alt1, decode } = require("./lib/chat");

const clans = path.join(__dirname, "..", "assets", "clans");
const key = "a".repeat(32);

// A game window with icons on a busy background
async function city(...names) {
  const image = new alt1.ImageData(800, 400);

  for (let i = 0; i < image.data.length; i++) {
    image.data[i] = i % 4 == 3 ? 255 : 40 + i * 13 % 97;
  }

  for (const [i, name] of names.entries()) {
    const icon = await decode(fs.readFileSync(path.join(clans, name + ".png")));

    for (let p = 0; p < icon.data.length; p += 4) {
      const target = ((60 + Math.floor(p / 4 / icon.width)) * image.width + 100 + i * 200 + p / 4 % icon.width) * 4, alpha = icon.data[p + 3] / 255;

      for (let c = 0; c < 3; c++) {
        image.data[target + c] = icon.data[p + c] * alpha + image.data[target + c] * (1 - alpha);
      }
    }
  }

  return image;
}

test("the Voice on the screen, and every icon", () => testApp({}, async browser => {
  const { errors, open, run, send, show, waitFor } = browser;
  const text = id => run(`document.getElementById("${id}").textContent`);

  await open("index.html");
  assert.ok(await waitFor("Object.keys(districtImages).length == 8"));

  for (const names of [["Hefin", "Amlodd"], ["Cadarn", "Crwys"], ["Iorwerth", "Ithell"], ["Trahaearn", "Meilyr"], []]) {
    await show(await city(...names));
    assert.deepEqual(await run("findDistricts(A1lib.captureHoldFullRs(), districtImages)"), names);
  }

  // The app looks every 10 seconds, here with a clock that is 20 minutes past the hour
  await run(`settings.districts = ["Amlodd"]; share.setCode("${key}"); showShare(); 0`);
  await show(await city("Hefin", "Amlodd"));
  await run("{ const now = hourOf(Date.now()) + 20 * minute; Date.now = () => now; readVoice(now); readVoice(now); } 0");
  assert.ok(await waitFor('document.getElementById("voice").classList.contains("active")'));
  assert.equal(await text("voiceName"), "Hefin and Amlodd");
  assert.equal(await text("voiceTime"), "40:00");
  assert.equal(await run("__title"), "Voice Hefin, Amlodd 40m");
  assert.match(await text("voiceState"), /^Agility, Prayer, Summoning, Divination\. Seen on your screen\.$/);
  assert.deepEqual(await run("__overlays.filter(o => o[0] == 'worldAlert').map(o => o[1])"), ["Voice of Seren: Amlodd"]);
  assert.ok(await waitFor('__requests.some(r => (r[1] || "").includes("seren"))'));
  assert.match(await text("codeState"), /^The code works/);

  if (process.env.SCREENSHOTS) {
    await run('document.getElementById("settings").classList.remove("d-none")');
    await browser.resize(290, 800);
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(process.env.SCREENSHOTS, "voice.png"), Buffer.from(data, "base64"));
  }

  assert.deepEqual(errors, []);
}));

test("the wiki, and a request to another address without OPTIONS", () => testApp({ withAlt1: false }, async browser => {
  const { errors, open, run, waitFor } = browser;
  const requests = [];
  // Like the website of the clan: only POST, and every address may read the answer
  const server = http.createServer(async (request, response) => {
    let body = "";

    for await (const part of request) {
      body += part;
    }

    requests.push([request.method, body]);
    response.writeHead(request.method == "POST" ? 200 : 405, { "access-control-allow-origin": "*" });
    response.end("{}");
  });

  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  await open("index.html");
  await run(`new ClanShare("${key}", {}, (url, options) => __fetch("http://localhost:${server.address().port}", options))
    .post("${key}", { check: true })`).then(state => assert.equal(state, "works"));
  server.close();
  assert.deepEqual(requests, [["POST", JSON.stringify({ key, check: true })]]);

  await run(`{
    const now = hourOf(Date.now()) + 20 * minute;

    Date.now = () => now;
    __wiki = { timestamp: new Date(hourOf(now)).toISOString(), district1: "Crwys", district2: "Ithell" };
    nextWiki = 0;
  } 0`);
  assert.ok(await waitFor('document.getElementById("voiceName").textContent == "Crwys and Ithell"'));
  assert.match(await run('document.getElementById("voiceState").textContent'), /According to the wiki/);
  assert.equal(await run('__requests.some(r => r[0].includes("horizon"))'), false, "nothing is sent without a code");
  assert.deepEqual(errors, []);
}));
