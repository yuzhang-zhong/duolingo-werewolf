# 后会狼人杀 · Duolingo Werewolf

[English](README.md) · **简体中文**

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

## 常见问题

**玩家需要装 App 吗？**
不需要，所有人用手机浏览器玩。只有开房的电脑要装 Node.js 18 或更新版本，不用 `npm install`。

**电脑能打开，手机打不开怎么办？**
手机上的 `127.0.0.1` 和 `localhost` 指向手机自己。请改用终端打印的电脑局域网 IP 和端口，并在防火墙里允许这个端口。

**能部署到 GitHub Pages 或无状态函数上吗？**
不能。房间保存在一个正在运行的 Node.js 进程里，所有玩家都要连到同一个服务。GitHub Pages 只放开局指南。

**服务重启后房间还在吗？**
不在。房间和暗投都会清空，需要重新建房。

**能在轻松题库和严肃题库之间切换吗？**
可以。题库页可以在 100 道轻松题和 100 道严肃题之间切换；牌桌只结算 A/B 立场，下一局换哪套题都行。

**可以拿去用吗？**
只有 `vendor/qrcode` 下的二维码库是开源的：它按 Apache License 2.0 分发，其中的二维码编码部分保留 Kazuhiko Arase 的 MIT 许可声明，两份许可都在 [vendor/qrcode/LICENSE](vendor/qrcode/LICENSE)。其余代码和素材尚未声明开源许可，使用前请联系权利人。
