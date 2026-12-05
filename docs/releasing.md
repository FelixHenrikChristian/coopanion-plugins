# 独立发布 / Independent releases

每个插件分别维护 package.json 的版本。仓库根包为 private，禁止发布根包或把所有插件捆绑成一个运行时插件。

仓库所有者已授权：后续维护中，相关插件的修改确认有效、检查通过后，可直接发布 GitHub Release、npm 并请求官方市场同步，无需逐次确认。各渠道仍须分别完成并核验结果。

该长期偏好适用于仍公开维护的 `cortico-world-wardrobe-studio`、`cortico-world-lulu` 和 `cortico-world-coo-home`。有更新时完成对应渠道的发布，不以 Git 推送代替 npm 发布。npm 登录及需要的浏览器认证由所有者亲自完成：启动标准 `npm login --auth-type=web` 后交给本人操作，登录成功并核对账号后继续发布。不要索取聊天中的密码、令牌或验证码，也不要将凭证写入仓库。

**截图隐身例外**：`cortico-world-capture-guard` 仅保留个人本地自用，停止公开发布、市场同步和解封申请。包清单设为 `private: true`，共享 `pack:all` 会跳过它；需要本地安装包时可在该包目录手动执行 `npm pack --ignore-scripts`。历史公开版本保留为存档。官方原生功能或正式接口的请求见 [Coopanion #723](https://github.com/Pal-AI-Lab/Coopanion/issues/723)。以下公开发布步骤仅适用于仍公开维护的插件。

coo 家园在 0.x 阶段按改动范围编号。家具改名、交互修正、性能优化等兼容调整递增末位，例如从 `0.8.0` 到 `0.8.1`。同一阶段的小改动可以合并发布。加入一组完整的新玩法，或引入需要用户迁移的变更时，再递增中间一位。

1. 明确本次发布哪个插件，更新它自己的版本和 CHANGELOG。
2. 执行根目录的 describe、check、test 和 pack:check。
3. 执行 `npm run pack:all`，检查 dist 内的真实归档内容。不要上传部署配置、个人资源、密钥、日志或运行库。
4. GitHub 标签使用 `wardrobe-studio-v<版本>`、`lulu-v<版本>`、`coo-home-v<版本>`；GitHub Release 附件仅包含选中插件，`capture-guard-v<版本>` 仅保留为历史标签。
5. npm 发布已验收的确切 TGZ，例如 `npm publish ./dist/cortico-world-wardrobe-studio-<版本>.tgz --access public --registry=https://registry.npmjs.org`。发布前核对账号、权限和 registry 版本；已存在且相同的版本跳过，不得重发。发布后核对版本、dist-tag 和实际归档完整性。需要认证时等待所有者完成，不谎称已发布。
6. 如需市场收录，按 Coopanion 当时的规则单独同步。不能把 GitHub Release 当作市场已经上架的证明。

包名保持不变。新版本的 repository.directory 指向本仓库的对应 packages 子目录。旧 npm 版本的元数据和原仓库继续保留，避免破坏现有安装。

公开维护插件的本机安装优先使用已核验的 npm 发布版：先发布并核验，再通过宿主安装器安装确切版本，检查运行中的版本及文件与发布归档一致。不要把开发目录的 `link:` 当作这些插件的正式安装来源；迁移前备份并保留已有角色、衣橱和配置。仅自用的截图隐身允许本地维护与安装。

旧装扮仓库的历史版本和 Issue 已完成迁移，记录见 [迁移明细](wardrobe-migration.md)。删除旧仓库属于单独的明确授权操作；必须先保留全部 Git 引用、发行附件和问题，并逐项核验。旧 npm 版本元数据不会被改写；新版本继续使用总仓库地址。

Each plugin is versioned and released independently. Validate the source and exact archives first. GitHub releases, npm publication, market synchronization, old-repository archival and trusted-publisher changes are separate actions; do not assume one authorizes all the others.

The owner has granted standing authorization for verified maintenance releases of the affected plugins to GitHub Releases and npm, including official market synchronization requests. Confirm effectiveness and pass all required checks before publishing, then verify each channel separately.

This applies to the publicly maintained Wardrobe Studio, Lulu and Coo Home packages. The owner handles npm login/browser authentication personally; initiate the normal web login flow and continue after checking the authenticated account. Publish the exact inspected tarball, verify registry versions/tags/integrity, and distinguish pending channels from completed ones. Keep credentials out of chat and source.

Capture Guard is excluded from this authorization. It is private, maintained for personal local use only, skipped by shared release packaging, and must not receive new public releases, market sync requests or a block appeal. Historical public versions are retained as archives. The native capability request is tracked in [Coopanion #723](https://github.com/Pal-AI-Lab/Coopanion/issues/723).

## 市场资料与同步

发布规则核对来源：[Cortico 扩展文档](https://github.com/Pal-AI-Lab/Cortico/blob/main/docs/extensions.md)、[官方索引说明](https://github.com/Pal-AI-Lab/cortico-extensions/blob/main/README.md)、[标签词表](https://github.com/Pal-AI-Lab/cortico-extensions/blob/main/TAGS.md)。

包内 `cortico.icon`、`cortico.screenshots`、`describe.json` 和 `CHANGELOG.md` 是市场展示的来源。截图最多八张，每张不超过 2 MB。对于已收录的包，npm 发布并核验后等待[官方定时同步](https://github.com/Pal-AI-Lab/cortico-extensions/blob/main/.github/workflows/sync.yml)，再检查 `catalog.json` 的版本和截图条目。需要手动触发时可使用 `[sync] <包名>` Issue。同步成功不等于官方认证，不自行声明官方徽标。
