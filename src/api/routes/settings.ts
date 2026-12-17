import { Hono } from "hono";
import { validator } from "hono-openapi";
import {
  GetSettingsResponse,
  UpdateSettingsRequest,
  UpdateSettingsResponse,
} from "../../contract/settings";
import { getSettings, type SettingsDeps, updateSettings } from "../../usecase/settings/settings";
import { toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";
import { toSettings } from "../to-domain";
import { settingsResponse } from "../to-response";

export const settingsRoutes = (deps: SettingsDeps) =>
  new Hono()
    .get(
      "/settings",
      documented("設定", { status: 200, description: "設定", schema: GetSettingsResponse }),
      async (c) => {
        const result = await getSettings(deps);
        return result.isOk()
          ? c.json(settingsResponse(result.value), 200)
          : fail(c, toFailure(result.error));
      },
    )
    .put(
      "/settings",
      documented("設定を更新する", {
        status: 200,
        description: "更新後の設定",
        schema: UpdateSettingsResponse,
      }),
      validator("json", UpdateSettingsRequest, onInvalid),
      async (c) => {
        const result = await updateSettings(deps, toSettings(c.req.valid("json")));
        return result.isOk()
          ? c.json(settingsResponse(result.value), 200)
          : fail(c, toFailure(result.error));
      },
    );
