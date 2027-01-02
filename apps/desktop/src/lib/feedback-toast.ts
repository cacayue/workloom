import { create } from "zustand";

type Notice = "htmlOpenFailed" | "copyUnavailable" | "externalFailed" | "revealFailed" | "directoryFailed";
interface Feedback {
  message: Notice;
  origin: Element | null;
  bounds: DOMRect | undefined;
}

export const useToast = create<{ current: Feedback | null }>(() => ({ current: null }));

export function notifyFailure(message: Notice, origin = document.activeElement) {
  useToast.setState({ current: { message, origin, bounds: origin?.getBoundingClientRect() } });
}
