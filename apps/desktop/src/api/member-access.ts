import { RUNTIME_ERROR_CODES, type MemberDetailResponse } from "@workloom/contracts";
import { ApiClientError } from "./orpc-client";

export function isAccessDenied(error: unknown) {
  return error instanceof ApiClientError && (error.status === 401 || error.status === 403);
}

export function isMemberDetailDenied(detail: Pick<MemberDetailResponse, "member" | "readable">) {
  return !detail.readable || detail.member.reuse.reasonCode === "caller_not_authorized";
}

export function isMemberReadRejected(error: unknown) {
  return isAccessDenied(error) || (error instanceof ApiClientError && error.status === 409 &&
    error.errorInfo.code === RUNTIME_ERROR_CODES.ThreadReadOnly);
}
