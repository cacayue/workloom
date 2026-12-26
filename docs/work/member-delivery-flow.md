---
milestone: M1.10
feature: run-details
status: verifying
ref: https://github.com/cacayue/workloom/issues/610
---

# 对话流中的成员交付记录

绑定 refactor/issue-610-member-delivery-flow，基线 d5a4224c。主对话不单列成员成果、相关成果或协作记录，文件变化沿用 Diff，成员任务和报告从成员面板查看，保留附件、对照和成员定位，不改采用语义或 Host。

## 验收标准

- [ ] 同名任务可区分，未记录采用决定不显示用户待办，成员附件在对应任务详情可查，最终答复后不自动汇总成员文件或记录。先审 Story，再接正式对话并检查跨轮归属和返回位置。

## 执行步骤（Tasks）

- [x] 审阅同名交付 Story，确认主对话无重复区块，成员面板可定位任务与附件。
- [ ] 签字后移除正式对话的轮末和顶部汇总入口，验证原消息返回与跨轮隔离。

## 验收证据

候选：Design-Only/MemberDecisions → History。用户已确认无独立汇总的版本。正式入口已移除轮末与顶部汇总，使用原成员详情和 Diff。隔离 Host 启动正常，暂无多轮成员会话可供实测。
