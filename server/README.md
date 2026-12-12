# 网页聊天后端（AstrBot 代理）

网站右下角的聊天窗口需要一个**服务端代理**才能和 AstrBot 通信。

```
浏览器  ──POST /api/chat──▶  IIS（反代）  ──▶  chat_proxy.py  ──带 API Key──▶  AstrBot
```

**为什么不能直接让网页调 AstrBot**：AstrBot 要求 `Authorization: Bearer abk_xxx`，这个 Key 一旦写进网页源码，任何人都能拿走、无限刷你的额度。代理的作用就是保管 Key、限流、做参数校验。

---

## 一、在 AstrBot 里拿 API Key

1. 打开 AstrBot WebUI（默认 `http://服务器IP:6185`）
2. 进 **设置 → OpenAPI** → **创建 API Key**
3. 勾选至少 **`chat`** 权限，复制生成的 `abk_...`（只显示一次）

> ⚠️ **API Key 等于密码**：只填在服务器的 `config.json` 里，不要写进网页、不要提交到 Git、不要发在群里或公开聊天里。一旦怀疑泄露，立刻在 OpenAPI 页面删除并重新创建。
> 本项目已用 `.gitignore` 排除 `server/config.json`，打包脚本也不会把它打进网站 zip。

> 这个 API 需要 **AstrBot v4.18.0 及以上**。可在 WebUI 首页底部看版本号，低了先升级。

---

## 二、把代理文件拷到服务器

在服务器上新建目录 `C:\huahua-chat`，把 `server\` 里的这三个文件拷进去：

| 文件 | 说明 |
| --- | --- |
| `chat_proxy.py` | 代理本体，只依赖 Python 标准库 |
| `config.example.json` | 配置模板 |
| `start.cmd` | 双击启动的批处理 |

然后把 `config.example.json` **复制一份**改名为 `config.json`，填上：

```json
{
  "astrbot_base": "http://127.0.0.1:6185",
  "api_key": "abk_你复制的那串",
  "listen_host": "127.0.0.1",
  "listen_port": 8081,
  "allowed_origins": [],
  "rate_limit": { "window_seconds": 300, "max_requests": 20 },
  "max_message_chars": 500,
  "timeout": 90
}
```

- AstrBot 在同一台机器 → `127.0.0.1` 就行；不同机器改成它的内网地址。
- `max_requests: 20` 表示每人每 5 分钟最多 20 条，按需调整。

---

## 三、确认服务器有 Python

```powershell
python --version
```

- **有 3.8+** → 跳过这步。
- **没有** → 两种情况：
  - AstrBot 是源码/一键脚本部署的：它自带 Python，把 `C:\huahua-chat\start.cmd` 里的 `python` 换成 AstrBot 目录下那个 `python.exe` 的完整路径即可。
  - AstrBot 是 Docker 部署的：装一个 [Python for Windows](https://www.python.org/downloads/windows/)，安装时勾选「Add python.exe to PATH」。

---

## 四、启动并自检

双击 `C:\huahua-chat\start.cmd`，看到：

```
 花花Bot 聊天代理
 监听：http://127.0.0.1:8081
 上游：http://127.0.0.1:6185/api/v1/chat
 API Key：已配置
```

再开一个 PowerShell 验证：

```powershell
Invoke-RestMethod http://127.0.0.1:8081/api/health
# 期望：ok=True  key_configured=True

# 真的发一句话试试
Invoke-RestMethod -Uri http://127.0.0.1:8081/api/chat -Method Post -ContentType 'application/json' -Body '{"message":"你好呀","username":"test"}'
# 期望拿到 {"reply": "..."} 之类的回复
```

> 如果这一步就报错，先解决它再往下走。常见原因见文末排查表。

---

## 五、让网站能访问到代理

两种方式，**推荐 A**。

### 方式 A：IIS 反向代理（同源，推荐）

这样浏览器请求的还是 `http://你的IP/api/chat`，不新增端口，也不会暴露代理给外网。

1. **装两个 IIS 组件**（只需一次）：
   - [URL Rewrite](https://www.iis.net/downloads/microsoft/url-rewrite)
   - [Application Request Routing (ARR)](https://www.iis.net/downloads/microsoft/application-request-routing)

2. **开启代理**：IIS 管理器 → 点最上面的服务器名称 → **Application Request Routing Cache** → 右侧 **Server Proxy Settings** → 勾选 **Enable proxy** → 应用。

3. **放规则**：把本目录的 `iis-web.config` 复制到 `C:\huahua\web.config`（如果已有 web.config，就把 `<rewrite>` 那一段合并进去）。

4. 浏览器打开网站，点右下角聊天按钮测试。

### 方式 B：直接开端口（最快，先跑通）

1. 把 `config.json` 改成：
   ```json
   "listen_host": "0.0.0.0",
   "allowed_origins": ["http://你的公网IP"]
   ```
2. 重启代理。
3. 放行端口（Windows 防火墙 + 腾讯云防火墙）：
   ```powershell
   New-NetFirewallRule -DisplayName 'Chat 8081' -Direction Inbound -Protocol TCP -LocalPort 8081 -Action Allow
   ```
4. 改 `tools/build.mjs` 里的 `CHAT.endpoint` 为 `http://你的公网IP:8081/api/chat`，重新 `node tools/build.mjs` 并上传页面。

> 方式 B 快，但代理直接暴露在公网，只有限流一层保护。正式长期用建议换回方式 A。

---

## 六、开机自动启动

**方法一：任务计划程序**（推荐，无需装东西）

1. Win + R → `taskschd.msc` → 创建基本任务
2. 名称：`huahua-chat-proxy`
3. 触发器：**计算机启动时**
4. 操作：启动程序 → 程序填 `python`，参数填 `chat_proxy.py`，起始位置填 `C:\huahua-chat`
5. 完成后右键该任务 → 属性 → 勾选「不管用户是否登录都要运行」和「使用最高权限运行」

**方法二：NSSM**（把它做成 Windows 服务，更稳）

```powershell
nssm install HuahuaChat "C:\Program Files\Python311\python.exe" "C:\huahua-chat\chat_proxy.py"
nssm set HuahuaChat AppDirectory "C:\huahua-chat"
nssm set HuahuaChat Start SERVICE_AUTO_START
nssm start HuahuaChat
```

---

## 七、关于实乃里人格

AstrBot 的 `/api/v1/chat` 会把消息交给默认会话管道处理。如果发现**回复的人设不对**（不是实乃里在说话），有两种解法：

1. **推荐**：在 AstrBot WebUI 里把「花里实乃里」设为**默认人格**，或在 WebChat 平台配置里指定它。
2. 如果需要靠 `/花花` 指令才能触发人格：编辑 `tools/build.mjs`，把 `CHAT.prefix` 改成 `"/花花 "`，重新生成并上传页面。这样前端发送时会自动带上指令，但页面上不显示。

---

## 八、排查表

| 现象 | 原因 / 解决 |
| --- | --- |
| 页面提示「没能连上实乃里：…401」 | API Key 填错或过期，重新生成 |
| 提示 403 | Key 没有勾选 `chat` 权限 |
| 提示「连不上 AstrBot」 | 代理里 `astrbot_base` 地址/端口不对，或 AstrBot 没运行 |
| 提示「AstrBot 流式返回里没有可识别的文本」 | AstrBot 版本较老、返回格式不同。用 `python chat_proxy.py --debug` 启动，复现一次，把打印出来的 `[debug] SSE 原始行` 发我，我调解析 |
| 浏览器报 CORS 错误 | 用了方式 B 但 `allowed_origins` 没填对（注意 http、端口、IP 要和地址栏完全一致） |
| 网站请求 `/api/chat` 返回 404 | IIS 的 web.config 没生效，或没装 URL Rewrite / ARR |
| 代理启动就退出 | 端口被占用（8080 常被 AstrBot WebUI 占用），改成 8081 |
| 所有人都被限流 | 经 IIS 反代时全部识别为 127.0.0.1，代理已按用户名兜底；仍不够就把 `max_requests` 调大 |

---

## 自测

不确定代理逻辑是否正常，可以先跑一遍离线自测（不需要真实 AstrBot）：

```powershell
python server\selftest.py
```

它会在本地起一个假的 AstrBot，验证 SSE 拼装、JSON 识别、限流、错误提示等 11 项。
