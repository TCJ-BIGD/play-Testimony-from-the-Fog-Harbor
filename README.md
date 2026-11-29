# 雾港证词 · Testimony of the Fog Harbor

近未来海港审讯题材的互动叙事 Demo。玩家是市警察局档案馆证词科记录员沈砚，在结案发布会前的 **72 小时**里，审讯三位证人，拼出师姐林栀的失踪真相。

**3 位 AI 证人 · 3 维可量化状态 · 可校验的行动闭环 · 4 个结局 · 无密钥也能完整通关**

**在线试玩**：[魔搭创空间](https://www.modelscope.cn/studios/TONG11086/fog-harbor-testimony) ｜ **源码**：[GitHub](https://github.com/TCJ-BIGD/play-Testimony-from-the-Fog-Harbor)

![封面](cover.jpg)

## 亮点

- **AI 原生 NPC**：老秦、苏芮、阿岚由大语言模型实时扮演，回答不是选项树，也不是预设台词。
- **可量化状态**：信任 / 愧疚 / 戒备实时变化，直接决定他们是否松口。
- **行动闭环**：模型每轮提出一个 `action`，规则层核对门槛后才真正发放钥匙、证物或解锁分支；记录簿里可查看每次「提案 → 校验 → 执行」。
- **记忆代谢**：记忆有话题、分区、置信度和细节等级；反复转述会强化，久远记忆会变模糊。
- **Post-Thinking**：每轮结束后写入角色内心余波，供下一轮使用。
- **双轨兜底**：有模型时全部回答由模型生成；没有密钥时切换到本地演示台词，仍可走到结局。
- **60 秒演示**：标题页「60 秒看懂 AI NPC」一键进入预设状态，一次提问即可看到「提案 → 校验 → 执行」全链路与记录簿日志。
- **零前端依赖**：原生 HTML / CSS / JavaScript，无构建工具；服务端只用 Python 标准库。

## 快速开始

### 环境

- Python 3.10+（只用标准库，无需 `pip install`）
- Chrome / Edge 最新版（需要 `fetch` 流式读取与 Web Audio）
- 可选：任意 OpenAI 兼容的大模型服务（云端或本地）

### 启动

```bash
python server.py 8848
```

浏览器打开：

```text
http://127.0.0.1:8848/index.html
```

服务默认只监听 `127.0.0.1`，不会对局域网开放；容器部署时用 `WG_HOST=0.0.0.0` 对外。

### 容器 / 魔搭创空间

```bash
docker build -t fog-harbor .
docker run -p 7860:7860 -e WG_API_KEY=你的Key fog-harbor
```

魔搭创空间的 SDK 选 **Docker**，端口固定为 `7860`：

1. 在创空间「设置 → 环境变量」里添加运行时变量 `WG_API_KEY`（必填）、`WG_MODEL`（可选）。
2. `Dockerfile` 已设置 `PORT=7860` 与 `WG_HOST=0.0.0.0`，无需改动。
3. 推送代码后在「设置」里点击上线，构建日志与运行日志都在同一页面查看。

> `config.json` 同时被 `.gitignore` 和 `.dockerignore` 忽略，不会进入仓库或镜像；线上只从环境变量读取密钥。

### 配置模型

任选一种方式：

**方式 A：配置文件**

```bash
cp config.example.json config.json
```

编辑 `config.json`：

```json
{
  "base": "https://api-inference.modelscope.cn/v1",
  "key": "你的 API Key",
  "model": "Qwen/Qwen3.8-Flash-Next"
}
```

修改后需要重启 `server.py`（配置只在启动时读取）。

**方式 B：环境变量**

```bash
WG_API_BASE=https://api-inference.modelscope.cn/v1
WG_API_KEY=你的 Key
WG_MODEL=Qwen/Qwen3.8-Flash-Next
```

**方式 C：游戏内设置**

启动后在右上角「AI 设置」里填写 Base URL、Key、Model。Key 只保存在本机浏览器，经本机 `server.py` 转发。

> `config.json` 已被 `.gitignore` 忽略，且服务端会把对它的静态请求直接返回 404。请不要把密钥提交到仓库。

### 使用本地模型 / GX10

只要服务提供 OpenAI 兼容接口，就可以直接接入：

| 运行方式 | Base URL 示例 | Model 示例 |
| --- | --- | --- |
| Ollama | `http://127.0.0.1:11434/v1` | `qwen2.5:14b` |
| vLLM | `http://127.0.0.1:8000/v1` | 启动时指定的模型名 |
| LM Studio | `http://127.0.0.1:1234/v1` | 已加载的模型名 |
| GX10 / 其他本地服务 | GX10 提供的 OpenAI 兼容地址 | 实际加载的模型名 |

把地址填入 `base`（或 `WG_API_BASE`）即可。项目没有对 GX10 做专门适配，只保证 OpenAI 兼容接口层可用；实际吞吐与延迟取决于本机模型。

### 无模型演示

不配置任何 Key，直接启动：

- 页面顶部 AI 状态点为灰色；
- 首次提问时会提示「已启用本地演示模式」；
- NPC 使用本地规则台词，三维状态与行动闭环仍然生效，可以完整通关。

## 如何验证 AI NPC 专项奖

1. 进入任意审讯，左侧能看到信任 / 愧疚 / 戒备三个数值。
2. 用共情、追问或证物把老秦的**愧疚推到 70 以上、信任推到 32 以上**，并出示「停摆的怀表」。
3. 下一轮，模型会提出 `give_key`。台词只写到松口那一句，随后由规则层执行真实的交钥匙剧情。
4. 打开「记录簿」→ 第六节「AI 行为校验」，可以看到：

   ```text
   老秦   交出 B 区钥匙   校验通过 · 已执行
   ```

5. 同时，证物栏出现「B 区钥匙」，`qinKey` 标记被写入存档。

### 松口门槛

| 证人 | 行动 | 条件 |
| --- | --- | --- |
| 老秦 | 交出 B 区钥匙 | 愧疚 ≥ 70、信任 ≥ 32、已出示怀表 |
| 苏芮 | 交出断电记录单 | 信任 ≥ 38 |
| 苏芮 | 承认把林栀锁进 B-07 | 信任 ≥ 40、已出示断电记录单 |
| 苏芮 | 承认推下铁箱 | 已拿到阿岚的铁箱证词，再次回访 |
| 阿岚 | 交出雾灯维修工单 | 信任 ≥ 48 |
| 阿岚 | 说出海里的铁箱 | 信任 ≥ 55 |

规则层会重新核对当前状态；模型提案不满足门槛时只保留对话并记录驳回原因。模型没有提案、但门槛已经满足时，规则层会兜底执行，并在日志里标注「规则兜底」。

> 说明：自由问答由模型实时生成；出示证物后的鉴定反应是人工编写的剧情节拍，用于稳定触发线索与数值变化。

## 架构

```text
玩家输入
  ↓
检索 Agent：话题解析 + 证据图，只放行当前可说的知识节点
  ↓
生成 Agent：台词 + 三维增量 + 行动提案（action）
  ↓
校验 Agent：硬秘密拦截、实体白名单、格式归一
  ↓
规则层：重新核对行动门槛
  ↓
执行：发放证物 / 写线索 / 解锁或锁死分支
  ↓
记忆代谢 + Post-Thinking → 下一轮提示词
```

## 目录

```text
.
├─ index.html               # 单页入口
├─ css/style.css            # 全部界面样式
├─ js/
│  ├─ content.js            # 世界观、NPC、证物、线索、结局文本
│  ├─ game.js               # 流程、审讯、记录簿、行动校验日志
│  ├─ brain.js              # 证据图、三 Agent、记忆代谢、Post-Thinking、模型客户端
│  └─ audio.js              # Web Audio 程序化音效
├─ server.py                # 静态服务 + /api/chat 代理
├─ config.example.json      # 模型配置模板（config.json 不入库）
├─ 创作手记.md               # AI 工具、模型、素材与开发过程说明
├─ docs/复现指南.md          # 逐步复现与验收清单
└─ fog-harbor-playtest/     # 开发期试玩报告（含 Apache ECharts，不参与游戏运行）
```

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/ai-status` | 返回 `{ok, base, model, via}`，用于判断是否配置了服务端密钥 |
| POST | `/api/chat` | OpenAI 兼容请求体，流式返回 `text/event-stream` |
| GET | `/*` | 静态文件；`config.json` 与点开头路径返回 404 |

## 安全与隐私

- 密钥只存在 `config.json`、环境变量或本机浏览器，不会写进前端代码。
- `server.py` 只监听本机回环地址。
- 没有遥测、统计或外部上报。
- 如果你曾把 `config.json` 分享给别人，请在模型平台重置 Key。

## 已知限制

- 模型响应受网络与上游服务影响，慢时会出现「正在斟酌」提示；无模型时会走本地演示。
- 语音使用浏览器 `speechSynthesis`，系统没有中文语音时不会朗读。
- 本地模型适配停留在 OpenAI 兼容接口层，未在 GX10 实机上做性能验证。
- 试玩报告页的 ECharts 仅用于开发资料，采用 Apache-2.0，不进入游戏运行时。

## 素材与 AI 说明

封面、审讯室、三位证人立绘与 7 张证物图均由 AI 图像工具生成，文件内保留 TC260 AIGC 标识；其余视觉与音效由 CSS / Canvas / Web Audio 程序化生成。完整的工具、模型、开源项目与第三方素材清单见 [创作手记.md](创作手记.md)。

## License

[MIT](LICENSE)
