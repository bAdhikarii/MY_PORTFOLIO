<div align="center">

<img src="docs/badges/mark.svg" alt="Vitrine" width="52" height="52" />

# Vitrine

**实时 3D 世界，在浏览器中鲜活呈现。**

✨ [在线画廊](https://felixpy.com/vitrine) · 🪄 [开源 Skills](https://felixpy.com/vitrine/skills)

[![CI](https://github.com/felixpy/vitrine/actions/workflows/ci.yml/badge.svg?event=push)](https://github.com/felixpy/vitrine/actions/workflows/ci.yml)
[![Agent Skills](docs/badges/skills.svg)](https://felixpy.com/vitrine/skills)
[![Three.js WebGPU + TSL](docs/badges/threejs.svg)](https://threejs.org/)
[![License: MIT](docs/badges/license.svg)](LICENSE)
[![X @gofelixpy](docs/badges/x.svg)](https://x.com/gofelixpy)

🇺🇸 [English](README.md) · 🇨🇳 **简体中文**

</div>

**Vitrine** 是一个交互式 WebGPU 作品集画廊，收录基于 Three.js WebGPU + TSL 构建的实时 3D 场景、程序化材质着色器、镜面反射与 GPU 粒子计算作品。

## 收录作品

| 预览                                                                                                                                                                     | 作品                                                                                                                  | 一句话介绍                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| [<img src="docs/previews/three-stormglass.webp" width="220" alt="风暴中的灯塔灯室" />](https://felixpy.com/vitrine/scenes/three-stormglass)                              | [**Stormglass**](https://felixpy.com/vitrine/scenes/three-stormglass)                                                 | 在灯室绕着菲涅耳透镜走一圈，或操控无人机看月光下的海浪撞上礁石。 |
| [<img src="docs/previews/three-cirrus-flight.webp" width="220" alt="阿尔卑斯山飞行实机预览" />](https://felixpy.com/vitrine/scenes/three-cirrus-flight)                  | [**Cirrus SR22T G7 — Real-Earth Flight**](https://felixpy.com/vitrine/scenes/three-cirrus-flight)                     | 驾驶西锐 SR22T G7，沿少女峰上空的观景航线巡航，或飞向无尽海洋。  |
| [<img src="docs/previews/three-leopard-battlefield.webp" width="220" alt="战火断街 · 豹 2A7V 动态预览" />](https://felixpy.com/vitrine/scenes/three-leopard-battlefield) | [**Leopard 2A7V — Urban Combat（战火断街 · 豹 2A7V）**](https://felixpy.com/vitrine/scenes/three-leopard-battlefield) | 夜色断街十字路口，装甲跳弹、120mm 主炮后坐力与钠灯光束交织。     |
| [<img src="docs/previews/three-impossible-portals.webp" width="220" alt="不可能之门：未知駅 动态预览" />](https://felixpy.com/vitrine/scenes/three-impossible-portals)   | [**Impossible Portal Station（不可能之门：未知駅）**](https://felixpy.com/vitrine/scenes/three-impossible-portals)    | 雨夜无人站台中央，缓慢旋转的青铜双面门连通雨夜东京与金秋京都。   |
| [<img src="docs/previews/three-snowy-river.webp" width="220" alt="独钓寒江雪 动态预览" />](https://felixpy.com/vitrine/scenes/three-snowy-river)                         | [**Solitary Angler on Snowy River（独钓寒江雪）**](https://felixpy.com/vitrine/scenes/three-snowy-river)              | 孤舟垂钓的大熊猫漂泊在澄澈寒江上，岸边是灯火江南木屋与雪松悬崖。 |

**阿尔卑斯山飞行 Demo** 从少女峰东南方的 12,000 米高空开始。飞机会沿七个航点自动巡航。轻点 `A` / `D` 微调，长按逐渐压坡度，松开后机翼自动回平。`Q` / `E` 控制方向舵。两组按键都能接管飞行。`W` / `S` 调速，`P` 切换自动驾驶，`1`–`5` 切换视角，`2` 进入驾驶舱。

山地高程来自 AWS Terrain Tiles，卫星影像来自 Esri World Imagery。海岸为演示而设计，只有出生区域有陆地。向任意方向出海都可以继续飞行，按 `R` 可回到出生点。天气、航电与飞行参数均为模拟效果。

_更多实时 3D 世界正在工作台上打磨 — 点亮 ★ Star 或关注 [@gofelixpy](https://x.com/gofelixpy) 订阅新展品上线。_

## 开源 Agent Skills

Vitrine 背后的洁净室 3D 构思与编排、Blender 5.x 无头建模管线、Three.js WebGPU + TSL 与物理 LookDev、程序化与混合 Web Audio 声景、0.5 秒感官门禁视觉 QA 与 60fps 虚拟摄影方法论，已沉淀为 **5 个独立的开源 Agent Skills**（位于 [skills/](skills/README.md)）：

```sh
npx skills add felixpy/vitrine
```

| 技能                                                               | 角色           | 一句话说明                                                                       |
| ------------------------------------------------------------------ | -------------- | -------------------------------------------------------------------------------- |
| [`vitrine-director`](skills/vitrine-director/SKILL.md)             | 总控与构思     | 洁净室第一性原理构思、能力边界诚实评估、开放手段选型与自适应资源预算。           |
| [`vitrine-blender`](skills/vitrine-blender/SKILL.md)               | Blender 5.x    | 无头 Python 建模、四视角 EEVEE 预检、Cycles 烘焙、Draco GLB 导出与网格体检。     |
| [`vitrine-threejs-webgpu`](skills/vitrine-threejs-webgpu/SKILL.md) | WebGPU + TSL   | TSL 节点材质、校准 AgX LookDev、光学折射水体、体积大气云层、NPR 与物理交互。     |
| [`vitrine-soundscape`](skills/vitrine-soundscape/SKILL.md)         | Web Audio      | 程序化环境音与拟音、混合外部/实时音频、卷积混响与响度母带处理。                  |
| [`vitrine-visual-qa`](skills/vitrine-visual-qa/SKILL.md)           | 视觉 QA 与录制 | 0.5 秒真实参考感官门禁、狠心减法、CDP 自动化审计、镜头光学与 60fps BT.709 母带。 |

可在 [felixpy.com/vitrine/skills](https://felixpy.com/vitrine/skills) 在线浏览，或查看 [skills/README.md](skills/README.md) 了解路由流程与内置脚本。

## 本地运行

需 Node.js 22+ 与 `pnpm`。

```sh
pnpm install
pnpm dev
```

在支持 WebGPU 的浏览器中打开 `http://localhost:5173/`（Chrome / Edge / Safari Technology Preview，不支持时自动降级 WebGL2）。

```sh
pnpm format:check   # Oxfmt 格式校验
pnpm lint           # Oxlint 静态代码检查
pnpm typecheck      # TypeScript 类型检查
pnpm build          # 生产构建 -> dist/
```

## 参与贡献与开源协议

提交 PR 前请查阅 [docs/architecture.md](docs/architecture.md)、[CONTRIBUTING.md](CONTRIBUTING.md) 与 [AGENTS.md](AGENTS.md)，提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) 规范。

基于 [MIT License](LICENSE) 开源 © 2026 [Felix Yang](https://felixpy.com)（[GitHub](https://github.com/felixpy) · [@gofelixpy](https://x.com/gofelixpy)）。
