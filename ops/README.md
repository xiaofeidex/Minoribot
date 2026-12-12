# 运维脚本（不进压缩包）

这几个文件是**服务器上用的工具**，不随网站更新包发布。放到服务器上后可以一直留着，不会被解压覆盖。

## 首次上传到服务器

把整个 `ops` 文件夹拷到服务器的 `C:\huahua\ops\`：

```
C:\huahua\
├─ index.html          ← 网站文件（zip 解压出来的）
├─ assets\
├─ server\
└─ ops\                ← 这个文件夹
   ├─ update.cmd
   ├─ update.ps1
   ├─ restart.cmd
   └─ restart.ps1
```

## 日常使用

| 场景 | 操作 |
|---|---|
| 更新网站（覆盖文件，不重启） | 双击 `update.cmd` |
| 更新网站 + 重启服务 | `update.cmd restart` |
| 只重启服务（不动文件） | 双击 `restart.cmd` |
| 重启服务（含聊天代理） | `restart.cmd chat` |
| 首次部署（放行端口 + 启动全部） | 管理员身份运行 `update.cmd install` |

> `update.cmd` 会自动找 `huahua-site.zip`，顺序是：脚本同目录 → 上一级 → `C:\huahua` → 桌面 → 下载。
> 放在别处也可以手动指定：`update.cmd` 里改，或直接
> `powershell -ExecutionPolicy Bypass -File update.ps1 -Zip D:\huahua-site.zip`

## 常见问题

**为什么不用改执行策略？**
`.cmd` 里用的是 `powershell -NoProfile -ExecutionPolicy Bypass -File ...`，只对这一次运行生效，不动系统设置。

**脚本乱码 / 报语法错？**
`.ps1` 必须是 **UTF-8 with BOM**，`.cmd` 必须是**纯 ASCII**。改动后请保持这两个编码。

**重启后端口没起来？**
服务是独立进程，双击脚本时会各自 hidden 启动。排查：

```powershell
netstat -ano | findstr "8081 8082 8083 8084"
```

没监听就手动前台跑一次看报错：

```powershell
cd C:\huahua\server
python doudizhu_ws.py --port 8083
```

**想在关机重启后自动拉起？**
可以建计划任务（触发器「计算机启动时」，操作 `python doudizhu_ws.py --port 8083`，起始于 `C:\huahua\server`），每个服务一条。
