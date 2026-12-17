# diaotu

「誓死效忠」表情包生成器，支持网页编辑和 MCP 调用。可修改划线文字和下方两行，文字自动居中、过长缩小、留空隐藏。输出为 1236 × 1272 PNG。

## 网页

```sh
docker compose up -d web
```

打开 [本地编辑器](http://127.0.0.1:8765/)。网页在浏览器中完成排版和导出。需要局域网访问时，复制 `.env.example` 为 `.env`，将 `LAN_IP` 改为服务器内网地址后重新启动服务。

## MCP

MCP 在服务器上生成图片。客户端使用 Streamable HTTP 和 OAuth 授权码模式，支持动态注册和 PKCE。访问令牌有效期 365 天，到期后重新登录，不签发刷新令牌。

### 首次部署

在 Linux 服务器上运行以下命令生成登录口令。请保存终端显示的口令，服务器仅使用其 SHA-256 校验值。

```sh
mkdir -p secrets data data-lan
chmod 700 secrets data data-lan
test -f secrets/login.sha256 || (
  umask 077
  password=$(openssl rand -hex 24) || exit 1
  printf '%s' "$password" | openssl dgst -sha256 -binary | od -An -v -tx1 | tr -d ' \n' > secrets/login.sha256
  printf '%s\n' "$password"
)
sudo chown 1000:1000 data data-lan secrets/login.sha256
sudo chmod 400 secrets/login.sha256
```

根据访问方式启动服务，两种入口的授权相互独立。

- **局域网 HTTPS** 在 `.env` 中设置 `LAN_IP`，将覆盖该 IP 的证书和私钥分别放到 `secrets/lan.crt` 和 `secrets/lan.key`。确保容器用户 UID 1000 可读取两者，私钥权限为 400，客户端信任签发机构。运行 `docker compose up -d --build mcp-lan`，连接 `https://<内网 IP>:8766/mcp`。
- **HTTPS 反向代理** 将 `PROXY_ISSUER` 设为对外 HTTPS 源地址，运行 `docker compose up -d --build mcp`。将该域名的所有路径转发至 `http://127.0.0.1:8767`，保留原始 Host 和端口。连接地址为 `<PROXY_ISSUER>/mcp`。

### 调用示例

工具 `generate_meme` 接收以下参数，每项可省略，默认保留模板原文。每行最多 100 个字符。

```json
{
  "crossed": "AdsPower",
  "first": "人力资源",
  "second": "共享服务中心"
}
```

字体使用 Noto Sans SC，许可见 [OFL.txt](public/OFL.txt)。
