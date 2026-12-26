# omo-variant-bridge

在 OpenCode 中保留 OMO 助手和委派任务选择的推理强度。插件在本地运行，不需要 API 密钥，也不会自行发起网络请求。

例如，同一个模型同时处理快速检索和深入分析时，两个任务可以分别使用 `low` 和 `high`。如果 OMO 在发出请求前把它们都改成了子助手的默认档位，插件会用各条消息原先选择的档位补回 `reasoningEffort`。

## 适用范围

已在 Windows 上用 OpenCode 1.19.0、oh-my-openagent 5.1.195 和本地模拟的 Responses 接口验证。其他版本、模型和上游接口需要另行验证。

- OMO 使用 `~/.omo/omo.jsonc` 中的 `[opencode]` 配置块，包含 `agents` 和 `categories`。
- 模型以 `供应商 ID/模型 ID` 指定。只支持模型在 `variants` 中声明且与 `reasoningEffort` 同名的档位。
- 插件不选择模型、不改写 OMO 配置、不处理计费，也不把不支持的档位转换为其他参数。
- 插件只传递推理强度，助手的注册和工具权限由 OpenCode 与 OMO 管理。

## 安装

1. 确认 OpenCode 已加载 OMO。将 **仅有的插件文件** `omo-variant-bridge.js` 复制到 `~/.config/opencode/plugins/`。请把测试文件留在仓库中。
2. 在 `~/.config/opencode/omo-variant-bridge.json` 建立本地开关。若设置了 `XDG_CONFIG_HOME`，用其替换 `~/.config`。将 `demo` 换成 OpenCode 的供应商 ID，可填多个。

```json
{
  "enabled": true,
  "providers": ["demo"]
}
```

3. 在 OpenCode 的模型定义中声明支持的档位。以下是合并到已有配置的片段，保留已有的连接设置。

```json
{
  "provider": {
    "demo": {
      "models": {
        "example": {
          "reasoning": true,
          "variants": {
            "low": { "reasoningEffort": "low" },
            "high": { "reasoningEffort": "high" }
          }
        }
      }
    }
  }
}
```

4. 在 OMO 中为助手和类别指定模型。下面只演示相关字段，请按需合并。使用配置管理器时，建议在当前预设里一起更新，避免切换预设后丢失变更。

```json
{
  "[opencode]": {
    "agents": {
      "sisyphus": { "model": "demo/example", "reasoning": "high" },
      "sisyphus-junior": { "model": "demo/example", "reasoning": "high" },
      "explore": { "model": "demo/example", "reasoning": "high" }
    },
    "categories": {
      "quick": { "model": "demo/example", "reasoning": "low" },
      "deep": { "model": "demo/example", "reasoning": "high" }
    }
  }
}
```

5. 重启 OpenCode。可在本机用 `opencode debug config` 确认 OMO 已注册 Sisyphus 且插件排在 OMO 后。完整输出可能含有密钥，切勿直接贴到公开 issue。

## 工作原理与边界

- 配置载入时核对开关、供应商列表和 Sisyphus 的模型。缺少配置、配置无法解析或主助手不匹配时，插件保持静默。多个预设使用同一个主模型和供应商时，插件也可能生效。
- `chat.message` 在内存中保留最多 1024 条消息 ID 与档位的对应关系。重新加载配置后清空。插件不记录提示词或响应内容。
- `chat.params` 优先采用原始消息选择，其次看当前消息的 `variant`，最后在助手模型匹配时读取 `reasoning`、`variant` 或 `reasoningEffort`。通过模型的档位检查后才会写入参数。
- 类别委派依赖 OMO 把选择传给 `chat.message`。如果原始档位已丢失，插件无法单凭模型名区分多个使用同一模型的类别。它也不会恢复被上游迁移合并的旧类别。

## 从旧版升级

OMO 已将本地代码检索和外部文档研究合并到 [Explore](https://github.com/code-yeongyu/oh-my-openagent/pull/17345)。替换插件文件后，旧的 `librarian` 开关会被忽略，可以删除。若曾单独配置该助手，请在当前预设中为 `explore` 选择模型和强度，再移除旧的 `agents.librarian` 条目。插件不会自动迁移个人配置。

## 测试与卸载

在仓库目录运行 `bun test`。测试通过模拟配置文件检查手动档位、并发委派、预设切换、禁用规则和原生助手配置是否保持不变，无需连接模型服务。

将本地开关 `enabled` 设为 `false` 并重启即可停用。完全卸载时移除安装的插件和本地开关文件即可。
