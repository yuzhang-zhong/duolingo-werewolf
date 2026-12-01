// Compose private cards and atlas portraits from the same 280 × 260 character master.
const fs = require("node:fs");
const path = require("node:path");

const assets = path.resolve(__dirname, "../assets");
const sans = "'PingFang SC','Microsoft YaHei','Noto Sans CJK SC',sans-serif";
const ink = "#182F41";
const stageBottom = 278;

// A solid, contrasting field keeps even a dark silhouette readable at gallery size.
const colors = {
  aqua:   { stage: "#86DED7", accent: "#125451" },
  maize:  { stage: "#FFD16A", accent: "#694100" },
  lilac:  { stage: "#C8B5FC", accent: "#534184" },
  sky:    { stage: "#91D5FA", accent: "#245475" },
  melon:  { stage: "#FFBA94", accent: "#783C2D" },
  leaf:   { stage: "#B6E79B", accent: "#315B30" },
  pink:   { stage: "#FFABCB", accent: "#773552" }
};

const roles = {
  狼人: {
    color: "aqua", crop: [75, 4, 185],
    rules: ["夜刀可选一名其他活人。", "四至八人双狼局，两狼独立出刀。", "十一、十二人三狼板每晚共两刀。"]
  },
  狼美人: {
    color: "maize", crop: [72, 1, 170],
    rules: ["每晚可刀一人，并可魅惑另一人。", "不可连魅。因刀或放逐出局时，", "本轮仍存活的魅惑对象随你出局。"]
  },
  预言家: {
    color: "sky", crop: [53, -6, 183],
    rules: ["每晚可查验一名其他活人，", "得知其身份和当晚换组后的组别。"]
  },
  女巫: {
    color: "leaf", crop: [49, -4, 189],
    rules: ["一解一毒，每晚至多用一瓶。", "可自救，只能毒其他活人。", "四人局第二夜起可用毒。"]
  },
  守卫: {
    color: "lilac", crop: [83, -5, 178],
    rules: ["每晚可守一人，也可自守。", "不能连续两晚守同一人。", "同一刀口被守又被救，仍算刀死。"]
  },
  猎人: {
    color: "sky", crop: [62, 0, 173],
    rules: ["仅因刀或公投出局时可开枪，", "带走一名其他活人，也可以弃枪。"]
  },
  禁言长老: {
    color: "melon", crop: [52, -1, 186],
    rules: ["每晚可禁言一名其他活人，", "不能连续两晚禁同一人。", "对方次日仍能投票和使用技能。"]
  },
  白痴: {
    color: "sky", crop: [20, 0, 191],
    rules: ["首次被公投选中时，翻牌留场。", "此后仍可发言，但不能投票，", "也不能再被提名放逐。"]
  },
  骑士: {
    color: "melon", group: "扩展身份", crop: [64, 2, 177],
    rules: ["整局一次，白天辩论时可挑战", "一名其他活人。异组则对方出局，", "同组则自己出局。"]
  },
  乌鸦: {
    color: "maize", group: "扩展身份", crop: [51, 5, 187],
    rules: ["每晚可选一名玩家。天亮公布目标，", "此人多得一张公投放逐票。"]
  },
  白狼王: {
    color: "lilac", group: "扩展身份", crop: [54, -4, 187],
    rules: ["夜里参与出刀。白天发言时可自爆，", "带一名玩家出局，随后直接入夜。"]
  },
  守墓人: {
    color: "maize", group: "扩展身份", crop: [36, -4, 180],
    rules: ["每晚可得知前一天被公投放逐者", "出局时的组别。若无人被放逐，", "则没有结果。"]
  },
  魔术师: {
    color: "pink", group: "备选身份", crop: [54, -3, 181],
    rules: ["每晚可互换两名玩家的", "夜间技能目标，由小程序结算。"]
  },
  平民: {
    color: "aqua", group: "备选身份", crop: [55, -2, 180],
    rules: ["白天参与辩论和投票，", "夜间没有专属技能。", "仅在十二人新手备选板登场。"]
  }
};

function readCharacter(directory, name) {
  const filename = path.join(directory, name + ".svg");
  const source = fs.readFileSync(filename, "utf8").trim();
  const root = source.match(/^(?:<\?xml[^>]*>\s*)?(<svg\b[^>]*>)[\s\S]*<\/svg>\s*$/);
  const viewBox = root && root[1].match(/\bviewBox\s*=\s*(["'])(.*?)\1/);
  if (!viewBox || viewBox[2].trim().split(/[\s,]+/).map(Number).join(" ") !== "0 0 280 260") {
    throw new Error("角色原画须使用 0 0 280 260 画布：" + filename);
  }
  // Keep nested SVGs and the source's own XML namespaces. Explicit intrinsic
  // dimensions prevent a viewBox-only drawing from shrinking to an avatar crop.
  const opening = root[1].replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/g, "");
  return source.slice(source.indexOf(root[1])).replace(root[1], () =>
    opening.slice(0, -1) + ' width="280" height="260">');
}

function frame(name, group, color, drawing, rules) {
  const ruleLines = rules.map((line, i) => `<text x="22" y="${373 + 24 * i}">${line}</text>`).join("\n    ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="448" viewBox="0 0 320 448" role="img">
  <title>${name} · ${group}</title>
  <defs>
    <clipPath id="hh-card-edge"><rect x="1.5" y="1.5" width="317" height="445" rx="24"/></clipPath>
    <clipPath id="hh-stage"><rect width="320" height="${stageBottom}"/></clipPath>
  </defs>
  <g clip-path="url(#hh-card-edge)">
    <rect width="320" height="448" fill="#FFFFFF"/>
    <g clip-path="url(#hh-stage)" aria-hidden="true">
      <rect width="320" height="${stageBottom}" fill="${color.stage}"/>
      ${drawing}
    </g>
    <g font-family="${sans}">
      <text x="22" y="303" font-size="14" font-weight="700" fill="${color.accent}">${group}</text>
      <text x="297" y="303" text-anchor="end" font-size="13" font-weight="600" fill="#596C76">后会狼人杀</text>
      <text x="20" y="345" font-size="43" font-weight="900" fill="${ink}">${name}</text>
      <g font-size="17" font-weight="500" fill="${ink}">
        ${ruleLines}
      </g>
    </g>
  </g>
  <rect x="1.5" y="1.5" width="317" height="445" rx="24" fill="none" stroke="#B4C3C6" stroke-width="2"/>
</svg>\n`;
}

function roleFace(name, role, art) {
  // The master is anchored to the bottom of the stage. Busts meet the white panel
  // at exactly the same baseline as full figures, without a generic ground shadow.
  const height = 264;
  const width = height * 280 / 260;
  const subject = `<svg x="${(320 - width) / 2}" y="${stageBottom - height}" width="${width}" height="${height}" viewBox="0 0 280 260" overflow="hidden">${art}</svg>`;
  return frame(name, role.group || "核心身份", colors[role.color], subject, role.rules);
}

function groupFace(side, flagImage) {
  const field = side === "A" ? colors.aqua : colors.lilac;
  // The white roundel of the approved 268 × 244 master is centred at 132.1,94.8.
  const flag = `<svg x="34" y="23" width="252" height="230" viewBox="0 0 268 244">
      <image width="268" height="244" href="data:image/png;base64,${flagImage}"/>
      <text x="132.1" y="120.4" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="72" fill="#483078">${side}</text>
    </svg>`;
  const rules = ["两位组代表始终留在原组。", "其他存活玩家仅在第一、二夜", "合计可换组一次。"];
  return frame(side + " 组", "组别牌", field, flag, rules);
}

function portrait(name, art, stage, value) {
  const crop = Array.isArray(value) ? value : String(value).trim().split(/[\s,]+/).map(Number);
  const [x, y, width, height = width] = crop;
  if (![3, 4].includes(crop.length) || ![x,y,width,height].every(Number.isFinite) || width <= 0 || height <= 0) {
    throw new Error("头像裁切须为 x、y、宽度及可选高度：" + name);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img">
  <title>${name}</title>
  <defs><clipPath id="hh-avatar-edge"><circle cx="32" cy="32" r="32"/></clipPath></defs>
  <g clip-path="url(#hh-avatar-edge)">
    <rect width="64" height="64" fill="${stage}"/>
    <svg width="64" height="64" viewBox="${x} ${y} ${width} ${height}" preserveAspectRatio="xMidYMid slice" overflow="hidden" aria-hidden="true">${art}</svg>
  </g>
</svg>\n`;
}

function build(outputDirectory = assets, artDirectory = path.join(assets, "card-art")) {
  const cropFile = path.join(artDirectory, "portraits.json");
  const crops = fs.existsSync(cropFile) ? JSON.parse(fs.readFileSync(cropFile, "utf8").replace(/^\uFEFF/, "")) : {};
  const faces = path.join(outputDirectory, "role-cards");
  const icons = path.join(outputDirectory, "role-icons");
  fs.mkdirSync(faces, {recursive: true});
  fs.mkdirSync(icons, {recursive: true});
  for (const [name, role] of Object.entries(roles)) {
    const art = readCharacter(artDirectory, name);
    fs.writeFileSync(path.join(faces, name + ".svg"), roleFace(name, role, art));
    fs.writeFileSync(path.join(icons, name + ".svg"), portrait(name, art, colors[role.color].stage, crops[name] ?? role.crop));
  }
  const flagImage = fs.readFileSync(path.join(artDirectory, "组旗原图.png")).toString("base64");
  for (const side of ["A", "B"]) {
    fs.writeFileSync(path.join(faces, "挺" + side + ".svg"), groupFace(side, flagImage));
  }
}

if (require.main === module) build();
module.exports = {build};

