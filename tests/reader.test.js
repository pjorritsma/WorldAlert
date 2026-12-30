// Reads drawn chat windows. They can't show whether the reader works after a game update, that needs a real screenshot
const assert = require("node:assert/strict");
const { before, test } = require("node:test");
const { draw, fonts, game, GameChatReader, lastLines, ready, screen, source } = require("./lib/chat");

const { findEvents } = new Function("A1lib", source("scripts/chatreader.js") + source("scripts/events.js") + "\nreturn { findEvents };")(A1lib);

const red = [255, 0, 0], blue = [127, 169, 255];
const roar = ["Archaeology: Osseous has unleashed her mighty roar!", "While the effect is active, experience and drop-rates"];
const pylon = ["Archaeology: The shield pylons at Kharid-et are active!", "While they remain so, you have a buff to excavation"];
const broadcast = (lines, time) => lines.map((text, i) => ({ text, color: red, time: i ? undefined : time }));
const hello = { text: "Some player: hello there", color: blue, time: "12:00:01" };
const looks = { normal: {}, tight: { tight: 4 }, "see-through": { noise: 40, background: [60, 55, 50], tight: 5 } };

before(ready);

function start(image) {
  game.screen = image;

  const reader = new GameChatReader();

  reader.find();

  return reader;
}

for (const fontName of ["small", "middle", "big", "fromFile"]) {
  for (const look in looks) {
    test(`finds broadcasts: ${fontName} font, ${look}`, () => {
      const options = { font: fonts[fontName], width: 620, ...looks[look] };
      const fake = { text: roar[0], color: [255, 255, 255], time: "12:00:30" };
      const image = draw(lastLines([hello, ...broadcast(roar, "12:00:10"), ...broadcast(pylon, "12:00:20"), fake], 8), options);
      const { messages, readable } = start(image).read();

      assert.equal(readable, 1);
      assert.deepEqual(findEvents(messages).map(({ id, time }) => [id, time]), [["roar", 43210], ["pylon", 43220]],
        JSON.stringify(messages));
    });
  }
}

// Seen in the game: the white marble of Prifddinas behind a see-through chat was read as letters, and made blue text grey
test("light spots behind the chat don't change the colour of a message", () => {
  const behind = ` ] 'Y"":sz("]'"~"I-"'-"!! ( I 6"I6"["X!TI"TV!TUI"'T6"`;
  const image = draw(lastLines([hello, { text: "223 x Water rune", color: blue, time: "12:00:05", behind },
    { text: roar[0], color: red, time: "12:00:10", behind: behind + behind }], 6), { width: 1000 });
  const { messages } = start(image).read(), [, rune, broadcast] = messages;

  assert.match(broadcast.text, /~|"/, "the spots are read as letters");

  for (const [message, color] of [[rune, blue], [broadcast, red]]) {
    assert.ok(message.color.every((value, c) => Math.abs(value - color[c]) <= 20), `${message.color} is not ${color}`);
  }

  assert.deepEqual(findEvents(messages).map(({ id }) => id), ["roar"]);
});

test("a new broadcast is reported once, with and without times", () => {
  for (const time of ["12:00:10", undefined]) {
    const old = ["one line from before", "another old message", "third message here"].map(text => ({ text, time: time && "12:00:02" }));
    const reader = start(draw(lastLines(old, 8)));

    reader.read();
    game.screen = draw(lastLines([...old, ...broadcast(roar, time)], 8));

    const found = findEvents(reader.read().messages);

    assert.deepEqual(found.map(({ id, isSure }) => [id, isSure]), [["roar", true]]);
    assert.deepEqual(reader.read().messages, []);
  }
});

test("reads every chat window, and keeps what was read when one moves", () => {
  const chat = draw(lastLines([hello], 5)), other = draw(lastLines([hello, ...broadcast(pylon, "12:00:20")], 5));
  const reader = start(screen(900, 700, [[chat, 0, 0], [other, 0, 320]]));

  assert.equal(reader.windows.length, 2);
  assert.deepEqual(findEvents(reader.read().messages).map(({ id }) => id), ["pylon"]);

  game.screen = screen(900, 700, [[chat, 0, 0], [other, 20, 330]]);

  for (let i = 0; i < 2; i++) {
    reader.nextCheck = 0;
    reader.checkPosition();
  }

  assert.equal(reader.windows[1].area.x - reader.windows[0].area.x, 20);
  assert.deepEqual(reader.read().messages, []);
});

test("notices a time that doesn't fit between the others", () => {
  const read = time => start(draw(lastLines([hello, ...broadcast(pylon, time), { text: "Welcome back", time: "12:01:00" }], 8))).read().messages;

  assert.deepEqual(read("12:00:20").map(message => message.isInOrder), [true, true, true]);
  assert.equal(read("12:50:20")[1].isInOrder, false);
});

test("a failed capture is not readable", () => {
  const reader = start(draw(lastLines([hello], 5)));

  game.broken = true;
  assert.equal(reader.read().readable, 0);
  game.broken = false;
  assert.equal(reader.read().readable, 1);
});
