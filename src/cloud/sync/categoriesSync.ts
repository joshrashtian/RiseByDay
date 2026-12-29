import { useSettingsStore } from "@/features/settings/settingsStore";
import { categoryRowToConfig } from "@/cloud/mappers";
import { createNamedConfigSync } from "@/cloud/sync/namedConfigSync";
import type { UserCategoryRow } from "@/types/database";
import type { CategoryConfig } from "@/types";

export const syncCategories = createNamedConfigSync<CategoryConfig, UserCategoryRow>({
  table: "user_categories",
  apiBase: "/categoriesapi/categories",
  storageKey: "risebyday-categories-sync",
  getLocal: () => useSettingsStore.getState().categoryConfigs,
  setLocal: (configs) => useSettingsStore.getState().setCategoryConfigs(configs),
  rowToConfig: categoryRowToConfig,
  configToFields: (c) => ({
    name: c.name,
    color: c.color,
    icon: c.icon ?? null,
  }),
});
