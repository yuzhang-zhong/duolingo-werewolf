# Houhui Werewolf · 后会狼人杀 (Duolingo Werewolf)

**English** · [简体中文](README.md)

A 4 to 8 player mobile portrait werewolf party game and social deduction browser game built around A/B topic voting: players pick stance A or B in secret, then use discussion, hidden ballots, and night abilities to identify allies and win for their side while a zero-dependency Node.js server deals roles and resolves each round.

[How can four friends play Werewolf on phones over Wi-Fi?](https://yuzhang-zhong.github.io/duolingo-werewolf/) · [中文开局指南](https://yuzhang-zhong.github.io/duolingo-werewolf/zh/)

[Why can the host join but the phones cannot?](https://yuzhang-zhong.github.io/duolingo-werewolf/#join) `127.0.0.1` on a phone points to the phone itself. Open the host computer's LAN IP address with the same port instead, and keep the Node.js process running. Restarting the server clears in-memory rooms.

## Screenshots

<p>
  <img src="验收/手机大厅.png" alt="Lobby screen" width="134">
  <img src="验收/手机建房.png" alt="Create room screen" width="134">
  <img src="验收/手机私牌.png" alt="Private role card" width="134">
  <img src="验收/手机夜间行动.png" alt="Night action screen" width="134">
</p>

The in-game UI and 200-question topic decks are in Simplified Chinese (`zh-CN`). Role compendiums, two topic editions, printable role cards, icons, and character animations live under `assets/` and the Markdown topic banks.

## Quick start

Requires Node.js 18 or newer. No `npm install` or external npm packages are needed.

```bash
git clone https://github.com/yuzhang-zhong/duolingo-werewolf.git
cd duolingo-werewolf
node server.cjs
```

Open <http://127.0.0.1:18776/> (`npm start` runs the same command). To host a LAN Wi-Fi werewolf game for phones on the same network, run:

```bash
node server.cjs --lan
```

Have friends scan the room QR code or visit the LAN URL printed in your terminal, then join via the 6-digit room code or invite link. Allow the port through your host firewall if phones time out, and pass `--port=18777` if port `18776` is busy.

## How a round works

1. The host creates a 4 to 8 player room, friends join on their phones, and the group picks one of 10 role boards plus public representatives for A and B.
2. Everyone secretly chooses an A/B stance on the prompt and receives a private role card (`狼人` Werewolf, `狼美人` Wolf Beauty, `预言家` Seer, `女巫` Witch, `守卫` Guard, `猎人` Hunter, `禁言长老` Mute Elder, or `白痴` Idiot). Non-representative players may switch stance at most once during the first two nights.
3. The server guides night actions, daytime debate, and exile voting until only one stance survives or a draw rule ends the match.

Full board matrices and tie-breaking rules are documented in [后会狼人杀-玩法设计方案.md](后会狼人杀-玩法设计方案.md). The 200 cited A/B prompts are split into [轻松版题库.md](轻松版题库.md) (100 lighthearted topics) and [严肃版题库.md](严肃版题库.md) (100 serious topics).

## Runtime and deployment boundaries

Multiplayer rooms depend on a live Node.js process, and every player in a room must connect to that same running server. A public GitHub repository does not deploy a hosted room server, and static GitHub Pages hosts only the setup guide. Room state stays in server memory and resets on restart, so multi-instance or stateless serverless deployments are unsupported without external state.

## Tests

```bash
npm test
# or directly:
node --test tests/game-engine.test.cjs tests/multiplayer.test.cjs tests/topic-bank.test.cjs
```

Additional browser layout and motion checks live in `tests/` and require a local Playwright installation.

## Assets and licensing

`assets/` contains character cards, icons, WebP/GIF animations, and 3D `.glb` previews; `验收/` contains mobile verification screenshots. The bundled QR code generator's license is in [vendor/qrcode/LICENSE](vendor/qrcode/LICENSE). Other game code and visual assets in this repository have not declared an open-source license; please contact the rights holder before reuse or redistribution.
