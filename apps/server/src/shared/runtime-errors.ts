import { RUNTIME_ERROR_CODES, type RuntimeErrorCode } from "@workloom/contracts";

const errors = {
  [RUNTIME_ERROR_CODES.QueueConflict]: [409, "该输入已离开待发队列，请刷新。"],
  [RUNTIME_ERROR_CODES.SteerUnavailable]: [409, "当前回合无法接收插话。"],
  [RUNTIME_ERROR_CODES.PolicyNotAllowed]: [409, "当前工作区或 Provider 不允许所选权限模式。"],
  [RUNTIME_ERROR_CODES.RequestNotFound]: [404, "该请求已结束或会话已关闭。"],
  [RUNTIME_ERROR_CODES.InvalidResponse]: [409, "请选择允许的决策，或完整回答所列问题。"],
  [RUNTIME_ERROR_CODES.ResponseRejected]: [409, "Provider 未确认该响应，请刷新后重试。"],
  [RUNTIME_ERROR_CODES.PendingRequestBlocksAction]: [409, "请先处理待确认请求。"],
  [RUNTIME_ERROR_CODES.ProjectArchived]: [409, "该项目已归档，请先恢复项目。"],
  [RUNTIME_ERROR_CODES.ProjectDirectoryExists]: [409, "目标目录已存在，请选择其他名称或接入已有目录。"],
  [RUNTIME_ERROR_CODES.InvalidWorkspacePath]: [400, "请选择非根目录的绝对路径。"],
  [RUNTIME_ERROR_CODES.BranchNotFound]: [404, "起点分支不存在。"],
  [RUNTIME_ERROR_CODES.NotGitRepository]: [409, "该项目不是 Git 仓库。"],
  [RUNTIME_ERROR_CODES.BranchOccupied]: [409, "其他工作树已检出该分支。"],
  [RUNTIME_ERROR_CODES.DirtyWorkingTree]: [409, "目录中有未提交改动。"],
  [RUNTIME_ERROR_CODES.InvalidBranch]: [400, "本地分支名称无效或不可用。"],
  [RUNTIME_ERROR_CODES.WorkspaceBusy]: [409, "项目或槽位中仍有排队或运行中的回合。"],
  [RUNTIME_ERROR_CODES.ThreadBusyCannotArchive]: [409, "当前对话仍有排队或运行中的回合，暂时无法归档。"],
  [RUNTIME_ERROR_CODES.ThreadArchived]: [409, "对话已归档，请先恢复再发送消息。"],
  [RUNTIME_ERROR_CODES.ProjectNotFound]: [404, "项目不存在。"],
  [RUNTIME_ERROR_CODES.ThreadAlreadyExists]: [409, "该线程 ID 已被占用。"],
  [RUNTIME_ERROR_CODES.ThreadNotFound]: [404, "Thread 不存在"],
  [RUNTIME_ERROR_CODES.ThreadBusyCannotSettle]: [409, "当前对话仍在运行，请先停止后再收尾。"],
  [RUNTIME_ERROR_CODES.RunNotFound]: [404, "Run 不存在。"],
  [RUNTIME_ERROR_CODES.ProjectAlreadyRegistered]: [409, "该项目目录已登记。"],
  [RUNTIME_ERROR_CODES.WorktreeSlotAlreadyRegistered]: [409, "该槽位目录已登记。"],
  [RUNTIME_ERROR_CODES.WorktreeUnavailable]: [409, "项目或槽位已不可用，请重新选择。"],
  [RUNTIME_ERROR_CODES.ThreadBindingChanged]: [409, "线程的项目或槽位已变更，请核对后重试。"],
  [RUNTIME_ERROR_CODES.ModelUnavailable]: [409, "所选 Provider、模型或模型选项已不可用，请重新选择。"],
  [RUNTIME_ERROR_CODES.RunNotCancellable]: [409, "当前没有可中断的运行回合。"],
  [RUNTIME_ERROR_CODES.CancelRejected]: [409, "Provider 拒绝了中断请求。"],
  [RUNTIME_ERROR_CODES.CancelUnconfirmed]: [409, "尚不能确认中断请求是否送达。"],
} as const satisfies Record<RuntimeErrorCode, readonly [400 | 404 | 409, string]>;

export class RuntimeError extends Error {
  readonly code: RuntimeErrorCode;
  readonly status: 400 | 404 | 409;

  constructor(code: RuntimeErrorCode) {
    super(errors[code][1]);
    this.code = code;
    this.status = errors[code][0];
  }
}

export class RunExecutorError extends Error {
  readonly code: string;

  constructor(input: {
    readonly code: string;
    readonly message: string;
    readonly cause?: unknown;
  }) {
    super(input.message, input.cause !== undefined ? { cause: input.cause } : undefined);
    this.name = "RunExecutorError";
    this.code = input.code;
  }
}
