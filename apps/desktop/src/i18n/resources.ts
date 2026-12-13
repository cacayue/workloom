import { inspectorResources } from "./inspector-resources.ts";
import { desktopResources } from "./desktop-resources.ts";
import { workbenchResources } from "./workbench-resources.ts";
import { settingsResources } from "./settings-resources.ts";
import { errorsResources } from "./errors-resources.ts";

export const resources = {
  "zh-Hans": {
    workbench: { ...workbenchResources["zh-Hans"], ...inspectorResources["zh-Hans"], ...desktopResources["zh-Hans"] },
    settings: settingsResources["zh-Hans"],
    errors: errorsResources["zh-Hans"],
  },
  "en": {
    workbench: { ...workbenchResources["en"], ...inspectorResources["en"], ...desktopResources.en },
    settings: settingsResources["en"],
    errors: errorsResources["en"],
  },
} as const;
