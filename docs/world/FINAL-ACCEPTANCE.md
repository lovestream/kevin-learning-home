# 认识世界 1.1.0 验收

[世界地图](http://127.0.0.1:38444/world) · [72 节课目录](http://127.0.0.1:38444/world/discoveries) · [逐课覆盖表](COURSE-MATRIX.md)

- 每条冻结原理对应一节儿童入门课。课程保留真实生活问题、操作、解释边界、反例、迁移练习和复述。八节样板有原创封面，其他课封面按本课活动显示人物、问题、备选方案或数据。
- 课堂可以带着原理、课程编号和内容版本打开探索本。孩子另写自己的问题和观察，探索记录保留来源和回课链接。数据和预算课程关联数学课，纸桥和复述课会在核对本机英语词库版本及目标词卡后显示入口。
- 家庭档案可保存孩子选择过的情境和选项、打开线索的时点及自己的复述。家长按课程版本回看，保存批次保留初选。加密备份覆盖这部分记录。免登录访问的课堂操作留在页面内。

| 检查                                                             | 可重复执行                                |
| ---------------------------------------------------------------- | ----------------------------------------- |
| 全部 72 课、迁移反馈、目录分页、五个宽度、世界与探索双向路径     | 构建后运行 `node tests/world/browser.mjs` |
| 内容完整、稳定编号、非法变更拒绝、30 个街区及 500 节合成课、回退 | `node --test tests/world/*.test.ts`       |
| 家庭权限、版本冲突、重试、首答、备份恢复                         | `npm run test:records`                    |
| 正式家庭入口逻辑与课程包编辑使用合成档案验证                     | 构建后运行 `npm run test:records:browser` |

## 编辑和发布

家长登录后打开「编辑认识世界课程包」，可载入现有版本或导入课程包，选择街区、原理、课程、关系或入口来编辑一条记录，检查差异后导出候选包。草稿校验使用与发布相同的结构和课程版本规则。持久的版本快照由本机发布工具管理。

```sh
node scripts/world/content.ts export > world-draft.json
node scripts/world/content.ts preview world-draft.json
node scripts/world/content.ts publish world-draft.json
node scripts/local/service.mjs restart --json
```

修改现有课程时保留课程 ID，提升课程的 `contentVersion` 以及课程包的 `edition`。增设领域或变更排序可编辑 `domains`。撤回后保留旧版本和历史学习记录，用 `node scripts/world/content.ts export 1.0.0` 可读取旧课程包。用 `node scripts/world/content.ts rollback 1.0.0` 并重启可重建上一版。

职业地图项目已查到本地开发地址，稳定部署地址和内容许可仍待确认。认识世界可通过家长核对将合格的课堂思考记入成长家园统一积分。真实家庭授权及 Kevin 实际试学仍由家长完成，实体 iPad 验收待做。课程编辑界面提供条目与 JSON 编辑，发布和回撤经上述本机流程。
