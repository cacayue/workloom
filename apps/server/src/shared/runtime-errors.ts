const errors = {
  "Runtime:QueueConflict": [409, "该输入已离开待发队列，请刷新。"],
  "Runtime:SteerUnavailable": [409, "当前回合无法接收插话。"],
  "Runtime:PolicyNotAllowed": [409, "当前工作区或 Provider 不允许所选权限模式。"],
  "Runtime:RequestNotFound": [404, "该请求已结束或会话已关闭。"],
  "Runtime:InvalidResponse": [409, "请选择允许的决策，或完整回答所列问题。"],
  "Runtime:ResponseRejected": [409, "Provider 未确认该响应，请刷新后重试。"],
  "Runtime:PendingRequestBlocksAction": [409, "请先处理待确认请求。"],
  "Project:NotFound": [404, "项目不存在。"],
  "Thread:AlreadyExists": [409, "该线程 ID 已被占用。"],
  "Thread:NotFound": [404, "Thread 不存在"],
  "Thread:BusyCannotSettle": [409, "当前对话仍在运行，请先停止后再收尾。"],
  "Run:NotFound": [404, "Run 不存在。"],
  "Project:AlreadyRegistered": [409, "该项目目录已登记。"],
  "WorktreeSlot:AlreadyRegistered": [409, "该槽位目录已登记。"],
  "Runtime:WorktreeUnavailable": [409, "项目或槽位已不可用，请重新选择。"],
  "Runtime:ThreadBindingChanged": [409, "线程的项目或槽位已变更，请核对后重试。"],
  "Runtime:ModelUnavailable": [409, "所选 Provider、模型或模型选项已不可用，请重新选择。"],
  "Runtime:RunNotCancellable": [409, "当前没有可中断的运行回合。"],
  "Runtime:CancelRejected": [409, "Provider 拒绝了中断请求。"],
  "Runtime:CancelUnconfirmed": [409, "尚不能确认中断请求是否送达。"],
} as const;

export class RuntimeError extends Error {
  readonly code: keyof typeof errors;
  readonly status: 404 | 409;

  constructor(code: keyof typeof errors) {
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
