<div align="center">

<img src="docs/icon.png" alt="" width="112">

# World Alert

**An [Alt1 Toolkit](https://runeapps.org/alt1) app that tells you when the Roar of Osseous or the shield pylons are active in RuneScape, and where the Voice of Seren is.**

[**Install**](#install) · [**What it sends**](#what-it-sends) · [**Settings in the game**](#settings-in-the-game) · [**☕ Ko-fi**](https://ko-fi.com/pjotter)

</div>

> [!NOTE]
> This is a first version. Reading the chat, the alert and the Voice of Seren work in the real game. A real Roar or pylon broadcast hasn't been seen by the app yet.

## What it does

- **Reads the broadcast in your own chat**, in every chat window that is open.
- **Alerts you** with a sound and a message on top of the game.
- **Counts down**: 65 minutes for the Roar of Osseous on Anachronia, 30 minutes for the shield pylons at Kharid-et.
- **Knows how much is left** when the broadcast was already in your chat before you opened the app. This needs times in the chat.
- **Notices active pylons** when you come to Kharid-et and the game says so. It then shows the most time that can be left, because the game doesn't tell when they started.
- **Shows the Voice of Seren** of this hour. When you are in Prifddinas it sees the icons on your screen, otherwise it asks the RuneScape Wiki. The wiki gets it from players too and doesn't know most hours. You can get an alert for the districts you choose.
- **Shares with other players**, so you also know what started before you logged in. See below. This is new and needs enough players, so at first you will mostly see what your own app saw.

The app only looks at your screen and draws on top of it. It never clicks or types for you.

## What it sends

- **To the RuneScape Wiki:** only the question what the Voice of Seren is. You can turn this off in the settings.
- **To the server of World Alert:** a random number that the app made up, what it just saw (Roar, pylons or the Voice), and how long it has been watching. Not your name, your chat or your screen. The server uses your IP address to count each home once, and only keeps a hash of it for a day. It runs at Cloudflare, which handles your IP address as it does for every website there. Its request logs are turned off. You can turn this off in the settings.
- **To GitHub, where the app comes from:** only the question which version is the newest, once an hour.
- **To the clan De Horizon:** nothing, unless you are a member and fill in your own clan code. Then it passes on that it saw a Roar, the pylons or the Voice, and how long ago. Your chat and screen never leave your computer.

## How false alerts are kept out

Nobody can check a report with Jagex, so the apps check each other.

- **Your own chat goes first.** When your app was watching and saw nothing, it ignores what others say.
- **The time has to be right.** An app only reports a broadcast when it's certain when it started. For one that was in your chat before you opened the app, it first checks the clock of the chat with a new message.
- **Others have to agree.** Nothing is shown until enough other apps saw it too. Apps that were watching and saw nothing count against it.
- **Trust has to be earned.** New apps don't count yet, and a false report costs an app its trust.
- **Only fixed values are accepted,** never a text, so nobody can send a message or a link.

It isn't perfect, so a false alert can still happen. It is then taken back as soon as others disagree.

## Install

1. Install the [Alt1 Toolkit](https://runeapps.org/alt1).
2. Open **https://pjorritsma.github.io/WorldAlert/** in your browser and click **Add to Alt1**.
3. Allow the app to view the screen, see the game state and show an overlay.

## Keep it out of the way

Click the minimize button at the top right of the app. Only a small bar stays, and the app keeps watching: you still get the sound and the message, and the title bar of the game shows what is active. Don't close the app, because then it stops. Don't minimize the game itself either, because Alt1 can't see it then.

You can also pin the app to the toolbar of Alt1, to open it quickly.

## Settings in the game

| Setting | Value |
|---|---|
| Interface scaling | **100%** |
| Local timestamps in chat box | **On** is recommended |
| Broadcasts and game messages | **On** |

The chat has to be visible. The app knows three sizes of the chat font, try a smaller or larger one if it can't read yours.

**Still not working?** Click the **i** in the app and then **Show what the app sees**. That text has nothing from your chat in it, so you can add it to your question.

## Try it on your computer

1. Run `python serve.py` in this folder.
2. Open `http://localhost:8000` in your browser and click **Add to Alt1**.
3. Allow the app to view the screen, see the game state and show an overlay.

To test without Alt1, open the same page in your browser and paste a screenshot of the whole game with Ctrl+V. **What the app reads** then shows the text it found.

## Support

World Alert is free. Do you like it and want to give something back? You can [buy me a coffee on Ko-fi](https://ko-fi.com/pjotter) ☕

## Credits

Finding the Voice of Seren is based on [VoiceOfSeren by Nadya](https://github.com/NadyaNayme/VoiceOfSeren), and the icons come from there. Texts and durations of the events were checked on the [RuneScape Wiki](https://runescape.wiki/w/Broadcasts), which also answers the question about the Voice.

The icons of the districts are from RuneScape. Created using intellectual property belonging to Jagex Limited under the terms of [Jagex's Fan Content Policy](https://legal.jagex.com/docs/policies/fan-content-policy). This content is not endorsed by or affiliated with Jagex.
