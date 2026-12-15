# 后会狼人杀 · Duolingo Werewolf

一款为手机竖屏设计的 4～8 人聚会推理游戏：玩家围绕话题选择 A 或 B，通过发言、暗投和角色技能找出同伴。系统负责发牌、夜间行动和结算。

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
node --test tests/game-engine.test.cjs tests/multiplayer.test.cjs tests/topic-bank.test.cjs
```

浏览器测试脚本位于 `tests/`，部分需要额外的浏览器测试环境。

## 素材与使用

`assets/` 包含游戏使用的图片、角色卡、图标、动效和部分制作素材；`验收/` 含游戏截图。第三方二维码库的许可见 [vendor/qrcode/LICENSE](vendor/qrcode/LICENSE)。本仓库其他代码与素材尚未声明开源许可，使用前请联系权利人。
