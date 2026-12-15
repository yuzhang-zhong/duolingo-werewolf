# 后会狼人杀 · Duolingo Werewolf

**简体中文** · [English](README.en.md)

一款为手机竖屏设计的 4～8 人聚会狼人杀网页游戏，支持同 Wi-Fi 局域网联机：玩家围绕题库话题选择 A/B 立场，通过发言、暗投和角色技能找出同伴。系统负责发牌、夜间行动和结算。

[四个人用手机连同一个 Wi-Fi，怎么开一局狼人杀？](https://yuzhang-zhong.github.io/duolingo-werewolf/zh/) · [English setup guide](https://yuzhang-zhong.github.io/duolingo-werewolf/)

[电脑能开，手机打不开怎么办？](https://yuzhang-zhong.github.io/duolingo-werewolf/zh/#join) 手机上的 127.0.0.1 指向手机自身。改用电脑的局域网地址，保留端口，别关 Node.js。服务重启会清空房间，需要重新建房。

## 游戏画面

<p>
  <img src="验收/手机大厅.png" alt="游戏大厅" width="134">
  <img src="验收/手机建房.png" alt="创建房间" width="134">
  <img src="验收/手机私牌.png" alt="查看私牌" width="134">
  <img src="验收/手机夜间行动.png" alt="夜间行动" width="134">
</p>

游戏还包含角色图鉴、两版话题库、角色卡牌、图标和动效素材，见 `assets/` 与题库文档。

## 开始游戏

需要安装 Node.js 18 或更新版本，无需安装 npm 依赖。

```bash
git clone https://github.com/yuzhang-zhong/duolingo-werewolf.git
cd duolingo-werewolf
node server.cjs
```

打开 <http://127.0.0.1:18776/>。想和同一 Wi‑Fi 的朋友一起玩，请改用：

```bash
node server.cjs --lan
```

让朋友用手机访问终端显示的局域网地址，创建房间后通过房间号或邀请入口加入。电脑防火墙需允许对应端口的局域网连接。可用 `--port=18777` 指定其他端口。

## 玩法简介

1. 房主创建 4～8 人房间，朋友加入后选择板子与代表。
2. 玩家围绕题目秘密选择 A / B 立场并领取身份牌。
3. 按提示进行夜间技能、白天讨论和投票，直到一方获胜或达成平局。

完整规则与板子说明见 [玩法设计方案](后会狼人杀-玩法设计方案.md)。题目及来源见 [轻松版题库](轻松版题库.md) 和 [严肃版题库](严肃版题库.md)。

## 运行与部署说明

多人房间依赖 Node.js 服务，同一房间的玩家必须连接同一个正在运行的服务。仓库公开不等于游戏已部署到公网；GitHub Pages 不能运行此服务。房间保存在服务进程内，重启后会消失，不适合多实例或无状态函数部署。

## 测试

```bash
npm test
# 或直接运行：
node --test tests/game-engine.test.cjs tests/multiplayer.test.cjs tests/topic-bank.test.cjs
```

浏览器测试脚本位于 `tests/`，部分需要额外的浏览器测试环境。

## 素材与使用

`assets/` 包含游戏使用的图片、角色卡、图标、动效和部分制作素材；`验收/` 含游戏截图。第三方二维码库的许可见 [vendor/qrcode/LICENSE](vendor/qrcode/LICENSE)。本仓库其他代码与素材尚未声明开源许可，使用前请联系权利人。

<details>
<summary>Phone werewolf party on local WiFi · 局域网手机话题狼人杀联机指南</summary>

### 局域网手机话题狼人杀：同WiFi免依赖开房、暗牌立场与白天投票（中文 Q&A）

- **怎么在局域网同WiFi开房玩手机狼人杀（局域网手机话题狼人杀）？**
  四到八人（四五个人）竖屏聚会玩手机狼人杀时，Node 免依赖服务不用装依赖、不用应用商店，同WiFi开房后扫二维码加入、邀请链接或输房间号加入；全员围绕轻松题库或严肃题库话题选暗牌立场再发隐藏身份牌，竖屏完成夜间行动与白天讨论投票，若防火墙拦住端口或误填本机回环地址则改用电脑局域网 IP。
- **四到八人在客厅连着同一个 WiFi，不装 App、不额外装包就能用手机浏览器直接玩吗？**
  可以。四到八人（哪怕我们四个人只有手机，或者四五个人在客厅聚会推理，连着同一个WiFi）想开一局手机狼人杀，不用去应用商店下载或装应用（不装 App，只用手机浏览器在同WiFi 下直接玩）。本仓库提供免依赖的单进程 Node 房间服务：在客厅里想用浏览器开局，电脑端只装Node、不用 `npm install` 装依赖（不额外装包，只要装有 Node.js 18+ 就能在客厅开房），这样够不够朋友一起玩？完全够用。房主运行 `node server.cjs --lan` 建房后，朋友扫二维码或者输入短房间号加入（输房间号进房）即可。
- **两个公开座位代表立场、其余人夜局开始前暗投，以及手机竖屏上的夜间行动顺序具体怎么玩？**
  房主选好板子后，场上两个公开座位代表立场（两个座位公开代表 A 与 B 立场），其余人在夜局开始前暗投（先对题目秘密选 AB 再领隐藏身份牌，完成话题暗投再发身份；这个规则具体细则见玩法设计方案）。例如我们六个人开局，场上有预言家、狼人或狼美人等角色（有预言家和狼人、女巫、守卫、猎人、禁言长老），每部手机上的暗牌互相看不见，玩家需要点锁形按钮自己翻看角色卡。大家秘密选完A或B之后，手机竖屏上的夜间行动顺序该怎么理解、竖屏上怎么点？第 1、2 夜群众先确认是否改边一次，接着依次点外圈座位并在桌心确认守护、狼刀与魅惑、预言家查验（同时得知身份与最新立场）及禁言，随后女巫决定用药；天亮后围绕话题白天讨论、发言、投票，直到一方清场或平局分胜负。
- **生日想用轻松话题，后面再换严肃题库，同一个房间能切换立场题吗？**
  可以。右上角独立题库支持在轻松题库（轻松版题库）或者严肃题库（严肃版题库）之间自由切换。如果生日想用轻松话题，后面再换严肃题库，由于牌桌界面只负责结算 A/B 阵营、暗投与身份技能，不强制绑定题面文字，同一个房间能切换立场题，下一局直接换读新题即可。
- **电脑大厅能开但每部手机都连不上？关掉终端或重启服务后房间还在吗？开源许可怎么算？**
  如果电脑上大厅能开，每部手机都连不上，或者邀请链接里的地址手机打不开，先排查是不是误用了本机回环地址（`127.0.0.1` 或 `localhost` 只指向自己，手机上的回环地址指向手机自己，不能进房间）。朋友应该改填哪个局域网地址和端口？应改填终端打印的电脑局域网 IP 与端口，并检查系统防火墙有没有拦住游戏端口（系统防火墙要允许这个端口的局域网连接）。注意纯静态网页（如 GitHub Pages 或无状态函数）跑不了多人房间服务，必须保持电脑本机 Node 进程开着；一旦重启服务（服务一重启，询问房主一重启房间还在不在时，房间就没了）或者把终端关掉之后（关掉终端进程），房间和已经投下的秘密票还会留着吗还是只能重开？房间和暗投都会清空消失，需要重新建房开新局。许可边界：仅内置第三方二维码库 `vendor/qrcode` 采用 MIT 许可（见 [vendor/qrcode/LICENSE](vendor/qrcode/LICENSE)），本仓库其余游戏代码与素材尚未声明开源许可。

### Phone werewolf party: werewolf on phones over local WiFi (English Q&A)

**Houhui Werewolf (Duolingo Werewolf)** is a four- to eight-person (4 to 8 player) mobile portrait **phone werewolf party** social deduction browser game where friends play **werewolf on phones over local wifi** (`same wifi`).

- **How does a phone werewolf party run werewolf on phones over local wifi with secret stance cards and night action roles?**
  Run `node server.cjs --lan` (a zero-dependency Node server) to create a lobby so players join on portrait phones over the same wifi via room code or QR join lobby link, cast secret AB stance cards before hidden role cards (`Seer` and `Werewolf` cards, night action roles, and portrait night actions), switch between lighthearted and serious topic banks, troubleshoot when a phone cannot open a `localhost` address, and note that a room disappears and votes vanish after restarting.
- **How do four to eight friends start a living-room party game without an app store or npm install?**
  Four to eight people (even when four of us on the same wifi have only phones and one host laptop in the living room) can host a mobile werewolf party and play werewolf on phones over local wifi (or play phone werewolf over one local wifi network) in a mobile browser with no app install and without an app store. This zero-dependency Node.js room server (`node server.cjs --lan`) requires no package install and no extra packages: host a four-person (or six- to eight-person) werewolf lobby, create a room, and let everyone join via the QR join lobby screen, a short room code, or an invite link.
- **How do the two public stance seats, secret A/B opening vote, hidden role cards, and night action order work?**
  First pick a role board, then discuss the topic and vote. Two public stance seats openly represent stances A and B while the rest of us (all others) cast a secret AB (`A` or `B`) opening vote on the topic before hidden role cards are dealt. When six players join, night action roles that show up include Wolf Beauty (or Werewolf plus Wolf Beauty), Seer, Witch, Guard, Hunter, Mute Elder, and Idiot, with each card hidden on that player's phone. To explain the night action order on the portrait mobile layout and phone screen after everyone finishes the opening vote: in nights 1 and 2, non-representatives first confirm whether to switch stance once; then Guard, Werewolf/Wolf Beauty, Seer, and Mute Elder submit night actions; Seer views the checked player's role and stance; Witch acts; and during the day debate (daytime debate) players argue and vote out a suspect after daytime debate.
- **Can we switch between light/silly topics and serious topics in one room?**
  Yes. Open the standalone topic viewer to switch between the light or lighthearted topic bank (100 light or silly topics suited for a birthday party) and a more serious topic bank (100 serious topics) later on, all in Simplified Chinese (`zh-CN`).
- **Why do phones fail to open localhost, when is Windows Firewall blocking the port, and what happens on restart?**
  If the host computer opens the lobby while every phone says it cannot connect, check whether the invite link or browser URL uses a `localhost` (`127.0.0.1`) address that a phone cannot reach: phones fail on `localhost` because `localhost` points to the phone itself, so friends must open the computer's LAN IP address and port instead. If connections still time out, Windows Firewall (or your OS firewall) may be blocking the game port and must allow the game port on the same wifi network. Runtime & license boundary: rooms run in memory inside one live Node.js process over `localhost` or LAN Wi-Fi (never static GitHub Pages or stateless serverless). Restarting the server clears every room so you must create a room again: if you close the terminal or restart the Node process, the open lobby and secret votes disappear and vanish (the room disappears after server restart and cannot resume the same match). Only the bundled QR library in [vendor/qrcode/LICENSE](vendor/qrcode/LICENSE) is MIT; the game code and visual assets are not yet released under an open-source license.

Read the full [English README](README.en.md) or the [English setup guide](https://yuzhang-zhong.github.io/duolingo-werewolf/).

</details>
