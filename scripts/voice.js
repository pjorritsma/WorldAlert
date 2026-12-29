// The Voice of Seren: every hour two districts of Prifddinas, the same on all worlds. In the city their icons are on the screen.
// How it works was checked on https://runescape.wiki/w/Voice_of_Seren. Finding the icons is based on
// https://github.com/NadyaNayme/VoiceOfSeren, and so are the icons and the list of worlds

const hour = 60 * minute;

const districts = {
  Amlodd: "Summoning, Divination", Cadarn: "Ranged, Magic", Crwys: "Woodcutting, Farming", Hefin: "Agility, Prayer",
  Iorwerth: "Attack, Strength, Slayer", Ithell: "Crafting, Construction", Meilyr: "Herblore, Farming",
  Trahaearn: "Mining, Smithing, Farming"
};

// Leagues worlds have a Voice of their own
const otherWorlds = [143, 146, 147, 172, 173, 174, 175, 190, 208, 209, 220, 221, 240, 241, 248, 260, 261, 262, 263, 264, 265, 266,
  270, 271, 272, 273, 274, 275, 276, 277, 279, 280, 281, 282, 283, 284, 285, 286, 287, 288, 292, 293, 294, 295, 296, 297, 298];

const hourOf = time => Math.floor(time / hour) * hour;

// Leaves out the see-through edges of an icon, those look different on every background
function solidPixels(image) {
  for (let i = 3; i < image.data.length; i += 4) {
    if (image.data[i] < 255) {
      image.data[i] = 0;
    }
  }

  return image;
}

// Finds the icons of the districts on the screen, from left to right. images is { name: ImageData }
function findDistricts(img, images) {
  return Object.keys(images)
    .map(name => ({ name: name, found: img.findSubimage(images[name])[0] }))
    .filter(({ found }) => found)
    .sort((a, b) => a.found.x - b.found.x)
    .map(({ name }) => name);
}

class VoiceTracker {
  // Both are { hour, names, source, at }, source is "screen", "players" or "wiki"
  constructor({ known = null, previous = null } = {}) {
    this.known = known;
    this.previous = previous;
    this.candidate = null;
  }

  // The Voice of this hour, or null if it's not known
  current(now) {
    return this.known && this.known.hour == hourOf(now) ? this.known : null;
  }

  // Handles what is on the screen. Returns true if the Voice of this hour is new
  see(names, now) {
    const pair = names.length == 2 ? names.slice().sort().join() : null;
    const isSame = pair !== null && pair == this.candidate;

    this.candidate = pair;

    // The same twice in a row, something can be in front of an icon
    if (!isSame) {
      return false;
    }

    // The icons change half a minute or more after the hour. A district never comes back the next hour
    const last = [this.known, this.previous].find(voice => voice && voice.hour == hourOf(now) - hour);

    if (last ? last.names.some(name => names.includes(name)) : now - hourOf(now) < 3 * minute) {
      return false;
    }

    return this.set(names, "screen", now);
  }

  // Handles the answer of the wiki, which often is about an earlier hour
  fromWiki({ timestamp, district1, district2 }, now) {
    const names = [district1, district2];

    return Date.parse(timestamp) == hourOf(now) && names.every(name => districts.hasOwnProperty(name)) && !this.current(now) &&
      this.set(names, "wiki", now);
  }

  // Handles what other players saw, as { hour, names } or null. What was on the own screen goes first
  fromPlayers(voice, now) {
    const current = this.current(now);

    if (current && current.source == "players" && !voice) {
      this.known = null;
    }

    return Boolean(voice) && voice.hour == hourOf(now) && voice.names.every(name => districts.hasOwnProperty(name)) &&
      !(current && current.source == "screen") && this.set(voice.names, "players", now);
  }

  set(names, source, now) {
    const current = this.current(now);
    const isNew = !current || current.names.slice().sort().join() != names.slice().sort().join();

    if (!current) {
      this.previous = this.known;
    }

    this.known = { hour: hourOf(now), names: names, source: source, at: now };

    return isNew;
  }
}
